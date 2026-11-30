import test from 'node:test';
import assert from 'node:assert/strict';

import { generateApiKey, hashApiKey, KEY_PATTERN, keyPrefix } from '../../apps/web/lib/api-key-format.ts';

test('API keys are odk_ plus 40 base62 characters, and unique', () => {
  const keys = new Set(Array.from({ length: 200 }, generateApiKey));
  assert.equal(keys.size, 200);
  for (const k of keys) assert.match(k, KEY_PATTERN);
});

test('only a stable SHA-256 and a short prefix are kept', () => {
  const k = generateApiKey();
  assert.equal(hashApiKey(k), hashApiKey(k));
  assert.match(hashApiKey(k), /^[0-9a-f]{64}$/);
  assert.notEqual(hashApiKey(k), hashApiKey(generateApiKey()));
  assert.equal(keyPrefix(k), k.slice(0, 8));
  assert.ok(!KEY_PATTERN.test('odk_short'));
  assert.ok(!KEY_PATTERN.test(`Bearer ${k}`));
});
