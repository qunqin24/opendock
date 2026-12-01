/**
 * The review queues as data for /api/admin/jev/review.
 */
import { countPendingRequests } from './category-requests';
import { countOpenReports } from './data-reports';
import { getCategory, getReadme, getReviewCounts, getReviewQueue, type ReviewType } from './data';
import { countPendingSubmissions } from './submissions';

export const REVIEW_TYPES: ReviewType[] = ['plugin', 'category', 'excluded'];

const label = (id: string | null | undefined) => {
  const c = id ? getCategory(id) : undefined;
  return c ? { id: c.id, label: c.labelEn, labelZh: c.label, icon: c.icon } : null;
};

export async function reviewCounts() {
  return { ...getReviewCounts(), requests: await countPendingRequests(), submissions: await countPendingSubmissions(), reports: await countOpenReports() };
}

export function reviewPage(type: ReviewType, opts: { q?: string; page: number; pageSize: number; readme?: boolean }) {
  const q = opts.q?.trim().toLowerCase().slice(0, 100) ?? '';
  let items = getReviewQueue(type);
  if (q) items = items.filter((p) => `${p.name} ${p.title} ${p.description ?? ''}`.toLowerCase().includes(q));
  const slice = items.slice((opts.page - 1) * opts.pageSize, opts.page * opts.pageSize);
  return {
    type,
    total: items.length,
    page: opts.page,
    pageSize: opts.pageSize,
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
      jevError: p.jevError ?? null,
      ...(opts.readme ? { readme: p.hasReadme ? (getReadme(p.slug)?.slice(0, 6000) ?? null) : null } : {}),
    })),
  };
}
