import { ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { CopyCommand } from '@/components/get-button';
import { InstallBox } from '@/components/install-box';
import { Glow, PluginAvatar } from '@/components/plugin-avatar';
import { Get } from '@/components/plugin-card';
import { SearchField } from '@/components/site-search';
import { Link } from '@/i18n/navigation';
import { MARKET_INSTALL } from '@/lib/install';
import { MCP_SNIPPETS } from '@/lib/mcp';
import { routing, type Locale } from '@/i18n/routing';
import { getCategories, getMeta, getPlugins, getTrending, type Plugin } from '@/lib/data';
import { formatCount, formatNumber, formatRelative } from '@/lib/format';
import { categoryDescription, categoryLabel, hasChineseContent } from '@/lib/localize';
import { pluginDescription } from '@/lib/plugin-description';
import { syncOverrides } from '@/lib/overrides';
import { pageMetadata } from '@/lib/seo';

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  // `/foo.json`, `/rss.xml` and other one-segment file paths skip the proxy
  // (proxy.ts) and land here with the file name as the locale: answer 404
  // before anything looks the locale up.
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'meta' });
  return pageMetadata({ locale, path: '/', title: t('title'), description: t('description') });
}

/** Leaves out packages that only ride on a big repository or that nobody installs. */
const listable = (p: Plugin) => !p.deprecated && !p.starsInherited && !p.isFork && p.downloadsMonth >= 200;

function picks() {
  const all = getPlugins();
  const mostUsed = all.filter(listable).toSorted((a, b) => b.downloadsMonth - a.downloadsMonth).slice(0, 5);
  const trending = getTrending(5);
  const taken = new Set([...mostUsed, ...trending].map((p) => p.name));
  const updated = all
    .filter((p) => listable(p) && p.healthLevel === 'ok' && !taken.has(p.name))
    .toSorted((a, b) => (b.pushedAt ?? '').localeCompare(a.pushedAt ?? ''))
    .slice(0, 5);
  return { mostUsed, trending, updated };
}

/** The best-ranked plugins of a category, one per author, for the row of icons on its tile. */
function faces(category: string, count: number): Plugin[] {
  const seen = new Set<string>();
  const out: Plugin[] = [];
  for (const p of getPlugins()) {
    if (p.category !== category || !p.ownerAvatar || seen.has(p.ownerAvatar)) continue;
    seen.add(p.ownerAvatar);
    out.push(p);
    if (out.length === count) break;
  }
  return out;
}

function More({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="link">
      {children}
      <ChevronRight aria-hidden strokeWidth={1.75} />
    </Link>
  );
}

