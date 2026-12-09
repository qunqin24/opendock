import { auditLog, getDb, jevFailures, jevResults, jevRuns } from '@opendock/db';
import {
  JEV_PROMPT_VERSION,
  askJev,
  jevCacheKey,
  jevCategory,
  pluginVerdict,
  runJev,
  type JevAnswer,
  type JevThresholds,
  type JevTrace,
} from '@opendock/core/jev';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import { getAnyPlugin, getBasePlugin, getBasePluginsForJev, getCategories, getOverride, getReadme } from '../data';
import { jevLogRow, pruneJevLog, writeJevLog } from './log';
import { reloadOverrides } from '../overrides';
import { loadJevSettings } from './settings';

/**
 * Jev runs started from the admin. A run lives in this server process: it
 * asks Jev about every package, writes answers to `jev_results` in batches
 * and progress to its `jev_runs` row every couple of seconds, which is what
 * the admin polls. One run at a time.
 *
 * If the server stops mid-run, the row's heartbeat goes stale and the next
 * status read marks it `interrupted`; answers saved so far are kept, so a
 * "missing" run picks up where it left off.
 */

export type JevScope = 'missing' | 'all';

export type JevRunResult = { status: 'done' | 'failed' | 'cancelled'; failed: string[] };

const HEARTBEAT_MS = 2000;
const STALE_MS = 30_000;
const FLUSH_EVERY = 20;

type Active = { id: string; controller: AbortController; done: Promise<JevRunResult> };
// Route handlers may load this module more than once; keep one run per process.
const state = globalThis as typeof globalThis & { __opendockJev?: Active | null };

export const activeRunId = () => state.__opendockJev?.id ?? null;

/**
 * `names` limits the run to those packages (the pipeline's second round
 * retries the first round's failures); `concurrency` overrides the setting.
 */
export async function startJevRun(
  scope: JevScope,
  userId: string | null,
  opts: { names?: string[]; concurrency?: number } = {},
): Promise<{ id: string; done: Promise<JevRunResult> } | { error: string; status: number }> {
  if (state.__opendockJev) return { error: 'A run is already in progress.', status: 409 };
  const settings = await loadJevSettings();
  if (!settings.apiKey) return { error: 'Set a Jev API key first.', status: 400 };

  const db = getDb();
  await markStaleRuns();
  const [running] = await db.select({ id: jevRuns.id }).from(jevRuns).where(eq(jevRuns.status, 'running')).limit(1);
  if (running) return { error: 'A run is already in progress.', status: 409 };

  const only = opts.names ? new Set(opts.names) : null;
  const packages = getBasePluginsForJev().filter((p) => !only || only.has(p.name));
  const [run] = await db
    .insert(jevRuns)
    .values({ scope, model: settings.model, promptVersion: JEV_PROMPT_VERSION, total: packages.length, startedBy: userId })
    .returning({ id: jevRuns.id });
  const controller = new AbortController();
  const runSettings = opts.concurrency ? { ...settings, concurrency: opts.concurrency } : settings;
  const done = execute(run.id, scope, packages, runSettings, controller).finally(() => {
    if (state.__opendockJev?.id === run.id) state.__opendockJev = null;
  });
  state.__opendockJev = { id: run.id, controller, done };
  await pruneJevLog().catch(() => {});
  await db.insert(auditLog).values({ userId, action: 'jev.run.started', target: run.id, detail: { scope, total: packages.length, retry: Boolean(only) } });
  return { id: run.id, done };
}

export function cancelJevRun(): boolean {
  const active = state.__opendockJev;
  if (!active) return false;
  active.controller.abort(new Error('Cancelled'));
  return true;
}

