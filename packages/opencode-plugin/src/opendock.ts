/**
 * Reading the OpenDock public API (www.opendock.net/api/v1). No account and
 * no key. The catalog (every listed plugin, compact) is kept with its ETag
 * and revalidated, so browsing is instant after the first load and a quiet
 * day costs a 304.
 */

export const DEFAULT_SITE = 'https://www.opendock.net';

/** Languages OpenDock writes descriptions and category names in. */
export const LOCALES = ['en', 'zh', 'zh-TW', 'ja', 'ko', 'es', 'fr', 'de', 'pt-BR', 'ru'] as const;
export type Locale = (typeof LOCALES)[number];

export type Installability = 'yes' | 'unknown' | 'no';

export interface CatalogEntry {
  name: string;
  slug: string;
  title: string;
  description: string | null;
  keywords: string[];
  category: string;
  owner: string | null;
  /** The owner's GitHub avatar URL (OpenDock API 1, added later: absent from older servers). */
  avatar?: string | null;
  version: string | null;
  stars: number;
  downloadsMonth: number | null;
  score: number;
  opencode: 'v1' | 'v2' | 'both' | null;
  surfaces: string[];
  desktop: boolean;
  health: 'ok' | 'warn' | 'danger';
  featured: boolean;
  /** OpenDock's own plugin (added later: absent from older servers). */
  official?: boolean;
  deprecated: boolean;
  archived: boolean;
  updatedAt: string | null;
  installable: Installability;
}

/** An author as `/api/v1/author` returns them. */
export interface AuthorDetail {
  login: string;
  avatar: string | null;
  github: boolean;
  profileUrl: string;
  url: string;
  name: string | null;
  bio: string | null;
  company: string | null;
  location: string | null;
  website: string | null;
  twitter: string | null;
  type: 'user' | 'org' | null;
  stars: number;
  downloadsMonth: number;
  plugins: (CatalogEntry & { url: string })[];
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  count: number;
}

export interface Catalog {
  api: number;
  site: string;
  locale: Locale;
  generatedAt: string;
  categories: Category[];
  plugins: CatalogEntry[];
}

export interface PluginDetail extends Omit<CatalogEntry, 'category'> {
  category: { id: string; name: string };
  url: string;
  npm: string;
  repository: string | null;
  homepage: string | null;
  license: string | null;
  healthLabel: string;
  healthReasons: string[];
  install: { spec: string; command: string; compatibility: Installability } | null;
  recentVersions: { version: string; published: string }[];
  forks?: number;
  openIssues?: number;
  createdAt?: string | null;
  /** Only when asked for: the README as sanitized HTML, and the translation's language (null for the original). */
  readme?: { html: string; language: string | null } | null;
}

/**
 * The user's language from a locale string or the environment
 * (LC_ALL, LC_MESSAGES, LANG: "zh_CN.UTF-8", "pt_BR", "zh-Hant-TW", …).
 */
export function detectLocale(preferred?: unknown, env: Record<string, string | undefined> = process.env): Locale {
  const candidates = [preferred, env.OPENDOCK_LOCALE, env.LC_ALL, env.LC_MESSAGES, env.LANG];
  for (const raw of candidates) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const tag = raw.split('.')[0].replace(/_/g, '-').toLowerCase();
    if (tag === 'c' || tag === 'posix') continue;
    const exact = LOCALES.find((l) => l.toLowerCase() === tag);
    if (exact) return exact;
    // "zht" is how OpenCode names traditional Chinese.
    if (tag.startsWith('zh')) return /tw|hk|mo|hant|zht/.test(tag) ? 'zh-TW' : 'zh';
    if (tag.startsWith('pt')) return 'pt-BR';
    const base = LOCALES.find((l) => l === tag.split('-')[0]);
    if (base) return base;
  }
  return 'en';
}

export interface CachedCatalog {
  etag: string | null;
  fetchedAt: number;
  catalog: Catalog;
}

export interface CatalogStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

export class OpenDockError extends Error {}

export class OpenDock {
  readonly site: string;
  private readonly store: CatalogStore | null;
  private readonly fetchImpl: typeof fetch;
  private memory = new Map<string, CachedCatalog>();

  // Plain fields, no parameter properties: Node runs these files with type stripping only.
  constructor(site: string = DEFAULT_SITE, store: CatalogStore | null = null, fetchImpl: typeof fetch = globalThis.fetch) {
    this.site = site.replace(/\/+$/, '');
    this.store = store;
    this.fetchImpl = fetchImpl;
  }

