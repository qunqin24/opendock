/**
 * "Translate descriptions" in the admin: runs scripts/translate-plugins.mjs
 * on this server to fill every missing translation (Simplified Chinese into
 * the snapshot, the other languages into <snapshot>/descriptions/<locale>.json),
 * without waiting for the daily refresh, which only translates up to 500 new
 * descriptions per language. Everything translated is kept in the
 * translation cache. One run at a time, never during a data refresh (both
 * write the snapshot). State lives in memory: a restart ends a run.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { auditLog, getDb } from '@opendock/db';
import { revalidatePath } from 'next/cache';
import { routing, type Locale } from '@/i18n/routing';
import { publishSnapshot } from '../data';
import { dataDir, scriptsDir, stateDir } from '../paths';
import { activeRefreshId } from '../refresh/runner';

/** The languages descriptions are translated into: every site language but English. */
export const TRANSLATED_LOCALES = routing.locales.filter((l) => l !== 'en') as Exclude<Locale, 'en'>[];

const LOG_LINES = 300;
const TIMEOUT_MS = 6 * 60 * 60_000;

type Run = {
  startedAt: string;
  finishedAt: string | null;
  startedBy: string | null;
  only: string[] | null;
  status: 'running' | 'done' | 'cancelled' | 'failed';
  error: string | null;
  log: string[];
  child: ChildProcess | null;
};

const shared = globalThis as typeof globalThis & { __opendockTranslations?: Run };

export const translationsRunning = () => shared.__opendockTranslations?.status === 'running';

