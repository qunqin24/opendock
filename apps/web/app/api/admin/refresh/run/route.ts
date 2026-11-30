import { fail, json, requireAdmin } from '@/lib/api';
import { cancelRefresh, startRefresh } from '@/lib/refresh/runner';

/** Starts a data refresh now. */
export async function POST() {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const result = await startRefresh('manual', user.id);
  if ('error' in result) return fail(result.status, result.error);
  return json(result, 202);
}

/** Cancels the running refresh; the published data stays as it was. */
export async function DELETE() {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  return cancelRefresh() ? new Response(null, { status: 204 }) : fail(409, 'No refresh is running.');
}
