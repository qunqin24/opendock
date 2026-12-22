// The Desktop page (gui/): its manifest matches the package, and its setup runs against a stub of the
// Psychoscript host: it adds the page and the command, loads the catalog over the RPC and draws it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { compact, detectLocale, searchCatalog } from '../src/opendock.ts';

const root = path.join(import.meta.dirname, '..');

/** The flat `key = value` lines of plugin.toml (strings and string arrays: all the manifest uses). */
function parseToml(text: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const line of text.split('\n')) {
    const m = /^([a-z_]+)\s*=\s*(.+)$/.exec(line.trim());
    if (m) out[m[1]] = JSON.parse(m[2]);
  }
  return out;
}

test('gui manifest: exported, published, and versioned with the package', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.exports['./gui-experimental'], './gui/plugin.toml');
  const manifest = parseToml(await readFile(path.join(root, 'gui/plugin.toml'), 'utf8'));
  assert.equal(manifest.id, 'opendock');
  assert.equal(manifest.version, pkg.version, 'release-please bumps both (extra-files)');
  assert.match(String(manifest.contract), /^\d+\.\d+$/);
  assert.deepEqual(manifest.capabilities, ['server-write']);
  // Every module the entry reaches, and every module in lib/: one left out of `files` breaks the published page.
  const modules = new Set<string>();
  const visit = (file: string) => {
    if (modules.has(file)) return;
    modules.add(file);
    for (const [, id] of readFileSync(path.join(root, file), 'utf8').matchAll(/(?<![\w.@])require\("(\.[^"]*)"\)/g)) {
      visit(path.posix.join(path.posix.dirname(file), id));
    }
  };
  visit(`gui/${manifest.entry}`);
  for (const name of await readdir(path.join(root, 'gui/lib'))) assert.ok(modules.has(`gui/lib/${name}`), `gui/lib/${name} is required from the entry`);
  for (const file of ['gui/plugin.toml', 'gui/icons/cards.svg', ...modules]) assert.ok(pkg.files.includes(file), `${file} is published`);
});

/** Loads a module of gui/ as the host does: CommonJS, local modules by relative path, one instance each. */
function requireGui(context: vm.Context, host: Record<string, unknown>, file: string, loaded = new Map<string, unknown>()): unknown {
  if (loaded.has(file)) return loaded.get(file);
  const module = { exports: {} as unknown };
  const require = (id: string) => (id in host ? host[id] : requireGui(context, host, path.join(path.dirname(file), id), loaded));
  vm.runInContext(`(function (module, require) {${readFileSync(file, 'utf8')}\n})`, context, { filename: file })(module, require);
  loaded.set(file, module.exports);
  return module.exports;
}

type Node = { type: string; args: unknown[] };
const texts = (node: unknown): string[] => {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap(texts);
  if (node && typeof node === 'object') {
    const n = node as Record<string, unknown>;
    return [...(typeof n.text === 'string' ? [n.text] : []), ...Object.values(n).flatMap(texts)];
  }
  return [];
};

/** Every node of one kind (`markdown`, `select`, …) in a drawn tree. */
const nodesOf = (node: unknown, type: string): Node[] => {
  if (Array.isArray(node)) return node.flatMap((n) => nodesOf(n, type));
  if (node && typeof node === 'object') {
    const n = node as Node & Record<string, unknown>;
    return [...(n.type === type ? [n] : []), ...Object.values(n).flatMap((v) => nodesOf(v, type))];
  }
  return [];
};
/** The props of the first node of a kind with this key. */
const propsOf = (tree: unknown, type: string, key: string): any =>
  nodesOf(tree, type)
    .flatMap((n) => n.args)
    .find((a) => a && typeof a === 'object' && (a as { key?: string }).key === key);

