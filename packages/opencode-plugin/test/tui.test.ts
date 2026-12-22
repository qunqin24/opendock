/** The `/market` dialogs, driven through a fake of the TUI's plugin context: no terminal, no server. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type { CatalogEntry, PluginDetail } from '../src/opendock.ts';
import type { InstalledPlugin } from '../src/service.ts';

// OpenCode provides `@opencode/plugin/tui` when it runs the plugin; the installed package also needs
// its UI library. `define` hands the plugin back as it is, so that is all the tests need.
const sdk = 'data:text/javascript,export const Plugin = { define: (plugin) => plugin };';
registerHooks({ resolve: (specifier, context, next) => (specifier === '@opencode/plugin/tui' ? { url: sdk, shortCircuit: true } : next(specifier, context)) });
const { default: tui } = await import('../src/tui.ts');

// The TUI reads cli.json: never this machine's own.
const configHome = await mkdtemp(path.join(tmpdir(), 'opendock-config-'));
process.env.XDG_CONFIG_HOME = configHome;
test.after(() => rm(configHome, { recursive: true, force: true }));

const detail = (over: Partial<PluginDetail> = {}): PluginDetail => ({
  name: 'pkg',
  slug: 'pkg',
  title: 'Pkg',
  description: 'Does things',
  keywords: [],
  category: { id: 'tools', name: 'Tools' },
  owner: null,
  version: '2.0.0',
  stars: 1,
  downloadsMonth: 2,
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
  url: 'https://od.test/plugins/pkg',
  npm: 'https://npm.test/pkg',
  repository: null,
  homepage: null,
  license: null,
  healthLabel: 'Healthy',
  healthReasons: [],
  install: { spec: 'pkg', command: 'opencode plugin add pkg', compatibility: 'yes' },
  recentVersions: [],
  ...over,
});

const entry = (name: string, description: string): CatalogEntry => ({ ...detail(), name, slug: name, title: name, description, category: 'tools' });

const installed = (over: Partial<InstalledPlugin> = {}): InstalledPlugin => ({
  name: 'pkg',
  target: 'pkg',
  version: '1.0.0',
  outdated: false,
  status: 'active',
  error: null,
  project: false,
  ...over,
});

interface Dialog {
  kind: 'select' | 'alert' | 'confirm';
  title: string;
  message?: string;
  options: { title: string; value: string; description?: string }[];
  search?: (query: string) => { value: string }[];
  actions: { bind: string; onTrigger: () => void }[];
  /** What the user does: picks a value, confirms, or (with nothing) closes the dialog. */
  answer: (value?: unknown) => void;
}

interface Setup {
  plugin?: PluginDetail;
  catalog?: CatalogEntry[] | Error;
  /** What the server lists, asked again each time: a function sees how often it was asked. */
  list?: InstalledPlugin[] | ((call: number) => InstalledPlugin[]);
  wait?: { everyMs?: number; tries?: number };
}

async function market({ plugin = detail(), catalog = [entry('pkg', 'Does things')], list = [], wait }: Setup = {}) {
  const dialogs: Dialog[] = [];
  let arrived = () => {};
  const open = <T>(kind: Dialog['kind'], opts: object) =>
    new Promise<T>((resolve) => {
      dialogs.push({ kind, options: [], actions: [], ...(opts as { title: string }), answer: (v) => resolve(v as T) });
      arrived();
    });
  const commands: { id: string; slash: { name: string; aliases?: string[]; arguments?: true }; run: (input?: string) => void }[] = [];
  const toasts: string[] = [];
  const calls: [string, unknown][] = [];
  const listeners = new Set<() => void>();
  let listed = 0;

  const rpc = {
    catalog: async () => {
      if (catalog instanceof Error) throw catalog;
      return { plugins: catalog, categories: [{ id: 'tools', name: 'Tools', icon: '', count: catalog.length }] };
    },
    plugin: async () => plugin,
    installed: async () => {
      const call = listed++;
      return { plugins: typeof list === 'function' ? list(call) : list };
    },
    install: async (input: unknown) => void calls.push(['install', input]),
    remove: async (input: unknown) => void calls.push(['remove', input]),
  };
  const context = {
    options: { locale: 'en', reloadWait: { everyMs: 0, tries: 5, ...wait } },
    location: { directory: '/project' },
    client: {
      rpc: () => rpc,
      plugin: {
        check: async () => void calls.push(['check', null]),
        update: async (input: { targets: string[] }) => void calls.push(['update', input.targets]),
      },
    },
    data: {
      on: (type: string, handler: () => void) => {
        assert.equal(type, 'plugin.updated');
        listeners.add(handler);
        return () => listeners.delete(handler);
      },
    },
    keymap: { layer: (factory: () => { commands: typeof commands }) => commands.push(...factory().commands) },
    ui: {
      toast: { show: ({ message }: { message: string }) => toasts.push(message) },
      dialog: {
        select: (opts: object) => open('select', opts),
        alert: (opts: object) => open('alert', opts),
        confirm: (opts: object) => open('confirm', opts),
      },
    },
  };
  await tui.setup(context as never);

  let read = 0;
  return {
    commands,
    toasts,
    calls,
    listeners,
    run: (id: string, input?: string) => commands.find((c) => c.id === id)!.run(input),
    /** The next dialog the user sees. */
    async next(): Promise<Dialog> {
      while (dialogs.length <= read) await new Promise<void>((resolve) => (arrived = resolve));
      return dialogs[read++];
    },
    shown: () => dialogs.length,
    asked: () => listed,
    only: (name: string) => calls.filter(([call]) => call === name).map(([, input]) => input),
  };
}

