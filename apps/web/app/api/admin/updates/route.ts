import { type NextRequest } from 'next/server';
import { json, requireAdmin } from '@/lib/api';
import { getUpdateStatus } from '@/lib/updates';

export const dynamic = 'force-dynamic';

/** Running version and the latest release; ?force=1 checks GitHub again. */
export async function GET(req: NextRequest) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  return json(await getUpdateStatus({ force: req.nextUrl.searchParams.get('force') === '1' }));
}
