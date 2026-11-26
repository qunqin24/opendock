import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';

import { readmeFromTarball, fetchNpmReadme } from '../lib/npm-readme.mjs';

/** Minimal ustar writer: enough fields for the reader (no checksum check). */
function entry(name, body, { type = '0', prefix = '' } = {}) {
  const data = Buffer.from(body, 'utf8');
  const header = Buffer.alloc(512);
  header.write(name, 0, 100, 'utf8');
  header.write(data.length.toString(8).padStart(11, '0'), 124, 12, 'ascii');
  header.write(type, 156, 1, 'ascii');
  header.write('ustar', 257, 6, 'ascii');
  header.write(prefix, 345, 155, 'utf8');
  const padded = Buffer.alloc(Math.ceil(data.length / 512) * 512);
  data.copy(padded);
  return Buffer.concat([header, padded]);
}

function pax(path) {
  const record = (len) => `${len} path=${path}\n`;
  let len = record(0).length;
  while (record(len).length !== len) len = record(len).length;
  return entry('PaxHeader', record(len), { type: 'x' });
}

const tarball = (...entries) => gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)]));

test('reads the top-level README from a gzipped npm tarball', () => {
  const tgz = tarball(
    entry('package/package.json', '{"name":"x"}'),
    entry('package/docs/README.md', '# docs readme'),
    entry('package/README.md', '# Usage Sidebar\n\nShows quota and token usage.'),
  );
  assert.equal(readmeFromTarball(tgz), '# Usage Sidebar\n\nShows quota and token usage.');
});

test('prefers Markdown over a plain-text README and matches names case-insensitively', () => {
  const tgz = tarball(entry('package/readme.txt', 'plain'), entry('package/Readme.markdown', '# md'));
  assert.equal(readmeFromTarball(tgz), '# md');
});

test('uses the pax path and the ustar prefix for long names', () => {
  const tgz = tarball(
    pax('package/README.md'),
    entry('PaxHeaders/README.md', '# from pax'),
    entry('README.md', '# from prefix', { prefix: 'other' }),
  );
  assert.equal(readmeFromTarball(tgz), '# from pax');
  assert.equal(readmeFromTarball(tarball(entry('README.md', '# from prefix', { prefix: 'other' }))), '# from prefix');
});

test('returns null when the package ships no README', () => {
  assert.equal(readmeFromTarball(tarball(entry('package/index.js', 'export {}'))), null);
  assert.equal(readmeFromTarball(tarball(entry('README.md', '# outside the package folder'))), null);
});

test('fetchNpmReadme skips oversized tarballs and throws on server errors', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });

  globalThis.fetch = async () => new Response(tarball(entry('package/README.md', '# ok')));
  assert.equal(await fetchNpmReadme('https://registry.npmjs.org/x/-/x-1.0.0.tgz'), '# ok');

  globalThis.fetch = async () => new Response('', { headers: { 'content-length': String(50 * 1024 * 1024) } });
  assert.equal(await fetchNpmReadme('https://registry.npmjs.org/x/-/x-1.0.0.tgz'), null);

  globalThis.fetch = async () => new Response('', { status: 404 });
  assert.equal(await fetchNpmReadme('https://registry.npmjs.org/x/-/x-1.0.0.tgz'), null);

  globalThis.fetch = async () => new Response('', { status: 503, statusText: 'Service Unavailable' });
  await assert.rejects(fetchNpmReadme('https://registry.npmjs.org/x/-/x-1.0.0.tgz'), /503/);
});
