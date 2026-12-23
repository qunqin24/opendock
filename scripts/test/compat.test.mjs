import test from 'node:test';
import assert from 'node:assert/strict';

import { codeEntries, detectCompat, detectCompatFromCode, detectSurfaces, rangeMajors, recentVersions } from '../lib/compat.mjs';

test('rangeMajors reads the engine ranges plugins actually declare', () => {
  assert.deepEqual(rangeMajors('^1.0.0'), { v1: true, v2: false });
  assert.deepEqual(rangeMajors('>=2'), { v1: false, v2: true });
  assert.deepEqual(rangeMajors('1.x || 2.x'), { v1: true, v2: true });
  assert.deepEqual(rangeMajors('>=1.4 <2'), { v1: true, v2: false });
  assert.deepEqual(rangeMajors('>=1.0.0'), { v1: true, v2: true });
  assert.deepEqual(rangeMajors('~2.1'), { v1: false, v2: true });
  assert.equal(rangeMajors(''), null);
  assert.equal(rangeMajors(undefined), null);
});

test('detectCompat prefers SDK dependencies, then engines, exports and keywords', () => {
  assert.deepEqual(detectCompat({ peerDependencies: { '@opencode-ai/plugin': '^1' } }, '2026-10-01'), { target: 'v1', inferred: false });
  assert.deepEqual(detectCompat({ dependencies: { '@opencode/plugin': '^2' } }, '2026-10-01'), { target: 'v2', inferred: false });
  assert.deepEqual(
    detectCompat({ dependencies: { '@opencode-ai/sdk': '^1', '@opencode/client': '^2' } }, '2026-10-01'),
    { target: 'both', inferred: false },
  );
  assert.deepEqual(detectCompat({ engines: { opencode: '>=2' } }, '2026-10-01'), { target: 'v2', inferred: false });
  assert.deepEqual(detectCompat({ exports: { '.': './a.js', './v2': './b.js' } }, '2026-10-01'), { target: 'v2', inferred: false });
  assert.deepEqual(detectCompat({ keywords: ['OpenCode-V2'] }, '2026-10-01'), { target: 'v2', inferred: false });
});

test('detectCompat infers V1 only for releases that predate V2', () => {
  assert.deepEqual(detectCompat({}, '2026-08-30T10:00:00.000Z'), { target: 'v1', inferred: true });
  assert.deepEqual(detectCompat({}, '2026-09-20T10:00:00.000Z'), { target: null, inferred: false });
  assert.deepEqual(detectCompat(null, null), { target: null, inferred: false });
});

// Exports as published on npm by the packages named in issues #6 and #7.
test('detectSurfaces reads server, TUI and Desktop entries from exports', () => {
  // opencode-github-panel@0.2.3
  assert.deepEqual(detectSurfaces({ exports: { '.': './src/index.ts', './rpc': './src/rpc.ts', './gui-experimental': './dist/gui-experimental.cjs' } }), ['server', 'gui']);
  // opencode-cache-coach@0.7.0 (condition objects as values)
  assert.deepEqual(
    detectSurfaces({ exports: { '.': { default: './dist/index.js' }, './tui': { default: './dist/tui.js' }, './gui-experimental': { default: './dist/gui-experimental.cjs' } } }),
    ['server', 'tui', 'gui'],
  );
  // opencode-git-config-sync@0.1.3: TUI only
  assert.deepEqual(detectSurfaces({ exports: { './tui': './dist/tui.js' } }), ['tui']);
  // opencode-quick-links: terminal and Desktop UI, no server
  assert.deepEqual(detectSurfaces({ exports: { './gui-experimental': './a.cjs', './tui': './b.js' } }), ['tui', 'gui']);
  // opencode-themes@1.1.0: GUI-only Desktop plugin using OpenCode 2.6 plugin.toml
  assert.deepEqual(detectSurfaces({ exports: { './gui-experimental': './plugin.toml' } }), ['gui']);
  // opencode-opendock@0.2.0: server, TUI and Desktop plugin.toml in a subdirectory
  assert.deepEqual(
    detectSurfaces({ exports: { '.': './src/index.ts', './tui': './src/tui.ts', './rpc': './src/rpc.ts', './gui-experimental': './gui/plugin.toml' } }),
    ['server', 'tui', 'gui'],
  );
  // opencode-notification@0.0.5 sends desktop notifications, but has no GUI entry
  assert.deepEqual(detectSurfaces({ exports: { '.': { types: './dist/index.d.ts', import: './dist/index.js' } }, main: 'dist/index.js' }), ['server']);
  assert.deepEqual(detectSurfaces({ exports: { './server': './s.js', './tui': './t.js' } }), ['server', 'tui']);
  assert.deepEqual(detectSurfaces({ main: 'index.js' }), ['server']);
  assert.deepEqual(detectSurfaces({ exports: './index.js' }), ['server']);
  assert.deepEqual(detectSurfaces({ exports: { './plugins/a': './a.js' } }), ['server']);
  assert.deepEqual(detectSurfaces(null), []);
});

