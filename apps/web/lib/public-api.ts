/**
 * The public, read-only JSON API under /api/v1: what the OpenDock market
 * plugin for OpenCode (packages/opencode-plugin) and other clients read.
 * No account and no key; answers come from the same data layer as the site,
 * so curation, Jev categories and accepted submissions show up here too.
 *
 *   GET /api/v1/catalog?locale=          every listed plugin, compact (for local search)
 *   GET /api/v1/plugin?name=&locale=     one plugin in full, with how to install it
 *   GET /api/v1/search?q=&…&locale=      ranked search, as on the site
 *   GET /api/v1/categories?locale=       the categories
 *
 * Every answer has an ETag tied to the data, so a client that keeps a copy
 * revalidates with If-None-Match and gets a 304 until the data changes.
 */
import { createHash } from 'node:crypto';
import { hasLocale } from 'next-intl';
import { localePrefix, routing, type Locale } from '@/i18n/routing';
import de from '@/messages/de.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import fr from '@/messages/fr.json';
import ja from '@/messages/ja.json';
import ko from '@/messages/ko.json';
import ptBR from '@/messages/pt-BR.json';
import ru from '@/messages/ru.json';
import zhTW from '@/messages/zh-TW.json';
import zh from '@/messages/zh.json';
import { renderReadme } from '@/lib/readme';
import { getAuthor } from '@/lib/authors';
import {
  dataVersion,
  getCategories,
  getCategory,
  getLocalizedReadme,
  getPlugin,
  getPlugins,
  getVersions,
  isDesktop,
  searchPluginsDetailed,
  snapshotGeneration,
  type CompatFilter,
  type Plugin,
  type SortKey,
} from './data';
import { categoryDescription, categoryLabel } from './localize';
import { pluginDescription } from './plugin-description';
import { APP_VERSION } from './version';

export const SITE = 'https://www.opendock.net';
export const API_VERSION = 1;

const MESSAGES: Record<Locale, Record<string, unknown>> = {
  en,
  zh,
  'zh-TW': zhTW,
  ja,
  ko,
  es,
  fr,
  de,
  'pt-BR': ptBR,
  ru,
};

export const SORTS: SortKey[] = ['score', 'downloads', 'stars', 'trending', 'updated'];
const COMPATS: CompatFilter[] = ['v1', 'v2', 'desktop'];

/** `?locale=` when it is a site language, else English. Accepts any case ("pt-br"). */
export function pickLocale(value: string | null): Locale {
  if (!value) return routing.defaultLocale;
  if (hasLocale(routing.locales, value)) return value;
  const lower = value.toLowerCase();
  return routing.locales.find((l) => l.toLowerCase() === lower) ?? routing.defaultLocale;
}

export const pickSort = (value: string | null): SortKey | undefined => (SORTS.includes(value as SortKey) ? (value as SortKey) : undefined);
export const pickCompat = (value: string | null): CompatFilter | undefined =>
  COMPATS.includes(value as CompatFilter) ? (value as CompatFilter) : undefined;

function message(locale: Locale, path: string): string | null {
  let node: unknown = MESSAGES[locale];
  for (const part of path.split('.')) node = (node as Record<string, unknown> | undefined)?.[part];
  return typeof node === 'string' ? node : null;
}

const pageUrl = (locale: Locale, path: string) => `${SITE}${localePrefix(locale)}${path}`;

/**
 * Whether OpenCode 2 can load it: `yes` when the package says so (V2 or
 * both), `no` when it is written for OpenCode 1 only (V2 does not load V1
 * plugins), `unknown` when the package does not say.
 */
export function installability(p: Pick<Plugin, 'opencode'>): 'yes' | 'unknown' | 'no' {
  if (p.opencode === 'v2' || p.opencode === 'both') return 'yes';
  return p.opencode === 'v1' ? 'no' : 'unknown';
}

