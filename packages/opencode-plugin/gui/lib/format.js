// Constants, locale, search and formatting. A Psychoscript folder imports nothing outside itself, so
// what it shares with src/opendock.ts (detectLocale without the environment, compact, searchCatalog)
// is copied here.
/** @typedef {import('../types').CatalogEntry} CatalogEntry */
/** @typedef {import('../types').Compat} Compat */
/** @typedef {import('../types').Sort} Sort */
/** @typedef {import('../types').Filter} Filter */

const PAGE_ID = "opendock";
const INSTALLED_PAGE_ID = "installed";
/** Plugins on one page of the list; the catalog has thousands. */
const PAGE = 50;
const RPC_TIMEOUT_S = 30;
/** A catalog older than this is asked for again when the page is looked at, and after a failure this much later. */
const STALE_MS = 30 * 60_000;
const STALE_RETRY_MS = 5 * 60_000;
/** npm installs can take a while. */
const WRITE_TIMEOUT_S = 180;
/** @type {Sort[]} */
const SORTS = ["score", "downloads", "stars", "updated", "name"];
/** @type {Compat[]} */
const COMPATS = ["all", "v2", "v1", "desktop"];
/** @type {Filter[]} */
const FILTERS = ["all", "installed", "updates"];

const LOCALES = ["en", "zh", "zh-TW", "ja", "ko", "es", "fr", "de", "pt-BR", "ru"];

/** OpenDock's language for a locale tag ("zh-Hant", "pt_BR", "de-DE"…). @param {unknown[]} candidates */
function detectLocale(candidates) {
  for (const raw of candidates) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    const tag = raw.split(".")[0].replace(/_/g, "-").toLowerCase();
    if (tag === "c" || tag === "posix") continue;
    const exact = LOCALES.find((l) => l.toLowerCase() === tag);
    if (exact) return exact;
    if (tag.startsWith("zh")) return /tw|hk|mo|hant|zht/.test(tag) ? "zh-TW" : "zh";
    if (tag.startsWith("pt")) return "pt-BR";
    const base = LOCALES.find((l) => l === tag.split("-")[0]);
    if (base) return base;
  }
  return "en";
}

/** "12.3k", "1.2M". @param {number | null | undefined} n */
function compact(n) {
  if (n === null || n === undefined) return "—";
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, "")}k`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

/** @param {string} s */
const fold = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Every word must match somewhere; name and title hits rank above the rest, then OpenDock's score.
 * @param {CatalogEntry[]} plugins @param {string} query @param {Record<string, string>} categoryNames
 */
function searchCatalog(plugins, query, categoryNames) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return plugins;
  /** @type {{ p: CatalogEntry; rank: number }[]} */
  const scored = [];
  for (const p of plugins) {
    const name = fold(p.name);
    const title = fold(p.title);
    const rest = fold([p.description ?? "", p.keywords.join(" "), p.owner ?? "", categoryNames[p.category] ?? p.category].join(" "));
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

/** Which OpenCode a plugin must work with; the same rule as the website's filter (lib/data.ts). @param {CatalogEntry} p @param {Compat} c */
const fitsCompat = (p, c) => (c === "all" ? true : c === "desktop" ? !!p.desktop : p.opencode === c || p.opencode === "both");

/** @type {Record<Exclude<Sort, "score">, (a: CatalogEntry, b: CatalogEntry) => number>} */
const ORDER = {
  downloads: (a, b) => (b.downloadsMonth ?? -1) - (a.downloadsMonth ?? -1),
  stars: (a, b) => b.stars - a.stars,
  updated: (a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""),
  name: (a, b) => a.name.replace(/^@/, "").localeCompare(b.name.replace(/^@/, "")),
};

/** A package with only a TUI part goes in the global cli.json (src/service.ts isTuiOnly). @param {{ surfaces?: string[] }} p */
const tuiOnly = (p) => p.surfaces?.length === 1 && p.surfaces[0] === "tui";

/** Owners that have an author page: the website's `authorSlug` rule. CI names such as "GitHub Actions" have none. @param {string | null | undefined} owner */
const hasAuthorPage = (owner) => !!owner && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(owner);

/** Twice the largest avatar drawn (an author's page). One size everywhere: each size is a picture of its own to download. */
const AVATAR_PX = 128;
/** GitHub avatars take a size; other hosts get the URL as is. @param {string} url */
const avatarUrl = (url) => (/^https:\/\/avatars\.githubusercontent\.com\//.test(url) ? `${url}${url.includes("?") ? "&" : "?"}s=${AVATAR_PX}` : url);

/** @param {unknown} error */
const messageOf = (error) => (error instanceof Error ? error.message : String(error));

/** An OpenDock site older than this plugin answers new endpoints with its plain 404 page. @param {string} message */
const fromOlderSite = (message) => /OpenDock answered 404/.test(message);

/** The last path segment of a folder. @param {string} dir */
const baseName = (dir) => dir.split(/[\\/]/).filter(Boolean).pop() ?? dir;

/** @param {string | null | undefined} url */
const external = (url) => !!url && /^(https?:|mailto:)/i.test(url);

module.exports = {
  PAGE_ID, INSTALLED_PAGE_ID, PAGE, RPC_TIMEOUT_S, STALE_MS, STALE_RETRY_MS, WRITE_TIMEOUT_S, SORTS, COMPATS, FILTERS,
  detectLocale, compact, searchCatalog, fitsCompat, ORDER, tuiOnly, hasAuthorPage, avatarUrl, messageOf, fromOlderSite, baseName, external,
};
