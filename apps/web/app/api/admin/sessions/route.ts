import { auditLog, getDb, sessions } from '@opendock/db';
import { and, desc, eq, gt, ne } from 'drizzle-orm';
import { json, requireAdmin } from '@/lib/api';
import { currentSessionId } from '@/lib/auth/session';

/** Lists active sessions for the signed-in admin. */
export async function GET() {
  const user = await requireAdmin({ allowKey: false, allowPasswordChange: true });
  if (user instanceof Response) return user;
  const currentId = await currentSessionId();
  const rows = await getDb()
    .select({ id: sessions.id, createdAt: sessions.createdAt, expiresAt: sessions.expiresAt })
    .from(sessions)
    .where(and(eq(sessions.userId, user.id), gt(sessions.expiresAt, new Date())))
    .orderBy(desc(sessions.createdAt));

  return json({
    items: rows.map((r) => ({
      idPrefix: r.id.slice(0, 8),
      current: r.id === currentId,
      createdAt: r.createdAt.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
    })),
  });
}

/** Signs out every other active session belonging to the signed-in admin. */
export async function DELETE() {
  const user = await requireAdmin({ allowKey: false, allowPasswordChange: true });
  if (user instanceof Response) return user;
  const currentId = await currentSessionId();
  const db = getDb();
  const where = currentId
    ? and(eq(sessions.userId, user.id), ne(sessions.id, currentId))
    : eq(sessions.userId, user.id);
  const deleted = await db.delete(sessions).where(where).returning({ id: sessions.id });
  await db.insert(auditLog).values({
    userId: user.id,
    action: 'sessions.revoked_others',
    target: user.username,
    detail: { revoked: deleted.length },
  });
  return json({ revoked: deleted.length });
}
