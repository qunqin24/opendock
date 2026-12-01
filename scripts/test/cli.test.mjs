import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { main, commandsJson } from '../../packages/cli/src/main.mjs';
import { COMMANDS } from '../../packages/cli/src/commands.mjs';

const KEY = `odk_${'a'.repeat(40)}`;

/** Runs the CLI against a fake API; returns exit code, stdout, stderr and the requests it made. */
async function run(argv, { reply = () => ({ status: 200, body: { ok: 1 } }), env = {} } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const call = { method: init.method, url: new URL(url), body: init.body ? JSON.parse(init.body) : undefined, auth: init.headers.authorization };
    calls.push(call);
    const r = reply(call);
    return new Response(r.status === 204 ? null : JSON.stringify(r.body), { status: r.status });
  };
  let out = '';
  let err = '';
  const code = await main(argv, {
    fetchImpl,
    env: { XDG_CONFIG_HOME: '/nonexistent-opendock-test', ...env },
    out: { write: (s) => (out += s) },
    err: { write: (s) => (err += s) },
  });
  return { code, out, err, calls };
}

const site = ['--url', 'https://od.test', '--key', KEY];

test('commands map to the admin API', async () => {
  const cases = [
    [['overview'], 'GET', '/api/admin/overview'],
    [['plugins', 'list', '--q', 'git', '--sort', 'stars', '--featured', '--page-size', '5'], 'GET', '/api/admin/plugins?q=git&sort=stars&featured=1&pageSize=5'],
    [['plugins', 'set', 'pkg', '--category', 'memory', '--featured', 'null', '--is-plugin', 'true'], 'PUT', '/api/admin/overrides', { name: 'pkg', category: 'memory', featured: null, isPlugin: true }],
    [['plugins', 'set', 'pkg', '--title', 'null'], 'PUT', '/api/admin/overrides', { name: 'pkg', title: null }],
    [['plugins', 'reset', '@a/b'], 'DELETE', '/api/admin/overrides?name=%40a%2Fb'],
    [['plugins', 'bulk', 'category', 'a', 'b', '--category', 'git'], 'POST', '/api/admin/overrides/bulk', { action: 'category', names: ['a', 'b'], category: 'git' }],
    [['review', 'list', 'categories', '--page', '2'], 'GET', '/api/admin/jev/review?type=category&page=2'],
    [['review', 'exclude', 'x', 'y'], 'POST', '/api/admin/overrides/bulk', { action: 'exclude-plugin', names: ['x', 'y'] }],
    [['review', 'category', 'x', 'tools'], 'PUT', '/api/admin/overrides', { name: 'x', category: 'tools' }],
    [['submissions', 'accept', 'id-1', '--category', 'ui'], 'POST', '/api/admin/submissions/id-1', { decision: 'accept', category: 'ui' }],
    [['requests', 'reject', 'id-2'], 'POST', '/api/admin/category-requests/id-2', { decision: 'reject' }],
    [['reports', 'resolve', 'id-3', '--note', 'fixed the version'], 'POST', '/api/admin/reports/id-3', { decision: 'resolved', note: 'fixed the version' }],
    [['reports', 'list', '--q', 'dcp'], 'GET', '/api/admin/reports?q=dcp'],
    [['jev', 'run', '--all'], 'POST', '/api/admin/jev/run', { scope: 'all' }],
    [['jev', 'settings', 'set', '--model', 'm', '--category-threshold', '0.5'], 'PUT', '/api/admin/jev/settings', { model: 'm', thresholds: { category: 0.5 } }],
    [['refresh', 'run'], 'POST', '/api/admin/refresh/run', {}],
    [['refresh', 'run', '--refresh-only'], 'POST', '/api/admin/refresh/run', { refreshOnly: true }],
    [['refresh', 'settings', 'set', '--auto-jev', 'false'], 'PUT', '/api/admin/refresh/settings', { pipelineJev: false }],
    [['refresh', 'settings', 'set', '--enabled', 'true', '--hour', '4'], 'PUT', '/api/admin/refresh/settings', { enabled: true, hourUtc: 4 }],
    [['audit', '--action', 'override.set'], 'GET', '/api/admin/audit?action=override.set'],
    [['translations', 'run', '--only', 'ja, de'], 'POST', '/api/admin/translations', { only: ['ja', 'de'] }],
    [['translations', 'cancel'], 'DELETE', '/api/admin/translations'],
    [['analytics', 'set', '--domains', 'www.opendock.net'], 'PUT', '/api/admin/analytics', { umamiDomains: 'www.opendock.net' }],
    [['api', 'post', '/api/admin/jev/run', '--data', '{"scope":"missing"}', '--query', 'x=1'], 'POST', '/api/admin/jev/run?x=1', { scope: 'missing' }],
  ];
  for (const [argv, method, url, body] of cases) {
    const r = await run([...argv, ...site]);
    assert.equal(r.code, 0, `${argv.join(' ')}: ${r.err}`);
    assert.equal(r.calls.length, 1);
    const call = r.calls[0];
    assert.equal(call.method, method, argv.join(' '));
    assert.equal(call.url.pathname + call.url.search, url, argv.join(' '));
    assert.deepEqual(call.body, body, argv.join(' '));
    assert.equal(call.auth, `Bearer ${KEY}`);
  }
});

