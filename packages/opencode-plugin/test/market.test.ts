import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { addToProject, isPackageSpec, opencodeBinary, packageName, projectPlugins, removeFromProject } from '../src/install.ts';
import { compact, detectLocale, OpenDock, searchCatalog, type CatalogEntry } from '../src/opendock.ts';
import { Market, MarketError, type LoadedPlugin } from '../src/service.ts';
import { wrap } from '../src/text.ts';

// The market reads the global config: never this machine's own.
const configHome = await mkdtemp(path.join(tmpdir(), 'opendock-config-'));
process.env.XDG_CONFIG_HOME = configHome;
test.after(() => rm(configHome, { recursive: true, force: true }));

const entry = (over: Partial<CatalogEntry>): CatalogEntry => ({
  name: 'pkg',
  slug: 'pkg',
  title: 'Pkg',
  description: null,
  keywords: [],
  category: 'tools',
  owner: null,
  version: '1.0.0',
  stars: 0,
  downloadsMonth: 0,
  score: 50,
  opencode: 'v2',
  surfaces: ['server'],
  desktop: false,
  health: 'ok',
  featured: false,
  deprecated: false,
  archived: false,
  updatedAt: null,
  installable: 'yes',
  ...over,
});

test('package names and specs', () => {
  assert.equal(packageName('@scope/pkg@1.2.0'), '@scope/pkg');
  assert.equal(packageName('@scope/pkg'), '@scope/pkg');
  assert.equal(packageName('pkg@latest'), 'pkg');
  assert.equal(packageName('github:acme/plugin#main'), 'github:acme/plugin#main');
  for (const ok of ['pkg', '@scope/pkg', 'pkg@1.2.0', '@scope/pkg@^1.2.0', 'pkg@next']) assert.ok(isPackageSpec(ok), ok);
  for (const bad of ['', 'github:acme/x', '../local', 'pkg; rm -rf ~', 'pkg@1 || 2', '--global']) assert.ok(!isPackageSpec(bad), bad);
  assert.equal(opencodeBinary('/Applications/OpenCode.app/Contents/MacOS/opencode-cli'), '/Applications/OpenCode.app/Contents/MacOS/opencode-cli');
  assert.equal(opencodeBinary('/usr/local/bin/bun'), 'opencode');
});

test('locale from options or the environment', () => {
  assert.equal(detectLocale('ja'), 'ja');
  assert.equal(detectLocale('pt-br'), 'pt-BR');
  assert.equal(detectLocale(undefined, { LANG: 'zh_CN.UTF-8' }), 'zh');
  assert.equal(detectLocale(undefined, { LANG: 'zh_TW.UTF-8' }), 'zh-TW');
  assert.equal(detectLocale(undefined, { LC_ALL: 'de_DE.UTF-8', LANG: 'en_US' }), 'de');
  assert.equal(detectLocale(undefined, { LANG: 'C' }), 'en');
  assert.equal(detectLocale(undefined, {}), 'en');
});

test('local search: every word must match; names rank above descriptions, then score', () => {
  const plugins = [
    entry({ name: 'opencode-notes', title: 'Notes', description: 'Keep git notes', score: 90 }),
    entry({ name: 'opencode-git-commit', title: 'Git commit', description: 'Writes commit messages', score: 40 }),
    entry({ name: 'memory', title: 'Memory', description: 'Remembers things', keywords: ['git'], score: 99 }),
  ];
  assert.deepEqual(searchCatalog(plugins, 'git').map((p) => p.name), ['opencode-git-commit', 'memory', 'opencode-notes']);
  assert.deepEqual(searchCatalog(plugins, 'git commit').map((p) => p.name), ['opencode-git-commit']);
  assert.deepEqual(searchCatalog(plugins, 'tools', { tools: 'Tools' }).length, 3);
  assert.equal(searchCatalog(plugins, '').length, 3);
  assert.equal(compact(1234), '1.2k');
  assert.equal(compact(56_789), '57k');
  assert.equal(compact(2_500_000), '2.5M');
  assert.equal(compact(null), '—');
});

