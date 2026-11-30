import { type NextRequest } from 'next/server';
import { json, requireAdmin } from '@/lib/api';
import type { ReviewType } from '@/lib/data';
import { syncOverrides } from '@/lib/overrides';
import { REVIEW_TYPES, reviewCounts, reviewPage } from '@/lib/review';

export async function GET(req: NextRequest) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  await syncOverrides();
  const sp = req.nextUrl.searchParams;
  const type = REVIEW_TYPES.includes(sp.get('type') as ReviewType) ? (sp.get('type') as ReviewType) : 'plugin';
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(sp.get('pageSize')) || 20));
  return json({ ...reviewPage(type, { q: sp.get('q') ?? '', page, pageSize }), counts: await reviewCounts() });
}
