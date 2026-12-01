import { auditLog, categoryAppeals, getDb, pluginOverrides } from '@opendock/db';
import { APPEAL_THRESHOLDS, askAppeal, judgeAppeal, type JevTrace } from '@opendock/core/jev';
import { and, eq, gt, ilike, or, sql } from 'drizzle-orm';
import { getAnyPlugin as getAnyPluginByName, getCategories, getCategory, getPlugin, getReadme, type Category, type Plugin } from './data';
import { jevLogRow, writeJevLog } from './jev/log';
import { loadJevSettings } from './jev/settings';
import { reloadOverrides } from './overrides';

/**
 * "My plugin is in the wrong category" requests from maintainers, made on
 * the public site. The plugin is named by its OpenDock page URL. Jev judges
 * each request from the package's own content: clear ones are applied or
 * turned down at once, the rest wait in the admin review queue.
 */

const SITE_HOSTS = ['opendock.net', 'www.opendock.net'];
/** `/plugins/x` or the same under any language prefix (`/zh/…`, `/ja/…`, `/pt-br/…`). */
const PAGE_PATH = /^(?:\/(?:zh|zh-tw|ja|ko|es|fr|de|pt-br|ru))?\/plugins\/([^/?#]+)\/?$/;

export const REASON_MIN = 20;
export const REASON_MAX = 1000;

/**
 * The plugin an OpenDock plugin page URL points at, or null. Only this
 * site's pages count: opendock.net, or the host the request came in on
 * (so local and preview deployments work).
 */
export function pluginFromUrl(input: string, requestHost: string | null): Plugin | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const hosts = new Set([...SITE_HOSTS, ...(requestHost ? [requestHost.toLowerCase()] : [])]);
  if (!hosts.has(url.host.toLowerCase())) return null;
  const slug = url.pathname.match(PAGE_PATH)?.[1];
  if (!slug) return null;
  return getPlugin(decodeURIComponent(slug).toLowerCase()) ?? null;
}

const view = (c: Category | undefined) => (c ? { id: c.id, label: c.labelEn, labelZh: c.label, icon: c.icon } : null);

export function describePlugin(p: Plugin) {
  return { name: p.name, slug: p.slug, title: p.title || p.name, category: view(getCategory(p.category)) };
}

export type RequestResult = {
  id: string;
  status: 'accepted' | 'rejected' | 'review';
  plugin: ReturnType<typeof describePlugin>;
  requested: ReturnType<typeof view>;
};

export type RequestError = { error: string; status: number };

/** Validates, asks Jev, stores the request and applies it when Jev is sure. */
export async function submitCategoryRequest(
  input: { url?: unknown; category?: unknown; reason?: unknown },
  requestHost: string | null,
): Promise<RequestResult | RequestError> {
  const plugin = typeof input.url === 'string' ? pluginFromUrl(input.url, requestHost) : null;
  if (!plugin) return { error: 'Paste the URL of a plugin page on OpenDock.', status: 400 };
  const requested = typeof input.category === 'string' ? getCategory(input.category) : undefined;
  if (!requested) return { error: 'Unknown category.', status: 400 };
  if (requested.id === plugin.category) return { error: 'The plugin is already in that category.', status: 400 };
  const reason = typeof input.reason === 'string' ? input.reason.trim().replace(/\s+\n/g, '\n') : '';
  if (reason.length < REASON_MIN || reason.length > REASON_MAX) {
    return { error: `Explain the change in ${REASON_MIN} to ${REASON_MAX} characters.`, status: 400 };
  }

  const db = getDb();
  // One open request per plugin, and at most three a day, so nobody can
  // keep rolling the dice on the same change.
  const dayAgo = new Date(Date.now() - 24 * 3600_000);
  const recent = await db
    .select({ status: categoryAppeals.status, count: sql<number>`count(*)::int` })
    .from(categoryAppeals)
    .where(and(eq(categoryAppeals.packageName, plugin.name), gt(categoryAppeals.createdAt, dayAgo)))
    .groupBy(categoryAppeals.status);
  if (recent.some((r) => r.status === 'review')) return { error: 'This plugin already has a request waiting for review.', status: 409 };
  if (recent.reduce((n, r) => n + r.count, 0) >= 3) return { error: 'Too many requests for this plugin today. Try again tomorrow.', status: 429 };

  const current = getCategory(plugin.category)!;
  const settings = await loadJevSettings();
  let status: 'accepted' | 'rejected' | 'review' = 'review';
  let answer: Awaited<ReturnType<typeof askAppeal>> | null = null;
  let error: string | null = null;
  let trace: JevTrace | null = null;
  if (settings.apiKey) {
    try {
      answer = await askAppeal(
        { ...plugin, readme: plugin.hasReadme ? getReadme(plugin.slug) : null },
        {
          reason,
          current,
          requested,
          categories: getCategories(),
          apiKey: settings.apiKey,
          endpoint: settings.endpoint,
          model: settings.model,
          retries: 2,
          timeoutMs: 20_000,
          onTrace: (t) => {
            trace = t;
          },
        },
      );
      status = judgeAppeal(answer);
    } catch (err) {
      // Jev down or out of allowance: a person decides instead.
      error = err instanceof Error ? err.message : String(err);
    }
  } else {
    error = 'No Jev API key configured';
  }

  const decided = status !== 'review';
  const [row] = await db
    .insert(categoryAppeals)
    .values({
      packageName: plugin.name,
      currentCategory: current.id,
      requestedCategory: requested.id,
      reason,
      status,
      requestedP: answer?.requestedP ?? null,
      currentP: answer?.currentP ?? null,
      jevCategory: answer?.category ?? null,
      jevCategoryP: answer?.categoryP ?? null,
      error,
      decidedAt: decided ? new Date() : null,
    })
    .returning({ id: categoryAppeals.id });

  if (status === 'accepted') await applyCategory(plugin.name, requested.id, row.id, null);
  if (trace) {
    await writeJevLog([
      jevLogRow({
        kind: 'category_request',
        packageName: plugin.name,
        version: plugin.version,
        refId: row.id,
        model: settings.model,
        trace,
        outcome: answer
          ? {
              decision: status,
              thresholds: APPEAL_THRESHOLDS,
              category: { before: current.id, requested: requested.id, after: status === 'accepted' ? requested.id : current.id, changed: status === 'accepted' },
              requestedP: answer.requestedP,
              currentP: answer.currentP,
              jevPick: answer.category,
              jevP: answer.categoryP,
            }
          : { decision: 'review', reason: 'error' },
      }),
    ]).catch((err) => console.error('[opendock] could not write the Jev log:', err));
  }
  await db.insert(auditLog).values({ action: `category-request.${status}`, target: plugin.name, detail: { id: row.id, from: current.id, to: requested.id, ...answer } });

  return { id: row.id, status, plugin: describePlugin(plugin), requested: view(requested) };
}

/** Sets the category override for an accepted request. */
type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Writes the category override; pass a transaction to make it part of a decision. */
async function writeCategory(db: Db | Tx, packageName: string, category: string, requestId: string, userId: string | null) {
  const values = { category, note: `Category request ${requestId}`, updatedAt: new Date(), updatedBy: userId };
  await db
    .insert(pluginOverrides)
    .values({ packageName, ...values })
    .onConflictDoUpdate({ target: pluginOverrides.packageName, set: values });
}

export async function applyCategory(packageName: string, category: string, requestId: string, userId: string | null) {
  await writeCategory(getDb(), packageName, category, requestId, userId);
  await reloadOverrides();
}

// ------------------------------------------------------------ admin

/** Requests Jev left to a person ('review'), plus ones it could not judge ('error'). */
const pending = sql`${categoryAppeals.status} in ('review', 'error')`;

const pendingWhere = (q?: string) => {
  const term = q?.trim();
  if (!term) return pending;
  const pattern = `%${term}%`;
  return and(pending, or(ilike(categoryAppeals.packageName, pattern), ilike(categoryAppeals.reason, pattern)));
};

export async function countPendingRequests(q?: string): Promise<number> {
  const [row] = await getDb().select({ n: sql<number>`count(*)::int` }).from(categoryAppeals).where(pendingWhere(q));
  return row?.n ?? 0;
}

export async function listPendingRequests(page: number, pageSize: number, q?: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(categoryAppeals)
    .where(pendingWhere(q))
    .orderBy(categoryAppeals.createdAt)
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return rows.map((r) => {
    const plugin = getAnyPluginByName(r.packageName);
    return {
      id: r.id,
      packageName: r.packageName,
      slug: plugin?.slug ?? null,
      title: plugin?.title || r.packageName,
      description: plugin?.description ?? null,
      // What the site shows now: may differ from when the request came in.
      category: view(plugin ? getCategory(plugin.category) : undefined),
      current: view(getCategory(r.currentCategory)),
      requested: view(getCategory(r.requestedCategory)),
      jevCategory: view(r.jevCategory ? getCategory(r.jevCategory) : undefined),
      jevCategoryP: r.jevCategoryP,
      requestedP: r.requestedP,
      currentP: r.currentP,
      reason: r.reason,
      error: r.error,
      createdAt: r.createdAt.toISOString(),
    };
  });
}

/** A reviewer accepts (applies the requested category) or rejects a waiting request. */
export async function decideRequest(
  id: string,
  decision: 'accept' | 'reject',
  userId: string | null,
): Promise<RequestError | null> {
  const status = decision === 'accept' ? 'accepted' : 'rejected';
  // One transaction, and the update only takes a request that is still
  // waiting: two reviewers cannot both decide it, and a failed override
  // write leaves it in the queue.
  const outcome = await getDb().transaction(async (tx) => {
    const [row] = await tx
      .update(categoryAppeals)
      .set({ status, decidedAt: new Date(), decidedBy: userId })
      .where(and(eq(categoryAppeals.id, id), pending))
      .returning();
    if (!row) {
      const [exists] = await tx.select({ id: categoryAppeals.id }).from(categoryAppeals).where(eq(categoryAppeals.id, id));
      return exists ? { error: 'This request was already decided.', status: 409 } : { error: 'No such request.', status: 404 };
    }
    if (status === 'accepted') await writeCategory(tx, row.packageName, row.requestedCategory, id, userId);
    await tx.insert(auditLog).values({ userId, action: `category-request.${status}`, target: row.packageName, detail: { id, to: row.requestedCategory } });
    return null;
  });
  if (!outcome && status === 'accepted') await reloadOverrides();
  return outcome;
}