/** `memory` outlives a script, as the Store's does a reload: pass the same map to load the page again. */
type Host = { now?: () => number; unfetched?: Set<string>; stored?: Map<string, unknown>; menu?: string };
async function loadPage(rpc: (method: string, input: unknown) => unknown, locale = 'zh-CN', memory = new Map<string, unknown>(), host_: Host = {}) {
  const signal = () => ({ Connect() {} });
  const ui = new Proxy(
    { each: (items: unknown[], _k: unknown, _v: unknown, build: (i: unknown, n: number) => unknown) => items.map(build) },
    { get: (target, name: string) => (target as Record<string, unknown>)[name] ?? ((...args: unknown[]) => ({ type: name, args })) },
  );
  const added: { page?: any; pages: any[]; commands: any[]; opened?: string; command?: any } = { pages: [], commands: [] };
  const calls: string[] = [];
  const asked: string[][] = [];
  const toasts: { title: string; variant?: string; actions?: { label: string; run?: () => void }[]; dismissed: boolean; description?: string }[] = [];
  const dialogs: { title: string; body?: string }[] = [];
  let agreed = true;
  const toast = (spec: { title: string; variant?: string }) => {
    const shown = { ...spec, dismissed: false };
    toasts.push(shown);
    return { Dismiss: () => (shown.dismissed = true) };
  };
  const disposing: ((reason: string) => void)[] = [];
  const focus: ((gained: boolean) => void)[] = [];
  const stored = host_.stored ?? new Map<string, unknown>();
  const services: Record<string, unknown> = {
    Server: {
      IsLive: () => true,
      RpcAsync: async (id: string, method: string, input: unknown) => {
        calls.push(`${id}.${method}`);
        // Pictures come back as data URLs from the server part; here each is its URL behind "data:".
        if (method === 'images') {
          const urls = (input as { urls: string[] }).urls;
          asked.push([...urls]);
          const failed = urls.filter((u) => host_.unfetched?.has(u));
          const images = Object.fromEntries(urls.filter((u) => !failed.includes(u)).map((u) => [u, `data:${u}`]));
          return { ok: true, status: 200, text: '', json: { output: { images, failed } } };
        }
        return { ok: true, status: 200, text: '', json: { output: rpc(method, input) } };
      },
      RequestAsync: async () => ({ ok: true, status: 200, text: '', json: {} }),
      OnEvent: signal,
    },
    Sessions: { Routed: () => ({ directory: '/work/app', serverId: 'local' }), RoutedChanged: signal() },
    I18n: { Locale: () => ({ id: locale.split('-')[0], tag: locale }), Changed: signal() },
    Toast: { Show: toast, Success: (title: string) => toast({ title, variant: 'success' }), Error: (title: string, description: string) => toast({ title: `${title}: ${description}`, variant: 'error' }) },
    Dialog: { ConfirmAsync: async (spec: { title: string; body?: string }) => (dialogs.push(spec), agreed) },
    Layout: { OpenSettings: (id: string) => (added.opened = id) },
    System: { OpenExternal() {} },
    Composer: { Active: () => false, Directory: () => '' },
    Servers: { Current: () => 'local' },
    App: {},
    Menu: { OpenAsync: async () => host_.menu ?? null },
    Images: { Load: (src: string) => src, State: () => ({ status: 'loaded', width: 80, height: 20 }) },
    Store: {
      Value: (name: string, initial: unknown) => ({
        Get: () => (stored.has(name) ? stored.get(name) : initial),
        Set: (v: unknown) => stored.set(name, v),
        Version: () => stored.size,
        Changed: signal(),
      }),
      Memory: (name: string, initial: unknown) => ({
        Get: () => (memory.has(name) ? memory.get(name) : initial),
        // The host keeps plain data: what comes back is a copy.
        Set: (v: unknown) => memory.set(name, structuredClone(JSON.parse(JSON.stringify(v)))),
      }),
    },
  };
  let version = 0;
  let text = '';
  const ctx = {
    options: {},
    GetService: (name: string) => services[name],
    CreateSignal: () => ({ Fire: () => version++, Version: () => version, Connect() {} }),
    CreateEditor: () => ({ Text: () => text, SetText: (t: string) => (text = t), Version: () => text }),
    FocusChanged: { Connect: (fn: (gained: boolean) => void) => focus.push(fn) },
    Disposing: { Connect: (fn: (reason: string) => void) => disposing.push(fn) },
    AddSettingsPage: (spec: any) => {
      added.pages.push(spec);
      added.page ??= spec;
    },
    AddCommand: (spec: any) => {
      added.commands.push(spec);
      added.command ??= spec;
    },
  };
  // Waits of ten seconds and more (the first look for updates) are held for the test to run.
  const later: (() => void)[] = [];
  const timeout = (fn: () => void, ms: number) => (ms >= 10_000 ? (later.push(fn), undefined) : setTimeout(fn, ms));
  // The script's clock can be moved on.
  const context = vm.createContext({ setTimeout: timeout, clearTimeout, console, ...(host_.now ? { Date: { now: host_.now } } : {}) });
  const host = { '@opencode/plugin': { defineWindow: (setup: unknown) => setup }, '@opencode/ui': ui };
  (requireGui(context, host, path.join(root, 'gui/init.js')) as (c: typeof ctx) => void)(ctx);
  const view = { Memo: (_k: string, _v: unknown, build: () => unknown) => build() };
  const render = () => added.page.render(view, {}) as Node;
  const renderInstalled = () => added.pages.find((p) => p.id === 'installed').render(view, {}) as Node;
  const dispose = () => disposing.forEach((fn) => fn('reload'));
  const gainFocus = () => focus.forEach((fn) => fn(true));
  const runLater = () => later.splice(0).forEach((fn) => fn());
  const answer = (yes: boolean) => (agreed = yes);
  return { added, asked, calls, render, renderInstalled, stored, toasts, dialogs, answer, dispose, gainFocus, runLater };
}

const tick = () => new Promise((r) => setTimeout(r, 10));

const catalog = {
  categories: [{ id: 'git', name: 'Git 与版本控制', count: 1 }],
  plugins: [
    { name: 'opencode-git-thing', title: 'Git Thing', description: '提交信息', keywords: [], category: 'git', owner: 'me', version: '1.0.0', stars: 1200, downloadsMonth: 50, score: 1, opencode: 'v2', health: 'ok', installable: 'yes' },
    { name: 'old-plugin', title: 'Old', description: null, keywords: [], category: 'git', owner: null, version: '0.1.0', stars: 0, downloadsMonth: null, score: 0, opencode: 'v1', health: 'warn', installable: 'no' },
  ],
};

