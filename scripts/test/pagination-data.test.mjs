import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { getAuthor } from '../../apps/web/lib/authors.ts';
import { dataVersion, getPlugins, publishSnapshot, snapshotCurrent } from '../../apps/web/lib/data.ts';
import { overrideStatus, reloadOverrides, syncOverrides } from '../../apps/web/lib/overrides.ts';
import { paginationUnavailable, requireReliableBounds } from '../../apps/web/lib/pagination.ts';

const plugin = (i) => ({ name: 'item-' + i, slug: 'item-' + i, owner: 'test', category: 'ui', score: i });
const snapshot = (n) => JSON.stringify({ total: n, categories: [{ id: 'ui', count: n }], plugins: Array.from({ length: n }, (_, i) => plugin(i)) });
const unavailable = (query, author) => paginationUnavailable(new URLSearchParams(query), author);

// node --test runs each file in its own process. Never use a real DB or data directory.
delete process.env.DATABASE_URL;
delete process.env.OPENCODE_API_KEY;
const dir = await mkdtemp(join(tmpdir(), 'pagination-data-'));
process.env.OPENDOCK_DATA_DIR = dir;
const file = join(dir, 'plugins.json');
test.after(() => rm(dir, { recursive: true, force: true }));

test('snapshot load commits only on success and author-first reads observe publication and recovery', async (t) => {
  t.mock.method(console, 'error', () => {});
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  await assert.rejects(unavailable('page=2'), { code: 'ENOENT' });
  for (const invalid of ['{', snapshot(0), snapshot(2).replace('"count":2', '"count":1'), snapshot(2).replace('"total":2', '"total":3')]) {
    await writeFile(file, invalid);
    assert.throws(getPlugins);
    assert.equal(snapshotCurrent(), false);
  }
  await writeFile(file, snapshot(20));
  assert.equal(getAuthor('test').plugins.length, 20);
  const old = dataVersion();
  await writeFile(file, snapshot(21));
  publishSnapshot();
  assert.equal(getAuthor('test').plugins.length, 21);
  assert.ok(dataVersion() > old);
  const good = dataVersion();
  await writeFile(file, '{');
  publishSnapshot();
  assert.equal(getAuthor('test').plugins.length, 21);
  assert.equal(dataVersion(), good);
  assert.equal(snapshotCurrent(), false);
  assert.equal(await unavailable('page=2', 'test'), false);
  assert.equal(await unavailable('page=3', 'test'), true);
  await writeFile(file, snapshot(20));
  now += 1100;
  assert.equal(getAuthor('test').plugins.length, 20);
  assert.equal(snapshotCurrent(), true);
  assert.equal(await unavailable('page=2', 'test'), false); // authoritative miss
});

test('cold DB outage, cached failure, successful refresh, warm outage and recovery', async (t) => {
  t.mock.method(console, 'error', () => {});
  await writeFile(file, snapshot(30));
  publishSnapshot();
  assert.equal(overrideStatus(), 'disabled');
  assert.equal(await unavailable('page=2'), false);
  let offline = true;
  let attempts = 0;
  globalThis.__opendockDb = {
    select(fields) {
      attempts++;
      if (offline) throw new Error('simulated failure');
      const rows = fields?.record ? [{ record: plugin(30) }] : [];
      return { from: () => Object.assign(rows, { where: () => rows }) };
    },
  };
  process.env.DATABASE_URL = 'mock-only';
  await syncOverrides();
  assert.equal(overrideStatus(), 'unavailable');
  assert.equal(await unavailable('page=2'), true);
  assert.equal(await unavailable('category=ui&page=2'), true);
  assert.equal(await unavailable('page=1', 'missing'), true);
  assert.equal(await unavailable('page=0'), false);
  assert.throws(() => requireReliableBounds('2'));
  assert.doesNotThrow(() => requireReliableBounds(['1', '2']));
  assert.equal(attempts, 1);
  offline = false;
  await reloadOverrides();
  assert.equal(overrideStatus(), 'current');
  assert.equal(getPlugins().length, 31);
  const secondBundle = await import('../../apps/web/lib/overrides.ts?second');
  await secondBundle.syncOverrides();
  assert.equal(attempts, 6); // no second batch of five queries
  offline = true;
  await reloadOverrides();
  assert.equal(overrideStatus(), 'stale');
  assert.equal(await unavailable('page=2'), false);
  assert.equal(await unavailable('page=3'), true);
  offline = false;
  await reloadOverrides();
  assert.equal(overrideStatus(), 'current');
  assert.equal(await unavailable('page=3'), false);
});
