// The server part's picture fetcher (src/images.ts), which the Desktop page asks for avatars and README
// images: only public https images come back, as data URLs, and nothing else is fetched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { allowedImageUrl, ImageFetcher } from '../src/images.ts';

test('images: only public https addresses are fetched', () => {
  assert.ok(allowedImageUrl('https://avatars.githubusercontent.com/u/1?v=4&s=72'));
  for (const url of [
    'http://avatars.githubusercontent.com/u/1',
    'https://localhost/a.png',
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
