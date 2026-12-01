import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { auditLog, getDb, pluginSubmissions, refreshRuns } from '@opendock/db';
import { desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { publishSnapshot } from '../data';
import { reloadOverrides } from '../overrides';
import { loadRefreshSettings, refreshPaths } from './settings';
import { translationsRunning } from '../translations/runner';

/**
 * The daily data refresh, run by this server instead of GitHub Actions.
 *
 * It runs the existing crawler (scripts/fetch-plugins.mjs, then
 * fetch-authors.mjs) as child processes writing into a staging directory,
 * checks the result, and only then swaps it in for the published snapshot,
 * so the site never reads a half-written one. Output goes to the run's row
 * every couple of seconds for the admin to follow. One run at a time.
 */

export type RefreshTrigger = 'schedule' | 'manual';

const HEARTBEAT_MS = 2000;
const STALE_MS = 60_000;
const LOG_LINES = 400;
// A crawl normally takes about 20 minutes; past this something is stuck.
const CRAWL_TIMEOUT_MS = 50 * 60_000;
const AUTHORS_TIMEOUT_MS = 10 * 60_000;

type Active = { id: string; child: ChildProcess | null; cancelled: boolean };
const shared = globalThis as typeof globalThis & { __opendockRefresh?: Active | null };

export const activeRefreshId = () => shared.__opendockRefresh?.id || null;

export async function startRefresh(trigger: RefreshTrigger, userId: string | null): Promise<{ id: string; done: Promise<void> } | { error: string; status: number }> {
  if (shared.__opendockRefresh) return { error: 'A refresh is already running.', status: 409 };
  // Claim the slot before the first await, so the schedule and a manual start
  // cannot both get past the check above; the id is filled in below.
  const active: Active = { id: '', child: null, cancelled: false };
  shared.__opendockRefresh = active;
  const release = () => {
    if (shared.__opendockRefresh === active) shared.__opendockRefresh = null;
  };
  try {
    // Both write the snapshot; the translation job checks the other way round.
    if (translationsRunning()) return (release(), { error: 'Wait for the description translation to finish.', status: 409 });
    // The crawl needs GitHub's GraphQL API; without a token it would fail a minute in.
    if (!(await loadRefreshSettings()).githubToken) return (release(), { error: 'Set a GitHub token first.', status: 400 });
    const db = getDb();
    await markStaleRefreshes();
    // A unique index allows one running row, which also covers a second server process.
    const [run] = await db
      .insert(refreshRuns)
      .values({ trigger, startedBy: userId, step: 'prepare' })
      .onConflictDoNothing()
      .returning({ id: refreshRuns.id });
    if (!run) return (release(), { error: 'A refresh is already running.', status: 409 });
    active.id = run.id;
    await db.insert(auditLog).values({ userId, action: 'refresh.started', target: run.id, detail: { trigger } });
    const done = execute(active).finally(release);
    return { id: run.id, done };
  } catch (err) {
    release();
    throw err;
  }
}

export function cancelRefresh(): boolean {
  const active = shared.__opendockRefresh;
  if (!active) return false;
  active.cancelled = true;
  active.child?.kill('SIGTERM');
  return true;
}

class Cancelled extends Error {}

async function execute(active: Active) {
  const db = getDb();
  const paths = refreshPaths();
  const staging = `${paths.data}.next`;
  const previous = `${paths.data}.prev`;
  const lines: string[] = [];
  let step = 'prepare';
  let dirty = true;
  const say = (text: string) => {
    // Progress counters rewrite one line with \r; keep only the last state of it.
    for (const raw of text.split('\n')) {
      const line = raw.split('\r').filter(Boolean).pop()?.trimEnd();
      if (line) lines.push(line);
    }
    if (lines.length > LOG_LINES) lines.splice(0, lines.length - LOG_LINES);
    dirty = true;
  };
  const flush = async () => {
    if (!dirty) return;
    dirty = false;
    await db.update(refreshRuns).set({ log: lines.join('\n'), step, heartbeatAt: new Date() }).where(eq(refreshRuns.id, active.id));
  };
  const heartbeat = setInterval(() => void flush().catch(() => {}), HEARTBEAT_MS);
  const started = Date.now();

  let status: 'done' | 'failed' | 'cancelled' = 'done';
  let error: string | null = null;
  let summary: Record<string, unknown> | null = null;
  try {
    const settings = await loadRefreshSettings();

    // Staging starts with the current snapshot's plugins.json (the crawler
    // falls back to its download counts) and authors.json (kept if the
    // profile fetch fails).
    await rm(staging, { recursive: true, force: true });
    await mkdir(staging, { recursive: true });
    for (const file of ['plugins.json', 'authors.json']) {
      if (existsSync(path.join(paths.data, file))) await copyFile(path.join(paths.data, file), path.join(staging, file));
    }
    await mkdir(paths.state, { recursive: true });
    if (!existsSync(path.join(paths.state, 'curated.json')) && existsSync(path.join(paths.seedState, 'curated.json'))) {
      await copyFile(path.join(paths.seedState, 'curated.json'), path.join(paths.state, 'curated.json'));
      say('› seeded curated.json from the repository');
    }
    const accepted = await db.select({ name: pluginSubmissions.packageName }).from(pluginSubmissions).where(eq(pluginSubmissions.status, 'accepted'));
    const submittedFile = path.join(os.tmpdir(), `opendock-submitted-${active.id}.json`);
    await writeFile(submittedFile, JSON.stringify(accepted.map((a) => a.name)));

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      OPENDOCK_DATA_DIR: staging,
      OPENDOCK_STATE_DIR: paths.state,
      OPENDOCK_CACHE_DIR: paths.cache,
      OPENDOCK_SUBMITTED_FILE: submittedFile,
      ...(settings.githubToken ? { GITHUB_TOKEN: settings.githubToken } : {}),
      // No Jev in the crawl: the server asks Jev after the refresh (lib/pipeline.ts)
      // and lib/data.ts applies its answers together with the reviewers'
      // decisions, so a package a reviewer kept is never dropped here.
      OPENCODE_API_KEY: '',
    };

    step = 'crawl';
    say(`› crawl started (${settings.translate ? 'with' : 'without'} new translations)`);
    const crawl = await runScript(active, path.join(paths.scripts, 'fetch-plugins.mjs'), ['--no-jev', settings.translate ? '--translate' : '--no-translate'], env, say, CRAWL_TIMEOUT_MS);
    await rm(submittedFile, { force: true });
    if (active.cancelled) throw new Cancelled();
    if (crawl !== 0) throw new Error(`The crawl exited with code ${crawl}.`);

    step = 'authors';
    const authors = await runScript(active, path.join(paths.scripts, 'fetch-authors.mjs'), [], env, say, AUTHORS_TIMEOUT_MS);
    if (active.cancelled) throw new Cancelled();
    if (authors !== 0) say(`› author profiles skipped (exit ${authors}); keeping the previous ones`);

    // A snapshot much smaller than the live one means a broken crawl, not a
    // shrinking ecosystem: refuse it.
    step = 'check';
    const next = JSON.parse(await readFile(path.join(staging, 'plugins.json'), 'utf8')) as { plugins: { name: string }[] };
    const live = existsSync(path.join(paths.data, 'plugins.json'))
      ? (JSON.parse(await readFile(path.join(paths.data, 'plugins.json'), 'utf8')) as { plugins: { name: string }[] })
      : { plugins: [] };
    if (!next.plugins?.length) throw new Error('The new snapshot has no plugins.');
    if (live.plugins.length && next.plugins.length < live.plugins.length * 0.8) {
      throw new Error(`The new snapshot has ${next.plugins.length} plugins against ${live.plugins.length} now; not publishing it.`);
    }
    const before = new Set(live.plugins.map((p) => p.name));
    const after = new Set(next.plugins.map((p) => p.name));
    summary = {
      plugins: next.plugins.length,
      previous: live.plugins.length,
      added: [...after].filter((n) => !before.has(n)).slice(0, 50),
      removed: [...before].filter((n) => !after.has(n)).slice(0, 50),
      addedCount: [...after].filter((n) => !before.has(n)).length,
      removedCount: [...before].filter((n) => !after.has(n)).length,
    };

    // Swap: the live directory becomes .prev (one generation kept for a manual rollback).
    step = 'publish';
    await rm(previous, { recursive: true, force: true });
    if (existsSync(paths.data)) await rename(paths.data, previous);
    await rename(staging, paths.data);
    publishSnapshot();
    await reloadOverrides();
    try {
      revalidatePath('/', 'layout');
    } catch {
      // Outside a request (scheduled runs) there is no cache to revalidate; pages read the new data on their next render.
    }
    say(`› published ${next.plugins.length} plugins (+${summary.addedCount} / -${summary.removedCount})`);
  } catch (err) {
    if (err instanceof Cancelled || active.cancelled) {
      status = 'cancelled';
      say('› cancelled; the published data was not changed');
    } else {
      status = 'failed';
      error = err instanceof Error ? err.message : String(err);
      say(`› failed: ${error}`);
    }
    await rm(staging, { recursive: true, force: true }).catch(() => {});
  } finally {
    clearInterval(heartbeat);
  }

  dirty = true;
  await flush().catch(() => {});
  await db
    .update(refreshRuns)
    .set({ status, error, summary: summary ? { ...summary, durationMs: Date.now() - started } : null, finishedAt: new Date(), heartbeatAt: new Date() })
    .where(eq(refreshRuns.id, active.id));
  await db.insert(auditLog).values({ action: `refresh.${status}`, target: active.id, detail: { error, plugins: summary?.plugins ?? null } });
}