export default async function HomePage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  await syncOverrides();
  const t = await getTranslations('home');
  const common = await getTranslations('common');
  const market = await getTranslations('market');
  const meta = getMeta();
  const categories = getCategories().toSorted((a, b) => (a.id === 'other' ? 1 : b.id === 'other' ? -1 : b.count - a.count));
  const { mostUsed, trending, updated } = picks();
  const describe = (p: Plugin) => pluginDescription(p, locale) ?? common('noDescription');
  const columns = [
    { key: 'mostUsed' as const, href: '/plugins?sort=downloads', items: mostUsed, metric: (p: Plugin) => `${formatCount(p.downloadsMonth, locale)}${common('perMonth')}` },
    { key: 'updated' as const, href: '/plugins?sort=updated', items: updated, metric: (p: Plugin) => (p.pushedAt ? formatRelative(p.pushedAt, locale) : '') },
  ];

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <h1><span>{t('title')}</span></h1>
          <p>{t('lead', { count: formatNumber(meta.total, locale) })}</p>
          <SearchField />
        </div>
      </section>

      <section aria-labelledby="trending-title" className="wrap">
        <div className="sh">
          <h2 id="trending-title">{t('trending')}</h2>
          <More href="/plugins?sort=trending">{t('viewAll')}</More>
        </div>
        <ul className="bento">
          {trending.map((p, i) => (
            <li key={p.name} className="amb">
              <Glow avatar={p.ownerAvatar} />
              <div className="amb-top">
                <PluginAvatar avatar={p.ownerAvatar} name={p.title || p.name} px={i ? 128 : 264} eager />
                <Get p={p} />
              </div>
              <div>
                <Link href={`/plugins/${p.slug}`} className="hit amb-name cut">{p.title || p.name}</Link>
                {i === 0 && <p className="amb-desc line-clamp-2">{describe(p)}</p>}
                <p className="amb-stat">{t('starsGained', { count: formatNumber(p.starsDelta7d, locale) })}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="wrap sec cols">
        {columns.map((col) => (
          <div key={col.key}>
            <div className="sh">
              <h2>{t(col.key)}</h2>
              <More href={col.href}>{t('viewAll')}</More>
            </div>
            <ul>
              {col.items.map((p) => (
                <li key={p.name} className="li">
                  <PluginAvatar avatar={p.ownerAvatar} name={p.title || p.name} />
                  <div>
                    <Link href={`/plugins/${p.slug}`} className="hit li-name cut">{p.title || p.name}</Link>
                    <p className="li-desc cut">{describe(p)}</p>
                  </div>
                  <div className="li-side">
                    <Get p={p} />
                    <span>{col.metric(p)}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <section id="categories" aria-labelledby="categories-title" className="wrap sec">
        <div className="sh">
          <h2 id="categories-title">{t('categories')}</h2>
          <More href="/plugins">{t('browseAll')}</More>
        </div>
        <ul className="tiles">
          {categories.map((c, i) => {
            const wide = i < 2;
            const desc = wide ? categoryDescription(c, locale) : null;
            return (
              <li key={c.id} className={wide ? 'wide' : undefined}>
                <Link href={`/plugins?category=${c.id}`} className="cat">
                  <span className="fan">
                    {faces(c.id, wide ? 5 : 3).map((p) => <PluginAvatar key={p.name} avatar={p.ownerAvatar} name={p.name} px={wide ? 128 : 96} />)}
                  </span>
                  <div>
                    <h3>{categoryLabel(c, locale)}</h3>
                    <p>{[desc, t('statPlugins', { count: formatNumber(c.count, locale) })].filter(Boolean).join(' ')}</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section id="mcp" aria-labelledby="mcp-title" className="wrap sec agent">
        <div>
          <h2 id="mcp-title" className="h2">{t('mcpTitle')}</h2>
          <p>{t('mcpBody', { count: formatNumber(meta.total, locale) })}</p>
          <ul className="say" aria-label={t('mcpAsk')}>
            {(['memory', 'install', 'compare'] as const).map((k) => <li key={k}>{t(`mcpExample.${k}`)}</li>)}
          </ul>
          <More href="/about#mcp">{t('mcpMore')}</More>
        </div>
        <InstallBox
          options={[
            { id: 'claude', label: 'Claude Code', where: 'terminal', hint: t('mcpHint.claude'), code: MCP_SNIPPETS.claude },
            { id: 'opencode', label: 'OpenCode', where: 'opencode.json', hint: t('mcpHint.opencode'), code: MCP_SNIPPETS.opencode },
            { id: 'endpoint', label: t('mcpEndpoint'), where: 'URL', hint: t('mcpHint.endpoint'), code: MCP_SNIPPETS.endpoint },
          ]}
        />
      </section>

      <section id="dock" aria-labelledby="dock-title" className="show after">
        <div className="wrap">
          <h2 id="dock-title">{t('dockTitle')}</h2>
          <p>{t('dockBody')}</p>
          <CopyCommand command={MARKET_INSTALL} />
          <br />
          <More href="/market">{t('dockMore')}</More>
        </div>
        <div className="win">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/shots/market-${hasChineseContent(locale) ? 'zh' : 'en'}.webp`} alt={market('shotDesktop')} width={1554} height={1139} loading="lazy" />
        </div>
      </section>
    </>
  );
}
