import { hasDatabase } from '@opendock/db';
import { body, clientKey, fail, json } from '@/lib/api';
import { syncOverrides } from '@/lib/overrides';
import { rateLimit } from '@/lib/rate-limit';
import { submitPlugin } from '@/lib/submissions';

/**
 * A maintainer submits an npm package for listing. Public, no account:
 * rate limited per address (in memory only); Jev decides whether it is an
 * OpenCode plugin before anything is listed.
 */
export async function POST(req: Request) {
  if (!hasDatabase()) return fail(503, 'Submissions are not available right now.');
  if (!rateLimit(`submission:${clientKey(req)}`, 5, 60 * 60_000)) return fail(429, 'Too many requests. Try again in an hour.');
  const input = await body<{ package?: unknown }>(req);
  if (!input || typeof input !== 'object') return fail(400, 'Expected a JSON body.');
  await syncOverrides();
  const result = await submitPlugin(input);
  if ('error' in result) return fail(result.status, result.error);
  return json(result, 'id' in result ? 201 : 200);
}
