import { existsSync } from 'node:fs';
import { copyFile, cp, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { dataDir, seedDirs, stateDir } from './paths';

/**
 * First start on an empty OPENDOCK_HOME (a fresh volume): copy in the
 * snapshot and state that ship with the repo / image, so the site has data
 * before the first refresh. Never overwrites anything already there.
 */
export async function seedDataDirs() {
  const seed = seedDirs();
  const data = dataDir();
  if (path.resolve(data) !== path.resolve(seed.data) && !existsSync(path.join(data, 'plugins.json'))) {
    if (existsSync(path.join(seed.data, 'plugins.json'))) {
      await mkdir(path.dirname(data), { recursive: true });
      await cp(seed.data, data, { recursive: true, force: false, errorOnExist: false });
      console.log(`[opendock] seeded ${data} from ${seed.data}`);
    } else {
      console.warn(`[opendock] ${data} has no plugins.json and there is no bundled snapshot to copy`);
    }
  }
  const state = stateDir();
  if (path.resolve(state) !== path.resolve(seed.state)) {
    await mkdir(state, { recursive: true });
    for (const file of ['curated.json', 'history.json', 'translations.json']) {
      const from = path.join(seed.state, file);
      if (!existsSync(path.join(state, file)) && existsSync(from)) await copyFile(from, path.join(state, file));
    }
    await mergeTranslations(path.join(seed.state, 'translations.json'), path.join(state, 'translations.json'));
  }
}

/**
 * The translation cache only grows (hash of language + text → translation),
 * so the copy that ships with each release can be merged into the server's:
 * translations made anywhere reach every install, and nothing is overwritten.
 */
export async function mergeTranslations(from: string, into: string) {
  if (!existsSync(from) || !existsSync(into) || path.resolve(from) === path.resolve(into)) return;
  try {
    const seed = JSON.parse(await readFile(from, 'utf8')) as Record<string, string>;
    const mine = JSON.parse(await readFile(into, 'utf8')) as Record<string, string>;
    let added = 0;
    for (const [k, v] of Object.entries(seed)) {
      if (!(k in mine) && typeof v === 'string' && v) {
        mine[k] = v;
        added++;
      }
    }
    if (!added) return;
    const sorted = Object.fromEntries(Object.entries(mine).sort(([a], [b]) => (a < b ? -1 : 1)));
    const tmp = `${into}.tmp-${process.pid}`;
    await writeFile(tmp, JSON.stringify(sorted) + '\n');
    await rename(tmp, into);
    console.log(`[opendock] added ${added} translations from the release to ${into}`);
  } catch (error) {
    console.warn('[opendock] could not merge the bundled translations:', error);
  }
}
