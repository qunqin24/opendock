import { LayoutGrid, List, X } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PluginCard } from '@/components/plugin-card';
import { PluginRows } from '@/components/plugin-rows';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { getCategories, getMeta } from '@/lib/data';
import { formatNumber } from '@/lib/format';
import { categoryDescription, categoryLabel } from '@/lib/localize';
import { syncOverrides } from '@/lib/overrides';
import { PAGE_SIZE, SORT_IDS, pluginListing, requireReliableBounds, type Search } from '@/lib/pagination';
import { Pager } from '@/components/pager';
import { pageMetadata, pluginListSeo, validPage } from '@/lib/seo';

type Props = { params: Promise<{ locale: Locale }>; searchParams: Promise<Search> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  const { sp, q, current: c, page } = await listing(searchParams);
  const seo = pluginListSeo(sp, c?.id, page);
  const t = await getTranslations({ locale, namespace: 'list' });
  const meta = await getTranslations({ locale, namespace: 'meta' });
  if (q) return pageMetadata({ locale, ...seo, title: t('searchTitle') });
  if (c) {
    return pageMetadata({
      locale,
      ...seo,
      title: t('categoryMetaTitle', { category: categoryLabel(c, locale) }),
      description: categoryDescription(c, locale),
    });
  }
  return pageMetadata({ locale, ...seo, title: t('metaTitle'), description: meta('description') });
}

// Metadata and rendering validate the same filtered results.
const listing = cache(async (searchParams: Promise<Search>) => {
  await syncOverrides();
  const sp = await searchParams;
  const list = pluginListing(sp);
  const page = validPage(sp.page, list.pages);
  if (page === null || (list.category && !list.current)) {
    requireReliableBounds(sp.page);
    notFound();
  }
  return { ...list, sp, page };
});

export default async function PluginsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('list');
  const footer = await getTranslations('footer');
  const common = await getTranslations('common');
  const { q, category, current, compat, maintained, sort, view, result, items, pages, page } = await listing(searchParams);
  const slice = items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const categories = getCategories().toSorted((a, b) => (a.id === 'other' ? 1 : b.id === 'other' ? -1 : b.count - a.count));
  const num = (x: number) => formatNumber(x, locale);

  /** Same view with some parameters changed; every view is a shareable URL. */
  const href = (patch: Record<string, string | undefined>) => {
    const query = new URLSearchParams();
    const next = { q, category, compat, maintained, sort, view, ...patch };
    for (const [k, v] of Object.entries(next)) if (v) query.set(k, String(v));
    const s = query.toString();
    return s ? `/plugins?${s}` : '/plugins';
  };
  const toggle = (patch: Record<string, string | undefined>) => href({ ...patch, page: undefined });

  const relevance = Boolean(q && !sort);
  const segment = (label: string, options: { on: boolean; href: string; text: React.ReactNode; title?: string }[]) => (
    <nav className="seg" aria-label={label}>
      {options.map((o) => (
        <Link key={o.href} href={o.href} scroll={false} aria-current={o.on ? 'true' : undefined} title={o.title}>{o.text}</Link>
      ))}
    </nav>
  );

  return (
    <div className="wrap list">
      <nav aria-label={t('categories')} className="rail">
        <Link href={toggle({ category: undefined })} aria-current={current ? undefined : 'page'}>
          {t('all')} <span>{num(getMeta().total)}</span>
        </Link>
        {categories.map((c) => (
          <Link key={c.id} href={toggle({ category: c.id })} aria-current={category === c.id ? 'page' : undefined}>
            {categoryLabel(c, locale)} <span>{num(c.count)}</span>
          </Link>
        ))}
      </nav>

      <div>
        <h1>{q ? `“${q}”` : current ? categoryLabel(current, locale) : footer('allPlugins')}</h1>
        {/* How many, and one sentence on how the order is decided (issue #87). A search without a
            chosen sort is ordered by relevance. */}
        <p className="mute mt-2.5" aria-live="polite">
          {q && !result.exact ? t('closest', { count: num(items.length) }) : t('results', { count: items.length })}
          <span aria-hidden className="mx-2">·</span>
          {t(`sortHint.${relevance ? 'relevance' : (sort ?? 'score')}` as Parameters<typeof t>[0])}
        </p>
        {q && (
          <p className="mt-4">
            <Link href={toggle({ q: undefined })} className="get gap-1.5" aria-label={t('remove', { label: `“${q}”` })}>
              {q} <X aria-hidden strokeWidth={2} className="size-3.5" />
            </Link>
          </p>
        )}

        <div className="tools">
          {segment(t('sortBy'), SORT_IDS.map((id) => ({
            on: !relevance && (sort ?? 'score') === id,
            // While searching, "Best" has to be spelled out: without a sort the order is relevance.
            href: toggle({ sort: id === 'score' && !q ? undefined : id }),
            text: t(`sort.${id}` as Parameters<typeof t>[0]),
          })))}
          {segment(t('opencode'), [
            { on: !compat, href: toggle({ compat: undefined }), text: t('anyVersion') },
            { on: compat === 'v2', href: toggle({ compat: 'v2' }), text: 'V2', title: t('worksOnV2') },
            { on: compat === 'v1', href: toggle({ compat: 'v1' }), text: 'V1', title: t('worksOnV1') },
            { on: compat === 'desktop', href: toggle({ compat: 'desktop' }), text: common('desktop'), title: common('desktopTitle') },
          ])}
          <Link href={toggle({ maintained: maintained ? undefined : '1' })} scroll={false} aria-current={maintained ? 'true' : undefined} className="sw">
            <i aria-hidden />
            {t('maintainedOnly')}
          </Link>
          <span className="sm:ml-auto">
            {segment(t('layout'), [
              { on: !view, href: toggle({ view: undefined }), title: t('cardsView'), text: <><LayoutGrid aria-hidden strokeWidth={1.75} /><span className="sr-only">{t('cardsView')}</span></> },
              { on: view === 'list', href: toggle({ view: 'list' }), title: t('listView'), text: <><List aria-hidden strokeWidth={1.75} /><span className="sr-only">{t('listView')}</span></> },
            ])}
          </span>
        </div>

        {slice.length === 0 ? (
          <div className="none">
            <h2>{t('empty')}</h2>
            <p>{t('emptyHint')}<br />{t('emptySubmit')}</p>
            <div className="flex flex-wrap justify-center gap-2.5">
              <Link href="/plugins" className="btn">{t('clearAll')}</Link>
              <Link href="/submit" className="btn">{t('submitCta')}</Link>
            </div>
          </div>
        ) : view === 'list' ? (
          <PluginRows plugins={slice} />
        ) : (
          <ul className="cards">{slice.map((p) => <PluginCard key={p.name} p={p} />)}</ul>
        )}

        <Pager page={page} pages={pages} href={(n) => href({ page: n === 1 ? undefined : String(n) })} />
        {slice.length > 0 && (
          <p className="mute mt-10 text-[15px]">
            <Link href="/submit" className="u">{t('submitLink')}</Link>
          </p>
        )}
      </div>
    </div>
  );
}