export function startTranslations(userId: string | null, only?: string[]): { ok: true; done: Promise<Run['status']> } | { error: string; status: number } {
  if (translationsRunning()) return { error: 'Translations are already running.', status: 409 };
  if (activeRefreshId()) return { error: 'Wait for the data refresh to finish.', status: 409 };
  const langs = only?.length ? only : null;
  if (langs && langs.some((l) => !TRANSLATED_LOCALES.includes(l as never))) return { error: 'Unknown language.', status: 400 };

  const run: Run = { startedAt: new Date().toISOString(), finishedAt: null, startedBy: userId, only: langs, status: 'running', error: null, log: [], child: null };
  shared.__opendockTranslations = run;
  const say = (text: string) => {
    for (const raw of text.split('\n')) {
      const line = raw.split('\r').filter(Boolean).pop()?.trimEnd();
      if (line) run.log.push(line);
    }
    if (run.log.length > LOG_LINES) run.log.splice(0, run.log.length - LOG_LINES);
  };

  const args = [path.join(scriptsDir(), 'translate-plugins.mjs'), '--online', ...(langs ? ['--only', langs.join(',')] : [])];
  const child = spawn(process.execPath, args, {
    cwd: path.dirname(scriptsDir()),
    // Same files the site reads: the live snapshot and the state directory.
    env: { ...process.env, OPENDOCK_DATA_DIR: dataDir(), OPENDOCK_STATE_DIR: stateDir() },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  run.child = child;
  const timer = setTimeout(() => child.kill('SIGTERM'), TIMEOUT_MS);
  child.stdout.setEncoding('utf8').on('data', say);
  child.stderr.setEncoding('utf8').on('data', say);
  child.on('error', (err) => say(`› could not start the translation: ${err.message}`));
  let finish: (status: Run['status']) => void = () => {};
  const done = new Promise<Run['status']>((resolve) => (finish = resolve));
  child.on('close', (code) => {
    clearTimeout(timer);
    run.child = null;
    run.finishedAt = new Date().toISOString();
    if (run.status === 'running') run.status = code === 0 ? 'done' : 'failed';
    if (run.status === 'failed') run.error = `The translation exited with code ${code}.`;
    // What was translated before a cancel or a failure is on disk too.
    publishSnapshot();
    try {
      revalidatePath('/', 'layout');
    } catch {
      /* outside a request: pages read the new files on their next render */
    }
    void getDb()
      .insert(auditLog)
      .values({ userId: run.startedBy, action: `translations.${run.status}`, detail: { only: run.only, error: run.error } })
      .catch(() => {});
    finish(run.status);
  });
  void getDb().insert(auditLog).values({ userId, action: 'translations.started', detail: { only: langs } }).catch(() => {});
  return { ok: true, done };
}

export function cancelTranslations(): boolean {
  const run = shared.__opendockTranslations;
  if (!run || run.status !== 'running') return false;
  run.status = 'cancelled';
  run.child?.kill('SIGTERM');
  return true;
}

// ------------------------------------------------------------------ coverage

const counts = new Map<string, { mtimeMs: number; n: number }>();

/** Entries in a JSON object file, cached by modification time. */
function countKeys(file: string, pick: (json: unknown) => number): number {
  try {
    const { mtimeMs } = fs.statSync(file);
    const hit = counts.get(file);
    if (hit && hit.mtimeMs === mtimeMs) return hit.n;
    const n = pick(JSON.parse(fs.readFileSync(file, 'utf8')));
    counts.set(file, { mtimeMs, n });
    return n;
  } catch {
    return 0;
  }
}

/** Simplified Chinese lives on each plugin (descriptionZh); counted separately from the total. */
function zhCount(snapshot: string): number {
  try {
    const { mtimeMs } = fs.statSync(snapshot);
    const hit = counts.get(`${snapshot}#zh`);
    if (hit && hit.mtimeMs === mtimeMs) return hit.n;
    const n = (JSON.parse(fs.readFileSync(snapshot, 'utf8')) as { plugins: { descriptionZh?: string | null }[] }).plugins.filter((p) => p.descriptionZh).length;
    counts.set(`${snapshot}#zh`, { mtimeMs, n });
    return n;
  } catch {
    return 0;
  }
}

/**
 * How many descriptions each language has, out of those that can have one:
 * the scripts write that count to descriptions/translatable.json, leaving
 * out descriptions that are skipped (already Chinese for zh, too long, not
 * prose) or that come back unchanged. Older snapshots without the file fall
 * back to every plugin with a description.
 */
export function translationCoverage() {
  const snapshot = path.join(dataDir(), 'plugins.json');
  const withDescription = countKeys(snapshot, (j) => (j as { plugins: { description?: string | null }[] }).plugins.filter((p) => p.description?.trim()).length);
  const translatable = readTranslatable(path.join(dataDir(), 'descriptions', 'translatable.json'));
  return TRANSLATED_LOCALES.map((locale) => {
    const total = translatable?.[locale] ?? withDescription;
    const translated =
      locale === 'zh'
        ? zhCount(snapshot)
        : countKeys(path.join(dataDir(), 'descriptions', `${locale}.json`), (j) => Object.keys(j as object).length);
    return { locale, translated: Math.min(translated, total), total };
  });
}

let translatableCache: { mtimeMs: number; counts: Record<string, number> } | null = null;

function readTranslatable(file: string): Record<string, number> | null {
  try {
    const { mtimeMs } = fs.statSync(file);
    if (translatableCache?.mtimeMs !== mtimeMs) translatableCache = { mtimeMs, counts: JSON.parse(fs.readFileSync(file, 'utf8')) };
    return translatableCache.counts;
  } catch {
    return null;
  }
}

export function translationStatus() {
  const run = shared.__opendockTranslations ?? null;
  // The last "ja: translated 1078/3370" line says where a running job is.
  const progress = run?.status === 'running'
    ? (run.log.toReversed().map((l) => l.match(/›\s+([\w-]+): translated (\d+)\/(\d+)/)).find(Boolean) ?? null)
    : null;
  return {
    run: run && {
      status: run.status,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      only: run.only,
      error: run.error,
      log: run.log.slice(-200).join('\n'),
      progress: progress ? { locale: progress[1], done: Number(progress[2]), total: Number(progress[3]) } : null,
    },
    refreshRunning: Boolean(activeRefreshId()),
    coverage: translationCoverage(),
  };
}
