import { json } from '@/lib/api';
import { requireApiKey } from '@/lib/api-keys';
import { syncOverrides } from '@/lib/overrides';
import { reviewCounts } from '@/lib/review';

/** How many items wait in each review queue. See /api/v1/openapi.json. */
export async function GET(req: Request) {
  const actor = await requireApiKey(req, 'review');
  if (actor instanceof Response) return actor;
  await syncOverrides();
  const c = await reviewCounts();
  return json({
    queues: {
      plugins: { pending: c.plugin, path: '/api/v1/review/plugins' },
      categories: { pending: c.category, path: '/api/v1/review/categories' },
      excluded: { pending: c.excluded, path: '/api/v1/review/excluded' },
      submissions: { pending: c.submissions, path: '/api/v1/review/submissions' },
      'category-requests': { pending: c.requests, path: '/api/v1/review/category-requests' },
    },
  });
}