test('detectSurfaces counts a GUI entry only when it resolves to a JS bundle or plugin.toml', () => {
  const gui = (entry) => detectSurfaces({ exports: { '.': './a.js', './gui-experimental': entry } }).includes('gui');
  assert.equal(gui('./dist/gui-experimental.cjs'), true);
  assert.equal(gui({ import: './dist/gui.js', types: './dist/gui.d.ts' }), true);
  assert.equal(gui({ bun: './gui.js' }), true);
  assert.equal(gui([{ types: './gui.d.ts' }, './gui.cjs']), true);
  assert.equal(gui('./plugin.toml'), true);
  assert.equal(gui('./gui/plugin.toml'), true);
  assert.equal(gui('./a/b/plugin.toml'), true);
  assert.equal(gui({ default: './plugin.toml' }), true);
  assert.equal(gui({ import: './gui/plugin.toml', types: './gui/index.d.ts' }), true);
  assert.equal(gui({ bun: './gui/plugin.toml' }), true);
  assert.equal(gui([{ types: './gui.d.ts' }, './gui/plugin.toml']), true);
  assert.equal(gui('./src/gui.tsx'), false);
  assert.equal(gui({ types: './gui.d.ts' }), false);
  assert.equal(gui('./other.toml'), false);
  assert.equal(gui('./myplugin.toml'), false);
  assert.equal(gui('./gui/other.toml'), false);
  assert.equal(gui('./gui/myplugin.toml'), false);
  assert.equal(gui('./plugin.toml.bak'), false);
  assert.equal(gui('plugin.toml'), false);
  assert.equal(gui('.//plugin.toml'), false);
  assert.equal(gui(null), false);
});

test('detectCompat counts a Desktop GUI entry as V2', () => {
  // @rizal72/oc-git@0.2.4 declares no SDK at all
  assert.deepEqual(
    detectCompat({ exports: { '.': './index.ts', './tui': './tui.js', './gui-experimental': './dist/gui-experimental.cjs' } }, '2026-11-20'),
    { target: 'v2', inferred: false },
  );
  // opencode-themes@1.1.0: GUI-only plugin.toml manifest with no SDK dependency
  assert.deepEqual(detectCompat({ exports: { './gui-experimental': './plugin.toml' } }, '2026-12-20'), { target: 'v2', inferred: false });
  assert.deepEqual(
    detectCompat({ exports: { '.': './src/index.ts', './tui': './src/tui.ts', './rpc': './src/rpc.ts', './gui-experimental': './gui/plugin.toml' } }, '2026-12-20'),
    { target: 'v2', inferred: false },
  );
  assert.deepEqual(detectCompat({ exports: { './gui-experimental': { default: './gui/plugin.toml' } } }, '2026-12-20'), { target: 'v2', inferred: false });
  assert.deepEqual(
    detectCompat({ peerDependencies: { '@opencode-ai/plugin': '*' }, exports: { '.': './a.js', './gui-experimental': './b.cjs' } }, '2026-11-01'),
    { target: 'both', inferred: false },
  );
  assert.deepEqual(
    detectCompat({ peerDependencies: { '@opencode-ai/plugin': '*' }, exports: { '.': './a.js', './gui-experimental': './gui/plugin.toml' } }, '2026-12-20'),
    { target: 'both', inferred: false },
  );
  // Unrecognized GUI targets do not count as V2.
  assert.deepEqual(detectCompat({ exports: { './gui-experimental': './other.toml' } }, '2026-12-20'), { target: null, inferred: false });
  // A TUI entry alone says nothing about the major: V1 had TUI plugins too.
  assert.deepEqual(detectCompat({ exports: { './tui': './t.js' } }, '2026-11-01'), { target: null, inferred: false });
});

