import { body, fail, requireAdmin } from '@/lib/api';
import { decideReport } from '@/lib/data-reports';

/** { decision: 'resolved' | 'dismissed', note? } */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(404, 'No such report.');
  const input = await body<{ decision?: string; note?: string }>(req);
  const decision = input?.decision === 'resolved' || input?.decision === 'dismissed' ? input.decision : null;
  if (!decision) return fail(400, 'Unknown action.');
  const error = await decideReport(id, decision, user.id, typeof input?.note === 'string' ? input.note : null);
  if (error) return fail(error.status, error.error);
  return new Response(null, { status: 204 });
}
