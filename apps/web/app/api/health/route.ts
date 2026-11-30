import { getDb, hasDatabase } from '@opendock/db';
import { sql } from 'drizzle-orm';
import { getMeta } from '@/lib/data';
import { APP_COMMIT, APP_VERSION } from '@/lib/version';

export const dynamic = 'force-dynamic';

/**
 * Liveness for Docker and load balancers: 200 when the snapshot loads and,
 * if a database is configured, it answers. 503 otherwise.
 */
export async function GET() {
  let snapshot: { generatedAt: string; plugins: number } | null = null;
  let database: 'ok' | 'down' | 'none' = 'none';
  try {
    const meta = getMeta();
    snapshot = { generatedAt: meta.generatedAt, plugins: meta.total };
  } catch {}
  if (hasDatabase()) {
    try {
      await Promise.race([
        getDb().execute(sql`select 1`),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
      ]);
      database = 'ok';
    } catch {
      database = 'down';
    }
  }
  const ok = snapshot !== null && database !== 'down';
  return Response.json({ ok, version: APP_VERSION, commit: APP_COMMIT, snapshot, database }, { status: ok ? 200 : 503, headers: { 'cache-control': 'no-store' } });
}
