/** Small helpers for /api/v1 routes. */
export const pageArgs = (sp: URLSearchParams) => ({
  page: Math.max(1, Number(sp.get('page')) || 1),
  pageSize: Math.min(100, Math.max(1, Number(sp.get('pageSize')) || 20)),
  q: sp.get('q')?.trim().slice(0, 100) || undefined,
});

export const isUuid = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

export const viaKey = (keyName: string) => ({ apiKey: keyName });
