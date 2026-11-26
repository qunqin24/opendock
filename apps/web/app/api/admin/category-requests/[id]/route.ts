import { body, fail, requireAdmin } from '@/lib/api';
import { decideRequest } from '@/lib/category-requests';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(404, 'No such request.');
  const input = await body<{ decision?: string }>(req);
  const decision = input?.decision === 'accept' || input?.decision === 'reject' ? input.decision : null;
  if (!decision) return fail(400, 'Unknown action.');
  const error = await decideRequest(id, decision, user.id);
  if (error) return fail(error.status, error.error);
  return new Response(null, { status: 204 });
}
