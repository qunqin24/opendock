import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Same rules as apps/web/lib/paths.ts: OPENDOCK_DATA_DIR / _STATE_DIR /
 * _CACHE_DIR win, then subdirectories of OPENDOCK_HOME, then the repo layout
 * (src/data, data/, .cache) for GitHub Actions and local runs.
 */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const home = process.env.OPENDOCK_HOME || null;

export const SNAPSHOT_DIR = process.env.OPENDOCK_DATA_DIR || (home ? path.join(home, 'snapshot') : path.join(ROOT, 'src', 'data'));
export const STATE_DIR = process.env.OPENDOCK_STATE_DIR || (home ? path.join(home, 'state') : path.join(ROOT, 'data'));
export const CACHE_DIR = process.env.OPENDOCK_CACHE_DIR || (home ? path.join(home, 'cache') : path.join(ROOT, '.cache'));