test('gui page: adds the page and /market, loads the catalog over the RPC and draws it', async () => {
  const { added, calls, render } = await loadPage((method) => (method === 'catalog' ? catalog : { plugins: [{ name: 'old-plugin', target: 'old-plugin', outdated: true, project: false }] }));
  assert.equal(added.page.id, 'opendock');
  assert.deepEqual(added.pages.map((p) => [p.id, p.title]), [['opendock', '插件市场'], ['installed', '已安装插件']]);
  assert.equal(added.command.slash.name, 'market');
  assert.deepEqual(added.commands.map((c) => c.slash.name), ['market', 'market-installed']);

  assert.ok(texts(render()).some((t) => t.includes('正在加载')), 'loading first');
  await new Promise((r) => setTimeout(r, 10));
  const drawn = texts(render()).join('\n');
  assert.deepEqual(calls.slice(0, 2), ['opendock.catalog', 'opendock.installed']);
  assert.match(drawn, /opencode-git-thing/);
  assert.match(drawn, /★ 1\.2k · ↓ 50\/月 · Git 与版本控制/);
  assert.match(drawn, /只支持 OpenCode 1/);
  assert.match(drawn, /有更新/);

  added.command.run('commit');
  assert.equal(added.opened, 'opendock');
  assert.doesNotMatch(texts(render()).join('\n'), /old-plugin/, 'the words search the catalog');
});

test('gui page: English outside Chinese, and an unreachable server says why', async () => {
  const { render } = await loadPage(() => {
    throw new Error('boom');
  }, 'de-DE');
  render();
  await new Promise((r) => setTimeout(r, 10));
  const drawn = texts(render()).join('\n');
  assert.match(drawn, /Cannot load OpenDock/);
  assert.match(drawn, /boom/);
});

const three = {
  categories: [
    { id: 'git', name: 'Git', count: 2 },
    { id: 'ui', name: 'UI', count: 1 },
  ],
  plugins: [
    { name: 'a-top', title: 'A', description: 'first by score', keywords: [], category: 'git', owner: 'me', avatar: 'https://avatars.githubusercontent.com/u/1?v=4', version: '1.0.0', stars: 10, downloadsMonth: 900, score: 90, opencode: 'v2', desktop: false, health: 'ok', installable: 'yes', updatedAt: '2026-01-01' },
    { name: 'b-starry', title: 'B', description: 'many stars', keywords: [], category: 'git', owner: 'you', version: '1.0.0', stars: 5000, downloadsMonth: 10, score: 50, opencode: 'v1', desktop: false, health: 'ok', installable: 'no', updatedAt: '2026-06-01' },
    { name: 'c-desk', title: 'C', description: 'has a desktop page', keywords: [], category: 'ui', owner: 'me', version: '1.0.0', stars: 100, downloadsMonth: 100, score: 10, opencode: 'both', desktop: true, health: 'ok', installable: 'yes', updatedAt: '2026-12-01' },
  ],
};
const names = (tree: unknown) => nodesOf(tree, 'text').map((n) => n.args[0]).filter((t) => typeof t === 'string' && /^[a-c]-/.test(t));

test('gui list: sorts, filters by OpenCode version and category, switches to cards and remembers it', async () => {
  const { render, stored } = await loadPage((method) => (method === 'catalog' ? three : { plugins: [] }));
  render();
  await tick();
  assert.deepEqual(names(render()), ['a-top', 'b-starry', 'c-desk'], 'ranking keeps OpenDock order');

  propsOf(render(), 'select', 'sort').onChange({ value: 'stars' });
  assert.deepEqual(names(render()), ['b-starry', 'c-desk', 'a-top']);
  assert.deepEqual({ ...(stored.get('prefs') as object) }, { sort: 'stars', layout: 'list' }, 'the order is kept');
  propsOf(render(), 'select', 'sort').onChange({ value: 'updated' });
  assert.deepEqual(names(render()), ['c-desk', 'b-starry', 'a-top']);

  propsOf(render(), 'select', 'compat').onChange({ value: 'v2' });
  assert.deepEqual(names(render()), ['c-desk', 'a-top'], 'v2 includes plugins for both');
  propsOf(render(), 'select', 'compat').onChange({ value: 'desktop' });
  assert.deepEqual(names(render()), ['c-desk']);
  propsOf(render(), 'select', 'compat').onChange({ value: 'all' });
  propsOf(render(), 'select', 'category').onChange({ value: 'git' });
  assert.deepEqual(names(render()), ['b-starry', 'a-top']);

  propsOf(render(), 'segmented', 'layout').onChange({ value: 'grid' });
  assert.equal(propsOf(render(), 'box', 'results-grid')?.cols, 2, 'cards in two columns');
  assert.deepEqual({ ...(stored.get('prefs') as object) }, { sort: 'updated', layout: 'grid' });
  assert.equal(nodesOf(render(), 'image').length, 0, 'a letter tile while the avatar is on its way');
  await tick();
  const avatar = nodesOf(render(), 'image').map((n) => n.args[0] as { image: string })[0];
  assert.equal(avatar?.image, 'data:https://avatars.githubusercontent.com/u/1?v=4&s=128', 'GitHub avatars come through the server, in one size for every page');
});

const readmeHtml = `<h1>Git Thing</h1>
<p>Writes <strong>commit</strong> messages with <code>git</code>. See <a href="https://example.com/docs">the docs</a> or <a href="#usage">usage</a>.</p>
<p><img src="https://img.shields.io/badge/a-b.svg" alt="badge" loading="lazy" /></p>
<ul>
<li>one</li>
<li>two <em>items</em></li>
</ul>
<pre><code class="language-sh">npm i git-thing
</code></pre>
<blockquote>
<p>Note &amp; warning</p>
</blockquote>
<table>
<thead><tr><th>Option</th><th align="right">Default</th></tr></thead>
<tbody><tr><td>size</td><td align="right">1</td></tr></tbody>
</table>`;