test('bad usage exits 1 without calling the API', async () => {
  for (const argv of [
    ['plugins', 'bulk', 'nope', 'a'],
    ['plugins', 'set', 'pkg'],
    ['plugins', 'set', 'pkg', '--featured', 'maybe'],
    ['review', 'list', 'everything'],
    ['plugins', 'reset'],
    ['installs', '--days', '14'],
    ['api', 'GET', '/admin'],
    ['no', 'such', 'command'],
    ['overview', '--unknown-flag'],
  ]) {
    const r = await run([...argv, ...site]);
    assert.equal(r.code, 1, argv.join(' '));
    assert.equal(r.calls.length, 0, argv.join(' '));
    assert.ok(JSON.parse(r.err).error);
  }
});

test('API errors print JSON on stderr and exit 2; outages exit 3', async () => {
  const refused = await run(['overview', ...site], { reply: () => ({ status: 401, body: { error: 'Unknown or revoked API key.' } }) });
  assert.equal(refused.code, 2);
  assert.deepEqual(JSON.parse(refused.err), { error: 'Unknown or revoked API key.', status: 401 });
  const down = await run(['overview', ...site], { reply: () => ({ status: 502, body: { error: 'Bad gateway' } }) });
  assert.equal(down.code, 3);
  const noKey = await run(['overview', '--url', 'https://od.test']);
  assert.equal(noKey.code, 3);
  assert.match(JSON.parse(noKey.err).error, /No API key/);
});

test('204 answers print {"ok":true}; --pretty indents', async () => {
  const r = await run(['refresh', 'cancel', '--pretty', ...site], { reply: () => ({ status: 204 }) });
  assert.equal(r.out, '{\n  "ok": true\n}\n');
});

test('login checks the key, then saves site and key privately; env wins over the file', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'opendock-cli-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const env = { XDG_CONFIG_HOME: dir };
  const login = await run(['login', '--url', 'https://od.test/', '--key', KEY], { env, reply: () => ({ status: 200, body: { username: 'admin' } }) });
  assert.equal(login.code, 0, login.err);
  const file = path.join(dir, 'opendock', 'config.json');
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { url: 'https://od.test', key: KEY });
  assert.equal((await stat(file)).mode & 0o777, 0o600);

  const later = await run(['whoami'], { env });
  assert.equal(later.calls[0].url.origin, 'https://od.test');
  // Another site never gets the saved key.
  const other = await run(['whoami'], { env: { ...env, OPENDOCK_URL: 'https://other.test' } });
  assert.equal(other.code, 3);
  assert.equal(other.calls.length, 0);
  assert.match(JSON.parse(other.err).error, /belongs to another site/);
  const otherFlag = await run(['whoami', '--url', 'https://other.test/'], { env });
  assert.equal(otherFlag.calls.length, 0);
  const otherWithKey = await run(['whoami'], { env: { ...env, OPENDOCK_URL: 'https://other.test', OPENDOCK_API_KEY: KEY } });
  assert.equal(otherWithKey.calls[0].url.origin, 'https://other.test');

  await run(['logout'], { env });
  const gone = await run(['whoami'], { env });
  assert.equal(gone.code, 3);
});

test('every command is listed for agents and has help', async () => {
  const list = commandsJson();
  assert.equal(list.length, COMMANDS.length);
  for (const c of list) assert.ok(c.command && c.summary, JSON.stringify(c));
  const r = await run(['commands']);
  assert.equal(JSON.parse(r.out).length, COMMANDS.length);
  const help = await run(['help', 'jev', 'settings', 'set']);
  assert.match(help.out, /--category-threshold <number>/);
});

test('version and upgrade check npm; upgrade installs with npm only for an npm install', async () => {
  const { compareVersions } = await import('../../packages/cli/src/self.mjs');
  assert.ok(compareVersions('0.10.0', '0.9.9') > 0);
  assert.ok(compareVersions('1.0.0', '1.0.0-rc.1') > 0);
  assert.equal(compareVersions('v0.2.0', '0.2.0'), 0);

  const npm = (version) => async (url) => {
    assert.match(String(url), /registry\.npmjs\.org\/opendock-cli\/latest/);
    return new Response(JSON.stringify({ version }), { status: 200 });
  };
  const capture = () => {
    let out = '';
    let err = '';
    return { o: { write: (s) => (out += s) }, e: { write: (s) => (err += s) }, get out() { return out; }, get err() { return err; } };
  };

  let c = capture();
  assert.equal(await main(['version'], { fetchImpl: npm('99.0.0'), out: c.o, err: c.e, installKind: () => 'npm' }), 0);
  const v = JSON.parse(c.out);
  assert.equal(v.updateAvailable, true);
  assert.equal(v.upgrade, 'opendock upgrade');

  const installed = [];
  c = capture();
  assert.equal(await main(['upgrade'], { fetchImpl: npm('99.0.0'), out: c.o, err: c.e, installKind: () => 'npm', npmInstall: async (ver) => (installed.push(ver), 0) }), 0);
  assert.deepEqual(installed, ['99.0.0']);
  assert.equal(JSON.parse(c.out).to, '99.0.0');

  c = capture();
  assert.equal(await main(['upgrade'], { fetchImpl: npm('99.0.0'), out: c.o, err: c.e, installKind: () => 'checkout' }), 1);
  assert.match(JSON.parse(c.err).error, /git pull/);

  c = capture();
  assert.equal(await main(['upgrade'], { fetchImpl: npm('0.0.1'), out: c.o, err: c.e, installKind: () => 'npm', npmInstall: async () => assert.fail('must not install') }), 0);
  assert.equal(JSON.parse(c.out).updateAvailable, false);
});

test('the CLI version follows the site version', async () => {
  const { readFile } = await import('node:fs/promises');
  const site = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8')).version;
  const cli = JSON.parse(await readFile(new URL('../../packages/cli/package.json', import.meta.url), 'utf8')).version;
  assert.equal(cli, site);
});
