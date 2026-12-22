#!/usr/bin/env node
/**
 * Runs the plugin of this checkout in a real OpenCode server and calls its
 * RPC over HTTP, as the TUI and the Desktop page do. Everything OpenCode
 * writes goes to a temporary folder, so your own config is not touched.
 * Needs the network: the catalog comes from www.opendock.net.
 *
 *   node packages/opencode-plugin/scripts/smoke.mjs [path/to/opencode]
 *
 * The binary can also be named by OPENCODE_BIN; default: `opencode` on PATH.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const binary = process.argv[2] ?? process.env.OPENCODE_BIN ?? 'opencode';
/** A small plugin listed on OpenDock, to install into the throwaway project. */
const SAMPLE = 'opencode-snip';
const plugin = fileURLToPath(new URL('..', import.meta.url));

/** A port nothing listens on right now. */
const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer().on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

// The real path: macOS's temporary folder is a link, and OpenCode answers with where it leads.
const root = await realpath(await mkdtemp(path.join(tmpdir(), 'opendock-smoke-')));
const project = path.join(root, 'project');
let server;
let output = '';

async function start() {
  for (const dir of ['config/opencode', 'data', 'cache', 'state', 'home', 'tmp', 'project']) await mkdir(path.join(root, dir), { recursive: true });
  await writeFile(path.join(root, 'config/opencode/opencode.json'), JSON.stringify({ plugins: [pathToFileURL(plugin).href] }));
  const port = await freePort();
  const password = randomBytes(24).toString('hex');
  // Nothing of an OpenCode this may be run from: its variables point at its own server and config.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('OPENCODE')));
  Object.assign(env, {
    HOME: path.join(root, 'home'),
    XDG_CONFIG_HOME: path.join(root, 'config'),
    XDG_DATA_HOME: path.join(root, 'data'),
    XDG_CACHE_HOME: path.join(root, 'cache'),
    XDG_STATE_HOME: path.join(root, 'state'),
    TMPDIR: path.join(root, 'tmp'),
    OPENCODE_SERVER_PASSWORD: password,
  });
  // Its own process group, so that stopping it also stops what it started.
  server = spawn(binary, ['serve', '--port', String(port), '--hostname', '127.0.0.1'], { cwd: project, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  server.on('error', (err) => (output += `${err.message}\n`));
  for (const stream of [server.stdout, server.stderr]) stream.on('data', (chunk) => (output += chunk));

  const headers = { authorization: `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}`, 'content-type': 'application/json' };
  const location = `location%5Bdirectory%5D=${encodeURIComponent(project)}`;
  return async (route, body) => {
    if (server.exitCode !== null || server.signalCode || !server.pid) throw new Error('the server is not running');
    const res = await fetch(`http://127.0.0.1:${port}${route}?${location}`, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${route} answered ${res.status}: ${text.slice(0, 500)}`);
    return JSON.parse(text);
  };
}

/** Asks until the answer is truthy: plugins load, and reload, a while after the server says it listens. */
async function until(what, ask, seconds = 90) {
  const end = Date.now() + seconds * 1000;
  let last = 'no';
  for (;;) {
    try {
      const answer = await ask();
      if (answer) {
        console.log(`ok  ${what}`);
        return answer;
      }
    } catch (err) {
      last = err.message;
    }
    if (Date.now() > end || server.exitCode !== null || server.signalCode || !server.pid) throw new Error(`Failed: ${what} (${last})`);
    await sleep(1000);
  }
}

async function check() {
  const api = await start();
  const rpc = async (method, input = {}) => (await api(`/api/rpc/opendock/${method}`, { input })).output;
  const mine = async () => (await rpc('installed')).plugins.find((p) => p.name === SAMPLE);
  const config = path.join(project, '.opencode', 'opencode.jsonc');

  await until('the server part loads', async () => (await api('/api/plugin')).data.some((p) => p.id === 'opendock' && p.state.status === 'active'));
  await until('catalog answers with plugins', async () => (await rpc('catalog', { locale: 'en' })).plugins.length > 0);
  await until('installed answers', async () => Array.isArray((await rpc('installed')).plugins));
  // Once: a second try could hide that the first one failed.
  await rpc('install', { name: SAMPLE, scope: 'project' });
  await until('a project install writes .opencode/opencode.jsonc', async () => existsSync(config) && (await readFile(config, 'utf8')).includes(SAMPLE));
  await until('the installed list has it, for this project', async () => (await mine())?.project === true);
  await rpc('remove', { name: SAMPLE, scope: 'project' });
  await until('removing takes it out of the config', async () => !(await readFile(config, 'utf8')).includes(SAMPLE));
  await until('and out of the installed list', async () => !(await mine()));
}

async function stop() {
  if (server?.pid) {
    const signal = (name) => {
      try {
        process.kill(-server.pid, name);
        return true;
      } catch {
        return false; // the whole group is gone
      }
    };
    signal('SIGTERM');
    for (let i = 0; i < 50 && signal(0); i++) await sleep(100);
    signal('SIGKILL');
  }
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

/** The last lines of what the server printed and of its log file. */
async function logs() {
  const file = await readFile(path.join(root, 'data/opencode/log/opencode.log'), 'utf8').catch(() => '');
  for (const [title, text] of [['server output', output], ['server log', file]]) {
    const lines = text.trim().split('\n').slice(-40);
    console.error(`--- ${title}, last lines ---\n${lines.map((l) => l.slice(0, 400)).join('\n') || '(empty)'}`);
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => void stop().finally(() => process.exit(130)));

try {
  await check();
  console.log('Smoke test passed.');
} catch (err) {
  console.error(err.message);
  await logs();
  process.exitCode = 1;
} finally {
  await stop();
}
