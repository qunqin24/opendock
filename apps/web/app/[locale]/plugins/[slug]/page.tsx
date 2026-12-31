import { ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { HealthMark } from '@/components/icons';
import { InstallBox } from '@/components/install-box';
import { CopyInstall } from '@/components/plugin-actions';
import { Glow, PluginAvatar } from '@/components/plugin-avatar';
import { OfficialTag, PluginCard } from '@/components/plugin-card';
import { ReadmeCollapse } from '@/components/readme-collapse';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { authorHref } from '@/lib/authors';
import { getAnyPlugin, getCategory, getLocalizedReadme, getPlugin, getPlugins, getVersions, isDesktop, type Plugin } from '@/lib/data';
import { COMPAT_LABEL, formatCount, formatDate, formatNumber, formatRelative, listSeparator, sentenceGap } from '@/lib/format';
import { installOptions, terminalCommand } from '@/lib/install';
import { categoryLabel } from '@/lib/localize';
import { pluginDescription } from '@/lib/plugin-description';
import { renderReadme } from '@/lib/readme';
import { scoreParts } from '@/lib/score';
import { absoluteUrl, pageMetadata } from '@/lib/seo';
import { syncOverrides } from '@/lib/overrides';
import { JsonLd } from '@/components/json-ld';

type Props = {
  params: Promise<{ locale: Locale; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const TABS = ['overview', 'scorecard', 'updates'] as const;
type Tab = (typeof TABS)[number];
const MISSING_KEY = { 'no-readme': 'readme', 'no-license': 'license', 'no-repo': 'repo' } as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  await syncOverrides();
  const p = getPlugin(slug);
  if (!p) return {};
  const t = await getTranslations({ locale, namespace: 'plugin' });
  const title = p.title || p.name;
  return pageMetadata({
    locale,
    path: `/plugins/${p.slug}`,
    title: t('metaTitle', { title }),
    description: pluginDescription(p, locale) ?? t('metaDescription', { title }),
    type: 'article',
    // The image comes from opengraph-image.tsx next to this page.
    image: false,
  });
}

function related(p: Plugin): Plugin[] {
  return getPlugins()
    .filter((x) => x.category === p.category && x.name !== p.name && !x.deprecated && !x.starsInherited && x.downloadsMonth >= 100)
    .slice(0, 6);
}

export default async function PluginPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  await syncOverrides();
  const p = getPlugin(slug);
  if (!p) notFound();
  // A republished fork links to the original when that one is listed.
  const originalAny = p.republishOf ? getAnyPlugin(p.republishOf) : undefined;
  const original = originalAny ? getPlugin(originalAny.slug) : undefined;
  const sp = await searchParams;
  const tab: Tab = TABS.find((x) => x === sp.tab) ?? 'overview';

  const t = await getTranslations('plugin');
  const th = await getTranslations('health');
  const ti = await getTranslations('install');
  const common = await getTranslations('common');
  const home = await getTranslations('home');

  const category = getCategory(p.category);
  const catLabel = category ? categoryLabel(category, locale) : null;
  const versions = getVersions(p.slug);
  const install = installOptions(p, (key, values) => ti(key as Parameters<typeof ti>[0], values));
  const command = terminalCommand(p);
  const concerns = p.health.filter((h) => h.id !== 'healthy');
  const score = Math.round(p.score);
  const title = p.title || p.name;
  const description = pluginDescription(p, locale);
  const owner = authorHref(p.owner);
  const reason = (id: string) => {
    const key = `reason.${id}` as Parameters<typeof th>[0];
    return th.has(key) ? th(key) : id;
  };
  const rel = (iso: string | null) => formatRelative(iso, locale);

  const links = [
    { href: p.npmUrl, label: t('links.npm') },
    p.homepage && p.homepage !== p.repoUrl && { href: p.homepage, label: t('links.homepage') },
  ].filter((l): l is { href: string; label: string } => Boolean(l));
  const query = encodeURIComponent(p.slug);
  const updated = versions[0]?.t ?? p.pushedAt;

  const stats: [string, string][] = [
    [t('downloads'), p.downloadsMonthUnknown ? '—' : t('downloadsValue', { count: formatCount(p.downloadsMonth, locale) })],
    [t('stars'), formatCount(p.stars, locale)],
    [t('score'), String(score)],
    [t('lastUpdated'), rel(updated)],
  ];
  const details: [string, React.ReactNode][] = [
    [t('package'), p.name],
    ...(p.owner ? [[t('author'), owner ? <Link key="owner" href={owner} className="u">{p.owner}</Link> : p.owner] as [string, React.ReactNode]] : []),
    [t('health'), <HealthMark key="health" level={p.healthLevel} withLabel />],
    [
      t('worksWith'),
      [p.opencode ? common('opencode', { versions: COMPAT_LABEL[p.opencode] }) : t('notStated'), isDesktop(p) && common('desktop')].filter(Boolean).join(' · '),
    ],
    [t('currentVersion'), p.version ?? '—'],
    ...(p.starsInherited ? [[t('stars'), t('starsShared', { count: formatCount(p.stars, locale) })] as [string, React.ReactNode]] : []),
    [t('license'), p.license ?? t('none')],
    [t('created'), p.createdAt ? formatDate(p.createdAt, locale) : '—'],
  ];

  const missing = [
    !p.description && t('missing.description'),
    ...concerns.flatMap((h) => (h.id in MISSING_KEY ? [t(`missing.${MISSING_KEY[h.id as keyof typeof MISSING_KEY]}`)] : [])),
  ].filter(Boolean) as string[];
  const sep = listSeparator(locale);

  const scorecard: [string, string][] = [
    [t('hygiene'), missing.length ? t('hygieneMissing', { items: missing.join(sep) }) : t('hygieneOk')],
    [
      t('maintenance'),
      [
        t('lastPush', { when: rel(p.pushedAt) }),
        versions[0] && t('latestRelease', { version: versions[0].v, when: rel(versions[0].t) }),
        p.archived && t('repoArchived'),
        p.deprecated && t('npmDeprecated'),
      ]
        .filter(Boolean)
        .join(sentenceGap(locale)),
    ],
    [t('responsiveness'), p.repoUrl ? t('openIssues', { count: p.openIssues }) : t('noRepo')],
    [
      t('adoption'),
      t('adoptionText', {
        downloads: formatNumber(p.downloadsMonth, locale),
        stars: formatCount(p.stars, locale),
        delta: formatCount(p.starsDelta30d, locale),
      }) + (p.starsInherited ? sentenceGap(locale) + t('adoptionShared') : ''),
    ],
  ];

  const tabHref = (x: Tab) => (x === 'overview' ? `/plugins/${p.slug}` : `/plugins/${p.slug}?tab=${x}`);
  const readme = tab === 'overview' && p.hasReadme ? getLocalizedReadme(p.slug, locale) : null;
  const others = related(p);

  return (
    <article>
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'SoftwareApplication',
            name: title,
            alternateName: p.name,
            description: description ?? undefined,
            url: absoluteUrl(locale, `/plugins/${p.slug}`),
            applicationCategory: 'DeveloperApplication',
            applicationSubCategory: category?.labelEn,
            operatingSystem: 'Windows, macOS, Linux',
            softwareVersion: p.version ?? undefined,
            license: p.license ?? undefined,
            dateModified: p.pushedAt ?? undefined,
            downloadUrl: p.npmUrl,
            sameAs: [p.npmUrl, p.repoUrl].filter(Boolean),
            isAccessibleForFree: true,
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
            ...(p.owner ? { author: { '@type': 'Person', name: p.owner, ...(owner ? { url: absoluteUrl(locale, owner) } : {}) } } : {}),
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'OpenDock', item: absoluteUrl(locale, '/') },
              { '@type': 'ListItem', position: 2, name: t('plugins'), item: absoluteUrl(locale, '/plugins') },
              ...(category && catLabel
                ? [{ '@type': 'ListItem', position: 3, name: catLabel, item: absoluteUrl(locale, `/plugins?category=${category.id}`) }]
                : []),
              { '@type': 'ListItem', position: category ? 4 : 3, name: title },
            ],
          },
        ]}
      />
      <header className="dh">
        <Glow avatar={p.ownerAvatar} />
        <div className="wrap">
          <nav aria-label={t('breadcrumb')} className="crumb">
            <Link href="/plugins">{t('plugins')}</Link>
            {category && (
              <>
                <ChevronRight aria-hidden strokeWidth={1.75} />
                <Link href={`/plugins?category=${category.id}`}>{catLabel}</Link>
              </>
            )}
          </nav>
          <div className="dt">
            <PluginAvatar avatar={p.ownerAvatar} name={title} px={296} eager />
            <div>
              <h1>{title}</h1>
              <p>{description ?? t('noDescription')}</p>
              {p.official && <div className="mt-4"><OfficialTag /></div>}
              <div className="dt-acts">
                {command && <CopyInstall command={command} where={install.options[0].hint} />}
                {p.repoUrl && <a href={p.repoUrl} rel="nofollow noopener" className="btn">{t('links.repo')}</a>}
                {!command && !p.repoUrl && <a href={p.npmUrl} rel="nofollow noopener" className="btn">npm</a>}
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className="wrap">
        <dl className="strip four">
          {stats.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>

        <div className="two">
          <section aria-label={t('info')}>
            <nav aria-label={t('sections')} className="tabs">
              {TABS.map((x) => (
                <Link key={x} href={tabHref(x)} scroll={false} aria-current={tab === x ? 'page' : undefined}>{t(`tab.${x}`)}</Link>
              ))}
            </nav>

            <div className="body">
              {tab === 'overview' &&
                (readme ? (
                  <>
                    {readme.translated && <p className="mb-5 text-[14px] text-[var(--muted)]">{t('readmeLanguage', { language: readme.language })}</p>}
                    <ReadmeCollapse html={renderReadme(readme.markdown, p.repoSlug, readme.dir)} />
                  </>
                ) : (
                  <p className="mute">{t(p.repoUrl ? 'noReadme' : 'noReadmeNoRepo')}</p>
                ))}

              {tab === 'scorecard' && (
                <>
                  <p className="mute">
                    {t('scorecardIntro')}{' '}
                    <Link href={`/submit?type=report&plugin=${query}`} className="u">{t('letUsKnow')}</Link>
                  </p>
                  <h2>{t('score')} {t('scoreValue', { score: String(score) })}</h2>
                  <ul>
                    {scoreParts(p).map((part) => (
                      <li key={part.id} className="sig">
                        <span>{t(`signal.${part.id}`)}</span>
                        <span className="bar"><i style={{ width: `${Math.round(part.value * 100)}%` }} /></span>
                        <span>{Math.round(part.value * part.weight * 100)} / {Math.round(part.weight * 100)}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mute mt-3 text-[15px]">
                    {t('scoreIntro')} {p.archived && `${t('archivedScore')} `}
                    <Link href="/about#ranking" className="u">{t('howRanking')}</Link>
                  </p>
                  <h2>{t('health')}</h2>
                  <dl className="kv">
                    <div>
                      <dt><HealthMark level={p.healthLevel} withLabel /></dt>
                      <dd>{concerns.length ? concerns.map((h) => reason(h.id)).join(' · ') : t('activelyMaintained')}</dd>
                    </div>
                    {scorecard.map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}

              {tab === 'updates' && (
                <>
                  {versions.length ? (
                    <ul className="kv">
                      {versions.map((v) => (
                        <li key={v.v}>
                          <a href={`https://www.npmjs.com/package/${p.name}/v/${v.v}`} rel="nofollow noopener" className="tabular-nums hover:underline hover:underline-offset-4">{v.v}</a>
                          <span>{formatDate(v.t, locale)} · {rel(v.t)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mute">{t('noReleases')}</p>
                  )}
                  <p className="mt-5">
                    <a href={`${p.npmUrl}?activeTab=versions`} rel="nofollow noopener" className="u">{t('allVersions')}</a>
                  </p>
                </>
              )}
            </div>
          </section>

          <aside>
            <section>
              <h2>{ti('title')}</h2>
              <InstallBox options={install.options} note={install.note} market={install.market} />
              {(p.deprecated || p.archived) && <p className="note strong">{p.deprecated ? t('deprecated') : t('archived')}</p>}
              {original && (
                <p className="note">
                  {t.rich('republish', {
                    publisher: p.owner ?? '',
                    original: () => <Link href={`/plugins/${original.slug}`} className="u font-medium text-[var(--fg)]">{original.name}</Link>,
                  })}
                </p>
              )}
            </section>
            <section>
              <h2>{t('details')}</h2>
              <dl className="facts">
                {details.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="links">
                {links.map((l) => <a key={l.href} href={l.href} rel="nofollow noopener" className="u">{l.label}</a>)}
                <Link href={`/submit?type=category&plugin=${query}`} className="u">{t('wrongCategory')}</Link>
                <Link href={`/submit?type=report&plugin=${query}`} className="u">{t('links.report')}</Link>
              </p>
            </section>
          </aside>
        </div>

        {others.length > 0 && (
          <section aria-labelledby="related-title" className="sec">
            <div className="sh">
              <h2 id="related-title">{t('related')}</h2>
              {category && (
                <Link href={`/plugins?category=${category.id}`} className="link">
                  {home('viewAll')} <ChevronRight aria-hidden strokeWidth={1.75} />
                </Link>
              )}
            </div>
            <ul className="cards">{others.map((x) => <PluginCard key={x.name} p={x} />)}</ul>
          </section>
        )}
      </div>
    </article>
  );
}
