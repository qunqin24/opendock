/**
 * Temporary data layer: reads the committed JSON snapshot from the legacy
 * site (`src/data/`). Phase 0 swaps the bodies of these functions for
 * Postgres queries through `packages/db`; pages only depend on the exported
 * functions and types, so they do not change when that happens.
 */
import fs from 'node:fs';
import path from 'node:path';
import { JEV_DEFAULTS, jevCategory, pluginVerdict, type JevThresholds, type PluginVerdict } from '@opendock/core/jev';
import { findRepublishes } from '@opendock/core/republish';
import type { Locale } from '@/i18n/routing';
import { dataDir } from './paths.ts';
import { totalScore } from './score.ts';
import { parseQuery } from './search-terms.ts';

export type HealthLevel = 'ok' | 'warn' | 'danger';
export type Compat = 'v1' | 'v2' | 'both' | null;

export interface Plugin {
  slug: string;
  name: string;
  title: string;
  version: string | null;
  description: string | null;
  descriptionZh: string | null;
  keywords: string[];
  topics: string[];
  license: string | null;
  deprecated: boolean;
  npmUrl: string;
  homepage: string | null;
  repoUrl: string | null;
  repoSlug: string | null;
  owner: string | null;
  ownerAvatar: string | null;
  stars: number;
  starsCredited: number;
  starsInherited: boolean;
  /** Set on a fork republished under another npm scope: the original package's name. */
  republishOf?: string | null;
  forks: number;
  openIssues: number;
  archived: boolean;
  isFork: boolean;
  pushedAt: string | null;
  createdAt: string | null;
  downloadsMonth: number;
  downloadsWeek: number;
  /** npm's count could not be fetched; `downloadsMonth` is 0 for sorting only (issue #12). */
  downloadsMonthUnknown?: boolean;
  downloadsWeekUnknown?: boolean;
  hasReadme: boolean;
  featured: boolean;
  /** OpenDock's own plugin: pinned first in the default ranking and labelled as ours. */
  official?: boolean;
  opencode: Compat;
  /** True when `opencode` was guessed from the release date rather than read from the manifest. */
  opencodeInferred?: boolean;
  /** True when `opencode` was read from the published code because the manifest names no plugin API. */
  opencodeFromCode?: boolean;
  starsDelta30d: number;
  starsDelta7d: number;
  category: string;
  /** Who set the category: a human override, Jev, or the regex rules. */
  categorySource?: 'curated' | 'jev' | 'rules';
  /** Jev's probability that OpenCode loads this package as a plugin; null when Jev didn't answer. */
  pluginP?: number | null;
  /** 'review': Jev was unsure whether this is an OpenCode plugin; 'no': hidden as not a plugin. */
  pluginCheck?: PluginVerdict;
  /** Jev failed to answer this package in two runs in a row; it waits in the review queue. */
  jevError?: string | null;
  /** Jev's own answer (top category even below the threshold), when it has one. */
  jev?: JevAnswerView | null;
  /** Hidden because Jev (or a reviewer) decided it is not an OpenCode plugin. */
  excluded?: boolean;
  score: number;
  health: { id: string; level: HealthLevel; label: string }[];
  healthLevel: HealthLevel;
  surfaces?: ('server' | 'tui' | 'gui')[];
  /** Hidden by an admin override. */
  blocked?: boolean;
}

export interface Category {
  id: string;
  label: string;
  labelEn: string;
  description: string;
  descriptionEn: string;
  icon: string;
  count: number;
}

interface Snapshot {
  generatedAt: string;
  total: number;
  totals: { stars: number; downloadsMonth: number; maintainers: number };
  categories: Category[];
  plugins: Plugin[];
}


type LoadedSnapshot = { snapshot: Snapshot; generation: number };
let haystacks: Map<string, string> | null = null;

/**
 * Bumped when the data refresh (lib/refresh) publishes a new snapshot. Kept
 * on globalThis because the refresh may run in another copy of this module
 * (the scheduler starts from instrumentation, requests from route bundles).
 */
