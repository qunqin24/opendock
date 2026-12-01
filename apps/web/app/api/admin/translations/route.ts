import { body, fail, json, requireAdmin } from '@/lib/api';
import { cancelTranslations, startTranslations, translationStatus } from '@/lib/translations/runner';

/** Coverage per language and the current or last translation run. */
export async function GET() {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  return json(translationStatus());
}

/** Translates every missing description now; { only: ['ja', 'de'] } limits the languages. */
export async function POST(req: Request) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const input = await body<{ only?: unknown }>(req);
  const only = Array.isArray(input?.only) ? input.only.filter((l): l is string => typeof l === 'string') : undefined;
  const result = startTranslations(user.id, only);
  if ('error' in result) return fail(result.status, result.error);
  return json(translationStatus(), 202);
}

/** Stops the run; what was translated so far stays. */
export async function DELETE() {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  return cancelTranslations() ? new Response(null, { status: 204 }) : fail(409, 'No translation is running.');
}
