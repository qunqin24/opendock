import { getDb, jevLog } from '@opendock/db';
import { and, desc, eq, ilike, isNotNull, sql, type SQL } from 'drizzle-orm';
import { type NextRequest } from 'next/server';
import { json, requireAdmin } from '@/lib/api';

const KINDS = ['classify', 'category_request', 'submission'] as const;
type Kind = (typeof KINDS)[number];

/**
 * The Jev log, newest first. Filters: kind, package (substring), run id,
 * and what happened: `changed` (category or plugin verdict changed),
 * `review` (sent to review), `hidden` (judged not a plugin), `error`.
 */
export async function GET(req: NextRequest) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const sp = req.nextUrl.searchParams;
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const pageSize = Math.min(100, Math.max(10, Number(sp.get('pageSize')) || 50));

  const where: SQL[] = [];
  const kind = sp.get('kind') as Kind | null;
  if (kind && KINDS.includes(kind)) where.push(eq(jevLog.kind, kind));
  const q = sp.get('q')?.trim().slice(0, 100);
  if (q) where.push(ilike(jevLog.packageName, `%${q.replace(/[%_\\]/g, '\\$&')}%`));
  const runId = sp.get('run');
  if (runId && /^[0-9a-f-]{36}$/i.test(runId)) where.push(eq(jevLog.runId, runId));
  switch (sp.get('outcome')) {
    case 'changed':
      where.push(sql`(${jevLog.outcome}->'category'->>'changed' = 'true' or ${jevLog.outcome}->'plugin'->>'changed' = 'true')`);
      break;
    case 'review':
      where.push(sql`(${jevLog.outcome}->'plugin'->>'after' = 'review' or ${jevLog.outcome}->>'decision' = 'review')`);
      break;
    case 'hidden':
      where.push(sql`(${jevLog.outcome}->'plugin'->>'after' = 'no' or ${jevLog.outcome}->>'decision' = 'rejected')`);
      break;
    case 'error':
      where.push(isNotNull(jevLog.error));
      break;
  }
  const filter = where.length ? and(...where) : undefined;

  const db = getDb();
  const [rows, [totals]] = await Promise.all([
    db
      .select({
        id: jevLog.id,
        kind: jevLog.kind,
        packageName: jevLog.packageName,
        version: jevLog.version,
        runId: jevLog.runId,
        model: jevLog.model,
        outcome: jevLog.outcome,
        inputTokens: jevLog.inputTokens,
        cost: jevLog.cost,
        durationMs: jevLog.durationMs,
        error: jevLog.error,
        createdAt: jevLog.createdAt,
      })
      .from(jevLog)
      .where(filter)
      .orderBy(desc(jevLog.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db
      .select({
        n: sql<number>`count(*)::int`,
        tokens: sql<number>`coalesce(sum(${jevLog.inputTokens}), 0)::int`,
        cost: sql<number>`coalesce(sum(${jevLog.cost}), 0)::float`,
        allowance: sql<number>`coalesce(sum(${jevLog.allowance}), 0)::float`,
      })
      .from(jevLog)
      .where(filter),
  ]);
  return json({
    total: totals.n,
    sums: { inputTokens: totals.tokens, cost: totals.cost, allowance: totals.allowance },
    page,
    pageSize,
    items: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
  });
}