const shared = globalThis as typeof globalThis & {
  __opendockSnapshotGen?: number;
  __opendockSnapshot?: LoadedSnapshot;
};
export const snapshotGeneration = () => shared.__opendockSnapshotGen ?? 0;
export function publishSnapshot() {
  shared.__opendockSnapshotGen = snapshotGeneration() + 1;
}
let loadedGen = -1;

/**
 * Forks republished under another npm scope that still link the original
 * repository (packages/core/src/republish.mjs): show them under their
 * publisher, without the original's avatar and stars, ranked on their own
 * numbers. The crawler does the same; this covers snapshots written before
 * it did, and is a no-op on newer ones.
 */
function creditRepublishes(plugins: Plugin[]) {
  for (const [name, info] of findRepublishes(plugins)) {
    const p = plugins.find((x) => x.name === name);
    if (!p || p.republishOf) continue;
    Object.assign(p, {
      republishOf: info.original,
      owner: info.publisher,
      ownerAvatar: null,
      stars: 0,
      starsDelta7d: 0,
      starsDelta30d: 0,
      starsCredited: 0,
      starsInherited: false,
    });
    p.score = totalScore(p);
  }
}

/**
 * Plugins OpenDock itself publishes, with the name they are listed under
 * ("Opendock" from the package name says nothing about what it is). A
 * reviewer's title override still wins.
 */
export const HOUSE_PLUGINS = new Map([['opencode-opendock', { title: 'OpenDock Plugin Market' }]]);

/** Never mark a failed generation as loaded. A previous snapshot can serve
 * existing pages during a failed swap, but cannot prove a page is absent. */
export const snapshotCurrent = () => loadedGen === snapshotGeneration();
let retryAfter = 0;
let failedGen = -1;

function readSnapshot(generation: number): LoadedSnapshot {
  const snapshot: Snapshot = JSON.parse(fs.readFileSync(path.join(dataDir(), 'plugins.json'), 'utf8'));
  if (
    !Array.isArray(snapshot.plugins) || !snapshot.plugins.length || snapshot.total !== snapshot.plugins.length ||
    !Array.isArray(snapshot.categories) || !snapshot.categories.length
  ) throw new Error('Invalid or empty plugin snapshot');

  // The crawler writes raw counts before database curation. Compare only
  // within this file: a smaller but consistent new catalog is legitimate.
  const counts = new Map<string, number>();
  for (const p of snapshot.plugins) {
    if (!p?.name || !p.slug || !p.category) throw new Error('Invalid plugin in snapshot');
    counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
  }
  for (const c of snapshot.categories) {
    if (!c?.id || c.count !== (counts.get(c.id) ?? 0)) throw new Error('Invalid snapshot category count');
    counts.delete(c.id);
  }
  if (counts.size) throw new Error('Unknown snapshot category');
  creditRepublishes(snapshot.plugins);
  snapshot.plugins.sort((a, b) => b.score - a.score);
  return { snapshot, generation };
}

function load() {
  const generation = snapshotGeneration();
  // Proxy and renderer may have different bundles. Share the validated raw
  // snapshot while keeping each bundle's derived views and versions local.
  let cache = shared.__opendockSnapshot;
  if (!cache || (cache.generation !== generation && (failedGen !== generation || Date.now() >= retryAfter))) {
    try {
      cache = shared.__opendockSnapshot = readSnapshot(generation);
    } catch (error) {
      if (!cache) throw error;
      // Avoid rereading the broken file for every card in a single response.
      failedGen = generation;
      retryAfter = Date.now() + 1000;
      console.error('[opendock] keeping previous snapshot:', error);
    }
  }
  if (loadedGen !== cache.generation) {
    loadedGen = cache.generation;
    version++;
    view = null;
    haystacks = null;
  }
  return cache;
}

/**
 * Manual curation from the admin (database), applied on top of the snapshot.
 * A null field means "use the data". Set by lib/overrides.ts.
 */
export interface Override {
  category: string | null;
  featured: boolean | null;
  blocked: boolean | null;
  /** Reviewer's answer to "is this an OpenCode plugin"; null = let Jev decide. */
  isPlugin?: boolean | null;
  title?: string | null;
  descriptionZh?: string | null;
}

