import test from 'node:test';
import assert from 'node:assert/strict';

import { findRepublishes } from '@opendock/core/republish';

const repo = 'Tarquinen/opencode-dynamic-context-pruning';

test('a fork republished under another scope is credited to its publisher', () => {
  const found = findRepublishes([
    { name: '@tarquinen/opencode-dcp', repoSlug: repo },
    { name: '@omri1100/opencode-dcp', repoSlug: repo },
    { name: '@keakon/opencode-dcp', repoSlug: repo.toLowerCase() },
    { name: 'opencode-dcp', repoSlug: 'arafays/opencode-dcp' },
  ]);
  assert.deepEqual([...found], [
    ['@omri1100/opencode-dcp', { original: '@tarquinen/opencode-dcp', publisher: 'omri1100' }],
    ['@keakon/opencode-dcp', { original: '@tarquinen/opencode-dcp', publisher: 'keakon' }],
  ]);
});

test('an unscoped original is recognised by its npm publisher', () => {
  const found = findRepublishes([
    { name: 'opencode-foo', repoSlug: 'alice/foo', publisher: 'alice' },
    { name: '@bob/opencode-foo', repoSlug: 'alice/foo' },
  ]);
  assert.equal(found.get('@bob/opencode-foo')?.original, 'opencode-foo');
});

test('monorepos and repos without an owner-published package are left alone', () => {
  assert.equal(findRepublishes([
    { name: '@acme/opencode-a', repoSlug: 'acme/plugins' },
    { name: '@acme-labs/opencode-b', repoSlug: 'acme/plugins' },
  ]).size, 0);
  // Nobody here publishes as the repo owner: no original to point at.
  assert.equal(findRepublishes([
    { name: '@x/opencode-dcp', repoSlug: 'someone/dcp' },
    { name: '@y/opencode-dcp', repoSlug: 'someone/dcp' },
  ]).size, 0);
});
