import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, mkdir, writeFile, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

test('pipeline writes a complete snapshot even when download API is unavailable', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'opendock-pipeline-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(fileURLToPath(new URL('..', import.meta.url)), path.join(root, 'scripts'), { recursive: true });
  // Workspace packages (@opendock/core) resolve through the repo's node_modules.
  await symlink(fileURLToPath(new URL('../../node_modules', import.meta.url)), path.join(root, 'node_modules'), 'dir');
  await mkdir(path.join(root, 'src/data'), { recursive: true });
  await mkdir(path.join(root, 'data'));
  await writeFile(path.join(root, 'src/data/plugins.json'), JSON.stringify({
    plugins: [{ name: 'existing', downloadsMonth: 1234, downloadsWeek: 123 }],
  }));
  const mock = path.join(root, 'mock-network.mjs');
  await writeFile(mock, `
    globalThis.fetch = async (url) => {
      if (url.includes('/-/v1/search')) return Response.json({ total: 2, objects:
        ['existing', 'new-package'].map(name => ({ package: { name, description: 'A useful plugin' } }))
      });
      if (url.startsWith('https://registry.npmjs.org/')) return Response.json({
        'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': { description: 'A useful plugin', license: 'MIT' } }
      });
      if (url.startsWith('https://api.npmjs.org/')) return new Response('', { status: 404 });
      throw new Error('Unexpected network call: ' + url);
    };
  `);
  const { stdout } = await run(process.execPath, ['--import', mock, path.join(root, 'scripts/fetch-plugins.mjs'), '--fresh'], {
    timeout: 5000,
    // A developer's OpenCode Go key must not send this offline test to Jev.
    env: { ...process.env, OPENCODE_API_KEY: '' },
  });
  const snapshot = JSON.parse(await readFile(path.join(root, 'src/data/plugins.json'), 'utf8'));
  assert.equal(snapshot.total, 2);
  assert.equal(snapshot.plugins.find(p => p.name === 'existing').downloadsMonth, 1234);
  assert.equal(snapshot.plugins.find(p => p.name === 'existing').downloadsWeek, 123);
  assert.equal(snapshot.plugins.find(p => p.name === 'new-package').downloadsMonth, 0);
  // A count that could not be fetched is flagged, so the site shows it as unknown, not as a real zero.
  assert.equal(snapshot.plugins.find(p => p.name === 'new-package').downloadsMonthUnknown, true);
  assert.equal(snapshot.plugins.find(p => p.name === 'existing').downloadsMonthUnknown, undefined);
  assert.ok(Date.now() - Date.parse(snapshot.generatedAt) < 5000);
  assert.match(stdout, /1 last-known, 1 unavailable/);
  assert.match(stdout, /wrote 2 plugins/);
});

test('pipeline applies Jev: confident categories replace the rules, non-plugins are dropped and listed', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'opendock-pipeline-jev-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(fileURLToPath(new URL('..', import.meta.url)), path.join(root, 'scripts'), { recursive: true });
  // Workspace packages (@opendock/core) resolve through the repo's node_modules.
  await symlink(fileURLToPath(new URL('../../node_modules', import.meta.url)), path.join(root, 'node_modules'), 'dir');
  await mkdir(path.join(root, 'src/data'), { recursive: true });
  await mkdir(path.join(root, 'data'));
  await writeFile(path.join(root, 'data/curated.json'), JSON.stringify({
    overrides: { 'curated-cli': { isPlugin: true } },
  }));
  const mock = path.join(root, 'mock-network.mjs');
  await writeFile(mock, `
    const names = ['memory-plugin', 'some-cli', 'curated-cli', 'unsure-thing'];
    const jev = {
      'memory-plugin': ['memory', 0.9, 0.95],
      'some-cli': ['tools', 0.9, 0.05],
      'curated-cli': ['tools', 0.9, 0.05],
      'unsure-thing': ['git', 0.4, 0.45],
      'submitted-on-site': ['ui', 0.9, 0.9],
    };
    globalThis.fetch = async (url, init) => {
      if (url.includes('/-/v1/search')) return Response.json({ total: names.length, objects:
        names.map(name => ({ package: { name, description: 'A useful plugin' } }))
      });
      if (url.startsWith('https://registry.npmjs.org/')) return Response.json({
        'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': { description: 'A useful plugin', license: 'MIT' } }
      });
      if (url.startsWith('https://api.npmjs.org/')) return new Response('', { status: 404 });
      if (url.endsWith('/api/submissions/accepted')) return Response.json({ packages: ['submitted-on-site', 'Not A Valid Name'] });
      if (url.includes('/systemone')) {
        const name = JSON.parse(init.body).state.npm_package;
        const [category, p, noul] = jev[name];
        return Response.json({ answers: {
          category: { type: 'choice', choice: category, probabilities: { [category]: p } },
          is_opencode_plugin: { type: 'noul', noul },
        } });
      }
      throw new Error('Unexpected network call: ' + url);
    };
  `);
  await run(process.execPath, ['--import', mock, path.join(root, 'scripts/fetch-plugins.mjs'), '--fresh'], {
    timeout: 5000,
    env: { ...process.env, OPENCODE_API_KEY: 'test-key' },
  });
  const snapshot = JSON.parse(await readFile(path.join(root, 'src/data/plugins.json'), 'utf8'));
  const byName = Object.fromEntries(snapshot.plugins.map((p) => [p.name, p]));
  // The site's accepted submissions are crawled even without the npm keyword; invalid names are ignored.
  assert.deepEqual(Object.keys(byName).sort(), ['curated-cli', 'memory-plugin', 'submitted-on-site', 'unsure-thing']);
  assert.equal(byName['memory-plugin'].category, 'memory');
  assert.equal(byName['memory-plugin'].categorySource, 'jev');
  assert.equal(byName['memory-plugin'].pluginCheck, 'yes');
  assert.equal(byName['curated-cli'].pluginCheck, 'yes');
  assert.equal(byName['unsure-thing'].pluginCheck, 'review');
  // Below the category threshold: the rules keep their say.
  assert.equal(byName['unsure-thing'].categorySource, 'rules');
  const dropped = JSON.parse(await readFile(path.join(root, 'data/jev-dropped.json'), 'utf8'));
  assert.deepEqual(dropped.packages.map((p) => [p.name, p.pluginP]), [['some-cli', 0.05]]);
});