test('gui plugin page: README as Markdown, facts, versions and links; the owner opens the author page', async () => {
  const detail = {
    ...catalog.plugins[0], avatar: null, category: { id: 'git', name: 'Git 与版本控制' }, url: 'https://www.opendock.net/zh/plugins/x',
    npm: 'https://www.npmjs.com/package/opencode-git-thing', repository: 'https://github.com/me/git-thing', homepage: 'https://github.com/me/git-thing',
    license: 'MIT', forks: 3, openIssues: 0, createdAt: '2025-03-04T00:00:00Z', healthLabel: '健康', healthReasons: [],
    install: { spec: 'opencode-git-thing', compatibility: 'v2' }, recentVersions: [{ version: '1.0.0', published: '2026-01-02T00:00:00Z' }],
    readme: { html: readmeHtml, language: null },
  };
  const author = { login: 'me', avatar: null, github: true, profileUrl: 'https://github.com/me', url: 'https://www.opendock.net/zh/authors/me', name: 'Me Myself', bio: 'I write plugins', company: null, location: 'Earth', website: null, stars: 1200, downloadsMonth: 50, plugins: [catalog.plugins[0]] };
  const { render, calls } = await loadPage((method) => (method === 'catalog' ? catalog : method === 'plugin' ? detail : method === 'author' ? author : { plugins: [] }));
  render();
  await tick();
  propsOf(render(), 'row', 'p:opencode-git-thing').onPress();
  await tick();
  render();
  await tick();
  const page = render();
  const md = nodesOf(page, 'markdown').map((n) => (n.args[0] as { source: string }).source).join('\n\n');
  assert.match(md, /^# Git Thing/);
  assert.match(md, /Writes \*\*commit\*\* messages with `git`\. See \[the docs\]\(https:\/\/example\.com\/docs\) or usage\./);
  assert.doesNotMatch(md, /shields/, 'a paragraph of images is not Markdown');
  assert.ok(
    nodesOf(page, 'image').some((n) => (n.args[0] as { image?: string }).image === 'data:https://img.shields.io/badge/a-b.svg'),
    'it is drawn as an image',
  );
  assert.match(md, /- one\n- two \*items\*/);
  assert.match(md, /```sh\nnpm i git-thing\n```/);
  assert.match(md, /> Note & warning/);
  assert.match(md, /\| Option \| Default \|\n\| --- \| ---: \|\n\| size \| 1 \|/);
  const drawn = texts(page).join('\n');
  for (const s of ['MIT', '2025-03-04', '1.0.0', '2026-01-02', '源码', 'npm', '全部插件']) assert.ok(drawn.includes(s), `shows ${s}`);
  assert.ok(calls.includes('opendock.plugin'));

  propsOf(page, 'row', 'owner').onPress();
  await tick();
  const authorPage = texts(render()).join('\n');
  assert.match(authorPage, /Me Myself/);
  assert.match(authorPage, /I write plugins/);
  assert.match(authorPage, /opencode-git-thing/);
  assert.match(authorPage, /Earth/);
  assert.match(authorPage, /opencode-git-thing/, 'back goes to the plugin underneath');
});

test('gui installed filter: lists installed plugins, ones OpenDock does not list too, and updates all', async () => {
  const mine = [
    { name: 'opencode-git-thing', target: 'opencode-git-thing', version: '0.9.0', outdated: true, status: 'active', error: null, project: false },
    { name: 'private-pkg', target: 'private-pkg', version: '1.0.0', outdated: true, status: 'active', error: null, project: true },
  ];
  const { render } = await loadPage((method) => (method === 'catalog' ? catalog : { plugins: mine }));
  render();
  await tick();
  propsOf(render(), 'select', 'filter').onChange({ value: 'installed' });
  await tick();
  const drawn = texts(render()).join('\n');
  assert.match(drawn, /opencode-git-thing/);
  assert.match(drawn, /private-pkg/);
  assert.match(drawn, /不在 OpenDock 上/);
  assert.match(drawn, /当前项目/);
  assert.doesNotMatch(drawn, /old-plugin/);
  propsOf(render(), 'select', 'filter').onChange({ value: 'updates' });
  await tick();
  assert.ok(propsOf(render(), 'button', 'update-all'), 'two updates: one button for both');
});

test('gui installed page: both scopes, versions, check for updates, update all and remove', async () => {
  const mine = [
    { name: 'opencode-git-thing', target: 'opencode-git-thing', version: '0.9.0', outdated: true, status: 'active', error: null, project: false },
    { name: 'private-pkg', target: 'private-pkg', version: '1.0.0', outdated: true, status: 'active', error: null, project: true },
    { name: 'broken-pkg', target: 'broken-pkg', version: '2.0.0', outdated: false, status: 'failed', error: 'Cannot find module x', project: false },
  ];
  const removed: unknown[] = [];
  const { added, renderInstalled, calls } = await loadPage((method, input) => {
    if (method === 'catalog') return catalog;
    if (method === 'remove') return (removed.push(input), {});
    return { plugins: mine };
  });
  added.commands.find((c) => c.slash.name === 'market-installed').run();
  assert.equal(added.opened, 'installed', '/market-installed opens the installed page');
  renderInstalled();
  await tick();
  await tick();
  const page = renderInstalled();
  const drawn = texts(page).join('\n');
  assert.match(drawn, /已安装 3 个 · 2 个有更新/);
  assert.match(drawn, /所有项目/);
  assert.match(drawn, /本项目 · app/);
  assert.match(drawn, /0\.9\.0 → 1\.0\.0/, 'the newer version from OpenDock');
  assert.match(drawn, /Cannot find module x/, 'a failed plugin says why');
  assert.ok(drawn.indexOf('broken-pkg') < drawn.indexOf('opencode-git-thing'), 'failed ones first');
  assert.ok(calls.includes('opendock.installed'));
  assert.equal(propsOf(page, 'button', 'update-all')?.text, '全部更新（2）');

  propsOf(page, 'button', 'remove').onPress();
  await tick();
  assert.equal(removed.length, 1, 'remove asks the server part after the confirmation');
});

test('gui: a terminal-only plugin shows as installed, and says it changes nothing in the app', async () => {
  const mine = [
    { name: 'pkg-tui', target: 'pkg-tui', version: null, outdated: false, status: 'configured', error: null, project: false, cli: true },
    { name: 'opencode-git-thing', target: 'opencode-git-thing', version: null, outdated: false, status: 'configured', error: null, project: false },
  ];
  const tui = { ...catalog.plugins[0], name: 'pkg-tui', title: 'Pkg TUI', surfaces: ['tui'] };
  const { render, added } = await loadPage((method) => {
    if (method === 'catalog') return { ...catalog, plugins: [tui, catalog.plugins[0]] };
    if (method === 'plugin') return { ...tui, category: catalog.categories[0], url: 'https://od.test/p', license: null, healthLabel: '', healthReasons: [], install: { spec: 'pkg-tui', compatibility: 'yes' } };
    return { plugins: mine };
  });
  render();
  await tick();
  await tick();
  const row = (name: string) => nodesOf(render(), 'row').find((n) => n.args.some((a) => (a as { key?: string })?.key === `p:${name}`));
  const terminal = texts(row('pkg-tui'));
  assert.ok(terminal.includes('已安装') && terminal.includes('仅终端') && !terminal.includes('等待安装'), terminal.join(' '));
  assert.ok(texts(row('opencode-git-thing')).includes('等待安装'), 'one still downloading says so');

  (row('pkg-tui')!.args.find((a) => (a as { onPress?: () => void })?.onPress) as { onPress: () => void }).onPress();
  await tick();
  assert.match(texts(render()).join('\n'), /对桌面版没有影响/);
  assert.ok(added.pages.length);
});

test('gui installed page: a plugin opens in place, and back returns to the installed list, not the market', async () => {
  const mine = [{ name: 'opencode-git-thing', target: 'opencode-git-thing', version: '1.0.0', outdated: false, status: 'active', error: null, project: false }];
  const detail = { ...catalog.plugins[0], category: { id: 'git', name: 'Git' }, url: 'https://www.opendock.net/x', healthLabel: '健康', healthReasons: [], install: null, recentVersions: [], readme: null };
  const { added, render, renderInstalled } = await loadPage((method) => (method === 'catalog' ? catalog : method === 'plugin' ? detail : { plugins: mine }));
  render();
  await tick();
  renderInstalled();
  await tick();
  propsOf(renderInstalled(), 'row', 'i:global:opencode-git-thing').onPress();
  await tick();
  assert.equal(added.opened, undefined, 'stays on the installed page');
  const back = propsOf(renderInstalled(), 'button', 'back');
  assert.equal(back?.text, '已安装插件', 'back says where it goes');
  assert.equal(propsOf(render(), 'button', 'back'), undefined, 'the market keeps its own list');

  renderInstalled(); // the page on screen
  back.onPress();
  assert.ok(propsOf(renderInstalled(), 'row', 'i:global:opencode-git-thing'), 'the installed list again');

  propsOf(render(), 'row', 'p:opencode-git-thing').onPress();
  await tick();
  assert.equal(propsOf(render(), 'button', 'back')?.text, '全部插件', 'from the market, back is the market');
});

test('gui: an avatar is asked for once across pages, the next page\'s come early, and README pictures are asked for apart', async () => {
  const at = (n: number) => `https://avatars.githubusercontent.com/u/${n}?v=4`;
  const plugins = Array.from({ length: 100 }, (_, i) => ({ ...catalog.plugins[0], name: `p-${i}`, avatar: at(i), score: 1000 - i }));
  const detail = { ...plugins[0], category: { id: 'git', name: 'Git' }, url: 'https://www.opendock.net/x', healthLabel: '健康', healthReasons: [], install: null, recentVersions: [], readme: { html: '<p><img src="https://example.com/large.png"></p>', language: null } };
  const { calls, render, asked } = await loadPage((method) => (method === 'catalog' ? { ...catalog, plugins } : method === 'plugin' ? detail : { plugins: [] }));
  render();
  await tick();
  render();
  await tick();
  const avatars = asked.flat();
  const shown = nodesOf(render(), 'row').filter((n) => String((n.args[1] as any)?.key ?? '').startsWith('p:')).length;
  assert.ok(shown > 0 && avatars.length > shown, 'more than the page on screen');
  assert.equal(new Set(avatars).size, avatars.length, 'each once');

  const before = calls.filter((c) => c.endsWith('.images')).length;
  propsOf(render(), 'row', 'p:p-0').onPress();
  await tick();
  render();
  await tick();
  assert.deepEqual(asked.slice(before).flat(), ['https://example.com/large.png'], 'the details page asks only for the README picture');
});

// gui/lib/format.js is CommonJS for the Desktop host and src/opendock.ts is a TypeScript module for Node:
// no one file serves both, so the copies are held to the same answers.
test('gui and src agree on the language, the counts and the search', () => {
  const gui = requireGui(vm.createContext({}), {}, path.join(root, 'gui/lib/format.js')) as {
    detectLocale: (candidates: unknown[]) => string;
    compact: (n: number | null | undefined) => string;
    searchCatalog: (plugins: unknown[], query: string, names: Record<string, string>) => { name: string }[];
  };
  const tags = ['en', 'en-US', 'zh', 'zh-CN', 'zh_CN.UTF-8', 'zh-Hant', 'zh-Hant-TW', 'zh-HK', 'zht', 'zh-MO', 'pt', 'pt_BR', 'de-DE', 'fr_CA', 'ja', 'ko-KR', 'es-419', 'ru_RU.KOI8-R', 'C', 'POSIX', 'C.UTF-8', 'nl', '', '  '];
  for (const tag of [...tags, undefined, 7]) assert.equal(gui.detectLocale([tag]), detectLocale(tag, {}), `locale of ${String(tag)}`);
  // A tag that says nothing is passed over for the next one.
  assert.equal(gui.detectLocale(['C', 'de']), detectLocale('C', { LANG: 'de' }));

  for (const n of [null, undefined, 0, 7, 999, 1000, 1049, 9999, 10_000, 12_345, 999_999, 1_000_000, 1_250_000, 217_000_000]) {
    assert.equal(gui.compact(n), compact(n), `count ${n}`);
  }

  const entry = (name: string, more: object) => ({ name, title: name, description: null, keywords: [], category: 'git', owner: null, score: 0, ...more });
  const plugins = [
    entry('opencode-git', { title: 'Git', score: 10 }),
    entry('git', { score: 1 }),
    entry('commit-helper', { description: 'Writes git commit messages', keywords: ['conventional'], score: 90 }),
    entry('Café-Theme', { title: 'Café', category: 'ui', owner: 'Zoë', score: 50 }),
    entry('@scope/other', { description: 'nothing here', category: 'unknown-id', score: 99 }),
  ];
  const names = { git: 'Version control', ui: 'UI & Themes' };
  for (const query of ['', '  ', 'git', 'GIT commit', 'cafe', 'café', 'zoe', 'themes', 'version', 'conventional', 'unknown-id', 'scope other', 'nomatch']) {
    assert.deepEqual(
      [...gui.searchCatalog(plugins, query, names).map((p) => p.name)],
      searchCatalog(plugins as never, query, names).map((p) => p.name),
      `search “${query}”`,
    );
  }
});

/** An install that never answers: the reload it causes takes the script before the answer. */
const never = new Promise<never>(() => {});

test('gui: a reload in the middle of an install comes back to the same place and says how it ended', async () => {
  const memory = new Map<string, unknown>();
  const installed: object[] = [];
  const detail = { ...three.plugins[0], avatar: null, category: { id: 'git', name: 'Git' }, url: 'https://od.test/a', license: null, healthLabel: '', healthReasons: [], install: { spec: 'a-top', compatibility: 'yes' }, readme: null };
  const rpc = (method: string) => (method === 'catalog' ? three : method === 'plugin' ? detail : method === 'install' ? never : { plugins: installed });
  const before = await loadPage(rpc, 'zh-CN', memory);
  before.render();
  await tick();
  propsOf(before.render(), 'select', 'category').onChange({ value: 'git' });
  before.added.command.run('a-top');
  propsOf(before.render(), 'select', 'category').onChange({ value: 'git' });
  propsOf(before.render(), 'row', 'p:a-top').onPress();
  await tick();
  propsOf(before.render(), 'button', 'install-global').onPress();
  await tick();
  assert.deepEqual(before.toasts.map((t) => [t.variant, t.title]), [['loading', '正在安装 a-top…']]);
  before.dispose();
  assert.ok(before.toasts[0].dismissed, 'no loading toast is left behind');

  const after = await loadPage(rpc, 'zh-CN', memory);
  after.render();
  await tick();
  assert.equal(propsOf(after.render(), 'button', 'back')?.text, '全部插件', 'the plugin is still open');
  assert.equal(propsOf(after.render(), 'button', 'install-global')?.disabled, true, 'the change is still under way');
  assert.deepEqual(after.toasts.map((t) => t.variant), ['loading']);
  installed.push({ name: 'a-top', target: 'a-top', version: '1.0.0', outdated: false, status: 'active', error: null, project: false });
  await new Promise((r) => setTimeout(r, 3100));
  assert.ok(after.toasts[0].dismissed);
  assert.equal(after.toasts[1]?.title, '已安装 a-top');
  propsOf(after.render(), 'button', 'back').onPress();
  assert.equal(propsOf(after.render(), 'select', 'category').value, 'git', 'the filter and the words are kept');
  assert.deepEqual(names(after.render()), ['a-top']);
});

test('gui: a success just said is said again after a reload, and a page opened later starts clean', async () => {
  const memory = new Map<string, unknown>();
  let mine = [{ name: 'a-top', target: 'a-top', version: '1.0.0', outdated: false, status: 'active', error: null, project: false }];
  const rpc = (method: string) => (method === 'catalog' ? three : method === 'remove' ? ((mine = []), {}) : { plugins: mine });
  const before = await loadPage(rpc, 'zh-CN', memory);
  before.render();
  await tick();
  before.renderInstalled();
  await tick();
  propsOf(before.renderInstalled(), 'button', 'remove').onPress();
  await tick();
  before.dispose();
  assert.ok(before.toasts.every((t) => t.dismissed), 'one toast, not two, where the host keeps them');

  const after = await loadPage(rpc, 'zh-CN', memory);
  assert.deepEqual(after.toasts.map((t) => t.title), ['已卸载 a-top']);
  assert.equal(memory.get('resume'), null, 'taken up once');

  // Kept too long ago to be about this change: the page opens as usual.
  memory.set('resume', { at: Date.now() - 180_000, place: { at: 'market', market: [{ kind: 'plugin', name: 'a-top' }], installed: [], filter: 'installed', category: 'ui', compat: 'v1', page: 3, words: 'x' }, change: null, said: 'old' });
  const later = await loadPage(rpc, 'zh-CN', memory);
  later.render();
  await tick();
  assert.equal(later.toasts.length, 0);
  assert.equal(propsOf(later.render(), 'select', 'category').value, '');
  assert.equal(propsOf(later.render(), 'button', 'back'), undefined);
});

test('gui: a removal is not called done while OpenCode still lists the plugin', async () => {
  const one = { name: 'a-top', target: 'a-top', version: '1.0.0', outdated: false, status: 'active', error: null, project: true, file: '/work/app/.opencode/opencode.jsonc' };
  let mine: object[] = [one];
  // As OpenCode does: gone from the config at once, from its list only when it has reloaded.
  const rpc = (method: string) => (method === 'catalog' ? three : method === 'remove' ? ((mine = [{ ...one, project: false, file: undefined, unlisted: true }]), {}) : { plugins: mine });
  const page = await loadPage(rpc);
  page.renderInstalled();
  await tick();
  propsOf(page.renderInstalled(), 'button', 'remove').onPress();
  await tick();
  assert.deepEqual(page.toasts.map((t) => [t.variant, t.dismissed]), [['loading', false]]);
  mine = [];
  await new Promise((r) => setTimeout(r, 400));
  assert.deepEqual(page.toasts.map((t) => t.title), ['正在卸载 a-top…', '已卸载 a-top']);
  assert.ok(page.toasts[0].dismissed);
  assert.ok(!texts(page.renderInstalled()).join('\n').includes('a-top'));
});

test('gui: a removal OpenCode never shows is said to be unconfirmed', async () => {
  let now = Date.parse('2026-01-01T00:00:00Z');
  const mine = [{ name: 'a-top', target: 'a-top', version: '1.0.0', outdated: false, status: 'active', error: null, project: false }];
  const page = await loadPage((method) => (method === 'catalog' ? three : { plugins: mine }), 'zh-CN', new Map(), { now: () => now });
  page.renderInstalled();
  await tick();
  propsOf(page.renderInstalled(), 'button', 'remove').onPress();
  await tick();
  now += 31_000;
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(page.toasts.at(-1)?.variant, 'error');
  assert.match(page.toasts.at(-1)!.title, /无法确认对 a-top 的更改/);
});

test('gui: a catalog left open for half an hour is asked for again quietly, and kept when that fails', async () => {
  let now = Date.parse('2026-01-01T00:00:00Z');
  let answer: 'old' | 'new' | 'down' = 'old';
  const { render, calls, gainFocus } = await loadPage((method) => {
    if (method !== 'catalog') return { plugins: [] };
    if (answer === 'down') throw new Error('offline');
    return answer === 'old' ? three : { ...three, plugins: three.plugins.slice(0, 2) };
  }, 'zh-CN', new Map(), { now: () => now });
  const catalogs = () => calls.filter((c) => c === 'opendock.catalog').length;
  render();
  await tick();
  propsOf(render(), 'select', 'category').onChange({ value: 'git' });
  now += 29 * 60_000;
  render();
  gainFocus();
  await tick();
  assert.equal(catalogs(), 1, 'fresh enough');

  now += 2 * 60_000;
  answer = 'down';
  render();
  await tick();
  render();
  await tick();
  assert.equal(catalogs(), 2, 'one try, not one per drawing');
  assert.deepEqual(names(render()), ['a-top', 'b-starry'], 'the old list stays, without an error or a spinner');

  now += 6 * 60_000;
  answer = 'new';
  gainFocus();
  assert.deepEqual(names(render()), ['a-top', 'b-starry'], 'nothing is cleared while it loads');
  await tick();
  assert.equal(catalogs(), 3);
  assert.equal(propsOf(render(), 'select', 'category').value, 'git');
});

test('gui: a picture that failed is tried again after a few minutes, then less and less often', async () => {
  let now = Date.parse('2026-01-01T00:00:00Z');
  const url = 'https://avatars.githubusercontent.com/u/1?v=4&s=128';
  const unfetched = new Set([url]);
  const { render, asked } = await loadPage((method) => (method === 'catalog' ? three : { plugins: [] }), 'zh-CN', new Map(), { now: () => now, unfetched });
  const times = () => asked.flat().filter((u) => u === url).length;
  /** A change on screen draws the rows again. */
  let order = 'stars';
  const redraw = async (minutes: number) => {
    now += minutes * 60_000;
    order = order === 'stars' ? 'score' : 'stars';
    propsOf(render(), 'select', 'sort').onChange({ value: order });
    render();
    await tick();
    render();
    await tick();
  };
  render();
  await tick();
  render();
  await tick();
  assert.equal(times(), 1);
  await redraw(1);
  assert.equal(times(), 1, 'no loop');
  await redraw(3);
  assert.equal(times(), 2);
  await redraw(4);
  assert.equal(times(), 2, 'the second wait is longer');
  unfetched.clear();
  await redraw(9);
  assert.equal(times(), 3);
  assert.ok(nodesOf(render(), 'image').length, 'it shows once it can be had');
});

test('gui: updates are told once a day and once per outdated version, asking OpenDock for nothing', async () => {
  let now = Date.parse('2026-01-01T09:00:00Z');
  let version = '1.0.0';
  const mine = () => [{ name: 'a-top', target: 'a-top', version, outdated: true, status: 'active', error: null, project: false }];
  const rpc = (method: string) => (method === 'catalog' ? three : { plugins: mine() });
  const stored = new Map<string, unknown>();
  /** A new run of the app: the Store's memory is empty, what it saved is not. */
  const open = async () => {
    const page = await loadPage(rpc, 'zh-CN', new Map(), { now: () => now, stored });
    assert.equal(page.calls.length, 0, 'nothing is asked while the window starts');
    page.runLater();
    await tick();
    return page;
  };
  const first = await open();
  assert.deepEqual([...new Set(first.calls)], ['opendock.installed'], 'which plugins are installed is not sent to OpenDock');
  assert.deepEqual(first.toasts.map((t) => t.title), ['a-top 有更新']);
  assert.equal(first.toasts[0].actions?.[0].label, '查看');
  first.toasts[0].actions?.[0].run?.();
  assert.equal(first.added.opened, 'installed');
  first.dispose();
  assert.ok(first.toasts[0].dismissed, 'no button left that does nothing');

  now += 60 * 60_000;
  version = '2.0.0';
  assert.equal((await open()).toasts.length, 0, 'once a day');
  now += 24 * 60 * 60_000;
  version = '1.0.0';
  assert.equal((await open()).toasts.length, 0, 'the same one is not told again');
  version = '2.0.0';
  assert.equal((await open()).toasts.length, 1, 'updated since, and outdated again');
});

test('gui: one confirmation names every reason to think twice, from the list and from the plugin page', async () => {
  const risky = { ...three.plugins[0], name: 'a-old', installable: 'unknown', deprecated: true, archived: true, health: 'danger' };
  const stale = { ...three.plugins[0], name: 'b-stale', health: 'danger' };
  const fine = { ...three.plugins[0], name: 'c-fine' };
  const detail = { ...stale, category: { id: 'git', name: 'Git' }, url: 'https://od.test/b', license: null, healthLabel: '', healthReasons: ['超过一年未更新'], install: { spec: 'b-stale', compatibility: 'yes' }, readme: null };
  const installs: string[] = [];
  const page = await loadPage((method, input) => {
    if (method === 'install') return (installs.push((input as { name: string }).name), {});
    return method === 'catalog' ? { ...three, plugins: [risky, stale, fine] } : method === 'plugin' ? detail : { plugins: [] };
  }, 'zh-CN', new Map(), { menu: 'global' });
  page.render();
  await tick();
  const press = async (name: string) => {
    propsOf(page.render(), 'button', `p:${name}-install`).onPress();
    await tick();
  };
  page.answer(false);
  await press('a-old');
  assert.equal(page.dialogs.length, 1);
  assert.equal(page.dialogs[0].title, '仍然安装 a-old？');
  assert.equal(page.dialogs[0].body, '它没有声明支持 OpenCode 2，装上后可能加载失败。\n作者已在 npm 上将它标记为弃用。\n它的源码仓库已归档，问题不会再修。');
  assert.deepEqual(installs, [], 'cancelled');

  propsOf(page.render(), 'row', 'p:b-stale').onPress();
  await tick();
  propsOf(page.render(), 'button', 'install-global').onPress();
  await tick();
  assert.equal(page.dialogs[1].body, 'OpenDock 认为它的维护状况很差。\n超过一年未更新');
  propsOf(page.render(), 'button', 'back').onPress();

  page.answer(true);
  await press('c-fine');
  assert.equal(page.dialogs.length, 2, 'nothing to warn about, no dialog');
  assert.deepEqual(installs, ['c-fine']);
});

test('gui: terminal-only plugins are not called up to date', async () => {
  const tui = { name: 'pkg-tui', target: 'pkg-tui', version: null, outdated: false, status: 'configured', error: null, project: false, cli: true };
  const other = { name: 'a-top', target: 'a-top', version: '1.0.0', outdated: false, status: 'active', error: null, project: false };
  for (const [mine, said] of [
    [[tui], '已安装 1 个 · 仅终端的插件不检查更新'],
    [[tui, other], '已安装 2 个 · 其余已是最新 · 仅终端的插件不检查更新'],
    [[other], '已安装 1 个 · 全部已是最新'],
  ] as const) {
    const { render, renderInstalled } = await loadPage((method) => (method === 'catalog' ? three : { plugins: mine }));
    render();
    await tick();
    renderInstalled();
    await tick();
    assert.ok(texts(renderInstalled()).includes(said), said);
    propsOf(render(), 'select', 'filter').onChange({ value: 'updates' });
    await tick();
    assert.ok(texts(render()).includes(mine.some((p) => p === tui) ? '没有发现更新。仅终端的插件不检查更新。' : '已安装的插件都是最新版。'));
  }
});
