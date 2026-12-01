/**
 * Data error reports: someone tells us a plugin's downloads, version,
 * description … are wrong. They wait in the admin review page (Community →
 * Data reports) until a reviewer fixes the data and resolves them, or
 * dismisses them. Category changes have their own Jev-judged form.
 */
import { auditLog, dataReports, getDb } from '@opendock/db';
import { and, count, desc, eq, gte, ilike, or } from 'drizzle-orm';
import { pluginFromUrl } from './category-requests';
import { getAnyPlugin } from './data';

export const REPORT_FIELDS = ['downloads', 'stars', 'version', 'description', 'category', 'author', 'not-plugin', 'other'] as const;
export type ReportField = (typeof REPORT_FIELDS)[number];

export const DETAILS_MIN = 10;
export const DETAILS_MAX = 2000;
/** Open reports per plugin in a day, so one page cannot flood the queue. */
const PER_PLUGIN_PER_DAY = 5;

type ReportError = { error: string; status: number };

export async function submitDataReport(
  input: { url?: unknown; field?: unknown; details?: unknown },
  requestHost: string | null,
): Promise<{ id: string; plugin: { name: string; slug: string; title: string } } | ReportError> {
  const plugin = typeof input.url === 'string' ? pluginFromUrl(input.url, requestHost) : null;
  if (!plugin) return { error: 'Paste the URL of a plugin page on OpenDock.', status: 400 };
  const field = REPORT_FIELDS.find((f) => f === input.field);
  if (!field) return { error: 'Choose what is wrong.', status: 400 };
  const details = typeof input.details === 'string' ? input.details.trim() : '';
  if (details.length < DETAILS_MIN || details.length > DETAILS_MAX) return { error: `Describe the problem in ${DETAILS_MIN} to ${DETAILS_MAX} characters.`, status: 400 };

  const db = getDb();
  const since = new Date(Date.now() - 86_400_000);
  const [{ n }] = await db
    .select({ n: count() })
    .from(dataReports)
    .where(and(eq(dataReports.packageName, plugin.name), gte(dataReports.createdAt, since)));
  if (n >= PER_PLUGIN_PER_DAY) return { error: 'Too many reports for this plugin today. Try again tomorrow.', status: 429 };

  const [row] = await db.insert(dataReports).values({ packageName: plugin.name, field, details }).returning({ id: dataReports.id });
  await db.insert(auditLog).values({ action: 'data-report.created', target: plugin.name, detail: { id: row.id, field } });
  return { id: row.id, plugin: { name: plugin.name, slug: plugin.slug, title: plugin.title || plugin.name } };
}

const openWhere = (q?: string) =>
  q
    ? and(eq(dataReports.status, 'open'), or(ilike(dataReports.packageName, `%${q}%`), ilike(dataReports.details, `%${q}%`)))
    : eq(dataReports.status, 'open');

export async function countOpenReports(q?: string): Promise<number> {
  const [{ n }] = await getDb().select({ n: count() }).from(dataReports).where(openWhere(q));
  return n;
}

/** Open reports, newest first, with what the site shows now for the plugin. */
export async function listOpenReports(page: number, pageSize: number, q?: string) {
  const rows = await getDb()
    .select()
    .from(dataReports)
    .where(openWhere(q))
    .orderBy(desc(dataReports.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return rows.map((r) => {
    const p = getAnyPlugin(r.packageName);
    return {
      id: r.id,
      packageName: r.packageName,
      slug: p?.slug ?? null,
      title: p?.title || r.packageName,
      field: r.field,
      details: r.details,
      createdAt: r.createdAt.toISOString(),
      // The values the report is probably about, to compare at a glance.
      current: p
        ? {
            version: p.version,
            downloadsMonth: p.downloadsMonth,
            stars: p.starsCredited,
            category: p.category,
            owner: p.owner,
            description: p.description,
            npmUrl: p.npmUrl,
            repoUrl: p.repoUrl,
          }
        : null,
    };
  });
}

export async function decideReport(id: string, decision: 'resolved' | 'dismissed', userId: string | null, note?: string | null): Promise<ReportError | null> {
  const db = getDb();
  const [row] = await db.select().from(dataReports).where(eq(dataReports.id, id));
  if (!row) return { error: 'No such report.', status: 404 };
  if (row.status !== 'open') return { error: 'This report was already handled.', status: 409 };
  await db
    .update(dataReports)
    .set({ status: decision, note: note?.trim().slice(0, 500) || null, decidedAt: new Date(), decidedBy: userId })
    .where(eq(dataReports.id, id));
  await db.insert(auditLog).values({ userId, action: `data-report.${decision}`, target: row.packageName, detail: { id, field: row.field, note: note ?? undefined } });
  return null;
}