/** Jev's stored answer for a package (see lib/jev). */
export interface JevAnswerView {
  category: string | null;
  categoryP: number | null;
  pluginP: number | null;
  version: string | null;
}

let jevAnswers = new Map<string, JevAnswerView>();
let jevThresholds: JevThresholds = { ...JEV_DEFAULTS.thresholds };

let jevFailed = new Map<string, { error: string; version: string | null }>();
/** Packages Jev failed to answer twice in a row for one version, with the last error (lib/overrides.ts). */
export function setJevFailures(next: Map<string, { error: string; version: string | null }>) {
  jevFailed = next;
  view = null;
}

export function setJev(answers: Map<string, JevAnswerView>, thresholds: JevThresholds) {
  jevAnswers = answers;
  jevThresholds = thresholds;
  version++;
  view = null;
  haystacks = null;
}

export const getJevThresholds = () => jevThresholds;

/**
 * Plugins accepted from maintainer submissions that the daily crawl has not
 * listed yet (see lib/submissions). Shown alongside the snapshot until then.
 */
let extras: Plugin[] = [];
let extraReadmes = new Map<string, string>();

export function setExtras(records: Plugin[], readmes: Map<string, string>) {
  extras = records;
  extraReadmes = readmes;
  version++;
  view = null;
  haystacks = null;
}

let overrides = new Map<string, Override>();
let version = 0;
let view: {
  /** Every plugin with overrides applied, blocked ones included (admin). */
  all: Plugin[];
  /** What the public site shows. */
  plugins: Plugin[];
  bySlug: Map<string, Plugin>;
  allByName: Map<string, Plugin>;
  /** Snapshot values before overrides, for comparing against. */
  baseByName: Map<string, Plugin>;
  categories: Category[];
} | null = null;

export function setOverrides(next: Map<string, Override>) {
  overrides = next;
  version++;
  view = null;
  haystacks = null;
}

/** Changes whenever overrides change; caches built from plugin data key on it. */
export function dataVersion() {
  // Resolve a pending publication before dependent caches compare versions.
  load();
  return version;
}

function build() {
  const { snapshot } = load();
  if (view) return view;
  const listed = new Set(snapshot.plugins.map((p) => p.name));
  const base = [...snapshot.plugins, ...extras.filter((e) => !listed.has(e.name))];
  const all = base.map((p): Plugin => {
    const o = overrides.get(p.name);
    const answer = jevAnswers.get(p.name) ?? null;
    const failed = jevFailed.get(p.name);
    const current = (v: string | null | undefined) => !v || !p.version || v === p.version;
    // Failures count for the version listed now. An answer about an older
    // version still fills in, but not over the current version's failures.
    const jevError = failed && current(failed.version) && !(answer && current(answer.version)) ? failed.error : null;
    const j = jevError ? null : answer;
    if (!o && !j && !jevError) return p;
    // Precedence: reviewer override > Jev (when sure enough) > snapshot.
    const jevCat = j ? jevCategory(j, jevThresholds) : null;
    const pluginP = j?.pluginP ?? p.pluginP ?? null;
    const verdict = pluginVerdict(
      { pluginP, manifestSignal: Boolean(p.opencode) && !p.opencodeInferred && !p.opencodeFromCode, curated: o?.isPlugin },
      jevThresholds,
    );
    // Jev could not answer twice: unless the package says it is a plugin or a
    // reviewer decided, a person looks at it.
    const pluginCheck = jevError && verdict === 'unknown' ? 'review' : verdict;
    return {
      ...p,
      title: o?.title || p.title,
      descriptionZh: o?.descriptionZh ?? p.descriptionZh,
      category: o?.category ?? jevCat ?? p.category,
      categorySource: o?.category ? 'curated' : jevCat ? 'jev' : (p.categorySource ?? 'rules'),
      featured: o?.featured ?? p.featured,
      blocked: o?.blocked ?? false,
      pluginP,
      pluginCheck,
      excluded: pluginCheck === 'no',
      jev: j,
      jevError,
    };
  });
  // OpenDock's own plugins lead the default ranking, labelled as ours (`official`), so nobody mistakes the
  // position for a score. Other sorts and search relevance treat them like any plugin.
  const shown = all.filter((p) => !p.blocked && !p.excluded).map((p) => {
    const house = HOUSE_PLUGINS.get(p.name);
    return house ? { ...p, official: true, title: overrides.get(p.name)?.title || house.title } : p;
  });
  const plugins = [...shown.filter((p) => p.official), ...shown.filter((p) => !p.official)];
  const counts = new Map<string, number>();
  for (const p of plugins) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
  view = {
    all,
    plugins,
    bySlug: new Map(plugins.map((p) => [p.slug, p])),
    allByName: new Map(all.map((p) => [p.name, p])),
    baseByName: new Map(base.map((p) => [p.name, p])),
    categories: snapshot.categories.map((c) => ({ ...c, count: counts.get(c.id) ?? 0 })),
  };
  return view;
}

