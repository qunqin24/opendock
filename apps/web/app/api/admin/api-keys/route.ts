import { body, fail, json, requireAdmin } from '@/lib/api';
import { API_SCOPES, createApiKey, listApiKeys, type ApiScope } from '@/lib/api-keys';

/** Keys for the external API. */
export async function GET() {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const rows = await listApiKeys();
  return json({
    items: rows.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
      lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
      revokedAt: r.revokedAt?.toISOString() ?? null,
    })),
  });
}

/** Creates a key; the response is the only time the key itself is shown. */
export async function POST(req: Request) {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const input = await body<{ name?: unknown; scopes?: unknown }>(req);
  const name = typeof input?.name === 'string' ? input.name.trim().slice(0, 80) : '';
  if (!name) return fail(400, 'Give the key a name.');
  const scopes = (Array.isArray(input?.scopes) ? input.scopes : ['review']).filter((s): s is ApiScope => API_SCOPES.includes(s as ApiScope));
  if (scopes.length === 0) return fail(400, 'Unknown scope.');
  const { key, row } = await createApiKey(name, scopes, user.id);
  return json({ key, item: { ...row, createdAt: row.createdAt.toISOString(), lastUsedAt: null, revokedAt: null } }, 201);
}
