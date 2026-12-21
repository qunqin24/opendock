// The Desktop page (gui/): its manifest matches the package, and its setup runs against a stub of the
// Psychoscript host: it adds the page and the command, loads the catalog over the RPC and draws it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';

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
  for (const file of ['gui/plugin.toml', `gui/${manifest.entry}`]) assert.ok(pkg.files.includes(file), `${file} is published`);
});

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

async function loadPage(rpc: (method: string, input: unknown) => unknown, locale = 'zh-CN') {
  const source = await readFile(path.join(root, 'gui/init.js'), 'utf8');
  const signal = () => ({ Connect() {} });
  const ui = new Proxy(
    { each: (items: unknown[], _k: unknown, _v: unknown, build: (i: unknown, n: number) => unknown) => items.map(build) },
    { get: (target, name: string) => (target as Record<string, unknown>)[name] ?? ((...args: unknown[]) => ({ type: name, args })) },
  );
  const added: { page?: any; command?: any; opened?: string } = {};
  const calls: string[] = [];
  const services: Record<string, unknown> = {
    Server: {
      IsLive: () => true,
      RpcAsync: async (id: string, method: string, input: unknown) => {
        calls.push(`${id}.${method}`);
        return { ok: true, status: 200, text: '', json: { output: rpc(method, input) } };
      },
      RequestAsync: async () => ({ ok: true, status: 200, text: '', json: {} }),
      OnEvent: signal,
    },
    Sessions: { Routed: () => ({ directory: '/work/app', serverId: 'local' }), RoutedChanged: signal() },
    I18n: { Locale: () => ({ id: locale.split('-')[0], tag: locale }), Changed: signal() },
    Toast: { Show: () => ({ Dismiss() {} }), Success() {}, Error() {} },
    Dialog: { ConfirmAsync: async () => true },
    Layout: { OpenSettings: (id: string) => (added.opened = id) },
    System: { OpenExternal() {} },
    Composer: { Active: () => false, Directory: () => '' },
    Servers: { Current: () => 'local' },
    App: {},
  };
  let version = 0;
  let text = '';
  const ctx = {
    options: {},
    GetService: (name: string) => services[name],
    CreateSignal: () => ({ Fire: () => version++, Version: () => version, Connect() {} }),
    CreateEditor: () => ({ Text: () => text, SetText: (t: string) => (text = t), Version: () => text }),
    FocusChanged: signal(),
    AddSettingsPage: (spec: unknown) => (added.page = spec),
    AddCommand: (spec: unknown) => (added.command = spec),
  };
  const module = { exports: undefined as unknown };
  const require = (id: string) => (id === '@opencode/plugin' ? { defineWindow: (setup: unknown) => setup } : ui);
  vm.runInNewContext(source, { module, require, setTimeout, clearTimeout, console });
  (module.exports as (c: typeof ctx) => void)(ctx);
  const view = { Memo: (_k: string, _v: unknown, build: () => unknown) => build() };
  const render = () => added.page.render(view, {}) as Node;
  return { added, calls, render };
}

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
  assert.equal(added.command.slash.name, 'market');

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