/**
 * How OpenCode 2 installs it, or null for a package written for OpenCode 1
 * only. `opencode plugin add` writes the global config; a project lists the
 * same spec under "plugins" in .opencode/opencode.jsonc.
 */
export function installSpec(p: Pick<Plugin, 'name' | 'opencode'>) {
  if (installability(p) === 'no') return null;
  return { spec: p.name, command: `opencode plugin add ${p.name}`, compatibility: installability(p) };
}

/** One row of the catalog: enough to list, search and decide, nothing more. */
export function catalogEntry(p: Plugin, locale: Locale) {
  return {
    name: p.name,
    slug: p.slug,
    title: p.title || p.name,
    description: pluginDescription(p, locale),
    keywords: p.keywords.filter((k) => !/^opencode(-plugin)?$/i.test(k)).slice(0, 6),
    category: p.category,
    owner: p.owner,
    // The owner's GitHub avatar, as the site shows it; null when the package links no GitHub repository.
    avatar: p.ownerAvatar ?? null,
    version: p.version,
    stars: p.starsCredited,
    // null when npm's count could not be fetched, rather than a misleading 0.
    downloadsMonth: p.downloadsMonthUnknown ? null : p.downloadsMonth,
    score: Math.round(p.score),
    opencode: p.opencode ?? null,
    surfaces: p.surfaces ?? [],
    desktop: isDesktop(p),
    health: p.healthLevel,
    featured: p.featured,
    // OpenDock's own plugin, listed first in the default ranking.
    official: Boolean(p.official),
    deprecated: p.deprecated,
    archived: p.archived,
    updatedAt: p.pushedAt,
    installable: installability(p),
  };
}

export type CatalogEntry = ReturnType<typeof catalogEntry>;

export function catalog(locale: Locale) {
  const categories = getCategories().map((c) => ({ id: c.id, name: categoryLabel(c, locale), icon: c.icon, count: c.count }));
  return {
    api: API_VERSION,
    site: SITE,
    locale,
    generatedAt: new Date().toISOString(),
    categories,
    // Ranked as on the site's default listing.
    plugins: getPlugins().map((p) => catalogEntry(p, locale)),
  };
}

