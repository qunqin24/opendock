import { getDb, refreshRuns } from '@opendock/db';
import { and, desc, eq } from 'drizzle-orm';
import { startPipeline } from '../pipeline';
import { loadRefreshSettings } from './settings';

/**
 * Starts the daily data refresh at the time set in the admin (UTC). Checks
 * once a minute; a server that was down at that time catches up when it
 * starts again the same day. Started once per process from instrumentation.
 */
const TICK_MS = 60_000;
const shared = globalThis as typeof globalThis & { __opendockRefreshScheduler?: NodeJS.Timeout };

export function startRefreshScheduler() {
  if (shared.__opendockRefreshScheduler) return;
  shared.__opendockRefreshScheduler = setInterval(() => void tick(), TICK_MS);
  // Give the server a moment to finish starting before the first check.
  setTimeout(() => void tick(), 15_000);
}

async function tick() {
  try {
    const settings = await loadRefreshSettings();
    // Without a GitHub token the run cannot start; the admin page says so.
    if (!settings.enabled || !settings.githubToken) return;
    const now = new Date();
    const slot = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), settings.hourUtc, settings.minuteUtc));
    if (now < slot) return;
    const [last] = await getDb()
      .select({ startedAt: refreshRuns.startedAt })
      .from(refreshRuns)
      .where(and(eq(refreshRuns.trigger, 'schedule')))
      .orderBy(desc(refreshRuns.startedAt))
      .limit(1);
    if (last && last.startedAt >= slot) return;
    const result = await startPipeline('schedule', null);
    if ('error' in result && result.status !== 409) console.error('[opendock] scheduled refresh did not start:', result.error);
  } catch (error) {
    console.error('[opendock] refresh scheduler:', error);
  }
}
