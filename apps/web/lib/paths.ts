import path from 'node:path';

/**
 * Where the site's data lives.
 *
 * Set OPENDOCK_HOME to one writable directory (a Docker volume) and
 * everything goes under it:
 *   $OPENDOCK_HOME/snapshot  the published data the site reads (plugins.json, readme/, details/, authors.json)
 *   $OPENDOCK_HOME/state     kept between refreshes: curated.json, history.json, translations.json
 *   $OPENDOCK_HOME/cache     crawler cache (safe to delete)
 * Without it, the repo layout is used (src/data, data/, .cache), which is
 * what local development and a plain git checkout want. OPENDOCK_DATA_DIR,
 * OPENDOCK_STATE_DIR and OPENDOCK_CACHE_DIR still override one directory each.
 *
 * The crawler scripts and the committed seed data are looked up in the repo
 * (two levels above apps/web); OPENDOCK_REPO_DIR or OPENDOCK_SCRIPTS_DIR
 * override that for images laid out differently.
 */

const home = () => process.env.OPENDOCK_HOME || null;

export function repoDir() {
  return process.env.OPENDOCK_REPO_DIR || path.resolve(process.cwd(), '../..');
}

export function dataDir() {
  return process.env.OPENDOCK_DATA_DIR || (home() ? path.join(home()!, 'snapshot') : path.join(repoDir(), 'src/data'));
}

export function stateDir() {
  return process.env.OPENDOCK_STATE_DIR || (home() ? path.join(home()!, 'state') : path.join(repoDir(), 'data'));
}

export function cacheDir() {
  return process.env.OPENDOCK_CACHE_DIR || (home() ? path.join(home()!, 'cache') : path.join(repoDir(), '.cache'));
}

export function scriptsDir() {
  return process.env.OPENDOCK_SCRIPTS_DIR || path.join(repoDir(), 'scripts');
}

/** The snapshot and state committed to the repo, used to fill an empty OPENDOCK_HOME on first start. */
export function seedDirs() {
  return { data: path.join(repoDir(), 'src/data'), state: path.join(repoDir(), 'data') };
}