test('recentVersions lists versions newest first without the created/modified stamps', () => {
  const time = {
    created: '2026-01-01T00:00:00Z',
    modified: '2026-03-01T00:00:00Z',
    '1.0.0': '2026-01-01T00:00:00Z',
    '1.1.0': '2026-02-01T00:00:00Z',
    '1.2.0': '2026-03-01T00:00:00Z',
  };
  assert.deepEqual(recentVersions(time, 2), [
    { v: '1.2.0', t: '2026-03-01T00:00:00Z' },
    { v: '1.1.0', t: '2026-02-01T00:00:00Z' },
  ]);
});

// ------------------------------------------------------ published code check

const code = (files, manifest = {}) => detectCompatFromCode(new Map(Object.entries(files)), manifest);

test('codeEntries resolves the files OpenCode 1.x and 2 each load', () => {
  const pick = (entry, files = []) => entry.try.find((f) => files.includes(f)) ?? entry.fallback;
  const e = (m, files) => {
    const x = codeEntries(m);
    return { v1: pick(x.v1, files), v2: pick(x.v2, files), tuiV1: pick(x.tuiV1, files), tuiV2: pick(x.tuiV2, files) };
  };
  assert.deepEqual(e({ exports: { '.': { types: './a.d.ts', import: './dist/a.mjs', require: './dist/a.cjs' } } }), { v1: 'dist/a.mjs', v2: 'dist/a.mjs', tuiV1: null, tuiV2: null });
  assert.deepEqual(e({ exports: './x.js', main: 'y.js' }), { v1: 'y.js', v2: 'x.js', tuiV1: null, tuiV2: null });
  assert.equal(e({ exports: { import: './esm.js', require: './cjs.js' } }).v2, 'esm.js');
  // oc-relay@1.3.0: `.` is the library, `./server` the plugin, for both versions
  assert.deepEqual(e({ main: './dist/index.js', exports: { '.': { import: './dist/index.js' }, './server': { import: './dist/plugin/server.js' }, './tui': './dist/plugin/tui.js' } }), {
    v1: 'dist/plugin/server.js',
    v2: 'dist/plugin/server.js',
    tuiV1: 'dist/plugin/tui.js',
    tuiV2: 'dist/plugin/tui.js',
  });
  assert.deepEqual(e({ exports: { './tui': './tui.js' } }), { v1: null, v2: null, tuiV1: 'tui.js', tuiV2: 'tui.js' });
  // Without `exports`: `main`, else the root index; 2.x first looks for root server and tui files
  assert.deepEqual(e({ main: './lib/main.js' }), { v1: 'lib/main.js', v2: 'lib/main.js', tuiV1: null, tuiV2: null });
  assert.deepEqual(e({}, ['index.ts']), { v1: 'index.ts', v2: 'index.ts', tuiV1: null, tuiV2: null });
  assert.deepEqual(e({}, ['index.js', 'server.ts', 'tui.tsx']), { v1: 'index.js', v2: 'server.ts', tuiV1: null, tuiV2: 'tui.tsx' });
  assert.equal(e({}).v1, 'index.js');
});

test('reads TUI entries: V2 is { id, setup }, 1.x is { id, tui }', () => {
  // opencode-tab-move@0.1.0
  const v2 = 'import { Plugin } from "@opencode/plugin/tui"\nexport default Plugin.define({\n  id: "tab-move",\n  setup(context) {},\n})';
  assert.equal(code({ 'tui.ts': v2 }, { exports: { './tui': './tui.ts' } }), 'v2');
  assert.equal(code({ 'tui.js': 'export default { id: "x", tui: async (api) => {} }' }, { exports: { './tui': './tui.js' } }), 'v1');
  // @thiagos1lva/opencode-token-usage-chart: main is the 1.x TUI module too
  assert.equal(code({ 'dist/index.js': 'export default { id: "x", tui: async (api) => {} }' }, { main: 'dist/index.js', exports: { '.': './dist/index.js', './tui': './dist/index.js' } }), 'v1');
  // A V1 server next to a V2 terminal UI: neither version loads all of it
  assert.equal(code({ 's.js': 'export const P = async () => ({})', 't.js': v2 }, { exports: { './server': './s.js', './tui': './t.js' } }), null);
});

