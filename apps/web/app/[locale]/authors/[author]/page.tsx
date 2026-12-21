import { ArrowUpRight, AtSign, Download, Globe, Link2, Package, Star } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { HealthMark, STROKE } from '@/components/icons';
import { Link, permanentRedirect } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { getAuthor } from '@/lib/authors';
import { getCategory } from '@/lib/data';
import { formatCount, formatNumber } from '@/lib/format';
import { categoryLabel } from '@/lib/localize';
import { pluginDescription } from '@/lib/plugin-description';
import { absoluteUrl, pageMetadata, pagePath, validPage } from '@/lib/seo';
import { JsonLd } from '@/components/json-ld';
import { syncOverrides } from '@/lib/overrides';
import { AUTHOR_PAGE_SIZE as PAGE_SIZE, requireReliableBounds } from '@/lib/pagination';
import { Pager } from '@/components/pager';
import { PluginAvatar } from '@/components/plugin-avatar';

type Props = {
  params: Promise<{ locale: Locale; author: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
};

function authorPagination(key: string, count: number, raw: string | string[] | undefined) {
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const page = validPage(raw, pages);
  if (page === null) {
    requireReliableBounds(raw);
    notFound();
  }
  const pageHref = (n: number) => pagePath(`/authors/${key}`, n);
  return { page, pages, pageHref };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale, author } = await params;
  await syncOverrides();
  const a = getAuthor(decodeURIComponent(author));
  if (!a) return {};
  const { page, pageHref } = authorPagination(a.key, a.plugins.length, (await searchParams).page);
  const t = await getTranslations({ locale, namespace: 'author' });
  return pageMetadata({
    locale,
    path: pageHref(page),
    title: a.profile?.name ?? a.login,
    description: a.profile?.bio ?? t('metaDescription', { count: a.plugins.length, login: a.login }),
    type: 'profile',
    ...(a.avatar ? { image: `${a.avatar}${a.avatar.includes('?') ? '&' : '?'}s=400` } : {}),
  });
}

