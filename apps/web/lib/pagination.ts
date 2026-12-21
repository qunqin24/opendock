import { getAuthor } from './authors.ts';
import { dataVersion, getCategory, searchPluginsDetailed, snapshotCurrent, type CompatFilter, type SortKey } from './data.ts';
import { overrideStatus, syncOverrides } from './overrides.ts';
import { validPage } from './seo.ts';

export const AUTHOR_PAGE_SIZE = 20;
export const PAGE_SIZE = 30;
export const SORT_IDS: SortKey[] = ['score', 'downloads', 'trending', 'updated'];

export type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

const COMPAT_FILTERS: CompatFilter[] = ['v2', 'v1', 'desktop'];

export function pluginListing(sp: Search) {
  const q = one(sp.q);
  const category = one(sp.category);
  // `opencode` is the legacy site's name for this parameter; old shared links keep working.
  const compat = COMPAT_FILTERS.find((c) => c === (one(sp.compat) ?? one(sp.opencode)));
  const maintained = one(sp.maintained) === '1' ? '1' : undefined;
  const sort = SORT_IDS.find((s) => s === one(sp.sort));
  const view = one(sp.view) === 'list' ? 'list' : undefined;
  const current = category ? getCategory(category) : undefined;

  const result = searchPluginsDetailed({ q, category, compat, sort });
  const items = maintained ? result.items.filter((p) => p.healthLevel === 'ok') : result.items;
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  return { q, category, current, compat, maintained, sort, view, result, items, pages };
}

function reliableBounds() {
  const db = overrideStatus();
  return snapshotCurrent() && (db === 'disabled' || db === 'current');
}

// Proxy can send a real 503. If data changes between proxy and render, fail
// the render instead of calling notFound() on an uncertain negative result.
export function requireReliableBounds(raw: Search['page']) {
  if (validPage(raw, Number.MAX_SAFE_INTEGER) !== null && !reliableBounds()) {
    throw new Error('Pagination data temporarily unavailable');
  }
}

export async function paginationUnavailable(params: URLSearchParams, author?: string) {
  await syncOverrides();
  dataVersion(); // Load pending snapshot generations, including stale fallback.
  if (reliableBounds()) return false;

  const values = params.getAll('page');
  const page = validPage(values.length > 1 ? values : values[0], Number.MAX_SAFE_INTEGER);
  if (page === null) return false; // Malformed regardless of data availability.
  if (author) {
    const a = getAuthor(decodeURIComponent(author));
    return !a || page > Math.ceil(a.plugins.length / AUTHOR_PAGE_SIZE);
  }
  // Next exposes duplicate parameters as arrays. Listing uses the first.
  const sp: Search = Object.create(null);
  for (const [key, value] of params) sp[key] ??= value;
  const list = pluginListing(sp);
  return Boolean(list.category && !list.current) || page > list.pages;
}
