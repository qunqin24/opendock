import { getDb, hasDatabase, jevFailures, jevResults, pluginOverrides, pluginSubmissions } from '@opendock/db';
import { JEV_PROMPT_VERSION } from '@opendock/core/jev';
import { eq, gte } from 'drizzle-orm';
import { setExtras, setJev, setJevFailures, setOverrides, type JevAnswerView, type Override, type Plugin } from './data';
import { loadJevSettings } from './jev/settings';

const MAX_AGE_MS = 15_000;
let loadedAt = 0;
let inflight: Promise<void> | null = null;

/**
 * Pull admin overrides, Jev answers and Jev thresholds from the database
 * into the in-memory data layer.
 * Cheap to call on every request: it reloads at most every 15 seconds, and
 * right away after an admin change (`invalidateOverrides`). Without a
 * database the site simply runs on the snapshot.
 */
/** Failed Jev runs before a package goes to the review queue. */
export const JEV_FAILURES_TO_REVIEW = 2;

export async function syncOverrides(): Promise<void> {
  if (!hasDatabase() || Date.now() - loadedAt < MAX_AGE_MS) return;
  inflight ??= (async () => {
    try {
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
      setJevFailures(new Map(failures.map((f) => [f.packageName, { error: f.lastError ?? 'Jev did not answer.', version: f.version }])));
      const extras = accepted.map((a) => a.record as Plugin);
      setExtras(
        extras,
        new Map(accepted.filter((a) => a.readme).map((a) => [(a.record as Plugin).slug, a.readme as string])),
      );
      setOverrides(
        new Map<string, Override>(
          rows.map((r) => [
            r.packageName,
            {
              category: r.category,
              featured: r.featured,
              blocked: r.blocked,
              isPlugin: r.isPlugin,
              title: r.title,
              descriptionZh: r.descriptionZh,
            },
          ]),
        ),
      );
      setJev(
        new Map<string, JevAnswerView>(
          answers.map((a) => [a.packageName, { category: a.category, categoryP: a.categoryP, pluginP: a.pluginP, version: a.version }]),
        ),
        settings.thresholds,
      );
      loadedAt = Date.now();
    } catch (error) {
      console.error('[opendock] could not load overrides, keeping the previous ones:', error);
      loadedAt = Date.now(); // do not hammer a failing database
    }
  })().finally(() => {
    inflight = null;
  });
  await inflight;
}

export async function reloadOverrides(): Promise<void> {
  loadedAt = 0;
  await syncOverrides();
}