export default async function AuthorPage({ params, searchParams }: Props) {
  const { locale, author } = await params;
  setRequestLocale(locale);
  await syncOverrides();
  const param = decodeURIComponent(author);
  const a = getAuthor(param);
  if (!a) {
    requireReliableBounds((await searchParams).page);
    notFound();
  }
  const { page, pages, pageHref } = authorPagination(a.key, a.plugins.length, (await searchParams).page);
  // One URL per person: logins are case-insensitive.
  if (param !== a.key) permanentRedirect({ href: pageHref(page), locale });

  const t = await getTranslations('author');
  const common = await getTranslations('common');
  const sorted = a.plugins.toSorted((x, y) => y.score - x.score);
  const plugins = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const profile = a.profile;
  const blurb = profile?.bio ?? ([profile?.company, profile?.location].filter(Boolean).join(' · ') || null);
  const website = profile?.website ? (/^https?:\/\//i.test(profile.website) ? profile.website : `https://${profile.website}`) : null;
  const links = [
    { href: a.profileUrl, label: a.profileUrl.replace(/^https:\/\/(www\.)?/, ''), icon: Link2 },
    ...(website ? [{ href: website, label: website.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''), icon: Globe }] : []),
    ...(profile?.twitter ? [{ href: `https://x.com/${profile.twitter}`, label: `x.com/${profile.twitter}`, icon: AtSign }] : []),
  ];

  const stats = [
    { icon: Package, label: t('plugins', { count: a.plugins.length }), value: formatNumber(a.plugins.length, locale) },
    { icon: Download, label: t('downloadsAMonth'), value: formatCount(a.downloadsMonth, locale) },
    { icon: Star, label: t('stars'), value: formatCount(a.stars, locale) },
  ];

  return (
    <div className="mx-auto max-w-6xl px-5 pt-12 sm:px-6 sm:pt-20">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'ProfilePage',
          url: absoluteUrl(locale, `/authors/${a.key}`),
          mainEntity: {
            '@type': profile?.type === 'org' ? 'Organization' : 'Person',
            name: profile?.name ?? a.login,
            alternateName: a.login,
            ...(profile?.bio ? { description: profile.bio } : {}),
            ...(a.avatar ? { image: a.avatar } : {}),
            sameAs: links.map((l) => l.href),
          },
        }}
      />
      <div className="grid gap-8 md:grid-cols-[8rem_minmax(0,1fr)_14rem] md:gap-12">
        <div>
          {a.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`${a.avatar}${a.avatar.includes('?') ? '&' : '?'}s=256`}
              alt=""
              width={128}
              height={128}
              className="size-24 rounded-full ring-1 ring-[var(--line)] md:size-32"
            />
          ) : (
            <span className="tile grid size-24 place-items-center rounded-full text-[36px] font-semibold md:size-32">{a.login.slice(0, 1).toUpperCase()}</span>
          )}
        </div>

        <div className="min-w-0 md:pt-6">
          <h1 className="text-[clamp(1.9rem,3.6vw,2.4rem)] leading-tight font-semibold tracking-[-0.04em] break-words">{profile?.name ?? a.login}</h1>
          <p className="mt-1 text-[15px] text-[var(--muted)]">
            <span className="font-[family-name:var(--font-site-mono)] text-[13px]">@{a.login}</span>
            {profile?.type === 'org' ? ` · ${t('org')}` : ''}
          </p>
          {blurb ? <p className="mt-4 max-w-prose text-[15px] leading-relaxed break-words">{blurb}</p> : null}
          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
            {stats.map(({ icon: Icon, label, value }) => (
              <li key={label} className="inline-flex items-center gap-2">
                <Icon aria-hidden strokeWidth={STROKE} className="size-4 text-[var(--faint)]" />
                <span className="font-semibold tabular-nums">{value}</span>
                <span className="text-[var(--muted)]">{label}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="md:pt-6">
          <p className="text-[14px] text-[var(--muted)]">{t('elsewhere')}</p>
          <ul className="mt-2 grid gap-2">
            {links.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <a href={href} rel="nofollow noopener" className="inline-flex max-w-full items-center gap-2 text-[14px] font-medium hover:underline hover:underline-offset-4">
                  <Icon aria-hidden strokeWidth={STROKE} className="size-4 shrink-0 text-[var(--faint)]" />
                  <span className="truncate">{label}</span>
                  <ArrowUpRight aria-hidden strokeWidth={STROKE} className="size-3.5 shrink-0 text-[var(--faint)]" />
                </a>
              </li>
            ))}
          </ul>
        </div>

        <section aria-labelledby="author-plugins" className="md:col-start-2 md:col-end-4">
          <h2 id="author-plugins" className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] py-1.5 pr-2 pl-4 text-[14px] font-medium">
            {t('pluginsTab')}
            <span className="rounded-full bg-[var(--fg)] px-2 font-[family-name:var(--font-site-mono)] text-[11px] leading-5 text-[var(--bg)]">{a.plugins.length}</span>
          </h2>
          <ul className="mt-4 grid gap-2.5">
            {plugins.map((p) => {
              const cat = getCategory(p.category);
              return (
                <li key={p.name}>
                  <Link
                    href={`/plugins/${p.slug}`}
                    className="group flex items-center gap-4 rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 py-3.5 transition-colors hover:bg-[var(--card-hover)]"
                  >
                    <PluginAvatar avatar={p.ownerAvatar} categoryId={p.category} categoryIcon={cat?.icon} title={cat ? categoryLabel(cat, locale) : undefined} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">{p.title || p.name}</span>
                      <span className="mt-0.5 line-clamp-1 text-[14px] text-[var(--muted)]">{pluginDescription(p, locale) ?? common('noDescription')}</span>
                    </span>
                    <span className="hidden shrink-0 items-center gap-4 font-[family-name:var(--font-site-mono)] text-[12px] text-[var(--faint)] sm:flex">
                      {p.downloadsMonthUnknown ? (
                        <span title={common('downloadsUnknown')}>—</span>
                      ) : (
                        <span title={common('downloadsTitle', { count: formatNumber(p.downloadsMonth, locale) })}>
                          {formatCount(p.downloadsMonth, locale)}
                          {common('perMonth')}
                        </span>
                      )}
                      <HealthMark level={p.healthLevel} className="size-3.5" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Pager page={page} pages={pages} href={pageHref} />
        </section>
      </div>
    </div>
  );
}
