import { body, fail, json, requireAdmin } from '@/lib/api';
import { cancelJevRun, startJevRun, type JevScope } from '@/lib/jev/runner';

/** Starts a run: `missing` asks only about packages without a current answer, `all` asks again. */
export async function POST(req: Request) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const input = await body<{ scope?: JevScope }>(req);
  const scope = input?.scope === 'all' ? 'all' : 'missing';
  const result = await startJevRun(scope, user.id);
  if ('error' in result) return fail(result.status, result.error);
  return json({ id: result.id }, 202);
}

/** Cancels the run in progress; answers saved so far are kept. */
export async function DELETE() {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  return cancelJevRun() ? new Response(null, { status: 204 }) : fail(409, 'No run in progress.');
}