test('catalog is cached with its ETag and revalidated; an old copy survives an outage', async () => {
  const stored = new Map<string, unknown>();
  const calls: (string | null)[] = [];
  let online = true;
  const fetchImpl = (async (_url: string, init: { headers: Record<string, string> }) => {
    calls.push(init.headers['if-none-match'] ?? null);
    if (!online) throw new Error('offline');
    if (init.headers['if-none-match'] === 'W/"1"') return new Response(null, { status: 304 });
    return new Response(JSON.stringify({ api: 1, plugins: [entry({})], categories: [] }), { status: 200, headers: { etag: 'W/"1"' } });
  }) as unknown as typeof fetch;
  const store = { get: async (k: string) => stored.get(k), set: async (k: string, v: unknown) => void stored.set(k, v) };

  const od = new OpenDock('https://od.test/', store, fetchImpl);
  assert.equal((await od.catalog('en')).plugins.length, 1);
  await od.catalog('en'); // fresh: no request
  assert.deepEqual(calls, [null]);
  assert.equal((await od.catalog('en', { maxAgeMs: 0 })).plugins.length, 1); // revalidated: 304
  assert.deepEqual(calls, [null, 'W/"1"']);

  online = false;
  const later = new OpenDock('https://od.test', store, fetchImpl); // a restart: the copy comes from storage
  assert.equal((await later.catalog('en', { maxAgeMs: 0 })).plugins.length, 1);
  await assert.rejects(new OpenDock('https://od.test', null, fetchImpl).catalog('en'), /Cannot reach/);
});

test('project config: add keeps comments, replaces the same package, remove takes every entry', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'opendock-market-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  // No .opencode config yet: one is created.
  const created = await addToProject(dir, 'pkg-a');
  assert.equal(created, path.join(dir, '.opencode', 'opencode.jsonc'));
  assert.deepEqual(JSON.parse(await readFile(created, 'utf8')).plugins, ['pkg-a']);

  await writeFile(
    created,
    `{
  // my plugins
  "plugins": [
    "pkg-a@1.0.0",
    { "package": "@s/pkg-b", "options": { "x": 1 } },
  ],
}
`,
  );
  await addToProject(dir, 'pkg-a@2.0.0');
  await addToProject(dir, '@s/pkg-b@3.0.0');
  await addToProject(dir, 'pkg-c');
  const text = await readFile(created, 'utf8');
  assert.match(text, /\/\/ my plugins/);
  assert.match(text, /"pkg-a@2\.0\.0"/);
  assert.match(text, /"package": "@s\/pkg-b@3\.0\.0"/);
  assert.match(text, /"options": \{ "x": 1 \}|"x": 1/);
  assert.deepEqual((await projectPlugins(dir)).map((p) => p.name), ['pkg-a', '@s/pkg-b', 'pkg-c']);

  // The root opencode.json lists one too.
  await writeFile(path.join(dir, 'opencode.json'), JSON.stringify({ plugins: ['pkg-a', 'other'] }));
  const files = await removeFromProject(dir, 'pkg-a');
  assert.equal(files.length, 2);
  assert.deepEqual((await projectPlugins(dir)).map((p) => p.name), ['@s/pkg-b', 'pkg-c', 'other']);
  assert.deepEqual(await removeFromProject(dir, 'not-there'), []);
});

