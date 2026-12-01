import { hasDatabase } from '@opendock/db';
import { body, clientKey, fail, json } from '@/lib/api';
import { submitDataReport } from '@/lib/data-reports';
import { syncOverrides } from '@/lib/overrides';
import { rateLimit } from '@/lib/rate-limit';

/** "This plugin's data is wrong", from the public site. Rate limited per address (in memory only). */
export async function POST(req: Request) {
  if (!hasDatabase()) return fail(503, 'Reports are not available right now.');
  if (!rateLimit(`data-report:${clientKey(req)}`, 5, 60 * 60_000)) return fail(429, 'Too many reports. Try again in an hour.');
  const input = await body<{ url?: unknown; field?: unknown; details?: unknown }>(req);
  if (!input || typeof input !== 'object') return fail(400, 'Expected a JSON body.');
  await syncOverrides();
  const result = await submitDataReport(input, req.headers.get('host'));
  if ('error' in result) return fail(result.status, result.error);
  return json(result, 201);
}
