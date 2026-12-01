/**
 * API keys for the admin API, used by the CLI (packages/cli), scripts and
 * agents. An admin creates them in /admin/settings/api-keys; callers send
 * `Authorization: Bearer odk_…` to /api/admin/*, and act as the admin who
 * created the key (lib/api.ts requireAdmin).
 */
import { apiKeys, auditLog, getDb, hasDatabase } from '@opendock/db';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { fail } from './api';
import { generateApiKey, hashApiKey, KEY_PATTERN, keyPrefix } from './api-key-format';
import { rateLimit } from './rate-limit';

/** admin: every admin endpoint (not key, session or password management). */
export const API_SCOPES = ['admin'] as const;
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

/** Checks the `Authorization: Bearer odk_…` header value; used by requireAdmin. */
export async function authenticateApiKey(authorization: string | null, scope: ApiScope): Promise<ApiActor | Response> {
  if (!hasDatabase()) return fail(503, 'The database is not configured.');
  const header = authorization ?? '';
  const key = header.match(/^Bearer\s+(\S+)$/i)?.[1] ?? '';
  if (!KEY_PATTERN.test(key)) return withAuthHeader(fail(401, 'Send an API key: Authorization: Bearer odk_…'));
  const [row] = await getDb().select().from(apiKeys).where(eq(apiKeys.hash, hashApiKey(key))).limit(1);
  if (!row || row.revokedAt) return withAuthHeader(fail(401, 'Unknown or revoked API key.'));
  if (!row.scopes.includes(scope)) return fail(403, 'This key does not have admin access. Create a new one.');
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
