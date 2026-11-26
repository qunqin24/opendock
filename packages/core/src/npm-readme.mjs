import { gunzipSync } from 'node:zlib';

/**
 * READMEs for packages that GitHub can't give us: no repository field, a
 * private repo, or a monorepo whose README sits in a package folder.
 *
 * The npm packument's `readme` field is empty for packages published by
 * newer clients, but the tarball still ships the file, so read it from there.
 */

const UA = 'OpenDock/1.0 (+https://github.com/opendock; opencode plugin directory)';
const BLOCK = 512;

// Preferred first: a package that ships both README.md and README.txt gets the Markdown one.
const README_NAMES = [/^readme\.(md|markdown|mdx)$/i, /^readme$/i, /^readme\.txt$/i];

const text = (buf, start, end) => {
  const raw = buf.subarray(start, end);
  const nul = raw.indexOf(0);
  return raw.subarray(0, nul === -1 ? raw.length : nul).toString('utf8');
};

/** Octal size field, or GNU base-256 when the high bit is set. */
function size(buf, offset) {
  if (buf[offset] & 0x80) {
    let n = 0;
    for (let i = offset + 1; i < offset + 12; i++) n = n * 256 + buf[i];
    return n;
  }
  return parseInt(text(buf, offset, offset + 12).trim() || '0', 8);
}

/** `path` from a pax extended header ("<len> path=<value>\n" records). */
function paxPath(data) {
  let i = 0;
  while (i < data.length) {
    const space = data.indexOf(0x20, i);
    if (space === -1) break;
    const len = Number(data.subarray(i, space).toString('ascii'));
    if (!Number.isFinite(len) || len <= 0) break;
    const record = data.subarray(space + 1, i + len - 1).toString('utf8');
    if (record.startsWith('path=')) return record.slice(5);
    i += len;
  }
  return null;
}

/**
 * Finds the top-level README in an npm tarball (gzip or plain tar).
 * npm puts everything under one folder, usually `package/`, so "top level"
 * means one folder deep; READMEs in docs/ or node_modules/ are ignored.
 * Returns the text, or null when the package ships none.
 */
export function readmeFromTarball(input, { maxUnpacked = 64 * 1024 * 1024 } = {}) {
  const tar = input[0] === 0x1f && input[1] === 0x8b ? gunzipSync(input, { maxOutputLength: maxUnpacked }) : input;
  const found = [];
  let longName = null;
  for (let at = 0; at + BLOCK <= tar.length; ) {
    const header = tar.subarray(at, at + BLOCK);
    if (header.every((b) => b === 0)) break;
    const type = String.fromCharCode(header[156] || 0x30);
    const length = size(header, 124);
    const dataStart = at + BLOCK;
    const data = tar.subarray(dataStart, dataStart + length);
    at = dataStart + Math.ceil(length / BLOCK) * BLOCK;

    if (type === 'x') {
      longName = paxPath(data) ?? longName;
      continue;
    }
    if (type === 'L') {
      longName = text(data, 0, data.length);
      continue;
    }
    if (type === 'g') continue;

    let name = longName;
    longName = null;
    if (!name) {
      const prefix = text(header, 257, 262) === 'ustar' ? text(header, 345, 500) : '';
      name = (prefix ? `${prefix}/` : '') + text(header, 0, 100);
    }
    if (type !== '0' && type !== '\0') continue;

    const parts = name.replace(/^\.\//, '').split('/');
    if (parts.length !== 2) continue;
    const rank = README_NAMES.findIndex((re) => re.test(parts[1]));
    if (rank !== -1) found.push({ rank, body: data.toString('utf8') });
  }
  found.sort((a, b) => a.rank - b.rank);
  return found[0]?.body ?? null;
}

/**
 * Downloads a tarball and returns its README. Tarballs bigger than `maxBytes`
 * are skipped (null) rather than read; network and parse failures throw so
 * the caller can leave them uncached and try again next run.
 */
export async function fetchNpmReadme(url, { timeoutMs = 30_000, maxBytes = 20 * 1024 * 1024 } = {}) {
  const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(timeoutMs) });
  if (res.status === 404) {
    await res.body?.cancel();
    return null;
  }
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`${res.status} ${res.statusText} for ${url}`);
  }
  if (Number(res.headers.get('content-length')) > maxBytes) {
    await res.body?.cancel();
    return null;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) return null;
  return readmeFromTarball(buf);
}
