// The server part's picture fetcher (src/images.ts), which the Desktop page asks for avatars and README
// images: only public https images come back, as data URLs, and nothing else is fetched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { allowedImageUrl, ImageFetcher } from '../src/images.ts';

test('images: only public https addresses are fetched', () => {
  assert.ok(allowedImageUrl('https://avatars.githubusercontent.com/u/1?v=4&s=72'));
  for (const url of [
    'http://avatars.githubusercontent.com/u/1',
    'https://localhost/a.png',
    'https://localhost./a.png',
    'https://127.0.0.1/a.png',
    'https://[::1]/a.png',
    'https://printer.local/a.png',
    'https://intranet/a.png',
    'https://user:pw@example.com/a.png',
    'file:///etc/passwd',
    'not a url',
  ]) {
    assert.equal(allowedImageUrl(url), false, url);
  }
});

test('images: images come back as data URLs, the rest as failed, and small ones are cached', async () => {
  const fetched: string[] = [];
  const fake = (async (input: string | URL | Request) => {
    const url = String(input);
    fetched.push(url);
    if (url.endsWith('/page')) return new Response('<html></html>', { headers: { 'content-type': 'text/html' } });
    if (url.endsWith('/gone')) return new Response('', { status: 404 });
    return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png; charset=binary' } });
  }) as typeof fetch;
  const fetcher = new ImageFetcher(fake);
  const urls = ['https://example.com/a.png', 'https://example.com/page', 'https://example.com/gone', 'http://example.com/b.png'];
  const answer = await fetcher.fetch(urls);
  assert.deepEqual(answer.images, { 'https://example.com/a.png': 'data:image/png;base64,AQID' });
  assert.deepEqual(answer.failed.sort(), ['http://example.com/b.png', 'https://example.com/gone', 'https://example.com/page']);
  assert.ok(!fetched.includes('http://example.com/b.png'), 'a refused address is never fetched');

  await fetcher.fetch(['https://example.com/a.png']);
  assert.equal(fetched.filter((u) => u === 'https://example.com/a.png').length, 1, 'the second ask is answered from memory');
});

test('images: a redirect is followed only to a public https address', async () => {
  const fetched: string[] = [];
  const moves: Record<string, string> = {
    'https://example.com/moved': '/a.png',
    'https://example.com/inside': 'http://192.168.1.1/admin',
    'https://example.com/loop': 'https://example.com/loop',
  };
  const fake = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    fetched.push(url);
    assert.equal(init?.redirect, 'manual');
    if (moves[url]) return new Response(null, { status: 302, headers: { location: moves[url] } });
    return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } });
  }) as typeof fetch;
  const answer = await new ImageFetcher(fake).fetch(Object.keys(moves));
  assert.deepEqual(Object.keys(answer.images), ['https://example.com/moved']);
  assert.deepEqual(answer.failed, ['https://example.com/inside', 'https://example.com/loop']);
  assert.ok(!fetched.some((u) => u.includes('192.168')), 'the internal address is never requested');
  assert.ok(fetched.length < 12, 'a loop ends');
});

test('images: small ones are kept on disk for the next run, and an old one is shown while it is fetched again', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'opendock-images-'));
  try {
    let fetches = 0;
    const answering = (byte: number, bytes = 1) => (async () => {
      fetches++;
      return new Response(new Uint8Array(bytes).fill(byte), { headers: { 'content-type': 'image/png' } });
    }) as unknown as typeof fetch;
    const url = 'https://example.com/a.png';
    await new ImageFetcher(answering(1), dir).fetch([url]);
    const files = await readdir(dir);
    assert.equal(files.length, 1, 'one file, nothing partial left');

    const again = await new ImageFetcher(answering(2), dir).fetch([url]);
    assert.equal(again.images[url], 'data:image/png;base64,AQ==', 'a new run reads it from disk');
    assert.equal(fetches, 1);

    const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await utimes(path.join(dir, files[0]), old, old);
    const stale = await new ImageFetcher(answering(2), dir).fetch([url]);
    assert.equal(stale.images[url], 'data:image/png;base64,AQ==', 'the old one at once');
    // Watch the file itself: asking a fetcher while it is still old would start more downloads.
    let latest = '';
    for (let i = 0; i < 500 && latest !== 'data:image/png;base64,Ag=='; i++) {
      await new Promise((r) => setTimeout(r, 10));
      latest = await readFile(path.join(dir, files[0]), 'utf8');
    }
    assert.equal(latest, 'data:image/png;base64,Ag==', 'then the new one');

    await new ImageFetcher(answering(1, 300 * 1024), dir).fetch(['https://example.com/large.png']);
    assert.equal((await readdir(dir)).length, 1, 'large pictures are not kept');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
