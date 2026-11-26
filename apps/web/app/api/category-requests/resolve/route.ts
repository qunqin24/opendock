import { type NextRequest } from 'next/server';
import { clientKey, fail, json } from '@/lib/api';
import { describePlugin, pluginFromUrl } from '@/lib/category-requests';
import { syncOverrides } from '@/lib/overrides';
import { rateLimit } from '@/lib/rate-limit';

/** Which plugin an OpenDock page URL names, and its current category (for the request form). */
export async function GET(req: NextRequest) {
  if (!rateLimit(`category-resolve:${clientKey(req)}`, 120, 60 * 60_000)) return fail(429, 'Too many requests. Try again in an hour.');
  await syncOverrides();
  const plugin = pluginFromUrl(req.nextUrl.searchParams.get('url') ?? '', req.headers.get('host'));
  if (!plugin) return fail(404, 'Paste the URL of a plugin page on OpenDock.');
  return json(describePlugin(plugin));
}
