import { getDb, hasDatabase, jevFailures, jevResults, pluginOverrides, pluginSubmissions } from '@opendock/db';
import { JEV_PROMPT_VERSION } from '@opendock/core/jev';
import { eq, gte } from 'drizzle-orm';
import { setExtras, setJev, setJevFailures, setOverrides, type JevAnswerView, type Override, type Plugin } from './data.ts';
import { loadJevSettings } from './jev/settings.ts';

const MAX_AGE_MS = 15_000;
/** Proxy and SSR can have separate module instances. Reuse the last complete
 * result per process, applying it once to each instance's local data view. */
type Result = Awaited<ReturnType<typeof readOverrides>>;
type Cache = { loadedAt: number; failed: boolean; result?: Result; inflight?: Promise<void> };
const shared = globalThis as typeof globalThis & { __opendockOverrides?: Cache };
const cache: Cache = shared.__opendockOverrides ??= { loadedAt: 0, failed: false };
let applied: Result | undefined;

export function overrideStatus() {
  if (!hasDatabase()) return 'disabled';
  if (!applied) return 'unavailable';
  return cache.failed || applied !== cache.result ? 'stale' : 'current';
}

/** Failed Jev runs before a package goes to the review queue. */
export const JEV_FAILURES_TO_REVIEW = 2;

async function readOverrides() {
  const db = getDb();
  const [rows, answers, settings, accepted, failures] = await Promise.all([
    db.select().from(pluginOverrides),
    // Answers to an older prompt are ignored until a run asks again.
    db.select().from(jevResults).where(eq(jevResults.promptVersion, JEV_PROMPT_VERSION)),
    loadJevSettings(),
    // Listed from a maintainer submission, until the crawl picks them up.
    db
      .select({ record: pluginSubmissions.record, readme: pluginSubmissions.readme })
      .from(pluginSubmissions)
      .where(eq(pluginSubmissions.status, 'accepted')),
    // Two Jev runs in a row could not answer: a person decides (review queue).
    db.select().from(jevFailures).where(gte(jevFailures.attempts, JEV_FAILURES_TO_REVIEW)),
  ]);
  // Only the thresholds belong in the cache, never the settings credentials.
  return {
    failures: new Map(failures.map((f) => [f.packageName, { error: f.lastError ?? 'Jev did not answer.', version: f.version }])),
    extras: accepted.map((a) => a.record as Plugin),
    readmes: new Map(accepted.filter((a) => a.readme).map((a) => [(a.record as Plugin).slug, a.readme as string])),
    overrides: new Map<string, Override>(rows.map((r) => [r.packageName, {
      category: r.category, featured: r.featured, blocked: r.blocked, isPlugin: r.isPlugin,
      title: r.title, descriptionZh: r.descriptionZh,
    }])),
    answers: new Map<string, JevAnswerView>(answers.map((a) => [
      a.packageName, { category: a.category, categoryP: a.categoryP, pluginP: a.pluginP, version: a.version },
    ])),
    thresholds: settings.thresholds,
  };
}

export async function syncOverrides(): Promise<void> {
  if (!hasDatabase()) return;
  if (Date.now() - cache.loadedAt >= MAX_AGE_MS) {
    cache.inflight ??= readOverrides().then((result) => {
      cache.result = result;
      cache.failed = false;
    }).catch((error) => {
      cache.failed = true;
      console.error('[opendock] could not load overrides, keeping the previous ones:', error);
    }).finally(() => {
      cache.loadedAt = Date.now(); // do not hammer a failing database
      cache.inflight = undefined;
    });
    await cache.inflight;
  }
  const result = cache.result;
  if (!result || result === applied) return;
  setJevFailures(result.failures);
  setExtras(result.extras, result.readmes);
  setOverrides(result.overrides);
  setJev(result.answers, result.thresholds);
  applied = result;
}

export async function reloadOverrides(): Promise<void> {
  cache.loadedAt = 0;
  await syncOverrides();
}
