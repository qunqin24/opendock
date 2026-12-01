/**
 * Server start (Node only): apply database migrations, make sure an admin
 * account exists and start the data refresh scheduler. The public site runs on the JSON snapshot alone when
 * no database is configured, so this only runs with DATABASE_URL set.
 *
 * Until this has succeeded /api/health answers 503 (lib/setup-state.ts), so a
 * deploy does not accept a release whose admin cannot work. A failure is
 * retried every 30 seconds (the database may just be starting).
 */
import path from 'node:path';
import { runMigrations } from '@opendock/db';
import { ensureAdmin } from './lib/auth/bootstrap';
import { repoDir } from './lib/paths';
import { setSetupState } from './lib/setup-state';

const folder = process.env.OPENDOCK_MIGRATIONS_DIR ?? path.join(repoDir(), 'packages/db/drizzle');
const RETRY_MS = 30_000;

async function setup() {
  try {
    await runMigrations(folder);
    await ensureAdmin();
    // The daily data refresh (replaces the GitHub Actions crawl once this app serves the site).
    const { startRefreshScheduler } = await import('./lib/refresh/scheduler');
    startRefreshScheduler();
    setSetupState({ status: 'ok' });
  } catch (error) {
    console.error(`[opendock] database setup failed, retrying in ${RETRY_MS / 1000}s:`, error);
    setSetupState({ status: 'failed', error: error instanceof Error ? error.message : String(error) });
    setTimeout(setup, RETRY_MS).unref();
  }
}

await setup();
