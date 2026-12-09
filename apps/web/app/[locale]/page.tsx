import { ArrowRight, ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { CatIcon, STROKE } from '@/components/icons';
import { InstallBox } from '@/components/install-box';
import { categoryTone, PluginAvatar } from '@/components/plugin-avatar';
import { Link } from '@/i18n/navigation';
import { MARKET_INSTALL } from '@/lib/install';
import { MCP_SNIPPETS } from '@/lib/mcp';
import { routing, type Locale } from '@/i18n/routing';
import { getCategories, getCategory, getMeta, getPlugins, getTrending, type Plugin } from '@/lib/data';
import { formatCount, formatNumber, formatRelative } from '@/lib/format';
import { categoryDescription, categoryLabel } from '@/lib/localize';
import { pluginDescription } from '@/lib/plugin-description';
import { syncOverrides } from '@/lib/overrides';
import { pageMetadata } from '@/lib/seo';

type Props = { params: Promise<{ locale: Locale }> };
type ColumnKey = 'mostUsed' | 'trending' | 'updated';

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

function columns() {
  const all = getPlugins();
  const mostUsed = all.filter(listable).toSorted((a, b) => b.downloadsMonth - a.downloadsMonth).slice(0, 5);
  const trending = getTrending(5);
  const taken = new Set([...mostUsed, ...trending].map((p) => p.name));
  const updated = all
    .filter((p) => listable(p) && p.healthLevel === 'ok' && !taken.has(p.name))
    .toSorted((a, b) => (b.pushedAt ?? '').localeCompare(a.pushedAt ?? ''))
    .slice(0, 5);
  return [
    { key: 'mostUsed' as const, href: '/plugins?sort=downloads', items: mostUsed },
    { key: 'trending' as const, href: '/plugins?sort=trending', items: trending },
    { key: 'updated' as const, href: '/plugins?sort=updated', items: updated },
  ];
}

function SectionTitle({ href, children, id }: { href: string; children: React.ReactNode; id?: string }) {
  return (
    <h2 id={id} className="text-[28px] font-semibold tracking-[-0.03em]">
      <Link href={href} className="group inline-flex items-center gap-1">
        {children}
        <ChevronRight aria-hidden strokeWidth={2} className="size-5 text-[var(--faint)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--fg)]" />
      </Link>
    </h2>
  );
}

function columnMetric(p: Plugin, col: ColumnKey, locale: Locale, perMonth: string): string | null {
  if (col === 'mostUsed') return `${formatCount(p.downloadsMonth, locale)}${perMonth}`;
  if (col === 'trending') {
    if (p.starsDelta7d > 0) return `+${formatCount(p.starsDelta7d, locale)} ★`;
    if (p.starsCredited > 0) return `${formatCount(p.starsCredited, locale)} ★`;
    return null;
  }
  return p.pushedAt ? formatRelative(p.pushedAt, locale) : null;
}

function PluginItem({
  p,
  col,
  locale,
  fallback,
  perMonth,
}: {
  p: Plugin;
  col: ColumnKey;
  locale: Locale;
  fallback: string;
  perMonth: string;
}) {
  const cat = getCategory(p.category);
  const catName = cat ? categoryLabel(cat, locale) : undefined;
  const metric = columnMetric(p, col, locale, perMonth);

  return (
    <li className="border-b border-[var(--line)] last:border-b-0">
      <Link href={`/plugins/${p.slug}`} className="group flex items-center gap-3.5 py-3.5">
        <PluginAvatar
          avatar={p.ownerAvatar}
          categoryId={p.category}
          categoryIcon={cat?.icon}
          title={catName}
          ringClass="ring-[var(--bg)]"
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-[14.5px] font-semibold tracking-[-0.01em] group-hover:underline group-hover:underline-offset-4">
              {p.title || p.name}
            </span>
            {metric && (
              <span className="shrink-0 font-[family-name:var(--font-site-mono)] text-[11px] text-[var(--faint)] tabular-nums">
                {metric}
              </span>
            )}
          </span>
          <span className="mt-0.5 line-clamp-1 text-[13px] text-[var(--muted)]">
            {pluginDescription(p, locale) ?? fallback}
          </span>
        </span>
      </Link>
    </li>
  );
}

export default async function HomePage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  await syncOverrides();
  const t = await getTranslations('home');
  const common = await getTranslations('common');
  const meta = getMeta();
  const categories = getCategories().toSorted((a, b) => (a.id === 'other' ? 1 : b.id === 'other' ? -1 : b.count - a.count));

  return (
    <>
      <section className="mx-auto max-w-6xl px-5 pt-20 pb-16 text-center sm:px-6 sm:pt-24 sm:pb-20">
        <h1 className="text-[clamp(2.5rem,6vw,4.25rem)] leading-[1.04] font-semibold tracking-[-0.045em]">{t('title')}</h1>
        <p className="mx-auto mt-4 max-w-lg text-[17px] text-[var(--muted)]">{t('lead', { count: formatNumber(meta.total, locale) })}</p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/plugins"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--fg)] px-5 text-[14px] font-medium text-[var(--bg)] transition-opacity hover:opacity-90"
          >
            {t('browseAll')}
            <ArrowRight aria-hidden strokeWidth={1.75} className="size-4" />
          </Link>
          <Link
            href="/submit"
            className="inline-flex h-10 items-center rounded-full border border-[var(--line)] bg-[var(--card)] px-5 text-[14px] font-medium text-[var(--fg)] transition-colors hover:bg-[var(--card-hover)]"
          >
            {t('submitPlugin')}
          </Link>
        </div>
        <p className="mt-7 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-[family-name:var(--font-site-mono)] text-[12px] text-[var(--faint)] tabular-nums">
          <span>{t('statPlugins', { count: formatNumber(meta.total, locale) })}</span>
          <span aria-hidden>·</span>
          <span>{t('statDownloads', { count: formatCount(meta.totals.downloadsMonth, locale) })}</span>
          <span aria-hidden>·</span>
          <span>{t('statMaintainers', { count: formatNumber(meta.totals.maintainers, locale) })}</span>
        </p>
      </section>

      <section aria-labelledby="plugins-title" className="mx-auto max-w-6xl px-5 sm:px-6">
        <SectionTitle id="plugins-title" href="/plugins">{t('plugins')}</SectionTitle>
        <div className="mt-6 grid gap-10 md:grid-cols-3 md:gap-8">
          {columns().map((col) => (
            <div key={col.key}>
              <h3 className="text-[16px] font-semibold">
                <Link href={col.href} className="group inline-flex items-center gap-0.5">
                  {t(col.key)}
                  <ChevronRight aria-hidden strokeWidth={2} className="size-4 text-[var(--faint)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--fg)]" />
                </Link>
              </h3>
              <ul className="mt-2">
                {col.items.map((p) => (
                  <PluginItem
                    key={p.name}
                    p={p}
                    col={col.key}
                    locale={locale}
                    fallback={common('noDescription')}
                    perMonth={common('perMonth')}
                  />
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section id="categories" aria-labelledby="categories-title" className="mx-auto mt-20 max-w-6xl scroll-mt-24 px-5 sm:px-6">
        <SectionTitle id="categories-title" href="/plugins">{t('categories')}</SectionTitle>
        <ul className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {categories.map((c) => {
            const tone = categoryTone(c.id);
            const desc = categoryDescription(c, locale);
            return (
              <li key={c.id}>
                <Link
                  href={`/plugins?category=${c.id}`}
                  className="group flex h-full items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3.5 py-3 transition-colors hover:bg-[var(--card-hover)]"
                >
                  <span className={`grid size-8 shrink-0 place-items-center rounded-lg ring-1 ring-inset ${tone.tile}`}>
                    <CatIcon name={c.icon} className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[14px] font-medium">{categoryLabel(c, locale)}</span>
                      <span className="shrink-0 font-[family-name:var(--font-site-mono)] text-[12px] text-[var(--faint)] tabular-nums">
                        {formatNumber(c.count, locale)}
                      </span>
                    </span>
                    {desc && <span className="mt-0.5 line-clamp-1 text-[12px] text-[var(--muted)]">{desc}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section id="mcp" aria-labelledby="mcp-title" className="mx-auto mt-20 max-w-6xl scroll-mt-24 px-5 sm:px-6">
        <div className="grid items-start gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] md:gap-12">
          <div>
            <p className="text-sm text-[var(--faint)]">{t('mcpLabel')}</p>
            <h2 id="mcp-title" className="mt-2 text-[clamp(1.6rem,3vw,2rem)] leading-tight font-semibold tracking-[-0.03em]">{t('mcpTitle')}</h2>
            <p className="mt-3 max-w-xl text-[15px] text-[var(--muted)]">{t('mcpBody', { count: formatNumber(meta.total, locale) })}</p>
            <p className="mt-6 text-sm text-[var(--faint)]">{t('mcpAsk')}</p>
            <ul className="mt-2.5 grid gap-2">
              {(['memory', 'install', 'compare'] as const).map((k) => (
                <li
                  key={k}
                  className="flex items-baseline gap-2 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-2 text-[13.5px] text-[var(--fg)]"
                >
                  <span aria-hidden className="text-[var(--faint)]">›</span>
                  <span>{t(`mcpExample.${k}`)}</span>
                </li>
              ))}
            </ul>
            <Link href="/about#mcp" className="mt-5 inline-flex items-center gap-1 text-[14px] font-medium hover:underline hover:underline-offset-4">
              {t('mcpMore')} <ChevronRight aria-hidden strokeWidth={2} className="size-4" />
            </Link>
          </div>
          <InstallBox
            title={t('mcpConnect')}
            note={null}
            options={[
              { id: 'opencode', label: 'OpenCode', where: 'opencode.json', hint: t('mcpHint.opencode'), code: MCP_SNIPPETS.opencode },
              { id: 'claude', label: 'Claude Code', where: 'terminal', hint: t('mcpHint.claude'), code: MCP_SNIPPETS.claude },
              { id: 'endpoint', label: t('mcpEndpoint'), where: 'URL', hint: t('mcpHint.endpoint'), code: MCP_SNIPPETS.endpoint },
            ]}
          />
        </div>
      </section>

      <section id="dock" aria-labelledby="dock-title" className="mx-auto mt-20 max-w-6xl scroll-mt-24 px-5 sm:px-6">
        <div className="grid items-center gap-8 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 sm:p-8 md:grid-cols-[1fr_auto]">
          <div>
            <p className="text-sm text-[var(--faint)]">{t('dockStatus')}</p>
            <h2 id="dock-title" className="mt-2 text-[24px] font-semibold tracking-[-0.03em]">{t('dockTitle')}</h2>
            <p className="mt-2 max-w-xl text-[15px] text-[var(--muted)]">{t('dockBody')}</p>
          </div>
          <div className="md:text-right">
            <p className="font-[family-name:var(--font-site-mono)] text-[13px] text-[var(--fg)]">
              <span className="text-[var(--faint)] select-none">$ </span>
              {MARKET_INSTALL}
            </p>
            <p className="mt-1 font-[family-name:var(--font-site-mono)] text-xs text-[var(--faint)]">{t('dockPlanned')}</p>
            <Link href="/market" className="mt-3 inline-flex items-center gap-1 text-sm font-medium hover:underline hover:underline-offset-4">
              {t('dockMore')} <ArrowRight aria-hidden strokeWidth={STROKE} className="size-4" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
