/**
 * Pictures for the Desktop page (gui/): owners' avatars and README images,
 * fetched here and handed over as data URLs. OpenCode Desktop does not load a
 * remote image for a package plugin itself, so the page asks the server part,
 * which can reach the network. Small pictures (avatars, badges) are kept in
 * memory and on disk, so they show at once on the next page and after a restart.
 */
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

/** Most URLs one call takes. */
export const MAX_URLS = 40;
/** Largest picture passed on. */
const MAX_BYTES = 4 * 1024 * 1024;
/** Most bytes one answer carries; the rest wait for the next call. */
const BUDGET = 8 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 5;
/** Small pictures (avatars, badges) kept in memory, the newest first. */
const CACHE_ENTRIES = 400;
const CACHE_MAX_BYTES = 256 * 1024;
const DAY = 24 * 60 * 60 * 1000;
/** A file older than this is still shown, and fetched again for the next time. */
const DISK_FRESH_MS = 7 * DAY;
const DISK_KEEP_MS = 30 * DAY;
const DISK_ENTRIES = 2000;

/** Where pictures are kept between runs: OpenDock's own folder in the user's cache directory. */
export const imageCacheDir = () => path.join(process.env.XDG_CACHE_HOME || path.join(homedir(), '.cache'), 'opencode-opendock', 'images');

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
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.') || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return false;
  if (/^[\d.]+$/.test(host) || host.startsWith('[')) return false;
  return true;
}

type Got = { data: string; bytes: number } | null;

export class ImageFetcher {
  private readonly cache = new Map<string, string>();
  private readonly fetchImpl: typeof fetch;
  private readonly dir: string | undefined;
  private pruned = false;

  /** Without `dir`, pictures are kept in memory only. */
  constructor(fetchImpl: typeof fetch = globalThis.fetch, dir?: string) {
    this.fetchImpl = fetchImpl;
    this.dir = dir;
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
    const kept = await this.read(url);
    if (kept) {
      this.remember(url, kept.data);
      if (kept.age > DISK_FRESH_MS) void this.download(url);
      return { data: kept.data, bytes: kept.data.length };
    }
    return this.download(url, signal);
  }

  private remember(url: string, data: string) {
    this.cache.delete(url);
    this.cache.set(url, data);
    if (this.cache.size > CACHE_ENTRIES) this.cache.delete(this.cache.keys().next().value as string);
  }

  private file(url: string) {
    return this.dir && path.join(this.dir, createHash('sha256').update(url).digest('hex'));
  }

  private async read(url: string): Promise<{ data: string; age: number } | null> {
    const file = this.file(url);
    if (!file) return null;
    try {
      const [data, info] = await Promise.all([readFile(file, 'utf8'), stat(file)]);
      return data.startsWith('data:image/') ? { data, age: Date.now() - info.mtimeMs } : null;
    } catch {
      return null;
    }
  }

  /** Best effort: a cache that cannot be written only costs a download next time. */
  private async write(url: string, data: string) {
    const file = this.file(url);
    if (!file || !this.dir) return;
    const partial = `${file}.${randomUUID()}.tmp`;
    try {
      await mkdir(this.dir, { recursive: true });
      await writeFile(partial, data);
      await rename(partial, file); // never a half-written picture, even with two OpenCodes running
      if (!this.pruned) {
        this.pruned = true;
        await this.prune(this.dir);
      }
    } catch {
      await rm(partial, { force: true }).catch(() => {});
    }
  }

  /** Drops the pictures not fetched for a month, and the oldest beyond the limit. */
  private async prune(dir: string) {
    const files = await Promise.all(
      (await readdir(dir)).map(async (name) => {
        const file = path.join(dir, name);
        return { file, at: await stat(file).then((s) => s.mtimeMs, () => 0) };
      }),
    );
    files.sort((a, b) => b.at - a.at);
    const old = files.filter((f, i) => i >= DISK_ENTRIES || Date.now() - f.at > DISK_KEEP_MS);
    await Promise.all(old.map((f) => rm(f.file, { force: true })));
  }

  /**
   * Follows redirects one at a time, so an address allowedImageUrl refuses is
   * never requested: a README must not reach into the user's own network. (A
   * public name that points there fails on its https certificate.)
   */
  private async follow(url: string, signal: AbortSignal): Promise<Response | null> {
    let at = url;
    for (let hop = 0; hop <= MAX_REDIRECTS && allowedImageUrl(at); hop++) {
      const res = await this.fetchImpl(at, {
        signal,
        redirect: 'manual',
        credentials: 'omit',
        headers: { accept: 'image/avif,image/webp,image/png,image/svg+xml,image/*;q=0.8' },
      });
      const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (!next) return res;
      await res.body?.cancel();
      at = new URL(next, at).href;
    }
    return null;
  }

  private async download(url: string, signal?: AbortSignal): Promise<Got> {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    try {
      const res = await this.follow(url, signal ? AbortSignal.any([signal, timeout]) : timeout);
      if (!res?.ok) return null;
      const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      if (!type.startsWith('image/')) return null;
      if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) return null;
      const body = new Uint8Array(await res.arrayBuffer());
      if (!body.length || body.length > MAX_BYTES) return null;
      const data = `data:${type};base64,${Buffer.from(body).toString('base64')}`;
      if (body.length <= CACHE_MAX_BYTES) {
        this.remember(url, data);
        await this.write(url, data);
      }
      return { data, bytes: data.length };
    } catch {
      return null;
    }
  }
}
