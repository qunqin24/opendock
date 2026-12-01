/**
 * The CLI keeping itself current: `opendock version` asks npm for the latest
 * opendock-cli, `opendock upgrade` installs it with npm when the CLI was
 * installed with `npm install -g`. A copy run from a checkout of the
 * repository is updated with git instead.
 */
import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PACKAGE = 'opendock-cli';

/** > 0 when a is newer than b ("1.2.10" > "1.2.9"); pre-releases sort before their release. */
export function compareVersions(a, b) {
  const parse = (v) => {
    const [core, pre = ''] = String(v).replace(/^v/, '').split('-', 2);
    return { nums: core.split('.').map((n) => Number(n) || 0), pre };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) if ((x.nums[i] ?? 0) !== (y.nums[i] ?? 0)) return (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  return x.pre < y.pre ? -1 : 1;
}

export async function latestVersion(fetchImpl = globalThis.fetch) {
  const res = await fetchImpl(`https://registry.npmjs.org/${PACKAGE}/latest`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`npm answered ${res.status}`);
  return (await res.json()).version ?? null;
}

/** How this copy was installed: 'npm' (global or npx install) or 'checkout' (the repository). */
export function installKind(entry = process.argv[1]) {
  let file = entry ?? fileURLToPath(import.meta.url);
  try {
    file = realpathSync(file);
  } catch {}
  return /[\\/]node_modules[\\/]opendock-cli[\\/]/.test(file) ? 'npm' : 'checkout';
}

/** Runs `npm install -g opendock-cli@<version>`, its output going to stderr. */
export function npmInstall(version, spawnImpl = spawn) {
  return new Promise((resolve) => {
    const child = spawnImpl(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '-g', `${PACKAGE}@${version}`], {
      stdio: ['ignore', process.stderr, process.stderr],
    });
    child.on('error', () => resolve(1));
    child.on('close', (code) => resolve(code ?? 1));
  });
}
