/** Release version parsing and ordering (no dependencies, so the crawler tests can import it). */

/** Parses "1.2.3", "v1.2.3" or "1.2.3-rc.1"; null for anything else. */
export function parseVersion(v: string): { core: [number, number, number]; pre: string | null } | null {
  const m = v.trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/);
  return m ? { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ?? null } : null;
}

/** Semver order: > 0 when a is newer than b. Unparseable versions compare equal. */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i];
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1; // 1.0.0 is newer than 1.0.0-rc.1
  if (y.pre === null) return -1;
  const xs = x.pre.split('.');
  const ys = y.pre.split('.');
  for (let i = 0; i < Math.max(xs.length, ys.length); i++) {
    if (xs[i] === undefined) return -1;
    if (ys[i] === undefined) return 1;
    const xn = /^\d+$/.test(xs[i]) ? Number(xs[i]) : null;
    const yn = /^\d+$/.test(ys[i]) ? Number(ys[i]) : null;
    if (xn !== null && yn !== null) {
      if (xn !== yn) return xn - yn;
    } else if (xs[i] !== ys[i]) {
      return xn !== null ? -1 : yn !== null ? 1 : xs[i] < ys[i] ? -1 : 1;
    }
  }
  return 0;
}
