import { type NextRequest } from 'next/server';
import { json, requireAdmin } from '@/lib/api';
import { getCategory, getReviewCounts, getReviewQueue, type ReviewType } from '@/lib/data';
import { countPendingRequests } from '@/lib/category-requests';
import { countPendingSubmissions } from '@/lib/submissions';
import { syncOverrides } from '@/lib/overrides';

const TYPES: ReviewType[] = ['plugin', 'category', 'excluded'];

const label = (id: string | null | undefined) => {
  const c = id ? getCategory(id) : undefined;
  return c ? { id: c.id, label: c.labelEn, labelZh: c.label, icon: c.icon } : null;
};

export async function GET(req: NextRequest) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  await syncOverrides();
  const sp = req.nextUrl.searchParams;
  const type = TYPES.includes(sp.get('type') as ReviewType) ? (sp.get('type') as ReviewType) : 'plugin';
  const q = sp.get('q')?.trim().toLowerCase().slice(0, 100) || '';
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(sp.get('pageSize')) || 20));

  let items = getReviewQueue(type);
  if (q) items = items.filter((p) => `${p.name} ${p.title} ${p.description ?? ''}`.toLowerCase().includes(q));
  const slice = items.slice((page - 1) * pageSize, page * pageSize);
  return json({
    type,
    total: items.length,
    page,
    pageSize,
    counts: { ...getReviewCounts(), requests: await countPendingRequests(), submissions: await countPendingSubmissions() },
    items: slice.map((p) => ({
      name: p.name,
      slug: p.slug,
      title: p.title || p.name,
      description: p.description,
      owner: p.owner,
      downloadsMonth: p.downloadsMonth,
      stars: p.starsCredited,
      npmUrl: p.npmUrl,
      repoUrl: p.repoUrl,
      hasReadme: p.hasReadme,
      category: label(p.category),
      categorySource: p.categorySource ?? 'rules',
      jevCategory: label(p.jev?.category),
      jevCategoryP: p.jev?.categoryP ?? null,
      pluginP: p.pluginP ?? null,
    })),
  });
}
