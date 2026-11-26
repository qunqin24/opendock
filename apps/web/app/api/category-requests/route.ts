import { hasDatabase } from '@opendock/db';
import { body, clientKey, fail, json } from '@/lib/api';
import { submitCategoryRequest } from '@/lib/category-requests';
import { syncOverrides } from '@/lib/overrides';
import { rateLimit } from '@/lib/rate-limit';

/**
 * A maintainer asks to move their plugin to another category. Public, no
 * account: rate limited per address (kept in memory only), and Jev judges
 * the request from the package itself before anything changes.
 */
export async function POST(req: Request) {
  if (!hasDatabase()) return fail(503, 'Category requests are not available right now.');
  if (!rateLimit(`category-request:${clientKey(req)}`, 5, 60 * 60_000)) return fail(429, 'Too many requests. Try again in an hour.');
  const input = await body<{ url?: unknown; category?: unknown; reason?: unknown }>(req);
  if (!input || typeof input !== 'object') return fail(400, 'Expected a JSON body.');
  await syncOverrides();
  const result = await submitCategoryRequest(input, req.headers.get('host'));
  if ('error' in result) return fail(result.status, result.error);
  return json(result, 201);
}
