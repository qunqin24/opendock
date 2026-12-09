import { apiError, apiJson, findPlugin, pickLocale, pluginDetail, preflight } from '@/lib/public-api';
import { syncOverrides } from '@/lib/overrides';

export const dynamic = 'force-dynamic';

/**
 * One plugin in full: `?name=` takes the npm name ("@scope/pkg") or the OpenDock slug.
 * `?readme=1` adds `readme: { html, language } | null`, the README rendered as on the plugin page.
 */
export async function GET(req: Request) {
  await syncOverrides();
  const params = new URL(req.url).searchParams;
  const name = params.get('name')?.slice(0, 214) ?? '';
  if (!name.trim()) return apiError(400, 'Give the npm package name in ?name=.');
  const p = findPlugin(name);
  if (!p) return apiError(404, `"${name}" is not listed on OpenDock.`);
  const locale = pickLocale(params.get('locale'));
  const readme = params.get('readme') === '1';
  return apiJson(req, () => pluginDetail(p, locale, { readme }));
}

export const OPTIONS = preflight;
