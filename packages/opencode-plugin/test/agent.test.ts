/** Exercise the registered install tool without a running OpenCode or a live catalog. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

const sdk = 'data:text/javascript,export const Plugin = { define: x => x }; export const Rpc = Plugin;';
registerHooks({
  resolve: (id, context, next) =>
    id === '@opencode/plugin' || id === '@opencode/plugin/rpc' ? { url: sdk, shortCircuit: true } : next(id, context),
});
const { default: server } = await import('../src/index.ts');

type Tool = { name: string; execute: (input: { name: string; scope: string }, context: object) => Promise<{ content: string }> };

test('agent install looks up the package but asks for and writes the requested spec', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'opendock-agent-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const name = '@scope/pkg';
  const pin = name + '@1.2.3';
  let listed = name;
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(new URL(url).searchParams.get('name'), name);
    return Response.json({ name: listed, version: '2.0.0', install: { spec: name, compatibility: 'yes' } });
  });

  const tools = new Map<string, Tool>();
  const requests: { resources: string[]; save: string[] }[] = [];
  let decline = true;
  await server.setup({
    location: { directory },
    options: { locale: 'en', site: 'https://od.test' },
    rpc: { register() {} },
    tool: { transform: (register: (editor: object) => void) => register({ namespace() {}, add: (tool: Tool) => tools.set(tool.name, tool) }) },
    permission: {
      assert: async (request: (typeof requests)[number]) => {
        requests.push(request);
        if (decline) throw new Error('declined');
      },
    },
  } as never);
  const install = (spec: string) => tools.get('install')!.execute({ name: spec, scope: 'project' }, { signal: new AbortController().signal });
  await assert.rejects(install(pin), /declined/);
  assert.deepEqual(await readdir(directory), []);
  decline = false;
  const file = path.join(directory, '.opencode', 'opencode.jsonc');
  for (const spec of [pin, name]) {
    const result = await install(spec);
    assert.ok(result.content.includes('Added ' + spec + ' to '), result.content);
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).plugins, [spec]);
  }
  assert.match((await install('../invalid')).content, /not an npm package/);
  listed = 'other';
  assert.match((await install(pin)).content, /different package/);
  assert.deepEqual(requests.map((r) => r.resources), [[pin], [pin], [name]]);
  assert.deepEqual(requests.map((r) => r.save), [[pin], [pin], [name]]);
});
