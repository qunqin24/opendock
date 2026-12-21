/**
 * Pictures for the Desktop page (gui/): owners' avatars and README images,
 * fetched here and handed over as data URLs. OpenCode Desktop does not load a
 * remote image for a package plugin itself, so the page asks the server part,
 * which can reach the network.
 */

/** Most URLs one call takes. */
export const MAX_URLS = 40;
/** Largest picture passed on. */
const MAX_BYTES = 4 * 1024 * 1024;
/** Most bytes one answer carries; the rest wait for the next call. */
const BUDGET = 8 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
/** Small pictures (avatars, badges) kept in memory, the newest first. */
const CACHE_ENTRIES = 400;
const CACHE_MAX_BYTES = 256 * 1024;

export interface ImagesAnswer {
  /** URL → data URL. */
  images: Record<string, string>;
  /** URLs that cannot be had (not an image, too large, refused, unreachable). */
  failed: string[];
}

/** Only public https addresses: no local hosts or IP literals. */
export function allowedImageUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (!host.includes('.') || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return false;
  if (/^[\d.]+$/.test(host) || host.startsWith('[')) return false;
  return true;
}

type Got = { data: string; bytes: number } | null;

export class ImageFetcher {
  private readonly cache = new Map<string, string>();
  private readonly fetchImpl: typeof fetch;

  constructor(fetchImpl: typeof fetch = globalThis.fetch) {
    this.fetchImpl = fetchImpl;
  }

  async fetch(urls: string[], signal?: AbortSignal): Promise<ImagesAnswer> {
    const wanted = [...new Set(urls.filter((u) => typeof u === 'string'))].slice(0, MAX_URLS);
    const answer: ImagesAnswer = { images: {}, failed: [] };
    const got = await Promise.all(wanted.map((url) => this.one(url, signal)));
    let spent = 0;
    wanted.forEach((url, i) => {
      const g = got[i];
      if (g === null) answer.failed.push(url);
      else if (g && (spent === 0 || spent + g.bytes <= BUDGET)) {
        spent += g.bytes;
        answer.images[url] = g.data;
      }
      // Over the budget: left out of both, so the page asks again.
    });
    return answer;
  }

  private async one(url: string, signal?: AbortSignal): Promise<Got> {
    const hit = this.cache.get(url);
    if (hit) {
      this.cache.delete(url);
      this.cache.set(url, hit);
      return { data: hit, bytes: hit.length };
    }
    if (!allowedImageUrl(url)) return null;
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    try {
      const res = await this.fetchImpl(url, {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        redirect: 'follow',
        credentials: 'omit',
        headers: { accept: 'image/avif,image/webp,image/png,image/svg+xml,image/*;q=0.8' },
      });
      if (!res.ok || (res.url && !allowedImageUrl(res.url))) return null;
      const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      if (!type.startsWith('image/')) return null;
      if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) return null;
      const body = new Uint8Array(await res.arrayBuffer());
      if (!body.length || body.length > MAX_BYTES) return null;
      const data = `data:${type};base64,${Buffer.from(body).toString('base64')}`;
      if (body.length <= CACHE_MAX_BYTES) {
        this.cache.set(url, data);
        if (this.cache.size > CACHE_ENTRIES) this.cache.delete(this.cache.keys().next().value as string);
      }
      return { data, bytes: data.length };
    } catch {
      return null;
    }
  }
}