test('project config: removing leaves a config that still parses, however the list is written', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'opendock-market-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'opencode.jsonc');
  for (const [before, after] of [
    ['{ "plugins": ["keep", "gone"] }', '{ "plugins": ["keep"] }'],
    ['{"plugins":["keep","gone"]}', '{"plugins":["keep"]}'],
    ['{ "plugins": ["keep", "gone",] }', '{ "plugins": ["keep",] }'],
    // Not the last one: jsonc-parser takes it out, and breaks the lines as it does.
    ['{ "plugins": ["gone", "keep", "gone@1.0.0"] }', '{\n  "plugins": [\n    "keep"\n  ]\n}'],
    ['{ "plugins": ["keep", { "package": "gone", "options": { "x": [1, 2] } }] }', '{ "plugins": ["keep"] }'],
    ['{ "plugins": ["gone"] }', '{\n  "plugins": []\n}'],
    ['{\n  "plugins": [\n    "keep", // mine, "all"\n    "gone"\n  ]\n}', '{\n  "plugins": [\n    "keep" // mine, "all"\n  ]\n}'],
    ['{\r\n  "plugins": [\r\n    "keep",\r\n    "gone"\r\n  ]\r\n}', '{\r\n  "plugins": [\r\n    "keep"\r\n  ]\r\n}'],
  ]) {
    await writeFile(file, before);
    assert.deepEqual(await removeFromProject(dir, 'gone'), [file]);
    assert.equal(await readFile(file, 'utf8'), after);
  }
  // The bracket would end up inside the comment: refused, not written.
  const risky = '{ "plugins": ["keep", // mine\n  "gone"] }';
  await writeFile(file, risky);
  await assert.rejects(removeFromProject(dir, 'gone'), /was not changed/);
  assert.equal(await readFile(file, 'utf8'), risky);
});

test('project config: a subfolder has what the folders above list, and removing takes it from there', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'opendock-market-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const sub = path.join(dir, 'packages', 'app');
  await mkdir(sub, { recursive: true });
  const above = await addToProject(dir, 'pkg-a');
  assert.deepEqual(await projectPlugins(sub), [{ name: 'pkg-a', spec: 'pkg-a', file: above }]);
  assert.deepEqual(await removeFromProject(sub, 'pkg-a'), [above]);
  assert.deepEqual(await projectPlugins(sub), []);
});

test('project config: a file that cannot be edited safely is reported and left as it is', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'opendock-market-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, '.opencode'));
  const file = path.join(dir, '.opencode', 'opencode.jsonc');
  for (const [text, why] of [
    ['{\n  "plugins": ["pkg-a" "pkg-b"]\n}', /not valid JSON \(line 2: CommaExpected\)/],
    ['["pkg-a"]', /not a JSON object/],
    ['{ "plugins": "pkg-a" }', /"plugins" is not a list/],
  ] as const) {
    await writeFile(file, text);
    await assert.rejects(addToProject(dir, 'pkg-c'), (err: Error) => err instanceof MarketError && why.test(err.message) && err.message.includes(file));
    assert.equal(await readFile(file, 'utf8'), text);
  }
  await writeFile(file, '{ "plugins": ["pkg-a" "pkg-b"] }');
  await assert.rejects(removeFromProject(dir, 'pkg-a'), /not valid JSON/);
  assert.deepEqual(await removeFromProject(dir, 'elsewhere'), [], 'a broken file that does not list it is not in the way');

  await writeFile(file, '');
  await addToProject(dir, 'pkg-c');
  assert.deepEqual((await projectPlugins(dir)).map((p) => p.name), ['pkg-c'], 'an empty file is fine');
});

test('market: lists what is still downloading and the terminal-only plugins, which OpenCode does not', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'opendock-market-'));
  const global = path.join(configHome, 'opencode');
  t.after(() => Promise.all([dir, global].map((d) => rm(d, { recursive: true, force: true }))));
  await mkdir(global);
  await writeFile(path.join(global, 'opencode.json'), JSON.stringify({ plugins: ['loaded', 'coming@1.2.0', 'file:///x/local', '-off'] }));
  await writeFile(path.join(global, 'cli.json'), JSON.stringify({ plugins: ['pkg-tui'] }));
  const listLoaded = async (): Promise<LoadedPlugin[]> => [{ source: { type: 'package', target: 'loaded', version: '1.0.0' }, state: { status: 'active' } }];
  const at = (directory: string) => new Market({ opendock: {} as OpenDock, directory, locale: 'en', listLoaded });
  const list = (await at(dir).installed()).map((p) => [p.name, p.target, p.status, p.project, p.cli ?? false]);
  assert.deepEqual(list, [
    ['coming', 'coming@1.2.0', 'configured', false, false],
    ['loaded', 'loaded', 'active', false, false],
    ['pkg-tui', 'pkg-tui', 'configured', false, true],
  ]);
  // OpenCode's own config folder opened as a project: its config is still the global one.
  assert.ok((await at(global).installed()).every((p) => !p.project));
});

