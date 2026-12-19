import { LayoutGrid, List, Monitor, SlidersHorizontal, X } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CatIcon, HealthMark } from '@/components/icons';
import { PluginCard } from '@/components/plugin-card';
import { PluginListItem } from '@/components/plugin-list-item';
import { SortSelect } from '@/components/sort-select';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { dataVersion, getCategories, getCategory, getPlugins, isDesktop, searchPluginsDetailed, type CompatFilter, type SortKey } from '@/lib/data';
import { formatNumber } from '@/lib/format';
import { categoryDescription, categoryLabel } from '@/lib/localize';
import { syncOverrides } from '@/lib/overrides';
import { Pager } from '@/components/pager';
import { pageMetadata } from '@/lib/seo';

const PAGE_SIZE = 30;
const SORT_IDS: SortKey[] = ['score', 'downloads', 'trending', 'updated'];
const VISIBLE_CATEGORIES = 10;

type Search = Record<string, string | string[] | undefined>;
type Props = { params: Promise<{ locale: Locale }>; searchParams: Promise<Search> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

/**
 * One indexable page per category (`/plugins?category=memory`, its own title
 * and description); every other filter, sort or page points back to it or
 * to /plugins. Search results are not indexed.
 */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  const sp = await searchParams;
  const t = await getTranslations({ locale, namespace: 'list' });
  const meta = await getTranslations({ locale, namespace: 'meta' });
  const c = one(sp.category) ? getCategory(one(sp.category)!) : undefined;
  if (one(sp.q)) return pageMetadata({ locale, path: '/plugins', title: t('searchTitle'), noindex: true });
  if (c) {
    return pageMetadata({
      locale,
      path: `/plugins?category=${c.id}`,
      title: t('categoryMetaTitle', { category: categoryLabel(c, locale) }),
      description: categoryDescription(c, locale),
    });
  }
  return pageMetadata({ locale, path: '/plugins', title: t('metaTitle'), description: meta('description') });
}

// Recounted whenever the data changes (a refresh, an admin override).
let compatCounts: { version: number; v2: number; v1: number; desktop: number; maintained: number } | null = null;
function counts() {
  if (!compatCounts || compatCounts.version !== dataVersion()) {
    const all = getPlugins();
    compatCounts = {
      version: dataVersion(),
      v2: all.filter((p) => p.opencode === 'v2' || p.opencode === 'both').length,
      v1: all.filter((p) => p.opencode === 'v1' || p.opencode === 'both').length,
      desktop: all.filter(isDesktop).length,
      maintained: all.filter((p) => p.healthLevel === 'ok').length,
    };
  }
  return compatCounts;
}

const COMPAT_FILTERS: CompatFilter[] = ['v2', 'v1', 'desktop'];

