#!/usr/bin/env node
/**
 * Fills `descriptionZh` in src/data/plugins.json and the other languages'
 * src/data/descriptions/<locale>.json without re-crawling npm/GitHub, so it
 * can run locally with no tokens:
 *
 *   pnpm translate              apply data/translations.json (no network)
 *   pnpm translate --online     also translate what is missing (what CI does)
 *   pnpm translate --online --limit 20   stop after 20 new translations (per language)
 *   pnpm translate --online --only ja,de only these languages (zh = Simplified Chinese)
 *
 * Off GitHub Actions it never calls Bing unless asked to with `--online`: the
 * backlog is drained by the daily refresh workflow, not on someone's laptop.
 *
 * The translator is an unofficial web endpoint. If it blocks us the run stops
 * early, keeps whatever succeeded, and exits 0 — it must never fail a pipeline.
 */

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { BingTranslator } from './lib/translate.mjs';
import { TranslationCache, translateDescriptions, formatStats } from './lib/descriptions.mjs';
import { DESCRIPTION_LOCALES } from './lib/description-locales.mjs';
import { SNAPSHOT_DIR, STATE_DIR } from './lib/paths.mjs';

// The same directories as the crawler: the repo layout locally, OPENDOCK_HOME
// on a server (the admin's "translate descriptions" runs this script there).
const PLUGINS_FILE = path.join(SNAPSHOT_DIR, 'plugins.json');
const TRANSLATIONS_FILE = path.join(STATE_DIR, 'translations.json');
const DESCRIPTIONS_DIR = path.join(SNAPSHOT_DIR, 'descriptions');

/** The site may read these files at any moment: never let it see half of one. */
async function writeAtomic(file, text) {
  const tmp = `${file}.tmp-${process.pid}`;
  await writeFile(tmp, text);
  await rename(tmp, file);
}

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const limit = arg('--limit') === undefined ? Infinity : Number(arg('--limit'));
const only = arg('--only') ? new Set(arg('--only').split(',')) : null;
const offline = process.argv.includes('--offline') || (process.env.GITHUB_ACTIONS !== 'true' && !process.argv.includes('--online'));
const log = (...a) => console.log('›', ...a);

/** Re-keys a plugin so `descriptionZh` sits right after `description`, as the crawler writes it. */
function withZh(plugin, zh) {
  const out = {};
  for (const [k, v] of Object.entries(plugin)) {
    if (k === 'descriptionZh') continue;
    out[k] = v;
    if (k === 'description') out.descriptionZh = zh;
  }
  if (!('descriptionZh' in out)) out.descriptionZh = zh;
  return out;
}

async function main() {
  const snapshot = JSON.parse(await readFile(PLUGINS_FILE, 'utf8'));
  const cache = await new TranslationCache(TRANSLATIONS_FILE).load();
  const translator = offline ? null : new BingTranslator();

  log(`${snapshot.plugins.length} plugins, ${cache.size} cached translations${offline ? ' (offline)' : ''}`);
  if (!only || only.has('zh')) {
    const { result, stats } = await translateDescriptions(snapshot.plugins, { translator, cache, maxNew: limit, log });
    await cache.save({ force: true });
    snapshot.plugins = snapshot.plugins.map((p) => withZh(p, result.get(p.name) ?? null));
    await writeAtomic(PLUGINS_FILE, JSON.stringify(snapshot, null, 2));
    const withZhCount = snapshot.plugins.filter((p) => p.descriptionZh).length;
    log(formatStats(stats));
    log(`${withZhCount}/${snapshot.plugins.length} plugins now have descriptionZh → src/data/plugins.json`);
  }

  await mkdir(DESCRIPTIONS_DIR, { recursive: true });
  for (const [locale, target] of Object.entries(DESCRIPTION_LOCALES)) {
    if (only && !only.has(locale)) continue;
    const { result, stats } = await translateDescriptions(snapshot.plugins, { translator, cache, target, maxNew: limit, log });
    await cache.save({ force: true });
    const map = Object.fromEntries(snapshot.plugins.map((p) => [p.name, result.get(p.name)]).filter(([, text]) => text));
    await writeAtomic(path.join(DESCRIPTIONS_DIR, `${locale}.json`), JSON.stringify(map));
    log(`${locale}: ${Object.keys(map).length} descriptions — ${formatStats(stats)}`);
  }
}

main().catch((err) => {
  // Translator trouble (rate limits, outages) is handled inside and never
  // gets here; what does is a snapshot or file problem, and the admin must
  // see that run as failed.
  console.error('translate: failed —', err?.message ?? err);
  process.exit(1);
});
