import { existsSync } from 'node:fs';
import { copyFile, cp, mkdir } from 'node:fs/promises';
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
  }
}
