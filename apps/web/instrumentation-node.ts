/**
 * Server start (Node only): apply database migrations, make sure an admin
 * account exists and start the data refresh scheduler. The public site runs on the JSON snapshot alone when
 * no database is configured, so this only runs with DATABASE_URL set.
 */
import path from 'node:path';
import { runMigrations } from '@opendock/db';
import { ensureAdmin } from './lib/auth/bootstrap';
import { repoDir } from './lib/paths';

const folder = process.env.OPENDOCK_MIGRATIONS_DIR ?? path.join(repoDir(), 'packages/db/drizzle');
try {
  await runMigrations(folder);
  await ensureAdmin();
  // The daily data refresh (replaces the GitHub Actions crawl once this app serves the site).
  const { startRefreshScheduler } = await import('./lib/refresh/scheduler');
  startRefreshScheduler();
} catch (error) {
  console.error('[opendock] database setup failed:', error);
}