  private async getJson(path: string, init: { signal?: AbortSignal; etag?: string | null } = {}) {
    const headers: Record<string, string> = { accept: 'application/json', 'user-agent': 'opencode-opendock' };
    if (init.etag) headers['if-none-match'] = init.etag;
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.site}${path}`, {
        headers,
        signal: init.signal ?? AbortSignal.timeout(20_000),
      });
    } catch (err) {
      throw new OpenDockError(`Cannot reach ${this.site}: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (res.status === 304) return { status: 304 as const, etag: init.etag ?? null, body: null };
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!res.ok) throw new OpenDockError(body?.error ?? `OpenDock answered ${res.status}`);
    return { status: res.status, etag: res.headers.get('etag'), body };
  }

  /**
   * The whole catalog in one language. A copy younger than `maxAgeMs` is
   * used as is; an older one is revalidated; when OpenDock cannot be reached
   * an old copy is still better than nothing.
   */
  async catalog(locale: Locale, { maxAgeMs = 10 * 60_000, signal }: { maxAgeMs?: number; signal?: AbortSignal } = {}): Promise<Catalog> {
    const key = `catalog/${locale}`;
    let cached = this.memory.get(key) ?? ((await this.store?.get(key).catch(() => undefined)) as CachedCatalog | undefined);
    if (cached && Date.now() - cached.fetchedAt < maxAgeMs) return cached.catalog;
    try {
      const res = await this.getJson(`/api/v1/catalog?locale=${encodeURIComponent(locale)}`, { signal, etag: cached?.etag });
      if (res.status === 304 && cached) cached = { ...cached, fetchedAt: Date.now() };
      else cached = { etag: res.etag, fetchedAt: Date.now(), catalog: res.body as unknown as Catalog };
    } catch (err) {
      if (cached) return cached.catalog;
      throw err;
    }
    this.memory.set(key, cached);
    await this.store?.set(key, cached).catch(() => {});
    return cached.catalog;
  }

  async plugin(name: string, locale: Locale, signal?: AbortSignal, opts: { readme?: boolean } = {}): Promise<PluginDetail> {
    const readme = opts.readme ? '&readme=1' : '';
    const res = await this.getJson(`/api/v1/plugin?name=${encodeURIComponent(name)}&locale=${encodeURIComponent(locale)}${readme}`, { signal });
    return res.body as unknown as PluginDetail;
  }

  async author(login: string, locale: Locale, signal?: AbortSignal): Promise<AuthorDetail> {
    const res = await this.getJson(`/api/v1/author?login=${encodeURIComponent(login)}&locale=${encodeURIComponent(locale)}`, { signal });
    return res.body as unknown as AuthorDetail;
  }

  async search(
    params: { q?: string; category?: string; compat?: 'v1' | 'v2' | 'desktop'; sort?: string; limit?: number },
    locale: Locale,
    signal?: AbortSignal,
  ): Promise<{ total: number; exact: boolean; plugins: (CatalogEntry & { url: string })[] }> {
    const query = new URLSearchParams({ locale });
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') query.set(k, String(v));
    const res = await this.getJson(`/api/v1/search?${query}`, { signal });
    return res.body as unknown as { total: number; exact: boolean; plugins: (CatalogEntry & { url: string })[] };
  }
}

const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Local search over the catalog for the TUI's search box: every word must
 * match somewhere (name, title, description, keywords, owner, category);
 * name and title hits rank above description hits, then OpenDock's score.
 */
export function searchCatalog(plugins: readonly CatalogEntry[], query: string, categoryNames: Record<string, string> = {}): CatalogEntry[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [...plugins];
  const scored: { p: CatalogEntry; rank: number }[] = [];
  for (const p of plugins) {
    const name = fold(p.name);
    const title = fold(p.title);
    const rest = fold([p.description ?? '', p.keywords.join(' '), p.owner ?? '', categoryNames[p.category] ?? p.category].join(' '));
    let rank = 0;
    let all = true;
    for (const w of words) {
      if (name === w || title === w) rank += 100;
      else if (name.includes(w) || title.includes(w)) rank += 30;
      else if (rest.includes(w)) rank += 10;
      else {
        all = false;
        break;
      }
    }
    if (all) scored.push({ p, rank: rank + p.score / 10 });
  }
  return scored.sort((a, b) => b.rank - a.rank).map((s) => s.p);
}

/** "12.3k", "1.2M": compact counts for one-line rows. */
export function compact(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, '')}k`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}
