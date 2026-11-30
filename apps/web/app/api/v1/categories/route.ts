import { json } from '@/lib/api';
import { requireApiKey } from '@/lib/api-keys';
import { getCategories } from '@/lib/data';

/** Category ids to use in decisions, with names and descriptions. */
export async function GET(req: Request) {
  const actor = await requireApiKey(req, 'review');
  if (actor instanceof Response) return actor;
  return json({
    items: getCategories().map((c) => ({ id: c.id, label: c.labelEn, labelZh: c.label, description: c.descriptionEn })),
  });
}
