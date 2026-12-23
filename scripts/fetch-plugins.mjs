#!/usr/bin/env node
/**
 * Build-time data pipeline for OpenDock.
 *
 *   npm registry (keywords:opencode-plugin)  →  candidate packages
 *   npm packument                            →  license / deprecated / repo
 *   GitHub GraphQL (batched)                 →  stars / activity / README
 *   npm tarball (no README on GitHub)        →  README fallback
 *   Jev via OpenCode Go (OPENCODE_API_KEY)   →  category + "is it an OpenCode plugin"
 *   npm downloads API                        →  adoption
 *   data/history.json                        →  star deltas for "trending"
 *   data/curated.json                        →  human overrides + blocklist
 *   data/translations.json + Bing web translator → descriptionZh (best effort)
 *   GitHub GraphQL (README.zh-CN.md etc.)    →  translated READMEs, readme/<slug>@<lang>.md
 *   npm versions + GitHub releases/issues    →  details/<slug>.json (changelog, community)
 *                                            ↓
 *                                     src/data/plugins.json
 *
 * Usage: pnpm data          (full run)
 *        pnpm data --no-jev  (regex categories only, even with OPENCODE_API_KEY set)
 *        pnpm data --limit 80   (fast dev subset)
 *        pnpm data --translate-max 200   (cap new translations this run; default 500)
 *
 * New translations are only fetched on GitHub Actions (the daily refresh job);
 * anywhere else the pipeline just applies data/translations.json. `--translate`
 * forces Bing on, `--no-translate` forces it off.
 */

