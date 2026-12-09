import { apiJson, categories, pickLocale, preflight } from '@/lib/public-api';
import { syncOverrides } from '@/lib/overrides';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  await syncOverrides();
  const locale = pickLocale(new URL(req.url).searchParams.get('locale'));
  return apiJson(req, () => categories(locale));
}

export const OPTIONS = preflight;
