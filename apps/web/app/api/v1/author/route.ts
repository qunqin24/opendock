import { apiError, apiJson, authorDetail, pickLocale, preflight } from '@/lib/public-api';
import { syncOverrides } from '@/lib/overrides';

export const dynamic = 'force-dynamic';

/** One author and all their plugins: `?login=` takes the GitHub login (or npm publisher), in any case. */
export async function GET(req: Request) {
  await syncOverrides();
  const params = new URL(req.url).searchParams;
  const login = params.get('login')?.trim().slice(0, 100) ?? '';
  if (!login) return apiError(400, 'Give the author\'s login in ?login=.');
  const locale = pickLocale(params.get('locale'));
  const detail = authorDetail(login, locale);
  if (!detail) return apiError(404, `"${login}" has no plugins on OpenDock.`);
  return apiJson(req, () => detail);
}

export const OPTIONS = preflight;