export function getMeta() {
  const { snapshot } = load();
  return { generatedAt: snapshot.generatedAt, total: build().plugins.length, totals: snapshot.totals };
}

export function getCategories(): Category[] {
  return build().categories;
}

export function getCategory(id: string): Category | undefined {
  return getCategories().find((c) => c.id === id);
}

/** A plugin the public site shows (blocked ones are hidden). */
export function getPlugin(slug: string): Plugin | undefined {
  return build().bySlug.get(slug);
}

/** Plugins ordered by score (the default ranking), blocked ones hidden. */
export function getPlugins(): Plugin[] {
  return build().plugins;
}

/** Admin view: every plugin, blocked included, with overrides applied. */
export function getAllPlugins(): Plugin[] {
  return build().all;
}

export function getAnyPlugin(name: string): Plugin | undefined {
  return build().allByName.get(name);
}

/** The snapshot's own values for a plugin, ignoring overrides. */
export function getBasePlugin(name: string): Plugin | undefined {
  return build().baseByName.get(name);
}

export function getOverride(name: string): Override | undefined {
  return overrides.get(name);
}

/** Every package in the snapshot (blocked ones too), with what Jev needs to see. */
export function getBasePluginsForJev() {
  return load().snapshot.plugins.map((p) => ({
    name: p.name,
    slug: p.slug,
    version: p.version,
    description: p.description,
    keywords: p.keywords,
    topics: p.topics,
    repoSlug: p.repoSlug,
    hasReadme: p.hasReadme,
  }));
}

export type ReviewType = 'plugin' | 'category' | 'excluded';

/**
 * Human review queues, most downloaded first. Blocked plugins are left out;
 * a reviewer's decision (isPlugin, or a category override) takes a plugin
 * out of its queue.
 *   plugin    Jev is unsure whether OpenCode loads it as a plugin
 *   category  Jev answered, but its top category is below the threshold
 *   excluded  hidden because Jev is sure it is not a plugin (no human decision yet)
 */
export function getReviewQueue(type: ReviewType): Plugin[] {
  const list = build().all.filter((p) => !p.blocked);
  const pick = {
    plugin: (p: Plugin) => p.pluginCheck === 'review',
    category: (p: Plugin) =>
      !p.excluded && Boolean(p.jev?.category) && (p.jev?.categoryP ?? 0) < jevThresholds.category && !overrides.get(p.name)?.category,
    excluded: (p: Plugin) => Boolean(p.excluded) && overrides.get(p.name)?.isPlugin == null,
  }[type];
  return list.filter(pick).sort((a, b) => b.downloadsMonth - a.downloadsMonth);
}

export function getReviewCounts(): Record<ReviewType, number> {
  return {
    plugin: getReviewQueue('plugin').length,
    category: getReviewQueue('category').length,
    excluded: getReviewQueue('excluded').length,
  };
}

export function getFeatured(): Plugin[] {
  return getPlugins().filter((p) => p.featured);
}

/**
 * Fastest-growing this week. Inherited monorepo stars and forks are left out:
 * a plugin living in a famous repo would otherwise "trend" on that repo's
 * growth, not its own.
 */
