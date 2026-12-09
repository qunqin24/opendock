import { apiJson, catalog, pickLocale, preflight } from '@/lib/public-api';
import { syncOverrides } from '@/lib/overrides';

export const dynamic = 'force-dynamic';

/** Every listed plugin, compact, in ranking order: clients search it locally. */
export async function GET(req: Request) {
  await syncOverrides();
  const locale = pickLocale(new URL(req.url).searchParams.get('locale'));
  return apiJson(req, () => catalog(locale));
}

export const OPTIONS = preflight;
