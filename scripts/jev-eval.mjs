#!/usr/bin/env node
/**
 * Compares Jev against the regex rules on the committed snapshot, without
 * changing any data. Writes .cache/jev-report.md: how often the categories
 * agree, a sample of disagreements, and which packages Jev doubts are
 * OpenCode plugins at all.
 *
 * Usage: OPENCODE_API_KEY=… pnpm jev:eval               (every package)
 *        OPENCODE_API_KEY=… pnpm jev:eval --limit 50    (top 50 by score)
 *        OPENCODE_API_KEY=… pnpm jev:eval --random 50   (50 picked at random, same 50 every run)
 *
 * Answers are cached in .cache/jev.json (shared with the pipeline), so a
 * second run only asks about packages that changed.
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { JSONCache } from './lib/cache.mjs';
import { ALL_CATEGORIES } from './lib/categories.mjs';
import { JEV_MODEL, JEV_THRESHOLDS, jevApiKey, jevCategory, pluginVerdict, runJev } from './lib/jev.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (flag, fallback) => {
  const i = process.argv.indexOf(flag);
  return i > -1 ? Number(process.argv[i + 1]) : fallback;
};
const limit = arg('--limit', Infinity);
const random = arg('--random', 0);
const sampleSize = arg('--sample', 50);

if (!jevApiKey()) {
  console.error('OPENCODE_API_KEY is not set. Use your OpenCode Go key.');
  process.exit(1);
}

const { plugins } = JSON.parse(await readFile(path.join(ROOT, 'src/data/plugins.json'), 'utf8'));
/** Deterministic shuffle (mulberry32), so repeated runs hit the cache. */
function shuffled(list, seed = 42) {
  const out = [...list];
  let a = seed;
  const rand = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
const selected = random > 0 ? shuffled(plugins).slice(0, random) : plugins.slice(0, limit);
const readmeOf = async (slug) => {
  const file = path.join(ROOT, 'src/data/readme', `${slug}.md`);
  return existsSync(file) ? readFile(file, 'utf8') : null;
};
const packages = await Promise.all(selected.map(async (p) => ({ ...p, readme: p.hasReadme ? await readmeOf(p.slug) : null })));

const cache = await new JSONCache(path.join(ROOT, '.cache', 'jev.json'), 24 * 90).load();
console.log(`› asking ${JEV_MODEL} about ${packages.length} packages…`);
const run = await runJev(packages, cache, {
  onProgress: (n, total) => process.stdout.write(`\r  ${n}/${total}`),
});
process.stdout.write('\n');
console.log(`  ${run.asked} asked, ${run.cached} cached, ${run.failed} failed`);
if (run.firstError) console.log(`  first error: ${run.firstError}`);
if (!run.answers.size) process.exit(1);

const label = (id) => ALL_CATEGORIES.find((c) => c.id === id)?.labelEn ?? id;
const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : '–');
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').slice(0, 140);

const rows = packages
  .filter((p) => run.answers.has(p.name))
  .map((p) => {
    const a = run.answers.get(p.name);
    const manifestSignal = Boolean(p.opencode) && !p.opencodeInferred && !p.opencodeFromCode;
    return { p, a, jevCat: jevCategory(a), verdict: pluginVerdict({ pluginP: a.pluginP, manifestSignal }) };
  });

const answered = rows.filter((r) => r.a.category);
const agree = answered.filter((r) => r.a.category === r.p.category);
const confident = rows.filter((r) => r.jevCat);
const wouldChange = confident.filter((r) => r.jevCat !== r.p.category);
const fromOther = wouldChange.filter((r) => r.p.category === 'other');
const verdicts = { yes: 0, review: 0, no: 0, unknown: 0 };
for (const r of rows) verdicts[r.verdict]++;

const moves = new Map();
for (const r of wouldChange) {
  const key = `${label(r.p.category)} → ${label(r.jevCat)}`;
  moves.set(key, (moves.get(key) ?? 0) + 1);
}

const out = [];
out.push(`# Jev vs regex rules`, '');
out.push(`${JEV_MODEL}, ${rows.length} packages, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC.`, '');
out.push(`Thresholds: category ≥ ${JEV_THRESHOLDS.category}; plugin < ${JEV_THRESHOLDS.pluginNo} dropped, < ${JEV_THRESHOLDS.pluginYes} review.`, '');
out.push('## Category', '');
out.push('| | Count | Share |', '|---|---:|---:|');
out.push(`| Jev's top choice matches the rules | ${agree.length} | ${pct(agree.length, answered.length)} |`);
out.push(`| Jev confident enough to be used | ${confident.length} | ${pct(confident.length, rows.length)} |`);
out.push(`| …and different from the rules (would change) | ${wouldChange.length} | ${pct(wouldChange.length, rows.length)} |`);
out.push(`| …of which currently "Other" | ${fromOther.length} | ${pct(fromOther.length, rows.filter((r) => r.p.category === 'other').length)} of Other |`, '');
out.push('Most common changes:', '');
for (const [k, n] of [...moves].sort((a, b) => b[1] - a[1]).slice(0, 15)) out.push(`- ${k}: ${n}`);
out.push('');

const sample = [...wouldChange].sort((a, b) => b.p.downloadsMonth - a.p.downloadsMonth).slice(0, sampleSize);
out.push(`### ${sample.length} changes, most downloaded first`, '');
out.push('| Package | Rules | Jev | p | Description |', '|---|---|---|---:|---|');
for (const r of sample) out.push(`| ${cell(r.p.name)} | ${label(r.p.category)} | ${label(r.jevCat)} | ${r.a.categoryP} | ${cell(r.p.description)} |`);
out.push('');

out.push('## Is it an OpenCode plugin', '');
out.push('| Verdict | Count | Share |', '|---|---:|---:|');
for (const [k, n] of Object.entries(verdicts)) out.push(`| ${k} | ${n} | ${pct(n, rows.length)} |`);
out.push('');
for (const v of ['no', 'review']) {
  const list = rows.filter((r) => r.verdict === v).sort((a, b) => b.p.downloadsMonth - a.p.downloadsMonth);
  out.push(`### ${v === 'no' ? 'Would be dropped' : 'Would be flagged for review'} (${list.length})`, '');
  out.push('| Package | p | Downloads/mo | Description |', '|---|---:|---:|---|');
  for (const r of list.slice(0, 150)) out.push(`| ${cell(r.p.name)} | ${r.a.pluginP} | ${r.p.downloadsMonth} | ${cell(r.p.description)} |`);
  out.push('');
}

const reportFile = path.join(ROOT, '.cache', 'jev-report.md');
await mkdir(path.dirname(reportFile), { recursive: true });
await writeFile(reportFile, out.join('\n'));
console.log(`› category agreement ${pct(agree.length, answered.length)}, would change ${wouldChange.length}; plugin verdicts ${JSON.stringify(verdicts)}`);
console.log(`› report: ${path.relative(ROOT, reportFile)}`);
