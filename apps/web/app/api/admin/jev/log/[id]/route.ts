import { getDb, jevLog } from '@opendock/db';
import { eq } from 'drizzle-orm';
import { fail, json, requireAdmin } from '@/lib/api';

/** One Jev call in full: what was sent, the raw answers, the outcome, usage. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id)) return fail(404, 'No such log entry.');
  const [row] = await getDb().select().from(jevLog).where(eq(jevLog.id, id));
  if (!row) return fail(404, 'No such log entry.');
  return json({ ...row, createdAt: row.createdAt.toISOString() });
}
