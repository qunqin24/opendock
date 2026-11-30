import { auditLog, getDb } from '@opendock/db';
import { revalidatePath } from 'next/cache';
import { body, fail, json, requireAdmin } from '@/lib/api';
import { loadAnalytics, parseAnalyticsInput, saveAnalytics } from '@/lib/analytics';

export async function GET() {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  return json(await loadAnalytics({ fresh: true }));
}

/** Saves the Umami settings (fields or the pasted snippet); empty turns analytics off. */
export async function PUT(req: Request) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const input = await body<Record<string, unknown>>(req);
  if (!input || typeof input !== 'object') return fail(400, 'Expected a JSON body.');
  const parsed = parseAnalyticsInput(input);
  if (typeof parsed === 'string') return fail(400, parsed);
  await saveAnalytics(parsed, user.id);
  await getDb().insert(auditLog).values({ userId: user.id, action: 'analytics.settings', detail: parsed });
  // The public layout renders the script tag; rebuild cached pages.
  revalidatePath('/', 'layout');
  return json(parsed);
}
