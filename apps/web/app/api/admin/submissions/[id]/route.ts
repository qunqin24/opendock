import { body, fail, requireAdmin } from '@/lib/api';
import { decideSubmission } from '@/lib/submissions';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(404, 'No such submission.');
  const input = await body<{ decision?: string; category?: string | null }>(req);
  const decision = input?.decision === 'accept' || input?.decision === 'reject' ? input.decision : null;
  if (!decision) return fail(400, 'Unknown action.');
  const error = await decideSubmission(id, decision, typeof input?.category === 'string' ? input.category : null, user.id);
  if (error) return fail(error.status, error.error);
  return new Response(null, { status: 204 });
}
