import { auditLog, getDb } from '@opendock/db';
import { body, fail, json, requireAdmin } from '@/lib/api';
import { loadRefreshSettings, publicRefreshSettings, saveRefreshSettings, type RefreshSettingsInput } from '@/lib/refresh/settings';

export async function GET() {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  return json(publicRefreshSettings(await loadRefreshSettings()));
}

export async function PUT(req: Request) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const input = await body<RefreshSettingsInput>(req);
  if (!input || typeof input !== 'object') return fail(400, 'Expected a JSON body.');
  const error = await saveRefreshSettings(input, user.id);
  if (error) return fail(400, error);
  const { githubToken, ...rest } = input;
  await getDb()
    .insert(auditLog)
    .values({ userId: user.id, action: 'refresh.settings', detail: { ...rest, githubToken: githubToken === undefined ? undefined : githubToken ? 'changed' : 'removed' } });
  return json(publicRefreshSettings(await loadRefreshSettings()));
}