// @openviking/opencode-plugin@2026.11.26-3, index.mjs (trimmed)
test('reads OpenViking as both: a V2 object with server() and a named V1 function', () => {
  const src = `
import { dirname } from "path"
import { startV2Plugin } from "./lib/v2-plugin.mjs"

// OpenCode 1.x loads the plugin through \`server()\` or this named export.
export async function OpenVikingPlugin({ directory } = {}) {
  return {}
}

const OpenVikingV2Plugin = {
  id: "openviking",
  async setup(ctx) {
    return startV2Plugin(ctx)
  },
  async server(input) {
    return OpenVikingPlugin(input)
  },
}

export default OpenVikingV2Plugin
`;
  assert.equal(code({ 'index.mjs': src, 'lib/v2-plugin.mjs': 'export function startV2Plugin() {}' }, { main: 'index.mjs', exports: { '.': './index.mjs' } }), 'both');
});

// @dietrichgebert/ponytail@5.3.3, .opencode/plugins/ponytail.mjs (trimmed)
test('reads Ponytail as both: one default object with id, setup and server', () => {
  const src = `
// One default export serves both plugin APIs: V2 reads \`id\` + \`setup\`, V1 calls
// \`server()\`.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { getPonytailInstructions } = require('../../hooks/ponytail-instructions');

function withArguments(template, input) {
  const text = String(input == null ? '' : input);
  if (template.includes('$ARGUMENTS')) return template.replaceAll('$ARGUMENTS', text);
  return text.trim() ? template + '\\n\\n' + text.trim() : template;
}

export default {
  id: 'ponytail',

  async setup(ctx) {
    await ctx.command.transform((editor) => { editor.add({ name: 'x', execute: async () => {} }) });
  },

  async server({ client } = {}) {
    return { 'experimental.chat.system.transform': async (_, out) => { out.system.push(\`\${getPonytailInstructions()}\`) } };
  },
};
`;
  const manifest = { main: './.opencode/plugins/ponytail.mjs', exports: { '.': './.opencode/plugins/ponytail.mjs' } };
  assert.equal(code({ '.opencode/plugins/ponytail.mjs': src }, manifest), 'both');
  // Without server() it is V2 only.
  assert.equal(code({ '.opencode/plugins/ponytail.mjs': src.replace(/async server[\s\S]*?\n {2}\},\n/, '') }, manifest), 'v2');
});

// OpenCode's docs (build/plugins/migrate-v1): one package for both versions
test('reads a spread Plugin.define next to server() as both', () => {
  const src = `import { Plugin } from "@opencode/plugin"

export default {
  ...Plugin.define({
    id: "example",
    async setup(ctx) {},
  }),
  async server() {
    return { "tool.execute.before": async () => {} }
  },
}`;
  assert.equal(code({ 'index.ts': src }, { exports: { '.': './index.ts' } }), 'both');
  // spread from a binding, and V2 only
  assert.equal(code({ 'index.js': 'const v2 = Plugin.define({ id: "x", setup() {} })\nexport default { ...v2 }' }), 'v2');
  // a spread that can't be followed may hold anything: no answer
  assert.equal(code({ 'index.js': 'import base from "other"\nexport default { ...base, id: "x" }' }), null);
});

test('reads a V2 plugin defined through Plugin.define and bound to a name', () => {
  const src = `import { Plugin } from "@opencode/plugin"
const plugin = Plugin.define({ id: "x", setup: async (ctx) => {} })
export { plugin as default }`;
  assert.equal(code({ 'dist/index.js': src }, { exports: { '.': { import: './dist/index.js' } } }), 'v2');
  // A helper next to a V2 object doesn't make it a V1 plugin.
  assert.equal(code({ 'index.js': 'export function helper() {}\nexport default { id: "x", setup() {} }' }), 'v2');
});

