import { fail, requireAdmin } from '@/lib/api';
import { revokeApiKey } from '@/lib/api-keys';

/** Revokes a key; it stops working at once. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdmin({ allowKey: false });
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(404, 'No such key.');
  return (await revokeApiKey(id, user.id)) ? new Response(null, { status: 204 }) : fail(404, 'No such key.');
}
