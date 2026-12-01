/**
 * opendock — the OpenDock admin from the command line.
 *
 * Output is JSON on stdout (add --pretty to indent it). Errors are JSON on
 * stderr: {"error": "...", "status": 404}. Exit codes: 0 ok, 1 bad usage,
 * 2 the API refused (4xx), 3 the site could not be reached or failed (5xx).
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { ApiError, request } from './client.mjs';
import { COMMANDS, findCommand } from './commands.mjs';
import { configPath, removeConfig, resolveTarget, writeConfig } from './config.mjs';
import { compareVersions, installKind, latestVersion, npmInstall, PACKAGE } from './self.mjs';

export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

const GLOBAL = {
  version: { type: 'boolean', short: 'v' },
  url: { type: 'string' },
  key: { type: 'string' },
  pretty: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
};

class UsageError extends Error {}

function convert(name, spec, raw) {
  if (raw === undefined) return undefined;
  const bad = (what) => {
    throw new UsageError(`--${name} must be ${what}`);
  };
  switch (spec.kind) {
    case 'bool':
      return raw === true;
    case 'int':
      return /^-?\d+$/.test(raw) ? Number(raw) : bad('a whole number');
    case 'number':
      return raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : bad('a number');
    case 'tri':
      return raw === 'true' ? true : raw === 'false' ? false : raw === 'null' ? null : bad('true, false or null');
    case 'text':
      return raw === 'null' ? null : raw;
    case 'enum':
      return spec.values.includes(raw) ? raw : bad(`one of ${spec.values.join(', ')}`);
    default:
      return raw;
  }
}

export function parse(argv) {
  // Command words come first; everything after them is arguments and options.
  const words = [];
  for (const a of argv) {
    if (a.startsWith('-')) break;
    words.push(a);
  }
  const command = findCommand(words);
  const specs = command?.options ?? {};
  const options = { ...GLOBAL };
  for (const [name, spec] of Object.entries(specs)) options[name] = { type: spec.kind === 'bool' ? 'boolean' : 'string' };
  let parsed;
  try {
    parsed = parseArgs({ args: argv, options, allowPositionals: true, strict: true });
  } catch (err) {
    throw new UsageError(err.message.replace(/^.*?: /, ''));
  }
  const values = parsed.values;
  const opts = {};
  for (const [name, spec] of Object.entries(specs)) opts[name] = convert(name, spec, values[name]);
  const args = command ? parsed.positionals.slice(command.name.split(' ').length) : parsed.positionals;
  return { command, args, opts, global: { url: values.url, key: values.key, pretty: values.pretty, help: values.help, version: values.version }, words };
}

function checkArgs(command, args) {
  const want = command.args ?? [];
  const rest = want.at(-1)?.endsWith('...');
  const min = want.length;
  if (args.length < min || (!rest && args.length > want.length)) {
    throw new UsageError(`usage: opendock ${command.name}${want.map((a) => ` <${a}>`).join('')}`);
  }
}

export function helpText(command) {
  if (command) {
    const lines = [`opendock ${command.name}${(command.args ?? []).map((a) => ` <${a}>`).join('')}`, '', command.summary];
    const opts = Object.entries(command.options ?? {});
    if (opts.length) {
      lines.push('', 'Options:');
      for (const [name, spec] of opts) {
        const value = spec.kind === 'bool' ? '' : spec.kind === 'enum' ? ` <${spec.values.join('|')}>` : spec.kind === 'tri' ? ' <true|false|null>' : ` <${spec.kind}>`;
        lines.push(`  --${name}${value}${spec.help ? `  ${spec.help}` : ''}`);
      }
    }
    return lines.join('\n');
  }
  const width = Math.max(...COMMANDS.map((c) => c.name.length));
  return [
    'opendock — manage an OpenDock site from the command line (JSON output).',
    '',
    'Setup: opendock login --url https://www.opendock.net --key odk_…',
    '       (or set OPENDOCK_URL and OPENDOCK_API_KEY)',
    '',
    'Commands:',
    ...COMMANDS.map((c) => `  ${c.name.padEnd(width)}  ${c.summary}`),
    '',
    'Global options: --url <site> --key <odk_…> --pretty --help --version',
    'Details: opendock help <command>, or opendock commands for JSON.',
  ].join('\n');
}

export function commandsJson() {
  return COMMANDS.map((c) => ({
    command: c.name,
    summary: c.summary,
    args: c.args ?? [],
    options: Object.fromEntries(Object.entries(c.options ?? {}).map(([n, s]) => [n, { kind: s.kind, ...(s.values ? { values: s.values } : {}), ...(s.help ? { help: s.help } : {}) }])),
  }));
}

/** The site's version from its public health check; never fails the command. */
async function siteVersion(url, fetchImpl) {
  try {
    const res = await fetchImpl(new URL('/api/health', url + '/'), { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10_000) });
    const body = await res.json();
    return { url, version: body.version ?? null };
  } catch (e) {
    return { url, version: null, error: String(e?.message ?? e) };
  }
}

