import { type NextRequest } from 'next/server';
import { body, fail, json, requireAdmin } from '@/lib/api';
import { applyBulk, checkNames, type BulkAction } from '@/lib/override-actions';

type Input = { names?: unknown; action?: unknown; category?: unknown };

/** Applies one curation action to many plugins at once (lib/override-actions). */
export async function POST(req: NextRequest) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const input = await body<Input>(req);
  if (!input) return fail(400, 'Expected a JSON body.');
  const names = checkNames(input.names);
  if (!Array.isArray(names)) return fail(names.status, names.error);
  const error = await applyBulk({
    names,
    action: input.action as BulkAction,
    category: typeof input.category === 'string' ? input.category : null,
    userId: user.id,
  });
  if (error) return fail(error.status, error.error);
  return json({ updated: names.length });
}
