/**
 * Republished forks: someone forks a plugin, publishes it under their own
 * npm scope (`@omri1100/opencode-dcp` next to `@tarquinen/opencode-dcp`) and
 * leaves package.json's repository pointing at the original. Taken at face
 * value the copy gets the original author's name, avatar and stars, and the
 * directory shows several identical-looking entries.
 *
 * A package is treated as a republish when another package links the same
 * repository, both have the same name after the scope, and the other one is
 * published by the repository's owner (scope or npm publisher matches the
 * GitHub owner) while this one is not. Packages with different names in one
 * repository (monorepos) are left alone.
 */

const scopeOf = (name) => name.match(/^@([^/]+)\//)?.[1]?.toLowerCase() ?? null;
const bareName = (name) => name.replace(/^@[^/]+\//, '').toLowerCase();

/** The npm account a package is published by: its scope, else the publisher if known. */
export function publisherOf(p) {
  return scopeOf(p.name) ?? (p.publisher ? String(p.publisher).toLowerCase() : null);
}

/**
 * @param {{ name: string, repoSlug?: string | null, publisher?: string | null }[]} plugins
 * @returns {Map<string, { original: string, publisher: string }>} by package name
 */
export function findRepublishes(plugins) {
  const byRepo = new Map();
  for (const p of plugins) {
    if (!p.repoSlug) continue;
    const key = p.repoSlug.toLowerCase();
    if (!byRepo.has(key)) byRepo.set(key, []);
    byRepo.get(key).push(p);
  }
  const found = new Map();
  for (const [repo, group] of byRepo) {
    if (group.length < 2) continue;
    const owner = repo.split('/')[0];
    const originals = new Map();
    for (const p of group) if (publisherOf(p) === owner) originals.set(bareName(p.name), p.name);
    for (const p of group) {
      const publisher = publisherOf(p);
      const original = originals.get(bareName(p.name));
      if (!original || original === p.name || !publisher || publisher === owner) continue;
      found.set(p.name, { original, publisher });
    }
  }
  return found;
}
