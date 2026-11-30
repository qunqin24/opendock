import { body, fail, json } from '@/lib/api';
import { requireApiKey } from '@/lib/api-keys';
import { isUuid, viaKey } from '@/lib/api-v1';
import { decideRequest } from '@/lib/category-requests';

/** { decision: 'accept' | 'reject' } — accept moves the plugin to the requested category. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await requireApiKey(req, 'review');
  if (actor instanceof Response) return actor;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, 'No such request.');
  const input = await body<{ decision?: string }>(req);
  const decision = input?.decision === 'accept' || input?.decision === 'reject' ? input.decision : null;
  if (!decision) return fail(400, 'decision must be "accept" or "reject".');
  const error = await decideRequest(id, decision, actor.userId, viaKey(actor.keyName));
  if (error) return fail(error.status, error.error);
  return json({ id, decision });
}
