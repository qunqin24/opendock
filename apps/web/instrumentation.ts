/**
 * Runs once when the server starts. The Node work lives in Node-only modules
 * so the Edge bundle (used by the locale proxy) never sees it.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  // Fill an empty OPENDOCK_HOME before the first request reads from it.
  const { seedDataDirs } = await import('./lib/seed-data');
  await seedDataDirs().catch((error) => console.error('[opendock] could not seed the data directory:', error));
  if (process.env.DATABASE_URL) await import('./instrumentation-node');
}