export function getTrending(limit = 8): Plugin[] {
  return getPlugins()
    .filter((p) => !p.starsInherited && !p.isFork && !p.deprecated && p.downloadsMonth >= 200)
    .toSorted((a, b) => b.starsDelta7d - a.starsDelta7d)
    .slice(0, limit);
}

/**
 * A README file of the snapshot, or null. The crawler records where it lives in
 * the repository on the first line (`<!-- opendock:source docs/README.zh-CN.md -->`)
 * unless it is the root README; `dir` is that folder.
 */
function readReadme(file: string): { markdown: string; dir: string } | null {
  let text: string;
  try {
    text = fs.readFileSync(path.join(dataDir(), 'readme', `${file}.md`), 'utf8');
  } catch {
    return null;
  }
  const source = text.match(/^<!-- opendock:source (.+?) -->\n/);
  return {
    markdown: source ? text.slice(source[0].length) : text,
    dir: source ? path.posix.dirname(source[1]).replace(/^\.$/, '') : '',
  };
}

/** The crawled README; a submission's README only until the crawl has one (it goes stale). */
export function getReadme(slug: string): string | null {
  return readReadme(slug)?.markdown ?? extraReadmes.get(slug) ?? null;
}

/**
 * Translated READMEs the crawler saves as `<slug>@<lang>.md`
 * (`scripts/lib/readme-langs.mjs` names the codes), tried in order for each
 * site language. Traditional Chinese falls back to the Simplified README and
 * Brazilian Portuguese to a generic Portuguese one before the main README.
 */
const README_FILES: Partial<Record<Locale, { lang: string; label: string }[]>> = {
  zh: [{ lang: 'zh-CN', label: '简体中文' }],
  'zh-TW': [
    { lang: 'zh-TW', label: '繁體中文' },
    { lang: 'zh-CN', label: '简体中文' },
  ],
  ja: [{ lang: 'ja', label: '日本語' }],
  ko: [{ lang: 'ko', label: '한국어' }],
  es: [{ lang: 'es', label: 'Español' }],
  fr: [{ lang: 'fr', label: 'Français' }],
  de: [{ lang: 'de', label: 'Deutsch' }],
  'pt-BR': [
    { lang: 'pt-BR', label: 'Português (Brasil)' },
    { lang: 'pt', label: 'Português' },
  ],
  ru: [{ lang: 'ru', label: 'Русский' }],
};

/**
 * The README in the reader's language when the repository ships one
 * (`README.zh-CN.md`, `README.ja.md` and friends, saved as
 * `<slug>@<lang>.md`), else the main one. `dir` is the folder the file sits
 * in on GitHub, which relative image and link paths are resolved against.
 * `language` names the translation in its own words when `translated` is true.
 */
export function getLocalizedReadme(slug: string, locale: Locale): { markdown: string; translated: boolean; dir: string; language: string } | null {
  for (const { lang, label } of README_FILES[locale] ?? []) {
    const found = readReadme(`${slug}@${lang}`);
    if (found) return { ...found, translated: true, language: label };
  }
  const main = readReadme(slug);
  if (main) return { ...main, translated: false, language: '' };
  const submitted = extraReadmes.get(slug);
  return submitted ? { markdown: submitted, translated: false, dir: '', language: '' } : null;
}

/** Published versions, newest first. */
export function getVersions(slug: string): { v: string; t: string }[] {
  try {
    const details = JSON.parse(fs.readFileSync(path.join(dataDir(), 'details', `${slug}.json`), 'utf8'));
    return details.versions ?? [];
  } catch {
    return [];
  }
}

export type SortKey = 'score' | 'stars' | 'downloads' | 'trending' | 'updated';

/**
 * Adds its own UI to OpenCode Desktop: the published package exports
 * `./gui-experimental` (detected by the crawler as the `gui` surface).
 * Desktop notifications or a README mention do not count (issue #7).
 */
export const isDesktop = (p: Pick<Plugin, 'surfaces'>) => Boolean(p.surfaces?.includes('gui'));

export type CompatFilter = 'v1' | 'v2' | 'desktop';