test('reads a plain V1 function export, in source and in bundles', () => {
  // magpie-chatbox-ai@0.1: 1.x calls every export, and `_internal` is no function
  assert.equal(code({ 'index.mjs': 'export const ChatboxAiAuthPlugin = async () => ({})\nexport const _internal = { PROVIDER }' }, { main: 'index.mjs' }), null);
  // 1.x calls every export, so a constant next to the plugin breaks it
  assert.equal(code({ 'index.js': 'export const VERSION = "1"\nexport const P = async () => ({})' }), null);
  // TypeScript as published (OpenCode runs .ts)
  assert.equal(
    code({ 'src/index.ts': `import type { Plugin } from "@opencode-ai/plugin"
export const NotifyPlugin: Plugin = async ({ client, $ }) => {
  return { "tool.execute.before": async (input, output) => {} }
}` }, { main: 'src/index.ts' }),
    'v1',
  );
  // esbuild / tsup ESM
  assert.equal(
    code({ 'dist/index.js': `var MyPlugin = async (ctx) => ({ event: async ({ event }) => {} });
var src_default = MyPlugin;
export { MyPlugin, src_default as default };` }, { main: 'dist/index.js' }),
    'v1',
  );
  // re-exported from another file of the package
  assert.equal(code({ 'index.js': "export * from './lib/plugin.js'", 'lib/plugin.js': 'export default async function plugin(input) { return {} }\nexport async function P() {}' }), 'v1');
});

test('reads CommonJS module.exports', () => {
  assert.equal(code({ 'index.js': 'module.exports = async function plugin(ctx) { return {} }' }), 'v1');
  assert.equal(code({ 'index.js': 'module.exports = { id: "x", setup: async (ctx) => {} };' }), 'v2');
  // tsc output
  assert.equal(
    code({ 'dist/index.js': `"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = void 0;
const MyPlugin = async ({ client }) => { return {}; };
exports.default = MyPlugin;` }, { main: 'dist/index.js' }),
    'v1',
  );
  // Bun's default for an object of functions is the object itself, which 1.x can't call: no answer
  assert.equal(code({ 'index.js': 'const A = async (ctx) => ({});\nmodule.exports = { A };' }), null);
  // esbuild CJS
  assert.equal(
    code({ 'index.cjs': `var src_exports = {};
__export(src_exports, { default: () => src_default });
module.exports = __toCommonJS(src_exports);
var src_default = { id: "x", async setup(ctx) {} };` }, { main: 'index.cjs' }),
    'v2',
  );
});

test('gives no answer when the code cannot be followed', () => {
  // the plugin comes from another package
  assert.equal(code({ 'index.js': "export { default } from 'some-other-package'" }), null);
  assert.equal(code({ 'index.js': "import p from 'some-other-package'\nexport default p" }), null);
  // a file the tarball doesn't ship
  assert.equal(code({ 'index.js': "export * from './missing.js'" }), null);
  // a value computed at run time
  assert.equal(code({ 'index.js': 'export default makePlugin(config)' }), null);
  // no entry file, or nothing exported
  assert.equal(code({ 'other.js': 'export default { id: "x", setup() {} }' }), null);
  assert.equal(code({ 'index.js': 'console.log("hi")' }), null);
  // an SDK named only inside a string is not an import
  assert.equal(code({ 'index.js': 'export function write() { return `import { Plugin } from "@opencode/plugin"` }' }), 'v1');
  // keys inside strings or comments don't count
  assert.equal(code({ 'index.js': '// export default { id, setup() {} }\nconst s = "export default { id: 1, setup() {} }"' }), null);
});

test('follows a local factory to the object or function it returns', () => {
  // @mebular/opencode-plugin@0.3.9, trimmed
  assert.equal(code({ 'index.js': 'export function createPlugin(opts = {}) {\n  const x = () => { return 1 }\n  return {\n    id: "m",\n    async setup(ctx) {},\n  };\n}\nexport default createPlugin();' }), 'v2');
  assert.equal(code({ 'index.js': 'const make = (id) => ({ id, setup: async () => {} })\nexport default make("x")' }), 'v2');
  assert.equal(code({ 'index.js': 'function makePlugin(id) { return async (ctx) => ({}) }\nexport const APlugin = makePlugin("a")' }), 'v1');
});
