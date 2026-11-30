/**
 * Keys for the external API (/api/v1). An admin creates them in
 * /admin/settings/api-keys; a script or agent sends
 * `Authorization: Bearer odk_…`. Actions taken with a key are recorded
 * under the admin who created it, with the key's name in the audit detail.
 */
import { apiKeys, auditLog, getDb, hasDatabase } from '@opendock/db';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { fail } from './api';
import { generateApiKey, hashApiKey, KEY_PATTERN, keyPrefix } from './api-key-format';
import { rateLimit } from './rate-limit';

export const API_SCOPES = ['review'] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export type ApiActor = { keyId: string; keyName: string; userId: string | null };

/** Per key: 120 requests a minute. */
const LIMIT = 120;
const WINDOW_MS = 60_000;
const TOUCH_MS = 60_000;

export async function createApiKey(name: string, scopes: ApiScope[], userId: string) {
  const key = generateApiKey();
  const [row] = await getDb()
    .insert(apiKeys)
    .values({ name, prefix: keyPrefix(key), hash: hashApiKey(key), scopes, createdBy: userId })
    .returning({ id: apiKeys.id, name: apiKeys.name, prefix: apiKeys.prefix, scopes: apiKeys.scopes, createdAt: apiKeys.createdAt });
  await getDb().insert(auditLog).values({ userId, action: 'api-key.created', target: row.id, detail: { name, scopes } });
  return { key, row };
}

export async function listApiKeys() {
  return getDb()
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      prefix: apiKeys.prefix,
      scopes: apiKeys.scopes,
      createdAt: apiKeys.createdAt,
      lastUsedAt: apiKeys.lastUsedAt,
      revokedAt: apiKeys.revokedAt,
    })
    .from(apiKeys)
    .orderBy(desc(apiKeys.createdAt));
}

export async function revokeApiKey(id: string, userId: string): Promise<boolean> {
  const [row] = await getDb()
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, id), isNull(apiKeys.revokedAt)))
    .returning({ id: apiKeys.id, name: apiKeys.name });
  if (!row) return false;
  await getDb().insert(auditLog).values({ userId, action: 'api-key.revoked', target: row.id, detail: { name: row.name } });
  return true;
}

/**
 * Guard for /api/v1 routes: a valid, unrevoked key with the scope.
 * Returns the actor, or the error response to send.
 */
export async function requireApiKey(req: Request, scope: ApiScope): Promise<ApiActor | Response> {
  if (!hasDatabase()) return fail(503, 'The database is not configured.');
  const header = req.headers.get('authorization') ?? '';
  const key = header.match(/^Bearer\s+(\S+)$/i)?.[1] ?? '';
  if (!KEY_PATTERN.test(key)) return withAuthHeader(fail(401, 'Send an API key: Authorization: Bearer odk_…'));
  const [row] = await getDb().select().from(apiKeys).where(eq(apiKeys.hash, hashApiKey(key))).limit(1);
  if (!row || row.revokedAt) return withAuthHeader(fail(401, 'Unknown or revoked API key.'));
  if (!row.scopes.includes(scope)) return fail(403, `This key cannot use the ${scope} API.`);
  if (!rateLimit(`api-key:${row.id}`, LIMIT, WINDOW_MS)) return fail(429, 'Too many requests. Try again in a minute.');
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > TOUCH_MS) {
    await getDb().update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, row.id));
  }
  return { keyId: row.id, keyName: row.name, userId: row.createdBy };
}

function withAuthHeader(res: Response) {
  res.headers.set('www-authenticate', 'Bearer realm="opendock"');
  return res;
}
