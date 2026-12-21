import assert from 'node:assert/strict';
import test from 'node:test';
import { routing } from '../../apps/web/i18n/routing.ts';
import { pageMetadata, pagePath, pluginListSeo, validPage } from '../../apps/web/lib/seo.ts';

test('page numbers are single positive decimal integers within the result set', () => {
  assert.equal(validPage(undefined, 3), 1);
  assert.equal(validPage('1', 1), 1);
  assert.equal(validPage('3', 3), 3);
  for (const raw of ['', '0', '-1', '01', '1.5', '1e2', ' 2', 'NaN', 'Infinity', '4', ['1', '2']]) {
    assert.equal(validPage(raw, 3), null, String(raw));
  }
  assert.equal(validPage('2', 1), null);
});

test('homepage keeps bare English and slashless localized roots without middleware alternates', () => {
  assert.equal(routing.alternateLinks, false);
  const { canonical, languages } = pageMetadata({ locale: 'zh', path: '/' }).alternates;
  assert.equal(canonical, '/zh');
  assert.equal(languages.en, '/');
  assert.equal(languages['zh-CN'], '/zh');
  assert.equal(languages['x-default'], '/');
});

test('canonical and all language links share the category and page, omitting page one', () => {
  for (const [options, path] of [
    [pluginListSeo({}, undefined, 1), '/plugins'],
    [pluginListSeo({}, undefined, 2), '/plugins?page=2'],
    [pluginListSeo({}, 'ui', 1), '/plugins?category=ui'],
    [pluginListSeo({}, 'ui', 4), '/plugins?category=ui&page=4'],
    [{ path: pagePath('/authors/example', 1) }, '/authors/example'],
    [{ path: pagePath('/authors/example', 2) }, '/authors/example?page=2'],
  ]) {
    const { alternates, robots } = pageMetadata({ locale: 'zh-TW', ...options });
    assert.equal(robots, undefined);
    assert.equal(alternates.canonical, '/zh-tw' + path);
    assert.equal(Object.keys(alternates.languages).length, routing.locales.length + 1);
    for (const locale of routing.locales) {
      const expected = (locale === 'en' ? '' : '/' + locale.toLowerCase()) + path;
      const tag = locale === 'zh' ? 'zh-CN' : locale;
      assert.equal(alternates.languages[tag], expected);
      assert.equal(pageMetadata({ locale, ...options }).alternates.canonical, expected);
    }
    assert.equal(alternates.languages['x-default'], path);
  }
});

test('search and sorting stay out of the index, filters never generate paginated canonicals', () => {
  for (const sp of [{ q: 'git' }, { q: ['git', 'a'], sort: 'updated' }, { sort: 'downloads' }, { sort: 'unknown' }]) {
    const meta = pageMetadata({ locale: 'ja', ...pluginListSeo(sp, 'ui', 2) });
    assert.deepEqual(meta.robots, { index: false, follow: true });
    assert.equal(meta.alternates.canonical, sp.q ? '/ja/plugins' : '/ja/plugins?category=ui');
  }
  for (const sp of [{ compat: 'v2' }, { opencode: 'v1' }, { maintained: '1' }]) {
    assert.equal(pluginListSeo(sp, 'ui', 2).path, '/plugins?category=ui');
  }
});