export async function main(argv, { fetchImpl = globalThis.fetch, env = process.env, out = process.stdout, err = process.stderr, ...deps } = {}) {
  let pretty = false;
  const print = (data) => out.write(JSON.stringify(data, null, pretty ? 2 : 0) + '\n');
  try {
    const { command, args, opts, global, words } = parse(argv);
    pretty = Boolean(global.pretty);
    if (global.version && !command) {
      out.write(`${VERSION}\n`);
      return 0;
    }
    if (!command || (global.help && command.name !== 'help')) {
      if (!command && words.length && !global.help) throw new UsageError(`unknown command: ${words.join(' ')} (see opendock help)`);
      out.write(helpText(command) + '\n');
      return command || !words.length ? 0 : 1;
    }
    if (command.local === 'help') {
      out.write(helpText(args.length ? findCommand(args) : null) + '\n');
      return 0;
    }
    if (command.local === 'commands') {
      print(commandsJson());
      return 0;
    }
    if (command.local === 'version' || command.local === 'upgrade') {
      let latest = null;
      try {
        latest = await latestVersion(fetchImpl);
      } catch (e) {
        throw new ApiError(0, `Cannot check npm for ${PACKAGE}: ${e?.message ?? e}`);
      }
      const updateAvailable = Boolean(latest && compareVersions(latest, VERSION) > 0);
      const install = (deps.installKind ?? installKind)();
      const upgrade = updateAvailable ? { upgrade: install === 'npm' ? 'opendock upgrade' : 'git pull' } : {};
      if (command.local === 'version') {
        // The CLI and the site are released separately: show which site this talks to.
        const { url } = await resolveTarget(global, env);
        print({ version: VERSION, latest, updateAvailable, install, ...upgrade, site: await siteVersion(url, fetchImpl) });
        return 0;
      }
      if (opts.check || !updateAvailable) {
        print({ version: VERSION, latest, updateAvailable, install, ...upgrade });
        return 0;
      }
      if (install !== 'npm') {
        throw new UsageError(`this copy runs from a checkout of the repository; update it with git pull (latest: ${latest})`);
      }
      const code = await (deps.npmInstall ?? npmInstall)(latest);
      if (code !== 0) throw new ApiError(0, `npm install -g ${PACKAGE}@${latest} failed (exit ${code})`);
      print({ ok: true, from: VERSION, to: latest });
      return 0;
    }
    if (command.local === 'logout') {
      await removeConfig(env);
      print({ ok: true });
      return 0;
    }
    if (command.local === 'login') {
      const target = await resolveTarget({ url: opts.url ?? global.url, key: opts.key ?? global.key }, env);
      if (!target.key) throw new UsageError('usage: opendock login --url <site> --key <odk_…>');
      const me = await request(target, { path: '/api/auth/me' }, fetchImpl);
      const file = await writeConfig({ url: target.url, key: target.key }, env);
      print({ ok: true, url: target.url, user: me, config: file });
      return 0;
    }
    checkArgs(command, args);
    const problem = command.validate?.(args, opts);
    if (problem) throw new UsageError(problem);
    const target = await resolveTarget(global, env);
    const data = await request(target, { method: 'GET', ...command.request(args, opts) }, fetchImpl);
    print(command.pick ? command.pick(data) : data);
    return 0;
  } catch (e) {
    if (e instanceof UsageError) {
      err.write(JSON.stringify({ error: e.message }) + '\n');
      return 1;
    }
    if (e instanceof ApiError) {
      err.write(JSON.stringify({ error: e.message, status: e.status || undefined }) + '\n');
      return e.status >= 400 && e.status < 500 ? 2 : 3;
    }
    err.write(JSON.stringify({ error: String(e?.message ?? e) }) + '\n');
    return 3;
  }
}

export { configPath };
