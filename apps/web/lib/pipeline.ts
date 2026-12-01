/**
 * The daily data pipeline, one step after the other:
 *
 *   1. refresh       crawl npm and GitHub, publish the new snapshot
 *   2. jev           Jev classifies packages without a current answer
 *   3. jev-retry     after a pause, Jev tries again the packages that failed
 *                    in step 2 (429, timeouts …) at half the concurrency;
 *                    what fails twice goes to the review queue (lib/data.ts)
 *   4. translations  translate every missing description
 *
 * The schedule and "Run now" in the admin start it; steps 2–4 can be turned
 * off in the refresh settings and are skipped when they cannot run (no Jev
 * key, a Jev run already going). State lives in memory, like the steps'.
 */
import { auditLog, getDb, jevRuns, refreshRuns } from '@opendock/db';
import { eq } from 'drizzle-orm';
import { setTimeout as delay } from 'node:timers/promises';
import { activeRunId, cancelJevRun, startJevRun } from './jev/runner';
import { loadJevSettings } from './jev/settings';
import { cancelRefresh, startRefresh, type RefreshTrigger } from './refresh/runner';
import { loadRefreshSettings } from './refresh/settings';
import { cancelTranslations, startTranslations } from './translations/runner';

export type StepName = 'refresh' | 'jev' | 'jev-retry' | 'translations';
type StepStatus = 'pending' | 'running' | 'done' | 'failed' | 'skipped' | 'cancelled';
type Step = { name: StepName; status: StepStatus; detail: string | null; startedAt: string | null; finishedAt: string | null };
type Pipeline = {
  trigger: RefreshTrigger;
  status: 'running' | 'done' | 'failed' | 'cancelled';
  startedAt: string;
  finishedAt: string | null;
  steps: Step[];
  cancelled: boolean;
  current: StepName | null;
};

/** Pause before the second Jev round, so a rate limit can reset. */
const RETRY_PAUSE_MS = 3 * 60_000;

const shared = globalThis as typeof globalThis & { __opendockPipeline?: Pipeline };

export const pipelineRunning = () => shared.__opendockPipeline?.status === 'running';

export async function startPipeline(
  trigger: RefreshTrigger,
  userId: string | null,
  { refreshOnly = false }: { refreshOnly?: boolean } = {},
): Promise<{ id: string } | { error: string; status: number }> {
  if (pipelineRunning()) return { error: 'A refresh is already running.', status: 409 };
  const refresh = await startRefresh(trigger, userId);
  if ('error' in refresh) return refresh;

  const now = new Date().toISOString();
  const step = (name: StepName): Step => ({ name, status: 'pending', detail: null, startedAt: null, finishedAt: null });
  const p: Pipeline = {
    trigger,
    status: 'running',
    startedAt: now,
    finishedAt: null,
    steps: [{ ...step('refresh'), status: 'running', startedAt: now }, step('jev'), step('jev-retry'), step('translations')],
    cancelled: false,
    current: 'refresh',
  };
  shared.__opendockPipeline = p;
  void run(p, refresh.id, refresh.done, userId, refreshOnly).catch((error) => {
    console.error('[opendock] pipeline:', error);
    p.status = 'failed';
    p.finishedAt = new Date().toISOString();
  });
  return { id: refresh.id };
}

export function cancelPipeline(): boolean {
  const p = shared.__opendockPipeline;
  if (!p || p.status !== 'running') return cancelRefresh();
  p.cancelled = true;
  if (p.current === 'refresh') cancelRefresh();
  else if (p.current === 'jev' || p.current === 'jev-retry') cancelJevRun();
  else if (p.current === 'translations') cancelTranslations();
  return true;
}

export function pipelineStatus() {
  const p = shared.__opendockPipeline;
  return p ? { trigger: p.trigger, status: p.status, startedAt: p.startedAt, finishedAt: p.finishedAt, steps: p.steps } : null;
}

