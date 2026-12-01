import { body, fail, json, requireAdmin } from '@/lib/api';
import { cancelPipeline, startPipeline } from '@/lib/pipeline';

/**
 * Runs the data pipeline now: refresh, then Jev (two rounds) and the missing
 * translations, as set in the refresh settings. { refreshOnly: true } stops
 * after the refresh.
 */
export async function POST(req: Request) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const input = await body<{ refreshOnly?: unknown }>(req);
  const result = await startPipeline('manual', user.id, { refreshOnly: input?.refreshOnly === true });
  if ('error' in result) return fail(result.status, result.error);
  return json(result, 202);
}

/** Stops the pipeline (the step running now); the published data stays as it was. */
export async function DELETE() {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  return cancelPipeline() ? new Response(null, { status: 204 }) : fail(409, 'No refresh is running.');
}