async function execute(
  runId: string,
  scope: JevScope,
  packages: ReturnType<typeof getBasePluginsForJev>,
  settings: Awaited<ReturnType<typeof loadJevSettings>>,
  controller: AbortController,
): Promise<JevRunResult> {
  const db = getDb();
  // Packages Jev could not answer this run, with the last error.
  const failures = new Map<string, { version: string | null; error: string }>();
  const categories = getCategories();

  // Answers already stored for the same version, prompt and model count as cached.
  const known = new Map<string, JevAnswer>();
  if (scope === 'missing') {
    const rows = await db.select().from(jevResults);
    const versionOf = new Map(packages.map((p) => [p.name, p.version]));
    for (const r of rows) {
      if (r.promptVersion !== JEV_PROMPT_VERSION || r.model !== settings.model) continue;
      if (!versionOf.has(r.packageName) || versionOf.get(r.packageName) !== r.version) continue;
      known.set(jevCacheKey(r.packageName, r.version), { category: r.category, categoryP: r.categoryP, pluginP: r.pluginP });
    }
  }

  // Only what needs asking counts towards progress: a "missing" run over the
  // whole directory would otherwise crawl through thousands of cached answers
  // (775 / 3,491 when only ~40 packages need Jev).
  const toAsk = packages.filter((p) => !known.has(jevCacheKey(p.name, p.version)));
  const cachedUpfront = packages.length - toAsk.length;
  await db.update(jevRuns).set({ total: toAsk.length, cached: cachedUpfront }).where(eq(jevRuns.id, runId));

  let pending: { name: string; version: string | null; answer: JevAnswer }[] = [];
  let logs: Parameters<typeof writeJevLog>[0] = [];
  const flush = async () => {
    if (logs.length) {
      const batch = logs;
      logs = [];
      await writeJevLog(batch);
    }
    if (!pending.length) return;
    const batch = pending;
    pending = [];
    // An answer clears any earlier failure.
    await db.delete(jevFailures).where(inArray(jevFailures.packageName, batch.map((b) => b.name)));
    const now = new Date();
    await db
      .insert(jevResults)
      .values(
        batch.map((b) => ({
          packageName: b.name,
          version: b.version,
          promptVersion: JEV_PROMPT_VERSION,
          model: settings.model,
          category: b.answer.category,
          categoryP: b.answer.categoryP,
          pluginP: b.answer.pluginP,
          answeredAt: now,
        })),
      )
      .onConflictDoUpdate({
        target: jevResults.packageName,
        set: {
          version: sql`excluded.version`,
          promptVersion: sql`excluded.prompt_version`,
          model: sql`excluded.model`,
          category: sql`excluded.category`,
          categoryP: sql`excluded.category_p`,
          pluginP: sql`excluded.plugin_p`,
          answeredAt: sql`excluded.answered_at`,
        },
      });
  };

  const progress = { processed: 0, asked: 0, cached: cachedUpfront, failed: 0, error: null as string | null };
  const writeProgress = () =>
    db
      .update(jevRuns)
      .set({ ...progress, heartbeatAt: new Date() })
      .where(eq(jevRuns.id, runId));
  const heartbeat = setInterval(() => void writeProgress().catch(() => {}), HEARTBEAT_MS);

  let status: 'done' | 'failed' | 'cancelled' = 'done';
  try {
    const result = await runJev(toAsk, { get: (k) => known.get(k), set: () => {}, save: flush }, {
      concurrency: settings.concurrency,
      signal: controller.signal,
      ask: async (pkg, { signal }) => {
        let trace: JevTrace | null = null;
        try {
          const answer = await askJev(
            { ...pkg, readme: pkg.hasReadme ? getReadme(pkg.slug) : null },
            {
              apiKey: settings.apiKey,
              categories,
              endpoint: settings.endpoint,
              model: settings.model,
              signal,
              onTrace: (t) => {
                trace = t;
              },
            },
          );
          if (trace) {
            logs.push(
              jevLogRow({ kind: 'classify', packageName: pkg.name, version: pkg.version, runId, model: settings.model, trace, outcome: classifyOutcome(pkg.name, answer, settings.thresholds) }),
            );
          }
          return answer;
        } catch (err) {
          if (!controller.signal.aborted) {
            if (trace) logs.push(jevLogRow({ kind: 'classify', packageName: pkg.name, version: pkg.version, runId, model: settings.model, trace }));
            failures.set(pkg.name, { version: pkg.version, error: err instanceof Error ? err.message : String(err) });
          }
          throw err;
        }
      },
      onAnswer: async (pkg, answer) => {
        pending.push({ name: pkg.name, version: pkg.version, answer });
        if (pending.length >= FLUSH_EVERY) await flush();
      },
      onProgress: (processed, _total, stats) => {
        Object.assign(progress, { processed, asked: stats.asked, cached: cachedUpfront + stats.cached, failed: stats.failed, error: stats.firstError });
      },
    });
    await flush();
    Object.assign(progress, { asked: result.asked, cached: cachedUpfront + result.cached, failed: result.failed, error: result.firstError });
    if (result.cancelled) status = 'cancelled';
    // Stopped on an auth/quota error, or nothing got through at all.
    else if (result.stopped || (result.failed > 0 && result.asked === 0 && result.cached === 0)) status = 'failed';
  } catch (err) {
    status = controller.signal.aborted ? 'cancelled' : 'failed';
    progress.error ??= err instanceof Error ? err.message : String(err);
    await flush().catch(() => {});
  } finally {
    clearInterval(heartbeat);
  }

  await db
    .update(jevRuns)
    .set({ ...progress, status, heartbeatAt: new Date(), finishedAt: new Date() })
    .where(eq(jevRuns.id, runId));
  // Count each failure once per run; two runs in a row send it to review.
  if (status !== 'cancelled' && failures.size) {
    const now = new Date();
    for (const [name, f] of failures) {
      await db
        .insert(jevFailures)
        .values({ packageName: name, version: f.version, attempts: 1, lastError: f.error.slice(0, 500), failedAt: now })
        .onConflictDoUpdate({
          target: jevFailures.packageName,
          // A new version starts counting again.
          set: {
            version: f.version,
            attempts: sql`case when ${jevFailures.version} is not distinct from excluded.version then ${jevFailures.attempts} + 1 else 1 end`,
            lastError: f.error.slice(0, 500),
            failedAt: now,
          },
        });
    }
  }
  await db.insert(auditLog).values({ action: `jev.run.${status}`, target: runId, detail: progress });
  await reloadOverrides();
  return { status, failed: [...failures.keys()] };
}