async function run(p: Pipeline, refreshId: string, refreshDone: Promise<void>, userId: string | null, refreshOnly: boolean) {
  const get = (name: StepName) => p.steps.find((s) => s.name === name)!;
  const begin = (name: StepName) => {
    p.current = name;
    Object.assign(get(name), { status: 'running', startedAt: new Date().toISOString() });
  };
  const end = (name: StepName, status: StepStatus, detail: string | null = null) => {
    Object.assign(get(name), { status, detail, finishedAt: new Date().toISOString() });
    if (!get(name).startedAt) get(name).startedAt = get(name).finishedAt;
  };
  const skipRest = (detail: string) => {
    for (const s of p.steps) if (s.status === 'pending') Object.assign(s, { status: 'skipped', detail });
  };

  // 1. refresh
  await refreshDone;
  const [row] = await getDb().select({ status: refreshRuns.status, error: refreshRuns.error }).from(refreshRuns).where(eq(refreshRuns.id, refreshId));
  const refreshStatus = row?.status === 'done' ? 'done' : row?.status === 'cancelled' ? 'cancelled' : 'failed';
  end('refresh', refreshStatus, row?.error ?? null);
  if (refreshStatus !== 'done' || refreshOnly || p.cancelled) {
    skipRest(refreshOnly ? 'refresh only' : 'refresh did not finish');
    return finish(p, refreshStatus === 'done' && !p.cancelled ? 'done' : p.cancelled ? 'cancelled' : 'failed', userId);
  }

  const settings = await loadRefreshSettings();
  const jev = await loadJevSettings();

  // 2 + 3. Jev, with one retry round for what failed.
  if (!settings.pipelineJev) {
    end('jev', 'skipped', 'turned off');
    end('jev-retry', 'skipped', 'turned off');
  } else if (!jev.apiKey) {
    end('jev', 'skipped', 'no Jev API key');
    end('jev-retry', 'skipped', 'no Jev API key');
  } else if (activeRunId()) {
    end('jev', 'skipped', 'a Jev run is already in progress');
    end('jev-retry', 'skipped', 'a Jev run is already in progress');
  } else {
    begin('jev');
    const first = await jevRound(null);
    end('jev', first.status, first.detail);
    if (p.cancelled) return finish(p, 'cancelled', userId, skipRest);
    if (first.status !== 'done' && first.status !== 'failed') {
      end('jev-retry', 'skipped', 'the first round did not finish');
    } else if (!first.failed.length) {
      end('jev-retry', 'skipped', 'nothing failed');
    } else {
      begin('jev-retry');
      await delay(RETRY_PAUSE_MS);
      if (p.cancelled) return finish(p, 'cancelled', userId, skipRest);
      const second = await jevRound(first.failed, Math.max(1, Math.floor(jev.concurrency / 2)));
      end(
        'jev-retry',
        second.status,
        second.started ? `${first.failed.length} retried, ${second.failed.length} still failing → review queue` : second.detail,
      );
    }
  }
  if (p.cancelled) return finish(p, 'cancelled', userId, skipRest);

  // 4. translations
  if (!settings.pipelineTranslations) {
    end('translations', 'skipped', 'turned off');
  } else {
    begin('translations');
    const started = startTranslations(userId);
    if ('error' in started) end('translations', 'skipped', started.error);
    else {
      const status = await started.done;
      end('translations', status === 'cancelled' ? 'cancelled' : status === 'failed' ? 'failed' : 'done');
    }
  }
  if (p.cancelled) return finish(p, 'cancelled', userId);
  // A failed first Jev round that the retry round completed counts as done;
  // any other failed step fails the pipeline (and its audit entry).
  const failed = p.steps.some((s) => s.status === 'failed' && !(s.name === 'jev' && get('jev-retry').status === 'done'));
  return finish(p, failed ? 'failed' : 'done', userId);

  async function jevRound(names: string[] | null, concurrency?: number) {
    const started = await startJevRun('missing', userId, { ...(names ? { names } : {}), ...(concurrency ? { concurrency } : {}) });
    if ('error' in started) return { status: 'skipped' as const, detail: started.error, failed: [] as string[], started: false };
    const result = await started.done;
    const [r] = await getDb().select({ asked: jevRuns.asked, cached: jevRuns.cached, failed: jevRuns.failed }).from(jevRuns).where(eq(jevRuns.id, started.id));
    const detail = r ? `${r.asked} asked, ${r.cached} cached, ${r.failed} failed` : null;
    return { status: result.status, detail, failed: result.failed, started: true };
  }
}

async function finish(p: Pipeline, status: Pipeline['status'], userId: string | null, skipRest?: (detail: string) => void) {
  skipRest?.('cancelled');
  p.status = status;
  p.current = null;
  p.finishedAt = new Date().toISOString();
  await getDb()
    .insert(auditLog)
    .values({ userId, action: `pipeline.${status}`, detail: { trigger: p.trigger, steps: p.steps.map((s) => ({ step: s.name, status: s.status, detail: s.detail })) } })
    .catch(() => {});
}