/** Runs one crawler script, streaming its output to `say`. Resolves with the exit code. */
function runScript(active: Active, file: string, args: string[], env: NodeJS.ProcessEnv, say: (t: string) => void, timeoutMs: number) {
  return new Promise<number>((resolve) => {
    const child = spawn(process.execPath, [file, ...args], { env, cwd: path.dirname(path.dirname(file)), stdio: ['ignore', 'pipe', 'pipe'] });
    active.child = child;
    const timer = setTimeout(() => {
      say(`› timed out after ${Math.round(timeoutMs / 60_000)} minutes`);
      child.kill('SIGTERM');
    }, timeoutMs);
    child.stdout.setEncoding('utf8').on('data', say);
    child.stderr.setEncoding('utf8').on('data', say);
    child.on('error', (err) => say(`› could not start ${path.basename(file)}: ${err.message}`));
    child.on('close', (code) => {
      clearTimeout(timer);
      active.child = null;
      resolve(code ?? 1);
    });
  });
}

/** Runs left `running` by a server that stopped: no heartbeat for a while and not ours. */
export async function markStaleRefreshes() {
  const cutoff = new Date(Date.now() - STALE_MS);
  const db = getDb();
  const rows = await db.select().from(refreshRuns).where(eq(refreshRuns.status, 'running'));
  for (const r of rows) {
    if (r.id === activeRefreshId() || r.heartbeatAt > cutoff) continue;
    await db
      .update(refreshRuns)
      .set({ status: 'interrupted', finishedAt: new Date(), error: r.error ?? 'The server stopped during this refresh.' })
      .where(eq(refreshRuns.id, r.id));
  }
}

export async function recentRefreshes(limit = 20) {
  await markStaleRefreshes();
  return getDb().select().from(refreshRuns).orderBy(desc(refreshRuns.startedAt)).limit(limit);
}