export default async function PluginsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  await syncOverrides();
  const t = await getTranslations('list');
  const common = await getTranslations('common');
  const sp = await searchParams;
  const q = one(sp.q);
  const category = one(sp.category);
  // `opencode` is the legacy site's name for this parameter; old shared links keep working.
  const compat = COMPAT_FILTERS.find((c) => c === (one(sp.compat) ?? one(sp.opencode)));
  const maintained = one(sp.maintained) === '1' ? '1' : undefined;
  const sort = SORT_IDS.find((s) => s === one(sp.sort));
  const view = one(sp.view) === 'list' ? 'list' : undefined;
  const page = Math.max(1, Number(one(sp.page)) || 1);

  const result = searchPluginsDetailed({ q, category, compat, sort });
  const items = maintained ? result.items.filter((p) => p.healthLevel === 'ok') : result.items;
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const slice = items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const categories = getCategories().toSorted((a, b) => (a.id === 'other' ? 1 : b.id === 'other' ? -1 : b.count - a.count));
  const current = category ? getCategory(category) : undefined;
  const n = counts();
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

  const item = (active: boolean) =>
    `flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[14px] transition-colors ${
      active ? 'bg-[var(--fg)] font-medium text-[var(--bg)]' : 'text-[var(--fg)] hover:bg-[var(--card-hover)]'
    }`;
  const count = (active: boolean) => `ml-auto shrink-0 font-[family-name:var(--font-site-mono)] text-[12px] whitespace-nowrap ${active ? 'opacity-70' : 'text-[var(--faint)]'}`;
  const heading = 'px-2.5 text-[11px] font-semibold tracking-[0.08em] text-[var(--faint)] uppercase';

  const catItem = (c: (typeof categories)[number]) => (
    <li key={c.id}>
      <Link href={toggle({ category: category === c.id ? undefined : c.id })} aria-current={category === c.id ? 'page' : undefined} className={item(category === c.id)}>
        <CatIcon name={c.icon} className="size-4 shrink-0" />
        <span className="min-w-0 leading-snug">{categoryLabel(c, locale)}</span>
        <span className={count(category === c.id)}>{c.count}</span>
      </Link>
    </li>
  );

  const filters = (
    <div className="grid gap-7">
      <div>
        <p className={heading}>{t('categories')}</p>
        <ul className="mt-2 grid gap-0.5">{categories.slice(0, VISIBLE_CATEGORIES).map(catItem)}</ul>
        {categories.length > VISIBLE_CATEGORIES && (
          <details className="group" open={categories.slice(VISIBLE_CATEGORIES).some((c) => c.id === category)}>
            <summary className="cursor-pointer list-none px-2.5 py-1.5 text-[14px] text-[var(--muted)] hover:text-[var(--fg)] group-open:hidden">{t('showMore')}</summary>
            <ul className="grid gap-0.5">{categories.slice(VISIBLE_CATEGORIES).map(catItem)}</ul>
          </details>
        )}
      </div>
      <div>
        <p className={heading}>{t('opencode')}</p>
        <ul className="mt-2 grid gap-0.5">
          {([['v2', t('worksOnV2'), n.v2], ['v1', t('worksOnV1'), n.v1], ['desktop', t('worksOnDesktop'), n.desktop]] as const).map(([id, label, total]) => (
            <li key={id}>
              <Link
                href={toggle({ compat: compat === id ? undefined : id })}
                aria-current={compat === id ? 'true' : undefined}
                className={item(compat === id)}
                title={id === 'desktop' ? common('desktopTitle') : undefined}
              >
                {id === 'desktop' ? (
                  <Monitor aria-hidden strokeWidth={1.75} className="size-4 shrink-0" />
                ) : (
                  <span className="grid size-4 shrink-0 place-items-center font-[family-name:var(--font-site-mono)] text-[10px] font-semibold">{id.toUpperCase()}</span>
                )}
                <span className="min-w-0 leading-snug">{label}</span>
                <span className={count(compat === id)}>{num(total)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className={heading}>{t('status')}</p>
        <ul className="mt-2 grid gap-0.5">
          <li>
            <Link href={toggle({ maintained: maintained ? undefined : '1' })} aria-current={maintained ? 'true' : undefined} className={item(Boolean(maintained))}>
              <HealthMark level="ok" className={`size-4 ${maintained ? '!text-[var(--bg)]' : ''}`} />
              <span className="min-w-0 leading-snug">{t('maintainedOnly')}</span>
              <span className={count(Boolean(maintained))}>{num(n.maintained)}</span>
            </Link>
          </li>
        </ul>
      </div>
    </div>
  );

  const active = [
    q && { label: `“${q}”`, clear: toggle({ q: undefined }) },
    current && { label: categoryLabel(current, locale), clear: toggle({ category: undefined }) },
    compat && { label: compat === 'desktop' ? t('worksOnDesktop') : `OpenCode ${compat.toUpperCase()}`, clear: toggle({ compat: undefined }) },
    maintained && { label: t('maintained'), clear: toggle({ maintained: undefined }) },
  ].filter((x): x is { label: string; clear: string } => Boolean(x));

  const layoutLink = (on: boolean) =>
    `flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] ${on ? 'bg-[var(--pill)] font-medium' : 'text-[var(--muted)] hover:text-[var(--fg)]'}`;

  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-5 pt-10 sm:px-6 sm:pt-12 lg:grid-cols-[13.5rem_minmax(0,1fr)]">
      <nav aria-label={t('filters')} className="hidden lg:block">
        <div className="sticky top-24">{filters}</div>
      </nav>

      <div className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[clamp(1.9rem,3.5vw,2.4rem)] font-semibold tracking-[-0.04em]">
              {q ? t('searchTitle') : current ? categoryLabel(current, locale) : t('title')}
            </h1>
            <p className="mt-1 text-[14px] text-[var(--muted)]" aria-live="polite">
              {q && !result.exact ? t('closest', { count: num(items.length) }) : t('results', { count: items.length })}
              <span aria-hidden className="mx-2 text-[var(--faint)]">·</span>
              <Link href="/submit" className="underline-offset-4 hover:text-[var(--fg)] hover:underline">{t('submitLink')}</Link>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-[var(--line)] bg-[var(--card)] p-0.5" role="group" aria-label={t('layout')}>
              <Link href={toggle({ view: 'list' })} aria-current={view === 'list' ? 'true' : undefined} className={layoutLink(view === 'list')}>
                <List aria-hidden strokeWidth={1.75} className="size-4" /> {t('listView')}
              </Link>
              <Link href={toggle({ view: undefined })} aria-current={!view ? 'true' : undefined} className={layoutLink(!view)}>
                <LayoutGrid aria-hidden strokeWidth={1.75} className="size-4" /> {t('cardsView')}
              </Link>
            </div>
            <SortSelect
              value={sort ?? 'score'}
              options={SORT_IDS.map((id) => ({ id, label: t(`sort.${id}` as Parameters<typeof t>[0]) }))}
              hrefs={Object.fromEntries(SORT_IDS.map((id) => [id, toggle({ sort: id === 'score' ? undefined : id })]))}
            />
          </div>
        </div>

        {/* One sentence on how the current order is decided (issue #87). A search without a
            chosen sort is ordered by relevance, although the dropdown still shows "Best". */}
        <p className="mt-2 text-[13px] text-[var(--muted)] sm:text-right" aria-live="polite">
          {t(`sortHint.${q && !sort ? 'relevance' : (sort ?? 'score')}` as Parameters<typeof t>[0])}
        </p>

        {/* Filters on small screens. */}
        <details className="mt-5 rounded-xl border border-[var(--line)] lg:hidden">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-[14px] font-medium">
            <SlidersHorizontal aria-hidden strokeWidth={1.75} className="size-4" /> {t('filters')}
            {active.length > 0 && <span className="text-[var(--faint)]">· {active.length}</span>}
          </summary>
          <div className="border-t border-[var(--line)] p-3">{filters}</div>
        </details>

        {active.length > 0 && (
          <ul className="mt-5 flex flex-wrap gap-2" aria-label={t('activeFilters')}>
            {active.map((a) => (
              <li key={a.label}>
                <Link href={a.clear} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] py-1 pr-2 pl-3 text-[13px] hover:bg-[var(--pill)]">
                  {a.label}
                  <X aria-label={t('remove', { label: a.label })} strokeWidth={2} className="size-3.5 text-[var(--faint)]" />
                </Link>
              </li>
            ))}
            {active.length > 1 && (
              <li>
                <Link href="/plugins" className="inline-flex py-1 text-[13px] text-[var(--muted)] underline-offset-4 hover:underline">
                  {t('clearAll')}
                </Link>
              </li>
            )}
          </ul>
        )}

        {slice.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-[var(--line)] py-20 text-center">
            <p className="font-medium">{t('empty')}</p>
            <p className="mt-1 text-[14px] text-[var(--muted)]">{t('emptyHint')}</p>
            <p className="mt-4 text-[14px]">
              {t('emptySubmit')}{' '}
              <Link href="/submit" className="font-medium underline underline-offset-4">{t('submitCta')}</Link>
            </p>
          </div>
        ) : view === 'list' ? (
          <ul className="mt-4">{slice.map((p) => <PluginListItem key={p.name} p={p} />)}</ul>
        ) : (
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{slice.map((p) => <PluginCard key={p.name} p={p} />)}</ul>
        )}

        <Pager page={page} pages={pages} href={(n) => href({ page: String(n) })} />
      </div>
    </div>
  );
}
