import { getDb, refreshRuns } from '@opendock/db';
import { eq } from 'drizzle-orm';
import { type NextRequest } from 'next/server';
import { fail, json, requireAdmin } from '@/lib/api';
import { activeRefreshId } from '@/lib/refresh/runner';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Returns one refresh run including its full stored log output. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!UUID_RE.test(id)) return fail(404, 'No such refresh run.');
  const [run] = await getDb().select().from(refreshRuns).where(eq(refreshRuns.id, id)).limit(1);
  if (!run) return fail(404, 'No such refresh run.');
  return json({
    id: run.id,
    status: run.status,
    trigger: run.trigger,
    step: run.step,
    summary: run.summary,
    error: run.error,
    log: run.log,
    startedAt: run.startedAt.toISOString(),
    heartbeatAt: run.heartbeatAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    active: run.id === activeRefreshId(),
  });
}