type Ui = Awaited<ReturnType<typeof market>>;

/** Opens the plugin from the search list and returns its dialog. */
async function openPlugin(ui: Ui) {
  ui.run('opendock.market');
  (await ui.next()).answer('pkg');
  return ui.next();
}

const actions = (d: Dialog) => d.options.map((o) => o.value).filter((v) => v !== 'info');

/** Lets what was started run as far as it can without a timer or the user. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('registers the two commands', async () => {
  const ui = await market();
  assert.deepEqual(
    ui.commands.map((c) => [c.id, c.slash.name, c.slash.aliases ?? [], c.slash.arguments ?? false]),
    [
      ['opendock.market', 'market', ['dock'], true],
      ['opendock.installed', 'market-installed', [], false],
    ],
  );
});

test('/market with words lists the matches, and typing narrows them', async () => {
  const ui = await market({ catalog: [entry('git-commit', 'Writes commit messages'), entry('git-notes', 'Keeps notes'), entry('memory', 'Remembers')] });
  ui.run('opendock.market', 'git');
  const list = await ui.next();
  assert.match(list.title, /· git$/);
  assert.deepEqual(list.options.map((o) => o.value).sort(), ['git-commit', 'git-notes']);
  assert.deepEqual(list.search!('commit').map((o) => o.value), ['git-commit']);
  assert.equal(list.search!('').length, 2);
});

test('an unreachable server says why', async () => {
  const ui = await market({ catalog: Object.assign(new Error('RPC failed'), { data: { message: 'Cannot reach https://od.test: offline' } }) });
  ui.run('opendock.market');
  const alert = await ui.next();
  assert.equal(alert.kind, 'alert');
  assert.equal(alert.title, 'Cannot load OpenDock');
  assert.equal(alert.message, 'Cannot reach https://od.test: offline');
});

test('a plugin offers what fits its state', async () => {
  const cases: [string, Setup, string[]][] = [
    ['not installed', {}, ['install-global', 'install-project', 'page', 'back']],
    ['installed', { list: [installed({ version: '2.0.0' })] }, ['remove', 'page', 'back']],
    ['outdated', { list: [installed({ outdated: true })] }, ['update', 'remove', 'page', 'back']],
    ['terminal only', { plugin: detail({ surfaces: ['tui'] }) }, ['install-global', 'page', 'back']],
    ['OpenCode 1 only', { plugin: detail({ installable: 'no', install: null }) }, ['page', 'back']],
  ];
  for (const [state, setup, expected] of cases) {
    assert.deepEqual(actions(await openPlugin(await market(setup))), expected, state);
  }
});

test('a plugin in this terminal’s cli.json counts as installed', async (t) => {
  const file = path.join(configHome, 'opencode', 'cli.json');
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify({ plugins: ['pkg'] }));
  t.after(() => rm(file));
  assert.deepEqual(actions(await openPlugin(await market({ plugin: detail({ surfaces: ['tui'] }) }))), ['remove', 'page', 'back']);
});

test('installs for all projects or this one, without asking when there is nothing to warn about', async () => {
  for (const scope of ['global', 'project']) {
    const ui = await market();
    (await openPlugin(ui)).answer(`install-${scope}`);
    assert.equal((await ui.next()).kind, 'select'); // the plugin again, no confirmation before it
    assert.deepEqual(ui.only('install'), [{ name: 'pkg', scope }]);
    assert.ok(ui.toasts.includes('Installed pkg'));
  }
});

test('one confirmation lists every reason to think twice, and cancelling installs nothing', async () => {
  const plugin = detail({ installable: 'unknown', deprecated: true, archived: true });
  for (const scope of ['global', 'project']) {
    const ui = await market({ plugin });
    (await openPlugin(ui)).answer(`install-${scope}`);
    const confirm = await ui.next();
    assert.equal(confirm.kind, 'confirm');
    for (const reason of [/OpenCode 2 support/, /deprecated/, /archived/]) assert.match(confirm.message!, reason);
    confirm.answer(scope === 'project'); // no for all projects, yes for this one
    await ui.next();
    assert.deepEqual(ui.only('install'), scope === 'project' ? [{ name: 'pkg', scope }] : []);
  }
});

test('a poor health rating warns with its reasons, saying each once', async () => {
  const ui = await market({
    plugin: detail({ health: 'danger', healthLabel: 'Unmaintained', healthReasons: ['Repository is archived', 'No update in over a year'], archived: true }),
  });
  (await openPlugin(ui)).answer('install-global');
  const { message } = await ui.next();
  assert.match(message!, /• Unmaintained: Repository is archived; No update in over a year/);
  assert.equal(message!.match(/archived/gi)!.length, 1);
});

test('removal names the project file before doing it', async () => {
  const file = '/project/.opencode/opencode.jsonc';
  const ui = await market({ list: [installed({ project: true, file })] });
  (await openPlugin(ui)).answer('remove');
  const confirm = await ui.next();
  assert.ok(confirm.message!.includes(file));
  confirm.answer(true);
  await ui.next(); // back to the list
  assert.deepEqual(ui.only('remove'), [{ name: 'pkg', target: 'pkg', scope: 'project' }]);
});

test('a removal waits until OpenCode no longer lists the plugin', async () => {
  // Two looks to draw the list and the plugin; then still loaded, in no config, twice.
  const ui = await market({ list: (call) => (call < 2 ? [installed({ project: true })] : call < 4 ? [installed({ unlisted: true })] : []) });
  (await openPlugin(ui)).answer('remove');
  (await ui.next()).answer(true);
  await ui.next();
  assert.ok(ui.asked() >= 5);
  assert.match(ui.toasts.at(-1)!, /removed/i);
});

test('an update waits for the new version before redrawing', async () => {
  const old = installed({ outdated: true });
  // Asked twice to draw the list and the plugin; after the update OpenCode still lists the old version twice.
  const ui = await market({ list: (call) => [call < 4 ? old : installed({ version: '2.0.0' })] });
  (await openPlugin(ui)).answer('update');
  const after = await ui.next();
  assert.deepEqual(ui.only('update'), [['pkg']]);
  assert.deepEqual(actions(after), ['remove', 'page', 'back']);
  assert.ok(ui.toasts.includes('Plugins updated'));
  assert.equal(ui.listeners.size, 0);
});

test('a reload event ends the wait without waiting for the next look', async () => {
  let version = '1.0.0';
  const ui = await market({ list: () => [installed({ version, outdated: version === '1.0.0' })], wait: { everyMs: 60_000 } });
  (await openPlugin(ui)).answer('update');
  while (!ui.listeners.size || ui.asked() < 3) await settle();
  version = '2.0.0';
  for (const reloaded of ui.listeners) reloaded();
  assert.deepEqual(actions(await ui.next()), ['remove', 'page', 'back']);
});

test('an update gives up after its limit and says so', async () => {
  const ui = await market({ list: [installed({ outdated: true })], wait: { tries: 3 } });
  (await openPlugin(ui)).answer('update');
  await ui.next();
  // Two looks to draw the list and the plugin, three after the update, one to draw it again.
  assert.equal(ui.asked(), 6);
  assert.match(ui.toasts.at(-1)!, /still lists the old version/);
  assert.equal(ui.listeners.size, 0);
});

test('update all names every outdated plugin and redraws the list', async () => {
  let updated = false;
  const list = () => [
    installed({ name: 'a', target: 'a@latest', version: updated ? '2.0.0' : '1.0.0', outdated: !updated }),
    installed({ name: 'b', target: 'b' }),
  ];
  const ui = await market({ list: (call) => (call > 1 && (updated = true), list()) });
  ui.run('opendock.installed');
  (await ui.next()).actions.find((a) => a.bind === 'ctrl+u')!.onTrigger();
  const redrawn = await ui.next();
  assert.deepEqual(ui.only('update'), [['a@latest']]);
  assert.equal(ui.only('check').length, 1);
  assert.equal(redrawn.options[0].title, 'a 2.0.0');
  assert.ok(!redrawn.options[0].description!.includes('update available'));
});

test('update all does not redraw a list the user has left, or update when nothing is outdated', async () => {
  const left = await market({ list: (call) => [installed({ version: call ? '2.0.0' : '1.0.0', outdated: !call })] });
  left.run('opendock.installed');
  const list = await left.next();
  list.actions[0].onTrigger();
  list.answer(); // Esc
  while (!left.toasts.includes('Plugins updated')) await settle();
  await settle();
  assert.equal(left.shown(), 1);

  const current = await market({ list: [installed()] });
  current.run('opendock.installed');
  (await current.next()).actions[0].onTrigger();
  await current.next();
  assert.deepEqual(current.only('update'), []);
  assert.ok(current.toasts.includes('Everything is up to date'));
});
