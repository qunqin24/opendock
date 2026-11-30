import { auditLog, getDb, users } from '@opendock/db';
import { and, count, desc, eq, ilike, or, type SQL } from 'drizzle-orm';
import { type NextRequest } from 'next/server';
import { json, requireAdmin } from '@/lib/api';

/** Paginated admin and automation audit log, newest first. */
export async function GET(req: NextRequest) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const sp = req.nextUrl.searchParams;
  const action = sp.get('action')?.trim() || undefined;
  const q = sp.get('q')?.trim().slice(0, 100) || undefined;
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const pageSize = Math.min(100, Math.max(10, Number(sp.get('pageSize')) || 30));

  const conditions: SQL[] = [];
  if (action) conditions.push(eq(auditLog.action, action));
  if (q) {
    const pattern = `%${q}%`;
    conditions.push(or(ilike(auditLog.target, pattern), ilike(auditLog.action, pattern))!);
  }
  const where = conditions.length ? and(...conditions) : undefined;

  const db = getDb();
  const [countRow, rows, actionRows] = await Promise.all([
    db.select({ n: count() }).from(auditLog).where(where).then((r) => r[0]),
    db
      .select({ log: auditLog, username: users.username })
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.userId))
      .where(where)
      .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.selectDistinct({ action: auditLog.action }).from(auditLog).orderBy(auditLog.action),
  ]);

  return json({
    total: countRow?.n ?? 0,
    page,
    pageSize,
    actions: actionRows.map((a) => a.action),
    items: rows.map(({ log, username }) => ({
      id: log.id,
      action: log.action,
      target: log.target,
      detail: log.detail,
      username,
      createdAt: log.createdAt.toISOString(),
    })),
  });
}
