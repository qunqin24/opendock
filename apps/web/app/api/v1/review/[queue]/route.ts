import { type NextRequest } from 'next/server';
import { body, fail, json } from '@/lib/api';
import { requireApiKey } from '@/lib/api-keys';
import { pageArgs, viaKey } from '@/lib/api-v1';
import { countPendingRequests, listPendingRequests } from '@/lib/category-requests';
import { getAnyPlugin, getCategory, type ReviewType } from '@/lib/data';
import { applyBulk, MAX_NAMES } from '@/lib/override-actions';
import { syncOverrides } from '@/lib/overrides';
import { reviewPage } from '@/lib/review';
import { countPendingSubmissions, listPendingSubmissions } from '@/lib/submissions';

/**
 * GET  /api/v1/review/{plugins|categories|excluded|submissions|category-requests}
 * POST /api/v1/review/{plugins|excluded}   { decisions: [{ name, isPlugin }] }
 * POST /api/v1/review/categories          { decisions: [{ name, category }] }
 * Submissions and category requests are decided one at a time:
 * POST /api/v1/review/{submissions|category-requests}/{id}.
 */
const PLUGIN_QUEUES: Record<string, ReviewType> = { plugins: 'plugin', categories: 'category', excluded: 'excluded' };

type Params = { params: Promise<{ queue: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const actor = await requireApiKey(req, 'review');
  if (actor instanceof Response) return actor;
  await syncOverrides();
  const { queue } = await params;
  const sp = req.nextUrl.searchParams;
  const { page, pageSize, q } = pageArgs(sp);
  const type = PLUGIN_QUEUES[queue];
  if (type) return json(reviewPage(type, { q, page, pageSize, readme: sp.get('readme') === '1' }));
  if (queue === 'submissions') {
    const [total, items] = await Promise.all([countPendingSubmissions(q), listPendingSubmissions(page, pageSize, q)]);
    return json({ type: 'submissions', total, page, pageSize, items });
  }
  if (queue === 'category-requests') {
    const [total, items] = await Promise.all([countPendingRequests(q), listPendingRequests(page, pageSize, q)]);
    return json({ type: 'category-requests', total, page, pageSize, items });
  }
  return fail(404, 'Unknown review queue.');
}

type Decision = { name?: unknown; isPlugin?: unknown; category?: unknown };

export async function POST(req: NextRequest, { params }: Params) {
  const actor = await requireApiKey(req, 'review');
  if (actor instanceof Response) return actor;
  await syncOverrides();
  const { queue } = await params;
  const type = PLUGIN_QUEUES[queue];
  if (!type) return fail(404, queue === 'submissions' || queue === 'category-requests' ? 'Decide these one at a time: POST …/{id}.' : 'Unknown review queue.');

  const input = await body<{ decisions?: unknown }>(req);
  const decisions = Array.isArray(input?.decisions) ? (input.decisions as Decision[]) : null;
  if (!decisions || decisions.length === 0 || decisions.length > MAX_NAMES) return fail(400, `Send between 1 and ${MAX_NAMES} decisions.`);

  // Group the decisions into bulk actions; validate everything before applying anything.
  const groups = new Map<string, { action: 'confirm-plugin' | 'exclude-plugin' | 'category'; category?: string; names: string[] }>();
  for (const d of decisions) {
    const name = typeof d?.name === 'string' ? d.name.trim() : '';
    if (!name || !getAnyPlugin(name)) return fail(404, `No such plugin: ${name || '(missing name)'}.`);
    let key: string;
    if (type === 'category') {
      const category = typeof d.category === 'string' ? d.category : '';
      if (!getCategory(category)) return fail(400, `Unknown category for ${name}. See /api/v1/categories.`);
      key = `category:${category}`;
      if (!groups.has(key)) groups.set(key, { action: 'category', category, names: [] });
    } else {
      if (typeof d.isPlugin !== 'boolean') return fail(400, `isPlugin must be true or false for ${name}.`);
      key = d.isPlugin ? 'confirm' : 'exclude';
      if (!groups.has(key)) groups.set(key, { action: d.isPlugin ? 'confirm-plugin' : 'exclude-plugin', names: [] });
    }
    groups.get(key)!.names.push(name);
  }

  for (const g of groups.values()) {
    const error = await applyBulk({
      names: [...new Set(g.names)],
      action: g.action,
      category: g.category,
      // Keeping the current category is a decision too: the plugin leaves the queue.
      explicit: g.action === 'category',
      userId: actor.userId,
      via: viaKey(actor.keyName),
    });
    if (error) return fail(error.status, error.error);
  }
  return json({ applied: decisions.length });
}
