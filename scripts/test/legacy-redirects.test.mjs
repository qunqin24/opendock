import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LOCALE_PREFIXES, legacyRedirects } from '../../apps/web/lib/legacy-redirects.mjs';

// Old URLs (the Astro site until 2026-11-30) must keep landing on a page, in
// every language, with a permanent redirect.
const redirects = legacyRedirects();
const bySource = new Map(redirects.map((r) => [r.source, r]));

test('every locale prefix of the router gets the redirects', () => {
  const routing = readFileSync(new URL('../../apps/web/i18n/routing.ts', import.meta.url), 'utf8');
  const locales = [...routing.match(/locales:\s*\[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const prefixes = locales.filter((l) => l !== 'en').map((l) => l.toLowerCase());
  assert.deepEqual([...LOCALE_PREFIXES].sort(), prefixes.sort());
});

test('old pages redirect to their replacement in each language', () => {
  const cases = {
    '/rankings': '/plugins',
    '/categories': '/plugins',
    '/categories/:id': '/plugins?category=:id',
    '/config-check': '/market',
    '/category-request': '/submit?type=category',
  };
  for (const prefix of ['', ...LOCALE_PREFIXES.map((p) => `/${p}`)]) {
    for (const [from, to] of Object.entries(cases)) {
      const r = bySource.get(`${prefix}${from}`);
      assert.ok(r, `no redirect for ${prefix}${from}`);
      assert.equal(r.destination, `${prefix}${to}`);
      assert.equal(r.permanent, true);
    }
  }
});

test('the old list dataset points at the public catalog API', () => {
  assert.equal(bySource.get('/plugins-index.json').destination, '/api/v1/catalog');
  assert.equal(bySource.get('/zh/plugins-index.json').destination, '/api/v1/catalog?locale=zh');
});

test('sources are unique and every redirect is permanent', () => {
  assert.equal(bySource.size, redirects.length);
  for (const r of redirects) assert.equal(r.permanent, true, r.source);
});
