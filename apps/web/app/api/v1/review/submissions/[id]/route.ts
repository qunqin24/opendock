import { body, fail, json } from '@/lib/api';
import { requireApiKey } from '@/lib/api-keys';
import { isUuid, viaKey } from '@/lib/api-v1';
import { decideSubmission } from '@/lib/submissions';

/** { decision: 'accept' | 'reject', category?: id } — accept lists the package (optionally in another category). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await requireApiKey(req, 'review');
  if (actor instanceof Response) return actor;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, 'No such submission.');
  const input = await body<{ decision?: string; category?: string | null }>(req);
  const decision = input?.decision === 'accept' || input?.decision === 'reject' ? input.decision : null;
  if (!decision) return fail(400, 'decision must be "accept" or "reject".');
  const category = typeof input?.category === 'string' ? input.category : null;
  const error = await decideSubmission(id, decision, category, actor.userId, viaKey(actor.keyName));
  if (error) return fail(error.status, error.error);
  return json({ id, decision });
}
