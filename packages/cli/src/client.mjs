import { readFileSync } from 'node:fs';

const CLI_VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

/** One request to the OpenDock admin API. Throws ApiError for non-2xx answers. */
export class ApiError extends Error {
  constructor(status, message, body) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export async function request({ url, key, keyForOtherSite }, { method = 'GET', path, query, body }, fetchImpl = globalThis.fetch) {
  if (!key) {
    const why = keyForOtherSite ? `No API key for ${url} (the saved key belongs to another site).` : 'No API key.';
    throw new ApiError(0, `${why} Run \`opendock login --url <site> --key odk_…\` or set OPENDOCK_API_KEY.`);
  }
  const target = new URL(path, url + '/');
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== false && v !== '') target.searchParams.set(k, v === true ? '1' : String(v));
  }
  let res;
  try {
    res = await fetchImpl(target, {
      method,
      headers: {
        authorization: `Bearer ${key}`,
        accept: 'application/json',
        'user-agent': `opendock-cli/${CLI_VERSION}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(60_000),
    });
  } catch (err) {
    throw new ApiError(0, `Cannot reach ${url}: ${err?.cause?.code || err?.cause?.message || err?.message || err}`);
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) throw new ApiError(res.status, (data && typeof data === 'object' && data.error) || `HTTP ${res.status}`, data);
  return res.status === 204 || data === null ? { ok: true } : data;
}
