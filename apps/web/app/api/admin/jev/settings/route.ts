import { auditLog, getDb } from '@opendock/db';
import { body, fail, json, requireAdmin } from '@/lib/api';
import { reloadOverrides } from '@/lib/overrides';
import { loadJevSettings, publicJevSettings, saveJevSettings, type JevSettingsInput } from '@/lib/jev/settings';

export async function GET() {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  return json(publicJevSettings(await loadJevSettings()));
}

export async function PUT(req: Request) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const input = await body<JevSettingsInput>(req);
  if (!input || typeof input !== 'object') return fail(400, 'Expected a JSON body.');
  const error = await saveJevSettings(input, user.id);
  if (error) return fail(400, error);
  // The key itself never goes into the audit log.
  const { apiKey, ...rest } = input;
  await getDb()
    .insert(auditLog)
    .values({ userId: user.id, action: 'jev.settings', detail: { ...rest, apiKey: apiKey === undefined ? undefined : apiKey ? 'changed' : 'removed' } });
  // Thresholds change what the site shows; apply them right away.
  await reloadOverrides();
  return json(publicJevSettings(await loadJevSettings()));
}