test('market: install and remove go through opencode plugin, only for listed OpenCode 2 packages', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'opendock-market-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, '.opencode'));

  const runs: string[][] = [];
  const details: Record<string, unknown> = {
    'pkg-v2': { name: 'pkg-v2', url: 'https://od.test/plugins/pkg-v2', install: { spec: 'pkg-v2', command: 'x', compatibility: 'yes' } },
    'pkg-tui': { name: 'pkg-tui', surfaces: ['tui'], url: 'https://od.test/plugins/pkg-tui', install: { spec: 'pkg-tui', command: 'x', compatibility: 'yes' } },
    'pkg-v1': { name: 'pkg-v1', url: 'https://od.test/plugins/pkg-v1', install: null },
  };
  const opendock = {
    plugin: async (name: string) => {
      if (!details[name]) throw new Error(`"${name}" is not listed on OpenDock.`);
      return details[name];
    },
  } as unknown as OpenDock;
  const loaded: LoadedPlugin[] = [
    { source: { type: 'package', target: 'pkg-v2@1.0.0', version: '1.0.0', outdated: true }, state: { status: 'active' } },
    { source: { type: 'builtin' }, state: { status: 'active' } },
  ];
  const market = new Market({
    opendock,
    directory: dir,
    locale: 'en',
    listLoaded: async () => loaded,
    run: async (args) => (runs.push(args), { code: 0, output: '' }),
  });

  await market.install('pkg-v2', 'global');
  assert.deepEqual(runs.at(-1), ['plugin', 'add', 'pkg-v2']);
  await assert.rejects(market.install('pkg-v1', 'global'), /OpenCode 1 only/);
  await assert.rejects(market.install('nope', 'global'), MarketError);
  await assert.rejects(market.install('github:evil/x', 'global'), /not an npm package name/);

  await assert.rejects(market.install('pkg-tui', 'project'), /cli\.json/);
  await market.install('pkg-v2', 'project');
  assert.equal(runs.length, 1); // the project scope edits the config, no CLI call
  const installed = await market.installed();
  assert.deepEqual(installed.map((p) => [p.name, p.target, p.outdated, p.project]), [['pkg-v2', 'pkg-v2@1.0.0', true, true]]);

  await market.remove('pkg-v2', 'global');
  assert.deepEqual(runs.at(-1), ['plugin', 'remove', 'pkg-v2@1.0.0']); // the configured spec

  const notThere = new Market({ opendock, directory: dir, locale: 'en', listLoaded: async () => [], run: async () => ({ code: 0, output: 'Plugin "pkg-v2" is not configured' }) });
  await assert.rejects(notThere.remove('pkg-v2', 'global'), /older "plugin" key/, 'an entry OpenCode did not find is not reported as removed');

  const failing = new Market({ opendock, directory: dir, locale: 'en', listLoaded: async () => [], run: async () => ({ code: 1, output: 'npm ERR! 404' }) });
  await assert.rejects(failing.install('pkg-v2', 'global'), /npm ERR! 404/);
});

test('wrap fits text to terminal columns, CJK counting double', () => {
  assert.deepEqual(wrap('one two three four', 9), ['one two', 'three', 'four']);
  assert.deepEqual(wrap('记忆与上下文插件', 8), ['记忆与上', '下文插件']);
  assert.deepEqual(wrap('a b c d e f g h', 3, 2), ['a b', 'c…']);
});