/** By npm name ("@scope/pkg"), case ignored, or by OpenDock slug ("scope--pkg"). */
export function findPlugin(name: string): Plugin | undefined {
  const n = name.trim().toLowerCase();
  if (!n) return undefined;
  const slug = n.replace(/^@/, '').replace(/\//g, '--');
  return getPlugin(slug) ?? getPlugins().find((p) => p.name.toLowerCase() === n);
}

/** The README as the plugin page shows it: translated when there is a translation, rendered and sanitized. */
function readmeOf(p: Plugin, locale: Locale) {
  const readme = p.hasReadme ? getLocalizedReadme(p.slug, locale) : null;
  if (!readme) return null;
  return {
    html: renderReadme(readme.markdown, p.repoSlug, readme.dir),
    // The translation's language ("简体中文"), or null for the original README.
    language: readme.translated ? readme.language : null,
  };
}

export function pluginDetail(p: Plugin, locale: Locale, opts: { readme?: boolean } = {}) {
  const c = getCategory(p.category);
  return {
    api: API_VERSION,
    ...catalogEntry(p, locale),
    category: c ? { id: c.id, name: categoryLabel(c, locale) } : { id: p.category, name: p.category },
    url: pageUrl(locale, `/plugins/${p.slug}`),
    npm: p.npmUrl,
    repository: p.repoUrl,
    homepage: p.homepage,
    license: p.license,
    forks: p.forks,
    openIssues: p.openIssues,
    createdAt: p.createdAt,
    healthLabel: message(locale, `health.${p.healthLevel}`) ?? p.healthLevel,
    healthReasons: p.health
      .filter((h) => h.level !== 'ok')
      .map((h) => message(locale, `health.reason.${h.id}`) ?? h.label),
    install: installSpec(p),
    recentVersions: getVersions(p.slug)
      .slice(0, 5)
      .map((v) => ({ version: v.v, published: v.t })),
    // Only with ?readme=1: it can be large, and most callers only want the facts.
    ...(opts.readme ? { readme: readmeOf(p, locale) } : {}),
  };
}

/**
 * One author as their page on the site shows them: GitHub profile, totals (each repository's stars counted once)
 * and every plugin they publish, in ranking order. `login` is case-insensitive.
 */
export function authorDetail(login: string, locale: Locale) {
  const a = getAuthor(login);
  if (!a) return null;
  return {
    api: API_VERSION,
    login: a.login,
    avatar: a.avatar,
    github: a.github,
    profileUrl: a.profileUrl,
    url: pageUrl(locale, `/authors/${a.key}`),
    name: a.profile?.name ?? null,
    bio: a.profile?.bio ?? null,
    company: a.profile?.company ?? null,
    location: a.profile?.location ?? null,
    website: a.profile?.website ?? null,
    twitter: a.profile?.twitter ?? null,
    type: a.profile?.type ?? null,
    stars: a.stars,
    downloadsMonth: a.downloadsMonth,
    plugins: [...a.plugins].sort((x, y) => y.score - x.score).map((p) => ({ ...catalogEntry(p, locale), url: pageUrl(locale, `/plugins/${p.slug}`) })),
  };
}

export function search(
  params: { q?: string; category?: string; compat?: CompatFilter; sort?: SortKey; limit: number },
  locale: Locale,
) {
  const { items, exact } = searchPluginsDetailed({
    q: params.q?.trim() || undefined,
    category: params.category && getCategory(params.category) ? params.category : undefined,
    compat: params.compat,
    sort: params.sort,
  });
  return {
    api: API_VERSION,
    total: items.length,
    // False when nothing matched every word and these are the closest matches.
    exact,
    plugins: items.slice(0, params.limit).map((p) => ({ ...catalogEntry(p, locale), url: pageUrl(locale, `/plugins/${p.slug}`) })),
  };
}

export function categories(locale: Locale) {
  return {
    api: API_VERSION,
    categories: getCategories().map((c) => ({
      id: c.id,
      name: categoryLabel(c, locale),
      description: categoryDescription(c, locale),
      icon: c.icon,
      count: c.count,
    })),
  };
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'access-control-allow-headers': 'if-none-match',
  'access-control-expose-headers': 'etag',
};

/**
 * Bump when an answer gains fields, so clients holding a copy fetch the new shape even where the release
 * version does not change (development, or a hotfix built under the same version). 2: catalog `avatar`.
 */
const ANSWER_SHAPE = 4; // 3: /api/v1/author, 4: catalog `official`

/** ETag for an answer: changes with the release, the answer's shape, the snapshot, overrides and the request's own parameters. */
export function etagFor(req: Request) {
  const key = `${APP_VERSION}|${ANSWER_SHAPE}|${snapshotGeneration()}|${dataVersion()}|${new URL(req.url).search}`;
  return `W/"${createHash('sha1').update(key).digest('base64url').slice(0, 20)}"`;
}

/** A JSON answer with CORS, caching and If-None-Match handling. */
export function apiJson(req: Request, build: () => unknown, { maxAge = 300 }: { maxAge?: number } = {}) {
  const etag = etagFor(req);
  const headers = { ...CORS, etag, 'cache-control': `public, max-age=${maxAge}`, vary: 'accept-encoding' };
  const match = req.headers.get('if-none-match');
  if (match && match.split(',').some((t) => t.trim() === etag)) return new Response(null, { status: 304, headers });
  return Response.json(build(), { headers });
}

export function apiError(status: number, error: string) {
  return Response.json({ api: API_VERSION, error }, { status, headers: { ...CORS, 'cache-control': 'no-store' } });
}

export const preflight = () => new Response(null, { status: 204, headers: { ...CORS, 'access-control-max-age': '86400' } });
