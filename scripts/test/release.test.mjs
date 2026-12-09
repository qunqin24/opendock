import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { compareVersions, parseVersion } from '../../apps/web/lib/semver.ts';

const json = (file) => JSON.parse(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8'));

test('release-please manifest and package.json carry the same version', () => {
  assert.equal(json('.release-please-manifest.json')['.'], json('package.json').version);
  // The CLI and the OpenCode plugin are release-please components of their own, with their own versions.
  assert.equal(json('.release-please-manifest.json')['packages/cli'], json('packages/cli/package.json').version);
  assert.equal(
    json('.release-please-manifest.json')['packages/opencode-plugin'],
    json('packages/opencode-plugin/package.json').version,
  );
  const config = json('release-please-config.json');
  assert.deepEqual(config.packages['.']['exclude-paths'], ['packages/cli', 'packages/opencode-plugin']);
  assert.equal(config.packages['packages/cli'].component, 'cli');
  assert.equal(config.packages['packages/opencode-plugin'].component, 'opencode-plugin');
});

test('parses release tags', () => {
  assert.deepEqual(parseVersion('v1.2.3'), { core: [1, 2, 3], pre: null });
  assert.deepEqual(parseVersion('0.10.0-rc.1'), { core: [0, 10, 0], pre: 'rc.1' });
  assert.equal(parseVersion('latest'), null);
  assert.equal(parseVersion('1.2'), null);
});

test('orders versions like semver', () => {
  assert.ok(compareVersions('0.2.0', '0.1.9') > 0);
  assert.ok(compareVersions('0.10.0', '0.9.0') > 0);
  assert.ok(compareVersions('1.0.0', '1.0.0-rc.2') > 0);
  assert.ok(compareVersions('1.0.0-rc.10', '1.0.0-rc.2') > 0);
  assert.ok(compareVersions('1.0.0-rc.1', '1.0.0-beta.5') > 0);
  assert.ok(compareVersions('v1.0.0', '1.0.1') < 0);
  assert.equal(compareVersions('1.2.3', 'v1.2.3'), 0);
  assert.equal(compareVersions('garbage', '1.0.0'), 0);
});