/**
 * What one answer means for the site, compared with what it shows now:
 * the category and its source, and the plugin verdict.
 */
function classifyOutcome(name: string, answer: JevAnswer, thresholds: JevThresholds) {
  const now = getAnyPlugin(name);
  const base = getBasePlugin(name);
  const override = getOverride(name);
  const jevCat = jevCategory(answer, thresholds);
  const category = override?.category
    ? { value: override.category, source: 'curated' }
    : jevCat
      ? { value: jevCat, source: 'jev' }
      : { value: base?.category ?? null, source: 'rules' };
  const verdict = pluginVerdict(
    { pluginP: answer.pluginP, manifestSignal: Boolean(base?.opencode) && !base?.opencodeInferred && !base?.opencodeFromCode, curated: override?.isPlugin },
    thresholds,
  );
  return {
    thresholds,
    category: {
      before: now?.category ?? null,
      after: category.value,
      source: category.source,
      jevPick: answer.category,
      jevP: answer.categoryP,
      changed: (now?.category ?? null) !== category.value,
    },
    plugin: {
      before: now?.pluginCheck ?? 'unknown',
      after: verdict,
      p: answer.pluginP,
      manifestSignal: Boolean(base?.opencode) && !base?.opencodeInferred && !base?.opencodeFromCode,
      changed: (now?.pluginCheck ?? 'unknown') !== verdict,
    },
  };
}

/** Runs left `running` by a server that stopped: no heartbeat for a while and not ours. */
async function markStaleRuns() {
  const cutoff = new Date(Date.now() - STALE_MS);
  const db = getDb();
  const rows = await db.select().from(jevRuns).where(eq(jevRuns.status, 'running'));
  for (const r of rows) {
    if (r.id === activeRunId() || r.heartbeatAt > cutoff) continue;
    await db
      .update(jevRuns)
      .set({ status: 'interrupted', finishedAt: new Date(), error: r.error ?? 'The server stopped during this run.' })
      .where(eq(jevRuns.id, r.id));
  }
}

export async function latestJevRun() {
  await markStaleRuns();
  const [run] = await getDb().select().from(jevRuns).orderBy(desc(jevRuns.startedAt)).limit(1);
  return run ?? null;
}
