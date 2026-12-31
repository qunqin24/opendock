import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { permanentRedirect } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { getAuthor } from '@/lib/authors';
import { formatCount, formatNumber } from '@/lib/format';
import { absoluteUrl, pageMetadata, pagePath, validPage } from '@/lib/seo';
import { JsonLd } from '@/components/json-ld';
import { syncOverrides } from '@/lib/overrides';
import { AUTHOR_PAGE_SIZE as PAGE_SIZE, requireReliableBounds } from '@/lib/pagination';
import { Pager } from '@/components/pager';
import { Glow, PluginAvatar } from '@/components/plugin-avatar';
import { PluginRows } from '@/components/plugin-rows';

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
  const sorted = a.plugins.toSorted((x, y) => y.score - x.score);
  const plugins = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const profile = a.profile;
  const blurb = profile?.bio ?? ([profile?.company, profile?.location].filter(Boolean).join(' · ') || null);
  const website = profile?.website ? (/^https?:\/\//i.test(profile.website) ? profile.website : `https://${profile.website}`) : null;
  const links = [
    { href: a.profileUrl, label: a.profileUrl.replace(/^https:\/\/(www\.)?/, '') },
    ...(website ? [{ href: website, label: website.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '') }] : []),
    ...(profile?.twitter ? [{ href: `https://x.com/${profile.twitter}`, label: `x.com/${profile.twitter}` }] : []),
  ];

  const stats: [string, string][] = [
    [t('pluginsTab'), formatNumber(a.plugins.length, locale)],
    [t('downloadsAMonth'), formatCount(a.downloadsMonth, locale)],
    [t('stars'), formatCount(a.stars, locale)],
  ];
  const name = profile?.name ?? a.login;

  return (
    <>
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
      <header className="dh">
        <Glow avatar={a.avatar ?? null} />
        <div className="wrap">
          <div className="dt">
            <PluginAvatar avatar={a.avatar ?? null} name={name} px={296} eager />
            <div>
              <h1>{name}</h1>
              <p>
                @{a.login}
                {profile?.type === 'org' ? ` · ${t('org')}` : ''}
              </p>
              {blurb && <p>{blurb}</p>}
              <ul className="dt-acts" aria-label={t('elsewhere')}>
                {links.map(({ href, label }) => (
                  <li key={href}>
                    <a href={href} rel="nofollow noopener" className="btn max-w-full"><span className="cut">{label}</span></a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </header>
      <div className="wrap">
        <dl className="strip">
          {stats.map(([k, v]) => (
            <div key={k}>
              <dt className="first-letter:uppercase">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <section aria-label={t('pluginsTab')} className="pt-9">
          <PluginRows plugins={plugins} />
          <Pager page={page} pages={pages} href={pageHref} />
        </section>
      </div>
    </>
  );
}
