import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

// Every public message file must have exactly the keys of en.json, with the same
// ICU arguments and rich-text tags, in every language the router serves.
const dir = new URL('../../apps/web/messages/', import.meta.url);
const load = (name) => JSON.parse(readFileSync(new URL(`${name}.json`, dir), 'utf8'));
const flatten = (obj, prefix = '') =>
  Object.entries(obj).flatMap(([key, value]) =>
    value && typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [[`${prefix}${key}`, value]],
  );

const files = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.slice(0, -'.json'.length));
const routingSource = readFileSync(new URL('../../apps/web/i18n/routing.ts', import.meta.url), 'utf8');
const routed = [...routingSource.match(/locales:\s*\[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

const en = new Map(flatten(load('en')));
const others = files.filter((f) => f !== 'en');

// ICU argument names: {count}, {count, plural, one {…} other {…}}. Branch bodies are text in
// the translator's language (they may hold arguments too, but a plain "{plugin}" body is
// a word, not an argument), so only the part before the first branch counts as a name.
function args(text) {
  const names = new Set();
  const walk = (src) => {
    for (let i = 0; i < src.length; i++) {
      if (src[i] !== '{') continue;
      let depth = 1;
      let j = i + 1;
      for (; j < src.length && depth; j++) depth += src[j] === '{' ? 1 : src[j] === '}' ? -1 : 0;
      const inner = src.slice(i + 1, j - 1);
      const head = inner.match(/^\s*(\w+)\s*(?:,\s*(\w+)\s*(?:,([\s\S]*))?)?$/);
      if (head) names.add(head[1]);
      if (head?.[3] !== undefined) {
        // `one {…} other {…}`: walk the branch bodies, never the branch keys.
        walkBranches(head[3]);
      }
      i = j - 1;
    }
  };
  const walkBranches = (src) => {
    let i = 0;
    while (i < src.length) {
      const open = src.indexOf('{', i);
      if (open < 0) break;
      let depth = 1;
      let j = open + 1;
      for (; j < src.length && depth; j++) depth += src[j] === '{' ? 1 : src[j] === '}' ? -1 : 0;
      walk(src.slice(open + 1, j - 1));
      i = j;
    }
  };
  walk(String(text));
  return [...names].sort();
}
// Rich-text tags (<original>…</original>), in order.
const tags = (text) => [...String(text).matchAll(/<\/?\w+\s*\/?>/g)].map((m) => m[0]);
const kind = (text) => (/\{\s*\w+\s*,\s*(plural|select|selectordinal)\b/.exec(text) ?? [])[1] ?? null;

test('every routed language has a public message file, and nothing else is there', () => {
  assert.deepEqual([...files].sort(), [...routed].sort());
});

for (const locale of others) {
  const map = new Map(flatten(load(locale)));

  test(`${locale}: same keys as en`, () => {
    assert.deepEqual([...map.keys()].filter((k) => !en.has(k)), [], `keys only in ${locale}`);
    assert.deepEqual([...en.keys()].filter((k) => !map.has(k)), [], `keys only in en`);
  });

  test(`${locale}: same placeholders, tags and message types as en`, () => {
    for (const [key, text] of en) {
      const t = map.get(key);
      // A plural message may become plain text without the number in a language that has no plural forms.
      const dropsPlural = kind(text) === 'plural' && !kind(t);
      if (dropsPlural) assert.ok(args(t).every((n) => args(text).includes(n)), `${key}: unknown arguments`);
      else assert.deepEqual(args(t), args(text), `${key}: arguments`);
      assert.deepEqual(tags(t), tags(text), `${key}: rich-text tags`);
      // A language without plural forms (zh) may write the number in plainly; it may not add plural/select.
      if (kind(t)) {
        assert.equal(kind(t), kind(text), `${key}: plural/select`);
        assert.match(t, /\bother\s*\{/, `${key}: needs an "other" branch`);
      }
    }
  });

  test(`${locale}: no empty text, braces balanced`, () => {
    for (const [key, text] of map) {
      assert.equal(typeof text, 'string', key);
      assert.ok(text.trim(), key);
      const depth = [...text].reduce((d, c) => (c === '{' ? d + 1 : c === '}' ? d - 1 : d), 0);
      assert.equal(depth, 0, `${key}: unbalanced braces`);
    }
  });
}