export interface Query {
  q?: string;
  category?: string;
  compat?: CompatFilter;
  sort?: SortKey;
}

const SORTERS: Record<SortKey, (a: Plugin, b: Plugin) => number> = {
  score: (a, b) => b.score - a.score,
  stars: (a, b) => b.starsCredited - a.starsCredited,
  downloads: (a, b) => b.downloadsMonth - a.downloadsMonth,
  trending: (a, b) => b.starsDelta7d - a.starsDelta7d,
  updated: (a, b) => (b.pushedAt ?? '').localeCompare(a.pushedAt ?? ''),
};


/** Everything a query can match besides the name, including the category's own labels. */
function haystackOf(p: Plugin): string {
  if (!haystacks) {
    const cats = new Map(getCategories().map((c) => [c.id, `${c.id} ${c.labelEn} ${c.label}`]));
    haystacks = new Map(
      getAllPlugins().map((x) => [
        x.name,
        [x.title, x.description, x.descriptionZh, ...x.keywords, cats.get(x.category)].join(' ').toLowerCase(),
      ]),
    );
  }
  return haystacks.get(p.name) ?? '';
}

/** Best score for one term group against `p`, or 0. */
function groupScore(p: Plugin, group: string[]): number {
  const name = p.name.toLowerCase();
  const haystack = haystackOf(p);
  let best = 0;
  for (const t of group) {
    if (name === t) return 12;
    if (name.startsWith(t) || name.includes(`-${t}`) || name.includes(`/${t}`)) best = Math.max(best, 6);
    else if (name.includes(t)) best = Math.max(best, 4);
    else if (haystack.includes(t)) best = Math.max(best, 1);
  }
  // The user's own spelling beats a synonym.
  return best && group[0] && (name.includes(group[0]) || haystack.includes(group[0])) ? best + 0.5 : best;
}

export interface SearchResult {
  items: Plugin[];
  /** False when no plugin matched every term and the list holds close matches. */
  exact: boolean;
}

export function searchPluginsDetailed({ q, category, compat, sort, includeBlocked }: Query & { includeBlocked?: boolean }): SearchResult {
  let list = includeBlocked ? getAllPlugins() : getPlugins();
  if (category) list = list.filter((p) => p.category === category);
  if (compat === 'desktop') list = list.filter(isDesktop);
  else if (compat) list = list.filter((p) => p.opencode === compat || p.opencode === 'both');
  const groups = parseQuery(q ?? '');
  if (!groups.length) return { items: sort && sort !== 'score' ? list.toSorted(SORTERS[sort]) : list, exact: true };

  const scored = list.map((p) => {
    const parts = groups.map((g) => groupScore(p, g));
    return { p, hits: parts.filter(Boolean).length, r: parts.reduce((a, b) => a + b, 0) };
  });
  // Every term must match; with nothing left, fall back to most terms matched.
  let ranked = scored.filter((x) => x.hits === groups.length);
  const exact = ranked.length > 0 || groups.length === 1;
  if (!ranked.length && groups.length > 1) {
    const need = Math.max(1, Math.ceil(groups.length / 2));
    ranked = scored.filter((x) => x.hits >= need);
  }
  // Relevance first, score as the tie-breaker, unless a sort was chosen.
  ranked.sort((a, b) => (sort ? SORTERS[sort](a.p, b.p) : b.hits - a.hits || b.r - a.r || b.p.score - a.p.score));
  return { items: ranked.map((x) => x.p), exact };
}

export function searchPlugins(query: Query): Plugin[] {
  return searchPluginsDetailed(query).items;
}

/** The fields the dock console needs; keeps the search payload small. */
export function toCard(p: Plugin) {
  return {
    slug: p.slug,
    name: p.name,
    description: p.description,
    category: p.category,
    stars: p.starsCredited,
    downloadsMonth: p.downloadsMonth,
    opencode: p.opencode,
    healthLevel: p.healthLevel,
    tuiOnly: p.surfaces?.length === 1 && p.surfaces[0] === 'tui',
  };
}

export type PluginCard = ReturnType<typeof toCard>;
