import { apiJson, pickCompat, pickLocale, pickSort, preflight, search } from '@/lib/public-api';
import { syncOverrides } from '@/lib/overrides';

export const dynamic = 'force-dynamic';

/** Ranked search as on the site: `q`, `category`, `compat` (v1, v2, desktop), `sort`, `limit` (1–100). */
export async function GET(req: Request) {
  await syncOverrides();
  const params = new URL(req.url).searchParams;
  const limit = Math.min(100, Math.max(1, Number(params.get('limit')) || 20));
  const locale = pickLocale(params.get('locale'));
  return apiJson(
    req,
    () =>
      search(
        {
          q: params.get('q')?.slice(0, 200) ?? undefined,
          category: params.get('category') ?? undefined,
          compat: pickCompat(params.get('compat')),
          sort: pickSort(params.get('sort')),
          limit,
        },
        locale,
      ),
    { maxAge: 60 },
  );
}

export const OPTIONS = preflight;