import { writeFile, readFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

import { getJSON, graphqlBatch, mapLimit, notFoundAliases } from './lib/http.mjs';
import { JSONCache } from './lib/cache.mjs';
import { fetchDownloads } from './lib/downloads.mjs';
import { classify, ALL_CATEGORIES } from './lib/categories.mjs';
import { computeScore, healthSignals, credibleStars } from './lib/score.mjs';
import { BingTranslator } from './lib/translate.mjs';
import { TRANSLATABLE_FILE, TranslationCache, translatableByLocale, translateDescriptions, formatStats } from './lib/descriptions.mjs';
import { DESCRIPTION_LOCALES } from './lib/description-locales.mjs';
import { findReadmeVariants, guessLang, packageDir } from './lib/readme-langs.mjs';
import { CODE_CHECK_REVISION, detectCompat, detectCompatFromTarball, detectSurfaces, isCodeFile, recentVersions } from './lib/compat.mjs';
import { fetchNpmTarball, readmeFromFiles, tarballFiles } from './lib/npm-readme.mjs';
import { CACHE_DIR, SNAPSHOT_DIR, STATE_DIR } from './lib/paths.mjs';
import { JEV_MODEL, jevApiKey, jevCategory, pluginVerdict, runJev } from './lib/jev.mjs';
import { findRepublishes } from '@opendock/core/republish';

// Where things go (scripts/lib/paths.mjs): the repo by default (GitHub
// Actions, local runs), or OPENDOCK_HOME / OPENDOCK_*_DIR on a server.
//   SNAPSHOT_DIR  the published snapshot (plugins.json, readme/, details/)
//   DATA_DIR      inputs and history kept between runs (curated.json, history.json, translations.json)
const DATA_DIR = STATE_DIR;
const OUT_FILE = path.join(SNAPSHOT_DIR, 'plugins.json');
// READMEs are large and only needed on detail pages, so they live as
// individual files instead of bloating the dataset every page imports.
const README_DIR = path.join(SNAPSHOT_DIR, 'readme');
// Changelog and community data, also per plugin and only read by detail pages.
const DETAILS_DIR = path.join(SNAPSHOT_DIR, 'details');
// <locale>.json: package name → description in that language (apps/web/lib/plugin-description.ts).
const DESCRIPTIONS_DIR = path.join(SNAPSHOT_DIR, 'descriptions');
const HISTORY_FILE = path.join(DATA_DIR, 'history.json');
const CURATED_FILE = path.join(DATA_DIR, 'curated.json');
// Packages Jev judged not to be OpenCode plugins, kept in git for review.
// To bring one back, set `"isPlugin": true` on it in curated.json.
const JEV_DROPPED_FILE = path.join(DATA_DIR, 'jev-dropped.json');
const TRANSLATIONS_FILE = path.join(DATA_DIR, 'translations.json');

// `--fresh` bypasses the caches entirely.
const NO_CACHE = process.argv.includes('--fresh');

const SEARCH_KEYWORDS = ['opencode-plugin', 'opencode-plugins'];
const HISTORY_WINDOW_DAYS = 60;
// Shorter than this is a title and a badge, not documentation.
const README_MIN = 200;

const NO_TRANSLATE =
  process.argv.includes('--no-translate') ||
  process.env.OPENDOCK_TRANSLATE === '0' ||
  (process.env.GITHUB_ACTIONS !== 'true' && !process.argv.includes('--translate'));
// New translations per pipeline run. The backlog drains over several daily runs
// instead of one run hammering an unofficial endpoint for half an hour.
const translateMax = (() => {
  const i = process.argv.indexOf('--translate-max');
  return i > -1 ? Number(process.argv[i + 1]) : 500;
})();

const argLimit = (() => {
  const i = process.argv.indexOf('--limit');
  return i > -1 ? Number(process.argv[i + 1]) : Infinity;
})();

const log = (...a) => console.log('›', ...a);

// ---------------------------------------------------------------- npm search

async function searchNpm(keyword) {
  const out = [];
  const size = 250;
  for (let from = 0; from < 5000; from += size) {
    const url = `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(`keywords:${keyword}`)}&size=${size}&from=${from}`;
    const page = await getJSON(url);
    if (!page?.objects?.length) break;
    out.push(...page.objects);
    if (out.length >= page.total) break;
  }
  return out;
}

// ------------------------------------------------------------- npm packument

/** Pulls the fields the search endpoint omits: license, deprecation, repo. */
async function fetchPackument(name) {
  const doc = await getJSON(`https://registry.npmjs.org/${name.replace('/', '%2f')}`);
  if (!doc) return null;

  const latestTag = doc['dist-tags']?.latest;
  const latest = latestTag ? doc.versions?.[latestTag] : null;
  const repoField = latest?.repository ?? doc.repository;

  return {
    version: latestTag ?? null,
    license: typeof latest?.license === 'string' ? latest.license : (latest?.license?.type ?? null),
    deprecated: Boolean(latest?.deprecated),
    repository: typeof repoField === 'string' ? repoField : (repoField?.url ?? null),
    repoDirectory: typeof repoField === 'object' ? (repoField?.directory ?? null) : null,
    homepage: latest?.homepage ?? doc.homepage ?? null,
    createdAt: doc.time?.created ?? null,
    modifiedAt: doc.time?.modified ?? null,
    keywords: latest?.keywords ?? doc.keywords ?? [],
    description: latest?.description ?? doc.description ?? null,
    compat: detectCompat(latest, latestTag ? (doc.time?.[latestTag] ?? null) : null),
    surfaces: detectSurfaces(latest),
    versions: recentVersions(doc.time),
    tarball: latest?.dist?.tarball ?? null,
  };
}

/** git+https://github.com/o/r.git, git@github.com:o/r, https://github.com/o/r/tree/main/x → {owner, repo} */
function parseGitHub(url) {
  if (!url) return null;
  const m = String(url)
    .replace(/^git\+/, '')
    .replace(/\.git$/, '')
    .match(/github\.com[/:]([^/]+)\/([^/#?]+)/i);
  if (!m) return null;
  return { owner: m[1], repo: m[2] };
}

// ---------------------------------------------------------- GitHub GraphQL

const REPO_FRAGMENT = `
  nameWithOwner
  url
  description
  homepageUrl
  stargazerCount
  forkCount
  isArchived
  isFork
  isPrivate
  pushedAt
  createdAt
  licenseInfo { spdxId }
  repositoryTopics(first: 12) { nodes { topic { name } } }
  owner { login avatarUrl }
  defaultBranchRef { name }
  issues(states: OPEN) { totalCount }
  readme: object(expression: "HEAD:README.md") { ... on Blob { text } }
  readmeLower: object(expression: "HEAD:readme.md") { ... on Blob { text } }
  releases(first: 6, orderBy: { field: CREATED_AT, direction: DESC }) {
    nodes { tagName name publishedAt url isPrerelease description }
  }
  topIssues: issues(first: 6, orderBy: { field: COMMENTS, direction: DESC }) {
    nodes { number title url state createdAt comments { totalCount } }
  }
`;

async function fetchRepos(slugs, cache) {
  // Each entry pulls two README blobs, so keep batches small enough that a
  // single query stays well under GitHub's node/timeout limits.
  const BATCH = 25;
  const result = new Map();

  const pending = [];
  for (const slug of slugs) {
    const hit = cache.get(slug.toLowerCase());
    if (hit !== undefined) {
      // Private repos never reach the public snapshot, even from an old cache entry.
      if (hit && !hit.isPrivate) result.set(slug.toLowerCase(), hit);
    } else {
      pending.push(slug);
    }
  }
  if (pending.length !== slugs.length) {
    log(`  ${slugs.length - pending.length} repos from cache, ${pending.length} to fetch`);
  }
  slugs = pending;

  for (let i = 0; i < slugs.length; i += BATCH) {
    const batch = slugs.slice(i, i + BATCH);
    const fields = batch.map((s, n) => {
      const [owner, repo] = s.split('/');
      return `  r${n}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(repo)}) { ${REPO_FRAGMENT} }`;
    });

    const { data, errors } = await graphqlBatch(fields);
    const missing = notFoundAliases(errors);
    batch.forEach((slug, n) => {
      const found = data[`r${n}`] ?? null;
      // A token that can read a private repo must not leak it into the public snapshot.
      const r = found?.isPrivate ? null : found;
      // Cache a deleted (or private) repo so it isn't re-queried every run;
      // any other failure is left uncached and asked again next time.
      if (found || missing.has(`r${n}`)) cache.set(slug.toLowerCase(), r);
      if (r) result.set(slug.toLowerCase(), r);
    });
    process.stdout.write(`\r  repos ${Math.min(i + BATCH, slugs.length)}/${slugs.length}`);
    // Checkpoint so an interrupted crawl doesn't throw away its progress.
    if (i % (BATCH * 8) === 0) await cache.save();
  }
  if (slugs.length) process.stdout.write('\n');
  await cache.save();
  return result;
}

/**
 * The README in a package's own folder (`repository.directory`), for packages
 * published from a monorepo: the one at the root is about the whole
 * repository. Returns Map<package name, { path, text }>.
 */
async function fetchPackageReadmes(records, repoOf, cache) {
  const BATCH = 25;
  const wanted = records.flatMap((r) => {
    const dir = packageDir(r.directory);
    const slug = dir && repoOf(r)?.nameWithOwner;
    return slug ? [{ name: r.name, dir, slug, key: `${slug.toLowerCase()}:${dir}` }] : [];
  });
  const pending = [...new Map(wanted.filter((w) => cache.get(w.key) === undefined).map((w) => [w.key, w])).values()];

  for (let i = 0; i < pending.length; i += BATCH) {
    const batch = pending.slice(i, i + BATCH);
    const blob = (alias, file) => `${alias}: object(expression: ${JSON.stringify(`HEAD:${file}`)}) { ... on Blob { text } }`;
    const { data } = await graphqlBatch(batch.map(({ slug, dir }, n) => {
      const [owner, repo] = slug.split('/');
      return `  r${n}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(repo)}) { ${blob('upper', `${dir}/README.md`)} ${blob('lower', `${dir}/readme.md`)} }`;
    }));
    batch.forEach(({ key, dir }, n) => {
      const repo = data[`r${n}`];
      if (!repo) return; // the repo failed this time; ask again next run
      const file = repo.upper?.text ? 'README.md' : 'readme.md';
      const text = repo.upper?.text ?? repo.lower?.text ?? null;
      cache.set(key, text && { path: `${dir}/${file}`, text });
    });
    process.stdout.write(`\r  package readmes ${Math.min(i + BATCH, pending.length)}/${pending.length}`);
  }
  if (pending.length) process.stdout.write('\n');
  await cache.save();

  return new Map(wanted.flatMap(({ name, key }) => {
    const found = cache.get(key);
    return found && found.text.length > README_MIN ? [[name, found]] : [];
  }));
}

/**
 * Translated READMEs that a plugin's README links to ("English · 简体中文").
 * A second, smaller GraphQL pass: the paths are only known once the main
 * README is in hand. Returns Map<slug, [{ lang, text }]>.
 */
async function fetchReadmeVariants(plugins, cache) {
  const BATCH = 15;
  const wanted = [];
  for (const p of plugins) {
    if (!p.hasReadme || !p.repoSlug) continue;
    const own = guessLang(p.readme);
    const baseDir = p.readmePath ? path.posix.dirname(p.readmePath) : '';
    const variants = findReadmeVariants(p.readme, p.repoSlug, 10, baseDir).filter((v) => v.lang !== own);
    if (variants.length) wanted.push({ p, variants });
  }

  const key = (p, v) => `${p.repoSlug.toLowerCase()}:${v.path}`;
  const pending = wanted.filter(({ p, variants }) => variants.some((v) => cache.get(key(p, v)) === undefined));

  for (let i = 0; i < pending.length; i += BATCH) {
    const batch = pending.slice(i, i + BATCH);
    const fields = batch.map(({ p, variants }, n) => {
      const [owner, repo] = p.repoSlug.split('/');
      const blobs = variants
        .map((v, j) => `v${j}: object(expression: ${JSON.stringify(`HEAD:${v.path}`)}) { ... on Blob { text } }`)
        .join(' ');
      return `  r${n}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(repo)}) { ${blobs} }`;
    });

    const { data } = await graphqlBatch(fields);
    batch.forEach(({ p, variants }, n) => {
      if (!data[`r${n}`]) return; // the repo failed this time; ask again next run
      variants.forEach((v, j) => cache.set(key(p, v), data?.[`r${n}`]?.[`v${j}`]?.text ?? null));
    });
    process.stdout.write(`\r  readme variants ${Math.min(i + BATCH, pending.length)}/${pending.length} repos`);
  }
  if (pending.length) process.stdout.write('\n');
  await cache.save();

  const result = new Map();
  for (const { p, variants } of wanted) {
    const texts = variants
      .map((v) => ({ lang: v.lang, path: v.path, text: cache.get(key(p, v)) }))
      .filter((v) => v.text && v.text.length > 200);
    if (texts.length) result.set(p.slug, texts);
  }
  return result;
}

/**
 * Changelog and community data for one package. In a shared repo only
 * releases tagged with the package's own name are kept; issues stay but are
 * flagged, since they cover the whole repo.
 */
function buildDetails(r, repo, sharedRepo) {
  const bare = r.name.replace(/^@[^/]+\//, '').toLowerCase();
  const releases = (repo?.releases?.nodes ?? [])
    .filter((n) => n && (!sharedRepo || n.tagName.toLowerCase().includes(bare)))
    .slice(0, 5)
    .map((n) => ({
      tag: n.tagName,
      name: n.name && n.name !== n.tagName ? n.name.slice(0, 120) : null,
      date: n.publishedAt,
      url: n.url,
      prerelease: n.isPrerelease,
      // Notes are rendered as markdown on the page; cap the pathological ones.
      body: (n.description ?? '').slice(0, 4000) || null,
    }));
  const issues = (repo?.topIssues?.nodes ?? [])
    .filter((n) => n && n.comments.totalCount > 0)
    .map((n) => ({
      number: n.number,
      title: n.title.slice(0, 200),
      url: n.url,
      state: n.state === 'OPEN' ? 'open' : 'closed',
      comments: n.comments.totalCount,
      date: n.createdAt,
    }));
  return { versions: r.versions, releases, issues, sharedRepo };
}

// ------------------------------------------------------------------ history

async function loadJSON(file, fallback) {
  if (!existsSync(file)) return fallback;
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function trimHistory(history, today) {
  const cutoff = new Date(Date.parse(today) - HISTORY_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
  for (const [name, points] of Object.entries(history)) {
    for (const day of Object.keys(points)) if (day < cutoff) delete points[day];
    if (!Object.keys(points).length) delete history[name];
  }
  return history;
}

/** Stars gained vs. the oldest snapshot inside the last `days` days. */
function starsDelta(points, stars, days, today) {
  if (!points) return 0;
  const since = new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10);
  const older = Object.keys(points).filter((d) => d >= since).sort();
  if (!older.length) return 0;
  return Math.max(0, stars - points[older[0]]);
}

// -------------------------------------------------------------- submissions

/**
 * Names of packages listed through the site's submission form
 * (GET /api/submissions/accepted). Best effort: the site may be down or
 * still the static build, and the crawl must not depend on it.
 * The web app's own refresh hands the list over in OPENDOCK_SUBMITTED_FILE
 * instead; OPENDOCK_SUBMISSIONS_URL='' turns this off.
 */
const validName = (n) => typeof n === 'string' && /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/.test(n);

async function fetchSubmitted() {
  if (process.env.OPENDOCK_SUBMITTED_FILE) {
    const names = await loadJSON(process.env.OPENDOCK_SUBMITTED_FILE, []);
    return Array.isArray(names) ? names.filter(validName) : [];
  }
  const url = process.env.OPENDOCK_SUBMISSIONS_URL ?? 'https://www.opendock.net/api/submissions/accepted';
  if (!url) return [];
  try {
    const data = await getJSON(url, { retries: 0, timeoutMs: 15_000 });
    const names = Array.isArray(data?.packages) ? data.packages : [];
    return names.filter(validName);
  } catch (err) {
    log(`  submitted packages skipped: ${err?.message ?? err}`);
    return [];
  }
}

// --------------------------------------------------------------------- misc

function slugify(name) {
  return name.replace(/^@/, '').replace(/\//g, '--').toLowerCase();
}

/** Trims npm/GitHub boilerplate so cards get a usable one-liner. */
function cleanDescription(text) {
  if (!text) return null;
  return text
    .replace(/^\s*[\p{Emoji_Presentation}\p{Extended_Pictographic}]\s*/u, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260) || null;
}

function displayName(name) {
  return name
    .replace(/^@[^/]+\//, '')
    .replace(/^opencode[-_]?/, '')
    .replace(/[-_]/g, ' ')
    .replace(/\bplugin\b/gi, '')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase()) || name;
}

// --------------------------------------------------------------------- main

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  const now = Date.now();

  const curated = await loadJSON(CURATED_FILE, { featured: [], blocklist: [], overrides: {} });
  const blocklist = new Set(curated.blocklist ?? []);
  const featured = new Set(curated.featured ?? []);

  log('searching npm…');
  const seen = new Map();
  for (const kw of SEARCH_KEYWORDS) {
    const objects = await searchNpm(kw);
    log(`  keywords:${kw} → ${objects.length}`);
    for (const o of objects) if (!seen.has(o.package.name)) seen.set(o.package.name, o);
  }
  for (const name of curated.include ?? []) {
    if (!seen.has(name)) seen.set(name, { package: { name }, score: {} });
  }
  // Packages maintainers submitted on the site and Jev or a reviewer accepted.
  const submitted = await fetchSubmitted();
  for (const name of submitted) {
    if (!seen.has(name) && !blocklist.has(name)) seen.set(name, { package: { name }, score: {} });
  }
  if (submitted.length) log(`  submitted on the site → ${submitted.length}`);

  let candidates = [...seen.values()].filter((o) => !blocklist.has(o.package.name));
  if (Number.isFinite(argLimit)) candidates = candidates.slice(0, argLimit);
  log(`${candidates.length} unique candidates`);

  const noop = { get: () => undefined, set: () => {}, save: async () => {}, size: 0 };
  const cache = async (name, ttl) =>
    NO_CACHE ? noop : await new JSONCache(path.join(CACHE_DIR, name), ttl).load();

  // Downloads move slowly and packuments rarely change within a day; repo
  // metadata gets a shorter TTL because stars are the point of the site.
  // Versioned names: entries cached before a field was added would hide it for a day.
  const pkgCache = await cache('packuments-v5.json', 20);
  const repoCache = await cache('repos-v2.json', 20);
  const dlCache = await cache('downloads.json', 20);

  log('fetching npm packuments…');
  let done = 0;
  let pkgHits = 0;
  const packuments = await mapLimit(candidates, 25, async (o) => {
    const hit = pkgCache.get(o.package.name);
    if (hit !== undefined) {
      pkgHits++;
      return hit;
    }
    const doc = await fetchPackument(o.package.name).catch(() => null);
    pkgCache.set(o.package.name, doc);
    if (++done % 200 === 0) {
      process.stdout.write(`\r  ${done}/${candidates.length}`);
      await pkgCache.save();
    }
    return doc;
  });
  await pkgCache.save();
  process.stdout.write(`\r  ${done} fetched, ${pkgHits} cached\n`);

  // Merge search + packument into a normalised record.
  const records = candidates.map((o, i) => {
    const p = o.package;
    const doc = packuments[i] ?? {};
    const repoUrl = doc.repository ?? p.links?.repository ?? null;
    return {
      name: p.name,
      version: doc.version ?? p.version ?? null,
      description: cleanDescription(doc.description ?? p.description),
      keywords: [...new Set([...(doc.keywords ?? []), ...(p.keywords ?? [])])],
      license: doc.license ?? null,
      deprecated: doc.deprecated ?? false,
      publisher: p.publisher?.username ?? null,
      npmUrl: `https://www.npmjs.com/package/${p.name}`,
      homepage: doc.homepage ?? p.links?.homepage ?? null,
      createdAt: doc.createdAt ?? p.date ?? null,
      modifiedAt: doc.modifiedAt ?? p.date ?? null,
      compat: doc.compat ?? { target: null, inferred: false },
      surfaces: doc.surfaces ?? [],
      versions: doc.versions ?? [],
      tarball: doc.tarball ?? null,
      gh: parseGitHub(repoUrl),
      directory: doc.repoDirectory ?? null,
    };
  });

  const slugs = [...new Set(records.map((r) => r.gh && `${r.gh.owner}/${r.gh.repo}`).filter(Boolean))];
  log(`fetching ${slugs.length} GitHub repos…`);
  const repos = await fetchRepos(slugs, repoCache);
  const repoOf = (r) => (r.gh ? repos.get(`${r.gh.owner}/${r.gh.repo}`.toLowerCase()) : null);

  // Best effort: without it a package falls back to the README at the root.
  let packageReadmes = new Map();
  try {
    log('fetching READMEs from package folders…');
    packageReadmes = await fetchPackageReadmes(records, repoOf, await cache('package-readmes.json', 20));
    log(`  ${packageReadmes.size} found`);
  } catch (err) {
    log(`  package readmes skipped: ${err?.message ?? err}`);
  }
  const githubReadme = (r) => {
    const own = packageReadmes.get(r.name);
    if (own) return own.text;
    const repo = repoOf(r);
    return repo?.readme?.text ?? repo?.readmeLower?.text ?? null;
  };

  // One tarball download serves two needs:
  // - a README for packages without a usable one on GitHub (no repo field,
  //   private repo, a monorepo folder the manifest does not name);
  // - the plugin API (V1/V2) read from the published code, for packages whose
  //   manifest names none. The code is only read as text, never run.
  // A published version never changes, so both are cached by name@version
  // for a month; the code cache is renamed with each revision of the check.
  const npmReadmeCache = await cache('npm-readmes.json', 24 * 30);
  const codeCache = await cache(`npm-code-api-r${CODE_CHECK_REVISION}.json`, 24 * 30);
  const wantsReadme = (r) => (githubReadme(r)?.length ?? 0) <= README_MIN;
  const wantsCode = (r) => !r.compat.target || r.compat.inferred;
  const needTarball = records.filter((r) => r.tarball && r.version && (wantsReadme(r) || wantsCode(r)));
  log(`reading ${needTarball.length} npm tarballs (${needTarball.filter(wantsReadme).length} for a README, ${needTarball.filter(wantsCode).length} for the plugin API)…`);
  let tarballsFetched = 0;
  let tarballsFailed = 0;
  const npmReadmes = new Map();
  const codeCompat = new Map();
  await mapLimit(needTarball, 8, async (r) => {
    const key = `${r.name}@${r.version}`;
    const readme = wantsReadme(r);
    const code = wantsCode(r);
    let text = readme ? npmReadmeCache.get(key) : null;
    let api = code ? codeCache.get(key) : null;
    if (text === undefined || api === undefined) {
      try {
        const buf = await fetchNpmTarball(r.tarball);
        const files = buf
          ? tarballFiles(buf, (name, size) => (!name.includes('/') && /^readme/i.test(name)) || (api === undefined && (name === 'package.json' || isCodeFile(name, size))))
          : new Map();
        if (text === undefined) {
          text = readmeFromFiles(files);
          npmReadmeCache.set(key, text);
        }
        if (api === undefined) {
          api = buf ? detectCompatFromTarball(files) : null;
          codeCache.set(key, api);
        }
        if (++tarballsFetched % 100 === 0) await Promise.all([npmReadmeCache.save(), codeCache.save()]);
      } catch {
        // Left uncached so the next run tries again.
        tarballsFailed++;
        text ??= null;
        api ??= null;
      }
    }
    if (text) npmReadmes.set(r.name, text);
    if (api) codeCompat.set(r.name, api);
  });
  await Promise.all([npmReadmeCache.save(), codeCache.save()]);
  const apiCount = (t) => [...codeCompat.values()].filter((v) => v === t).length;
  log(`  ${npmReadmes.size} READMEs found; plugin API from code: ${apiCount('v1')} v1, ${apiCount('v2')} v2, ${apiCount('both')} both (${tarballsFetched} downloaded, ${tarballsFailed} failed)`);

  log('fetching npm downloads…');
  const names = records.map((r) => r.name);
  // The committed snapshot survives expired/missing Actions caches. Never turn a
  // temporary downloads outage into zero adoption scores for existing packages.
  const previous = await loadJSON(OUT_FILE, { plugins: [] });
  // A count the previous run could not fetch was stored as 0 with an
  // `…Unknown` flag; it is not a last-known value to carry forward.
  const fallback = (field) =>
    new Map(previous.plugins.filter((p) => !p[`${field}Unknown`]).map((p) => [p.name, p[field]]));
  const monthly = await fetchDownloads(names, 'last-month', dlCache, { fallback: fallback('downloadsMonth'), log });
  const weekly = await fetchDownloads(names, 'last-week', dlCache, { fallback: fallback('downloadsWeek'), log });

  const history = trimHistory(await loadJSON(HISTORY_FILE, {}), today);

  // Repos that several packages publish from: their releases and issues are
  // only partly about any one package.
  const repoShare = new Map();
  for (const r of records) if (r.gh) repoShare.set(`${r.gh.owner}/${r.gh.repo}`.toLowerCase(), (repoShare.get(`${r.gh.owner}/${r.gh.repo}`.toLowerCase()) ?? 0) + 1);

  // ------------------------------------------------------------- assemble
  const plugins = records.map((r) => {
    const override = curated.overrides?.[r.name] ?? {};
    const surfaces = override.surfaces ?? r.surfaces;
    // Only OpenCode Desktop (V2) loads a GUI part, so a GUI surface set in
    // curated.json implies V2 just like a detected one does.
    // The published code beats a guess from the release date.
    const fromCode = (!r.compat.target || r.compat.inferred) && codeCompat.has(r.name);
    let target = fromCode ? codeCompat.get(r.name) : r.compat.target;
    if (surfaces.includes('gui') && target !== 'v2' && target !== 'both') target = target === 'v1' ? 'both' : 'v2';
    const inferred = !fromCode && target === r.compat.target && r.compat.inferred;
    const repo = repoOf(r);
    const topics = repo?.repositoryTopics?.nodes?.map((n) => n.topic.name) ?? [];
    const fromGitHub = githubReadme(r);
    const fromNpm = npmReadmes.get(r.name) ?? null;
    const readme = fromNpm && fromNpm.length > (fromGitHub?.length ?? 0) ? fromNpm : fromGitHub;
    // Where it sits in the repo when that is not the root.
    const readmePath = readme === fromGitHub ? (packageReadmes.get(r.name)?.path ?? null) : null;
    const stars = repo?.stargazerCount ?? 0;

    if (stars > 0) {
      (history[r.name] ??= {})[today] = stars;
    }

    const base = {
      slug: slugify(r.name),
      name: r.name,
      title: override.title ?? displayName(r.name),
      version: r.version,
      description: override.description ?? cleanDescription(r.description ?? repo?.description),
      // Filled from data/translations.json after ranking; null = show the original.
      descriptionZh: null,
      keywords: r.keywords.slice(0, 12),
      topics,
      license: r.license ?? repo?.licenseInfo?.spdxId ?? null,
      deprecated: r.deprecated,
      npmUrl: r.npmUrl,
      homepage: r.homepage ?? repo?.homepageUrl ?? null,
      repoUrl: repo?.url ?? null,
      repoSlug: repo?.nameWithOwner ?? null,
      owner: repo?.owner?.login ?? r.publisher,
      ownerAvatar: repo?.owner?.avatarUrl ?? null,
      stars,
      forks: repo?.forkCount ?? 0,
      openIssues: repo?.issues?.totalCount ?? 0,
      archived: Boolean(repo?.isArchived),
      isFork: Boolean(repo?.isFork),
      pushedAt: repo?.pushedAt ?? r.modifiedAt ?? null,
      createdAt: repo?.createdAt ?? r.createdAt ?? null,
      // 0 keeps sorting and scoring simple; the flag says the 0 is "could not fetch", not a real count.
      downloadsMonth: monthly.get(r.name) ?? 0,
      downloadsWeek: weekly.get(r.name) ?? 0,
      ...(monthly.has(r.name) ? {} : { downloadsMonthUnknown: true }),
      ...(weekly.has(r.name) ? {} : { downloadsWeekUnknown: true }),
      readme,
      // Transient, like readme: written into the README file and removed from the snapshot.
      readmePath,
      hasReadme: Boolean(readme && readme.length > README_MIN),
      featured: featured.has(r.name),
      opencode: target,
      opencodeInferred: inferred,
      // Read from the published code because the manifest names no plugin API.
      opencodeFromCode: fromCode,
      // Which hosts load it: server, terminal UI (tui), OpenCode Desktop (gui).
      surfaces,
      // Transient, written to details/<slug>.json and removed from the snapshot.
      details: buildDetails(r, repo, (repoShare.get(r.gh ? `${r.gh.owner}/${r.gh.repo}`.toLowerCase() : '') ?? 0) > 1),
    };

    base.starsDelta30d = starsDelta(history[r.name], stars, 30, today);
    base.starsDelta7d = starsDelta(history[r.name], stars, 7, today);
    base.category = override.category ?? classify({ ...base, description: base.description });
    // 'curated' | 'rules' | 'jev'; Jev may replace a rules category below.
    base.categorySource = override.category ? 'curated' : 'rules';
    base.score = computeScore({ ...base, now });

    // Surfaced so the UI can show the real repo figure while making clear the
    // ranking didn't take it at face value.
    base.starsCredited = credibleStars(stars, base.downloadsMonth);
    base.starsInherited = base.starsCredited < stars;
    base.health = healthSignals(base, now);
    base.healthLevel = base.health.some((h) => h.level === 'danger')
      ? 'danger'
      : base.health.some((h) => h.level === 'warn')
        ? 'warn'
        : 'ok';

    return base;
  });

  // Forks republished under another npm scope with the original's repository
  // link: credit them to whoever published them, not to the original's author
  // and stars (packages/core/src/republish.mjs).
  const republishes = findRepublishes(plugins.map((p, i) => ({ name: p.name, repoSlug: p.repoSlug, publisher: records[i].publisher })));
  for (const p of plugins) {
    const info = republishes.get(p.name);
    if (!info) continue;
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
    p.score = computeScore({ ...p, now });
  }
  if (republishes.size) log(`  ${republishes.size} republished forks credited to their publishers`);

  // Jev: a category where the rules guessed, and whether OpenCode loads the
  // package at all. Off without OPENCODE_API_KEY; answers are cached per
  // name@version, so a daily run only asks about new releases.
  let jevAnswers = new Map();
  const jevOn = Boolean(jevApiKey()) && !process.argv.includes('--no-jev');
  if (jevOn) {
    log(`asking ${JEV_MODEL} about ${plugins.length} packages…`);
    const run = await runJev(plugins, await cache('jev.json', 24 * 90), {
      onProgress: (n, total) => n % 200 === 0 && process.stdout.write(`\r  ${n}/${total}`),
    });
    process.stdout.write('\n');
    log(`  ${run.asked} asked, ${run.cached} cached, ${run.failed} failed${run.firstError ? ` (first error: ${run.firstError})` : ''}`);
    jevAnswers = run.answers;
  }
  let jevCategories = 0;
  for (const p of plugins) {
    const override = curated.overrides?.[p.name] ?? {};
    const answer = jevAnswers.get(p.name);
    const category = p.categorySource === 'curated' ? null : jevCategory(answer);
    if (category) {
      if (category !== p.category) jevCategories++;
      p.category = category;
      p.categorySource = 'jev';
    }
    p.pluginP = answer?.pluginP ?? null;
    // 'yes' | 'review' | 'no' | 'unknown'
    p.pluginCheck = pluginVerdict({
      pluginP: p.pluginP,
      manifestSignal: Boolean(p.opencode) && !p.opencodeInferred && !p.opencodeFromCode,
      curated: override.isPlugin,
    });
  }
  if (jevOn) {
    const count = (v) => plugins.filter((p) => p.pluginCheck === v).length;
    log(`  ${jevCategories} categories changed; plugin check: ${count('yes')} yes, ${count('review')} review, ${count('no')} dropped, ${count('unknown')} unknown`);
  }

  // Quality gate: something must vouch for the package existing on purpose,
  // and Jev must not be sure it isn't an OpenCode plugin.
  const kept = plugins.filter(
    (p) =>
      p.pluginCheck !== 'no' &&
      (p.description || p.readme || p.stars > 0 || p.downloadsMonth > 50 || p.featured),
  );
  if (jevOn) {
    const dropped = plugins
      .filter((p) => p.pluginCheck === 'no')
      .sort((a, b) => b.downloadsMonth - a.downloadsMonth)
      .map((p) => ({ name: p.name, pluginP: p.pluginP, downloadsMonth: p.downloadsMonth, description: p.description }));
    await writeFile(JEV_DROPPED_FILE, JSON.stringify({ model: JEV_MODEL, total: dropped.length, packages: dropped }, null, 2) + '\n');
  }
  kept.sort((a, b) => b.score - a.score || b.stars - a.stars);

  // Best effort: a blocked/broken translator must never fail the crawl.
  try {
    const cache = await new TranslationCache(TRANSLATIONS_FILE).load();
    const translator = NO_TRANSLATE ? null : new BingTranslator();
    log(`translating descriptions (${NO_TRANSLATE ? 'cache only' : `up to ${translateMax} new`})…`);
    const { result, stats } = await translateDescriptions(kept, {
      translator,
      cache,
      maxNew: translateMax,
      budgetMs: 10 * 60_000,
      label: 'zh',
      log,
    });
    for (const p of kept) p.descriptionZh = result.get(p.name) ?? null;
    await cache.save({ force: true });
    log(`  ${formatStats(stats)}`);

    // The other site languages, one file each. Same cache and the same
    // translator, so once Bing stops answering the rest is cache-only.
    await rm(DESCRIPTIONS_DIR, { recursive: true, force: true });
    await mkdir(DESCRIPTIONS_DIR, { recursive: true });
    const deadline = Date.now() + 20 * 60_000;
    for (const [locale, target] of Object.entries(DESCRIPTION_LOCALES)) {
      const r = await translateDescriptions(kept, {
        translator,
        cache,
        target,
        maxNew: translateMax,
        budgetMs: Math.max(0, deadline - Date.now()),
        label: locale,
        log,
      });
      const map = Object.fromEntries(kept.map((p) => [p.name, r.result.get(p.name)]).filter(([, text]) => text));
      await writeFile(path.join(DESCRIPTIONS_DIR, `${locale}.json`), JSON.stringify(map));
      await cache.save({ force: true });
      log(`  ${locale}: ${Object.keys(map).length} descriptions (${formatStats(r.stats)})`);
    }
    // What the admin's translation coverage is measured against.
    await writeFile(path.join(DESCRIPTIONS_DIR, TRANSLATABLE_FILE), JSON.stringify(translatableByLocale(kept, DESCRIPTION_LOCALES, cache)));
  } catch (err) {
    log(`  translation skipped: ${err?.message ?? err}`);
  }

  const categories = ALL_CATEGORIES.map(({ patterns, ...c }) => ({
    ...c,
    count: kept.filter((p) => p.category === c.id).length,
  })).filter((c) => c.count > 0);

  // Best effort, like translation: a failed pass only costs the language switch.
  let variants = new Map();
  try {
    log('fetching translated READMEs…');
    variants = await fetchReadmeVariants(kept, await cache('readme-variants.json', 20));
  } catch (err) {
    log(`  readme variants skipped: ${err?.message ?? err}`);
  }

  await mkdir(README_DIR, { recursive: true });
  await rm(README_DIR, { recursive: true, force: true });
  await mkdir(README_DIR, { recursive: true });

  let readmeCount = 0;
  let variantCount = 0;
  await mapLimit(kept, 20, async (p) => {
    if (!p.hasReadme) return;
    // First line: where the file lives in the repo (none for the root README), so the
    // site resolves its relative links and images from that folder (lib/data.ts readReadme).
    const sourced = (file, text) => (file ? `<!-- opendock:source ${file} -->\n${text}` : text);
    await writeFile(path.join(README_DIR, `${p.slug}.md`), sourced(p.readmePath, p.readme));
    // `@` never appears in a slug, so these can't collide with a plugin's own file.
    for (const v of variants.get(p.slug) ?? []) {
      await writeFile(path.join(README_DIR, `${p.slug}@${v.lang}.md`), sourced(v.path, v.text));
      variantCount++;
    }
    readmeCount++;
  });
  for (const p of kept) {
    delete p.readme;
    delete p.readmePath;
  }

  await rm(DETAILS_DIR, { recursive: true, force: true });
  await mkdir(DETAILS_DIR, { recursive: true });
  let detailCount = 0;
  await mapLimit(kept, 20, async (p) => {
    const d = p.details;
    if (!d || !(d.versions.length || d.releases.length || d.issues.length)) return;
    await writeFile(path.join(DETAILS_DIR, `${p.slug}.json`), JSON.stringify(d));
    detailCount++;
  });
  for (const p of kept) delete p.details;

  const payload = {
    generatedAt: new Date().toISOString(),
    total: kept.length,
    totals: {
      // Several packages can live in one repo (monorepos): count its stars once.
      stars: [...new Map(kept.filter((p) => p.repoSlug).map((p) => [p.repoSlug.toLowerCase(), p.stars])).values()].reduce((s, n) => s + n, 0),
      downloadsMonth: kept.reduce((s, p) => s + p.downloadsMonth, 0),
      maintainers: new Set(kept.map((p) => p.owner).filter(Boolean)).size,
    },
    categories,
    plugins: kept,
  };

  await mkdir(path.dirname(OUT_FILE), { recursive: true });
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(OUT_FILE, JSON.stringify(payload, null, 2));
  await writeFile(HISTORY_FILE, JSON.stringify(history, null, 0));

  log(`wrote ${kept.length} plugins → src/data/plugins.json (dropped ${plugins.length - kept.length})`);
  log(`wrote ${readmeCount} readmes + ${variantCount} translated → src/data/readme/`);
  log(`wrote ${detailCount} changelog/community files → src/data/details/`);
  log(`categories: ${categories.map((c) => `${c.id}:${c.count}`).join(' ')}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
