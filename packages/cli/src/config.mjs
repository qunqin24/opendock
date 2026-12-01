/**
 * Where the CLI finds the site and the key, first match wins:
 *   --url / --key flags, OPENDOCK_URL / OPENDOCK_API_KEY, the config file
 *   written by `opendock login` ($XDG_CONFIG_HOME/opendock/config.json or
 *   ~/.config/opendock/config.json, mode 0600).
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_URL = 'https://www.opendock.net';

export function configPath(env = process.env) {
  const base = env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(base, 'opendock', 'config.json');
}

export async function readConfig(env = process.env) {
  try {
    return JSON.parse(await readFile(configPath(env), 'utf8'));
  } catch {
    return {};
  }
}

export async function writeConfig(config, env = process.env) {
  const file = configPath(env);
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
  return file;
}

export async function removeConfig(env = process.env) {
  await rm(configPath(env), { force: true });
}

const origin = (u) => {
  try {
    return new URL(u).origin;
  } catch {
    return null;
  }
};

/**
 * The saved key belongs to the site it was saved with: pointing a command at
 * another site (--url or OPENDOCK_URL) never sends it there.
 */
export async function resolveTarget(flags, env = process.env) {
  const file = await readConfig(env);
  const url = (flags.url || env.OPENDOCK_URL || file.url || DEFAULT_URL).replace(/\/+$/, '');
  const savedKey = file.key && origin(file.url || DEFAULT_URL) === origin(url) ? file.key : null;
  const key = flags.key || env.OPENDOCK_API_KEY || savedKey || null;
  return { url, key, keyForOtherSite: Boolean(!key && file.key) };
}
