import { type NextRequest } from 'next/server';
import { json, requireAdmin } from '@/lib/api';
import { syncOverrides } from '@/lib/overrides';
import { countPendingSubmissions, listPendingSubmissions } from '@/lib/submissions';

/** Submitted packages waiting for a reviewer, oldest first. */
export async function GET(req: NextRequest) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  await syncOverrides();
  const sp = req.nextUrl.searchParams;
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(sp.get('pageSize')) || 20));
  const [total, items] = await Promise.all([countPendingSubmissions(), listPendingSubmissions(page, pageSize)]);
  return json({ total, page, pageSize, items });
}
