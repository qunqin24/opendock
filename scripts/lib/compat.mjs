/**
 * Which OpenCode plugin API a package targets.
 *
 * OpenCode 2.0 moved the plugin SDK from `@opencode-ai/*` to `@opencode/*`
 * (`@opencode/plugin` first published 2026-09-02, 2.0.0 shipped 2026-09-12).
 * The strongest signal is which SDK the published manifest depends on; a few
 * packages also declare `engines.opencode`, a `./v2` export or a keyword.
 * Packages with no signal at all whose latest release predates V2 can only
 * have been written for V1, so they are marked V1 with `inferred: true`.
 * A `./gui-experimental` export also means V2: only OpenCode Desktop loads it.
 */

export const V2_FIRST_PUBLISHED = '2026-09-02';

const V1_SDK = ['@opencode-ai/plugin', '@opencode-ai/sdk'];
const V2_SDK = ['@opencode/plugin', '@opencode/client', '@opencode/schema'];
const NODE_CONDITIONS = new Set(['default', 'import', 'node', 'node-addons']);
const BUN_CONDITIONS = new Set(['default', 'import', 'node', 'bun']);

/** Resolves an export target through the common npm conditions, without downloading the package. */
function importTarget(target, conditions) {
  if (target === null) return null;
  if (typeof target === 'string') return target.startsWith('./') ? target : undefined;
  if (Array.isArray(target)) {
    for (const item of target) {
      const resolved = importTarget(item, conditions);
      if (resolved) return resolved;
    }
  } else if (target && typeof target === 'object') {
    for (const [key, value] of Object.entries(target)) {
      if (!conditions.has(key)) continue;
      const resolved = importTarget(value, conditions);
      if (resolved !== undefined) return resolved;
    }
  }
  return undefined;
}

/** Desktop loads the GUI part from a prebuilt .js/.cjs bundle or (OpenCode 2.6+) a plugin.toml manifest. */
function isGuiEntry(entry) {
  return [NODE_CONDITIONS, BUN_CONDITIONS].some((c) => /^\.\/(?:.+\.c?js|(?:[^/]+\/)*plugin\.toml)$/.test(importTarget(entry, c) ?? ''));
}

/**
 * Majors (1 and/or 2) an `engines.opencode` range admits. Deliberately small:
 * ranges in the wild are `^1.0.0`, `>=2`, `1.x || 2.x`, `>=1.4 <2`.
 * @returns {{ v1: boolean, v2: boolean } | null}
 */
export function rangeMajors(range) {
  if (typeof range !== 'string' || !range.trim()) return null;
  let v1 = false;
  let v2 = false;
  for (const alt of range.split('||')) {
    const parts = [...alt.matchAll(/(>=|<=|>|<|\^|~|=)?\s*v?(\d+|x|\*)/gi)];
    if (!parts.length) continue;
    let lo = 0;
    let hi = Infinity;
    for (const [, op = '', raw] of parts) {
      if (raw === 'x' || raw === '*') continue;
      const n = Number(raw);
      if (op === '>=' || op === '>') lo = Math.max(lo, n);
      else if (op === '<') hi = Math.min(hi, n - 1);
      else if (op === '<=') hi = Math.min(hi, n);
      else (lo = n), (hi = n);
      // Only the major of each comparator matters here; skip its minor/patch.
      break;
    }
    // A second comparator (`>=1.4 <2`) narrows the upper bound.
    const upper = alt.match(/<(=?)\s*v?(\d+)/);
    if (upper && parts.length > 1) hi = Math.min(hi, upper[1] ? Number(upper[2]) : Number(upper[2]) - 1);
    if (lo <= 1 && hi >= 1) v1 = true;
    if (lo <= 2 && hi >= 2) v2 = true;
  }
  return v1 || v2 ? { v1, v2 } : null;
}

/**
 * @param {object | null} manifest the latest version's package.json, as npm serves it
 * @param {string | null} publishedAt when that version was published (ISO)
 * @returns {{ target: 'v1' | 'v2' | 'both' | null, inferred: boolean }}
 */
export function detectCompat(manifest, publishedAt) {
  if (!manifest) return { target: null, inferred: false };
  const deps = {
    ...manifest.peerDependencies,
    ...manifest.devDependencies,
    ...manifest.dependencies,
  };
  let v1 = V1_SDK.some((d) => d in deps);
  let v2 = V2_SDK.some((d) => d in deps);

  const engines = rangeMajors(manifest.engines?.opencode);
  if (engines) {
    v1 ||= engines.v1;
    v2 ||= engines.v2;
  }
  const exportsField = manifest.exports;
  if (exportsField && typeof exportsField === 'object' && './v2' in exportsField) v2 = true;
  // Only the V2 Desktop app loads a GUI entry.
  if (detectSurfaces(manifest).includes('gui')) v2 = true;
  const keywords = (manifest.keywords ?? []).map((k) => String(k).toLowerCase());
  if (keywords.some((k) => /^opencode-?v2$/.test(k))) v2 = true;
  if (keywords.some((k) => /^opencode-?v1$/.test(k))) v1 = true;

  if (v1 && v2) return { target: 'both', inferred: false };
  if (v1) return { target: 'v1', inferred: false };
  if (v2) return { target: 'v2', inferred: false };
  if (publishedAt && publishedAt < V2_FIRST_PUBLISHED) return { target: 'v1', inferred: true };
  return { target: null, inferred: false };
}

/**
 * Which OpenCode hosts load a part of the package, read from its `exports`:
 *
 * - `server`: the `.` (or `./server`) entry, loaded by the server from
 *   `opencode.json`. A package without subpath exports is a plain server plugin.
 * - `tui`: a `./tui` entry, loaded by the terminal UI.
 * - `gui`: a `./gui-experimental` entry that resolves to a .js/.cjs bundle
 *   or an OpenCode 2.6+ `plugin.toml` manifest, the native OpenCode Desktop
 *   UI (panels, pills, dialogs). Desktop notifications sent from a TUI or
 *   server plugin don't count: those packages have no such entry. A package
 *   without `exports` can also ship `gui-experimental.cjs` at its root; the
 *   manifest doesn't show that, so such packages are marked through
 *   `surfaces` in data/curated.json.
 *
 * @param {object | null} manifest the latest version's package.json
 * @returns {Array<'server' | 'tui' | 'gui'>}
 */
export function detectSurfaces(manifest) {
  if (!manifest) return [];
  const ex = manifest.exports;
  const subpaths = ex && typeof ex === 'object' && !Array.isArray(ex) ? Object.keys(ex).filter((k) => k.startsWith('.')) : [];
  if (!subpaths.length) return ['server'];
  const tui = subpaths.includes('./tui');
  const gui = subpaths.includes('./gui-experimental') && isGuiEntry(ex['./gui-experimental']);
  // With neither UI entry, whatever the package exports is its server plugin.
  const server = subpaths.includes('.') || subpaths.includes('./server') || (!tui && !gui);
  return [server && 'server', tui && 'tui', gui && 'gui'].filter(Boolean);
}

/** Most recent versions with publish dates, newest first: `[{ v, t }]`. */
export function recentVersions(time, max = 12) {
  if (!time || typeof time !== 'object') return [];
  return Object.entries(time)
    .filter(([v]) => v !== 'created' && v !== 'modified')
    .sort((a, b) => (a[1] < b[1] ? 1 : -1))
    .slice(0, max)
    .map(([v, t]) => ({ v, t }));
}

// ------------------------------------------------------ published code check

/**
 * When the manifest says nothing, the published code still shows which API a
 * plugin is written against, because each OpenCode version only loads one
 * shape:
 *
 * - 2.x (`@opencode/plugin`, where `Plugin.define` is the identity function):
 *   the default export is an object with an `id` and a `setup` (or `effect`)
 *   function.
 * - 1.x: a default object with `id`/`server`/`tui` must carry `server()` (or
 *   `tui()` for the terminal UI). Otherwise 1.x calls every export as a
 *   plugin, so all of them must be functions.
 *
 * The code is only read as text: comments are dropped, string and template
 * contents blanked, and a handful of patterns matched. Nothing is executed.
 * Whatever this can't follow (a re-export from another package, a webpack
 * bundle, a value computed at run time) leaves that version undecided, and
 * an undecided version is never reported as supported.
 */

/** Bumped when the code check changes, so cached answers are read again. */
export const CODE_CHECK_REVISION = 2;

/** Files worth reading from a tarball for the code check. */
export const CODE_FILE = /\.(?:[cm]?js|[cm]?ts|jsx|tsx)$/;
const MAX_CODE_FILE = 4 * 1024 * 1024;
const MAX_MODULES = 8;

/** @param {string} name a path inside the package, @param {number} size bytes */
export function isCodeFile(name, size) {
  return CODE_FILE.test(name) && !/(^|\/)node_modules\//.test(name) && !/\.d\.[cm]?ts$/.test(name) && size <= MAX_CODE_FILE;
}

const strip = (p) => (p ?? '').replace(/^\.\//, '');

/**
 * The files each OpenCode version loads from a package, as their loaders
 * resolve them (1.x: `packages/opencode/src/plugin/shared.ts` at v1.19.6;
 * 2.x: `packages/plugin/src/host.ts`):
 *
 * - server, 1.x: `exports["./server"]`, else `main`, else `exports["."]`;
 *   without `exports`, `main` or the root index file.
 * - server, 2.x: the package's `/server` subpath, else the package itself:
 *   `exports["./server"]`, else `exports["."]`; without `exports`, a root
 *   `server.*` file, else `main`, else the root index file.
 * - terminal UI: `exports["./tui"]`; without `exports`, 2.x also takes a
 *   root `tui.*` file.
 *
 * Each entry is `{ try, fallback }`: the first of `try` the package ships,
 * else `fallback` (null: no such entry). Paths are relative to the package root.
 * @returns {{ v1: Entry, v2: Entry, tuiV1: Entry, tuiV2: Entry }}
 */
export function codeEntries(manifest) {
  const at = (target) => strip(importTarget(target, BUN_CONDITIONS)) || null;
  const main = typeof manifest?.main === 'string' && manifest.main.trim() ? strip(manifest.main.trim()) : null;
  const only = (path) => ({ try: [], fallback: path });
  let ex = manifest?.exports;
  if (typeof ex === 'string' || Array.isArray(ex)) ex = { '.': ex };
  else if (ex && typeof ex === 'object' && !Object.keys(ex).some((k) => k.startsWith('.'))) ex = { '.': ex };
  if (ex && typeof ex === 'object') {
    const server = ex['./server'] !== undefined ? at(ex['./server']) : null;
    const dot = ex['.'] !== undefined ? at(ex['.']) : null;
    const tui = only(ex['./tui'] !== undefined ? at(ex['./tui']) : null);
    return { v1: only(server ?? main ?? dot), v2: only(server ?? dot), tuiV1: tui, tuiV2: tui };
  }
  const root = (name) => ['ts', 'tsx', 'js', 'mjs', 'cjs'].map((ext) => `${name}.${ext}`);
  const index = { try: main ? [] : root('index'), fallback: main ?? 'index.js' };
  return {
    v1: index,
    v2: { try: [...root('server'), ...index.try], fallback: index.fallback },
    tuiV1: only(null),
    tuiV2: { try: root('tui'), fallback: null },
  };
}

const EXTENSIONS = ['', '.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '.tsx', '/index.js', '/index.mjs', '/index.ts'];

function normalize(p) {
  const out = [];
  for (const part of p.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (!out.length) return null;
      out.pop();
    } else out.push(part);
  }
  return out.join('/');
}

/** A path in `files` for an import specifier, or null (a bare package name, or not shipped). */
function resolveFile(files, from, spec) {
  if (!spec.startsWith('.')) return null;
  const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/') + 1) : '';
  const base = normalize(dir + spec);
  if (base === null) return null;
  // TypeScript sources import `./x.js` for `./x.ts`.
  const alt = base.replace(/\.js$/, '.ts').replace(/\.mjs$/, '.mts').replace(/\.cjs$/, '.cts');
  for (const b of alt === base ? [base] : [base, alt]) {
    for (const ext of EXTENSIONS) if (files.has(b + ext)) return b + ext;
  }
  return null;
}

const REGEX_BEFORE = /[(,=:[!&|?{};+\-*%<>~^]$/;
const REGEX_KEYWORD = /(?:^|[^\w$])(?:return|typeof|case|do|else|in|of|new|delete|void|throw|yield|await)$/;

/**
 * The source with comments removed and the insides of strings, template
 * literals and regexes replaced by spaces, so offsets line up with the
 * original and braces in text don't count.
 */
export function maskSource(src) {
  const out = src.split('');
  const blank = (from, to) => {
    for (let k = from; k < to; k++) if (out[k] !== '\n') out[k] = ' ';
  };
  const templates = []; // brace depth at each open `${`
  let depth = 0;
  let last = ''; // last significant code text, for the regex test
  let i = 0;
  const n = src.length;
  const inTemplate = () => {
    // Scan template text from i until the closing backtick or `${`.
    const start = i;
    while (i < n) {
      const c = src[i];
      if (c === '\\') i += 2;
      else if (c === '`') break;
      else if (c === '$' && src[i + 1] === '{') break;
      else i++;
    }
    blank(start, Math.min(i, n));
    if (i >= n) return;
    if (src[i] === '`') {
      i++;
      last = '`';
    } else {
      templates.push(depth);
      depth++;
      i += 2;
      last = '{';
    }
  };
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') {
      const end = src.indexOf('\n', i);
      blank(i, end === -1 ? n : end);
      i = end === -1 ? n : end;
    } else if (c === '/' && d === '*') {
      const end = src.indexOf('*/', i + 2);
      blank(i, end === -1 ? n : end + 2);
      i = end === -1 ? n : end + 2;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
      blank(i + 1, Math.min(j, n));
      i = j + 1;
      last = c;
    } else if (c === '`') {
      i++;
      inTemplate();
    } else if (c === '}' && templates.length && depth - 1 === templates[templates.length - 1]) {
      templates.pop();
      depth--;
      i++;
      inTemplate();
    } else if (c === '/' && (last === '' || REGEX_BEFORE.test(last) || REGEX_KEYWORD.test(last))) {
      let j = i + 1;
      let cls = false;
      while (j < n && src[j] !== '\n') {
        if (src[j] === '\\') j += 2;
        else if (cls) cls = src[j] !== ']' ? cls : false, j++;
        else if (src[j] === '[') cls = true, j++;
        else if (src[j] === '/') break;
        else j++;
      }
      blank(i + 1, Math.min(j, n));
      i = j + 1;
      last = '/';
    } else {
      if (c === '{') depth++;
      else if (c === '}') depth--;
      if (!/\s/.test(c)) last = (last + c).slice(-12);
      i++;
    }
  }
  return out.join('');
}

const OPEN = { '{': '}', '(': ')', '[': ']' };

/** Index of the bracket closing the one at `at` in masked code, or -1. */
function closing(m, at) {
  const stack = [];
  for (let i = at; i < m.length; i++) {
    const c = m[i];
    if (OPEN[c]) stack.push(OPEN[c]);
    else if (c === '}' || c === ')' || c === ']') {
      if (stack.pop() !== c) return -1;
      if (!stack.length) return i;
    }
  }
  return -1;
}

/** Brace depth at `at` (0 = module level). */
function depthAt(m, at) {
  let depth = 0;
  for (let i = 0; i < at; i++) {
    if (m[i] === '{') depth++;
    else if (m[i] === '}') depth--;
  }
  return depth;
}

const IDENT = '[A-Za-z_$][\\w$]*';
const esc = (s) => s.replace(/[$]/g, '\\$');

/**
 * Top-level keys of the object literal whose `{` is at `at`. A spread
 * (`...Plugin.define({ … })`, `...base`) adds the keys `spread(at)` finds
 * for it; when it finds none, the set is marked `opaque`: keys may be
 * missing from it.
 */
function objectKeys(m, src, at, spread = () => null) {
  const end = closing(m, at);
  if (end === -1) return null;
  const keys = new Set();
  let i = at + 1;
  let member = true;
  while (i < end) {
    const c = m[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (member) {
      member = false;
      const rest = m.slice(i, Math.min(end, i + 200));
      const dots = rest.match(/^\.\.\.\s*/);
      if (dots) {
        const more = spread(i + dots[0].length);
        if (more) for (const k of more) keys.add(k);
        if (!more || more.opaque) keys.opaque = true;
      }
      const mod = rest.match(/^(?:(?:async|get|set|static)\s+)*\*?\s*/)[0];
      const k = i + mod.length;
      const id = dots ? null : m.slice(k, k + 100).match(new RegExp(`^${IDENT}`));
      if (id) keys.add(id[0]);
      else if (m[k] === '"' || m[k] === "'") {
        const close = m.indexOf(m[k], k + 1);
        if (close !== -1) keys.add(src.slice(k + 1, close));
      }
    }
    if (OPEN[c]) {
      const j = closing(m, i);
      if (j === -1) return null;
      i = j + 1;
      continue;
    }
    if (c === ',') member = true;
    i++;
  }
  return keys;
}

/** Whether a function starts at `at`: `function`, `async …`, `(…) =>`, `x =>`. */
function isFunctionAt(m, at) {
  const rest = m.slice(at, at + 200);
  if (/^(?:async\s+)?function\b/.test(rest)) return true;
  if (new RegExp(`^(?:async\\s+)?${IDENT}\\s*=>`).test(rest)) return true;
  const paren = rest.match(/^(?:async\s*)?(?:<[^>]*>\s*)?\(/);
  if (!paren) return false;
  const close = closing(m, at + paren[0].length - 1);
  if (close === -1) return false;
  // `(…) =>` or `(…): Type =>`
  return /^\s*(?::[^;{}]*?)?=>/.test(m.slice(close + 1, close + 300));
}

/** Analyses one module: its exports, by name, as `{ kind: 'fn' | 'obj' | 'other' | 'unknown', keys? }`. */
function moduleExports(ctx, path) {
  const opaque = { unknownNamed: true, exports: new Map([['default', { kind: 'unknown' }]]) };
  if (ctx.tables.has(path)) return ctx.tables.get(path) ?? opaque;
  if (ctx.tables.size >= MAX_MODULES) return opaque;
  ctx.tables.set(path, null); // cycle guard
  const src = ctx.files.get(path);
  const m = maskSource(src);
  const table = { unknownNamed: false, commonJs: false, exports: new Map() };
  const unknown = { kind: 'unknown' };

  const fromModule = (spec, name) => {
    const target = resolveFile(ctx.files, path, spec);
    if (!target) return unknown;
    const t = moduleExports(ctx, target);
    return t.exports.get(name) ?? (name === 'default' || !t.unknownNamed ? { kind: 'none' } : unknown);
  };

  const binding = (name, seen = new Set()) => {
    if (seen.has(name) || seen.size > 6) return unknown;
    seen.add(name);
    const e = esc(name);
    const fn = new RegExp(`(?:^|[^\\w$.])(?:async\\s+)?function\\s*\\*?\\s*${e}\\s*[(<]`, 'g');
    for (const hit of m.matchAll(fn)) if (depthAt(m, hit.index) === 0) return { kind: 'fn' };
    const decl = new RegExp(`(?:^|[^\\w$.])(?:const|let|var)\\s+${e}\\s*(?::[^=;]*?)?=(?![=>])\\s*`, 'g');
    for (const hit of m.matchAll(decl)) if (depthAt(m, hit.index) === 0) return value(hit.index + hit[0].length, seen);
    if (new RegExp(`(?:^|[^\\w$.])class\\s+${e}\\b`).test(m)) return { kind: 'other' };
    // import X from './m' / import { a as X } from './m'
    const imp = new RegExp(`\\bimport\\s+(?:type\\s+)?([^;]*?)\\s+from\\s*(['"])`, 'g');
    for (const hit of m.matchAll(imp)) {
      const close = m.indexOf(hit[2], hit.index + hit[0].length);
      const spec = src.slice(hit.index + hit[0].length, close);
      const clause = hit[1];
      if (new RegExp(`^${e}\\b`).test(clause)) return fromModule(spec, 'default');
      const named = clause.match(/\{([^}]*)\}/);
      for (const part of named?.[1].split(',') ?? []) {
        const [a, b = a] = part.trim().split(/\s+as\s+/);
        if (b === name) return fromModule(spec, a);
      }
    }
    return unknown;
  };

  /** What a module-level function returns, from its last top-level `return`. */
  const returned = (name, seen) => {
    if (seen.has(`${name}()`) || seen.size > 6) return unknown;
    seen.add(`${name}()`);
    const e = esc(name);
    const starts = [
      ...[...m.matchAll(new RegExp(`(?:^|[^\\w$.])(?:async\\s+)?function\\s*${e}\\s*\\(`, 'g'))].map((h) => h.index + h[0].length - 1),
      ...[...m.matchAll(new RegExp(`(?:^|[^\\w$.])(?:const|let|var)\\s+${e}\\s*=\\s*(?:async\\s*)?\\(`, 'g'))].map((h) => h.index + h[0].length - 1),
    ].filter((i) => depthAt(m, i) === 0);
    if (starts.length !== 1) return unknown;
    const close = closing(m, starts[0]);
    if (close === -1) return unknown;
    const after = m.slice(close + 1, close + 300).match(/^\s*(?::[^{]*?)?(=>\s*)?/);
    const at = close + 1 + after[0].length;
    // `(…) => ({ … })` or `(…) => value`
    if (after[1] && m[at] !== '{') return m[at] === '(' ? value(at + 1 + (m.slice(at + 1).match(/^\s*/)[0].length), seen) : value(at, seen);
    if (m[at] !== '{') return unknown;
    const end = closing(m, at);
    if (end === -1) return unknown;
    let last = null;
    let depth = 0;
    for (let i = at + 1; i < end; i++) {
      const c = m[i];
      if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (depth === 0 && c === 'r' && /^return\b/.test(m.slice(i, i + 7)) && !/[\w$.]/.test(m[i - 1])) last = i + 6;
    }
    if (last === null) return unknown;
    const ws = m.slice(last).match(/^\s*/)[0].length;
    return value(last + ws, seen);
  };

  const value = (at, seen) => {
    const rest = m.slice(at, at + 300);
    if (isFunctionAt(m, at)) return { kind: 'fn' };
    if (rest[0] === '{') {
      const keys = objectKeys(m, src, at, (p) => {
        const v = value(p, seen);
        return v.kind === 'obj' ? v.keys : null;
      });
      return keys ? { kind: 'obj', keys } : unknown;
    }
    if (/^class\b/.test(rest)) return { kind: 'other' };
    const call = rest.match(new RegExp(`^((?:${IDENT}\\.)*${IDENT})\\s*\\(\\s*`));
    if (call) {
      // Plugin.define / definePlugin are identity functions; Object.freeze keeps the shape.
      if (/(?:^|\.)define$|^definePlugin$|^Object\.freeze$/.test(call[1])) return value(at + call[0].length, seen);
      const req = rest.match(/^require\s*\(\s*(['"])/);
      if (req) {
        const close = m.indexOf(req[1], at + req[0].length);
        const target = resolveFile(ctx.files, path, src.slice(at + req[0].length, close));
        if (!target) return unknown;
        return { kind: 'module', table: moduleExports(ctx, target) };
      }
      // A factory in this module: `export default createPlugin()`
      if (!call[1].includes('.')) return returned(call[1], seen);
      return unknown;
    }
    const id = rest.match(new RegExp(`^(${IDENT})\\s*(?:as\\s+${IDENT}\\s*|satisfies\\s+${IDENT}\\s*)?(?:[;,)\\n}]|$)`));
    if (id) return binding(id[1], seen);
    if (/^(?:['"`\d-]|true\b|false\b|null\b|new\b|\[)/.test(rest)) return { kind: 'other' };
    return unknown;
  };

  // A later assignment can say more (tsc's CommonJS output starts with `exports.x = void 0`).
  const set = (name, v) => {
    const had = table.exports.get(name);
    if (!had || (had.kind === 'unknown' && v.kind !== 'unknown')) table.exports.set(name, v);
  };
  /** module.exports = <v>: Bun hands a CommonJS module's exports over as `default` and its own keys. */
  const setCommonJs = (v, at) => {
    table.commonJs = true;
    if (v.kind === 'module') {
      for (const [k, x] of v.table.exports) set(k, x);
      if (v.table.unknownNamed) table.unknownNamed = true;
      return;
    }
    set('default', v);
    if (v.kind === 'obj' && m[at] === '{') {
      for (const key of v.keys) if (key !== 'default') set(key, propertyValue(at, key));
    }
  };
  const propertyValue = (objAt, key) => {
    const end = closing(m, objAt);
    const body = m.slice(objAt, end + 1);
    const hit = body.match(new RegExp(`[{,]\\s*(?:async\\s+)?${esc(key)}\\s*([:(,}])`));
    if (!hit) return unknown;
    if (hit[1] === '(' || /async\s/.test(hit[0])) return { kind: 'fn' };
    if (hit[1] === ':') return value(objAt + hit.index + hit[0].length, new Set());
    return binding(key);
  };

  for (const hit of m.matchAll(/(?:^|[^\w$.])export\s+default\s+/g)) {
    const at = hit.index + hit[0].length;
    if (/^(?:async\s+)?function\b/.test(m.slice(at, at + 20))) set('default', { kind: 'fn' });
    else set('default', value(at, new Set()));
  }
  for (const hit of m.matchAll(new RegExp(`(?:^|[^\\w$.])export\\s+(?:declare\\s+)?(?:async\\s+)?function\\s*\\*?\\s*(${IDENT})`, 'g'))) set(hit[1], { kind: 'fn' });
  for (const hit of m.matchAll(new RegExp(`(?:^|[^\\w$.])export\\s+(?:const|let|var)\\s+(${IDENT})\\s*(?::[^=;]*?)?=(?![=>])\\s*`, 'g'))) {
    set(hit[1], value(hit.index + hit[0].length, new Set([hit[1]])));
  }
  for (const hit of m.matchAll(new RegExp(`(?:^|[^\\w$.])export\\s+(?:abstract\\s+)?class\\s+(${IDENT})`, 'g'))) set(hit[1], { kind: 'other' });
  // export { a, b as default } [from './m']
  for (const hit of m.matchAll(/(?:^|[^\w$.])export\s+(type\s+)?\{([^}]*)\}(\s*from\s*(['"]))?/g)) {
    if (hit[1]) continue;
    const spec = hit[3] ? src.slice(hit.index + hit[0].length, m.indexOf(hit[4], hit.index + hit[0].length)) : null;
    for (const part of hit[2].split(',')) {
      const p = part.trim().replace(/^type\s+/, '');
      if (!p) continue;
      const [a, b = a] = p.split(/\s+as\s+/);
      set(b, spec !== null ? fromModule(spec, a) : binding(a));
    }
  }
  // export * from './m'
  for (const hit of m.matchAll(/(?:^|[^\w$.])export\s+\*\s*(as\s+[\w$]+\s*)?from\s*(['"])/g)) {
    const spec = src.slice(hit.index + hit[0].length, m.indexOf(hit[2], hit.index + hit[0].length));
    const target = resolveFile(ctx.files, path, spec);
    if (!target) {
      table.unknownNamed = true;
      continue;
    }
    if (hit[1]) continue; // a namespace object, not a function
    const t = moduleExports(ctx, target);
    if (t.unknownNamed) table.unknownNamed = true;
    for (const [k, v] of t.exports) if (k !== 'default') set(k, v);
  }
  // CommonJS: module.exports = …, exports.x = …, and esbuild's __export(target, { x: () => x })
  for (const hit of m.matchAll(/(?:^|[^\w$.])module\.exports\s*=(?!=)\s*/g)) {
    const at = hit.index + hit[0].length;
    if (/^__toCommonJS\b/.test(m.slice(at, at + 20))) continue;
    setCommonJs(value(at, new Set()), at);
  }
  for (const hit of m.matchAll(new RegExp(`(?:^|[^\\w$.])(?:module\\.)?exports\\.(${IDENT})\\s*=(?!=)\\s*`, 'g'))) {
    const at = hit.index + hit[0].length;
    table.commonJs = true;
    if (!/^void\s+0\b/.test(m.slice(at, at + 10))) set(hit[1], value(at, new Set()));
  }
  for (const hit of m.matchAll(new RegExp(`\\b__export\\(\\s*${IDENT}\\s*,\\s*\\{`, 'g'))) {
    const at = hit.index + hit[0].length - 1;
    const end = closing(m, at);
    if (end === -1) continue;
    table.commonJs = true;
    for (const p of m.slice(at + 1, end).matchAll(new RegExp(`(${IDENT})\\s*:\\s*\\(\\)\\s*=>\\s*(${IDENT})`, 'g'))) set(p[1], binding(p[2]));
  }

  for (const [k, v] of table.exports) if (k !== 'default' && v.kind === 'unknown') table.unknownNamed = true;
  ctx.tables.set(path, table);
  return table;
}

/** 'yes' | 'no' | 'unknown': does OpenCode 2 load this file as a plugin (`{ id, setup }` or `{ id, effect }`)? */
function loadsOnV2(table) {
  const def = table.exports.get('default');
  if (!def || def.kind === 'unknown' || def.kind === 'module') return def ? 'unknown' : 'no';
  if (def.kind !== 'obj') return 'no';
  if (def.keys.has('id') && (def.keys.has('setup') || def.keys.has('effect'))) return 'yes';
  return def.keys.opaque ? 'unknown' : 'no';
}

/**
 * 'yes' | 'no' | 'unknown': does OpenCode 1.x load this file as a plugin?
 * A default object with `id`, `server` or `tui` must carry the function for
 * the host (`server` or `tui`); 'skip' marks a TUI module found where the
 * server entry would be. Otherwise every export, the default
 * included, must be a function (or an object with `server`), and each is
 * called as a plugin; anything else makes 1.x throw.
 */
function loadsOnV1(table, host) {
  const def = table.exports.get('default');
  if (def?.kind === 'unknown' || def?.kind === 'module') return 'unknown';
  if (def?.kind === 'obj' && ['id', 'server', 'tui'].some((k) => def.keys.has(k))) {
    if (def.keys.has(host)) return 'yes';
    // A spread we couldn't follow may hold the missing function.
    if (def.keys.opaque) return 'unknown';
    // A `{ id, tui }` module as the main file of a TUI plugin: 1.x reads it
    // from tui.json, not as a server plugin.
    if (host === 'server' && def.keys.has('tui')) return 'skip';
    return 'no';
  }
  if (def?.kind === 'obj' && def.keys.opaque) return 'unknown';
  if (host === 'tui') return 'no';
  // Bun hands a CommonJS module over with `module.exports` as its default:
  // unless that is a function, what 1.x makes of it is guesswork.
  if (table.commonJs && def?.kind !== 'fn') return 'unknown';
  const all = [...table.exports.values()];
  if (!all.length) return table.unknownNamed ? 'unknown' : 'no';
  const plugin = (v) => v.kind === 'fn' || (v.kind === 'obj' && v.keys.has('server'));
  const unsure = (v) => v.kind === 'unknown' || (v.kind === 'obj' && v.keys.opaque && !plugin(v));
  if (all.some((v) => !unsure(v) && !plugin(v))) return 'no';
  return all.some(unsure) || table.unknownNamed ? 'unknown' : 'yes';
}

/**
 * Which plugin API the published code targets: whether OpenCode 1.x and
 * OpenCode 2 would each load every entry they look for.
 * @param {Map<string, string>} files the package's code files by path (`dist/index.js`), as text
 * @param {object | null} manifest its package.json
 * @returns {'v1' | 'v2' | 'both' | null} null when neither is certain
 */
export function detectCompatFromCode(files, manifest) {
  const entries = codeEntries(manifest);
  const tables = new Map();
  const table = (path) => {
    if (!tables.has(path)) tables.set(path, moduleExports({ files, tables: new Map() }, path));
    return tables.get(path);
  };
  /** Combines the verdicts for the files one version loads. */
  const host = (checks) => {
    const found = checks.filter(Boolean);
    if (!found.length) return 'no';
    for (const [path] of found) if (!files.has(path)) return 'unknown';
    const verdicts = found.map(([path, check]) => check(table(path))).filter((v) => v !== 'skip');
    if (!verdicts.length || verdicts.includes('no')) return 'no';
    return verdicts.includes('unknown') ? 'unknown' : 'yes';
  };
  let v1;
  let v2;
  try {
    const pick = (entry) => entry.try.find((f) => files.has(f)) ?? entry.fallback;
    const [v1Server, v1Tui, v2Server, v2Tui] = [entries.v1, entries.tuiV1, entries.v2, entries.tuiV2].map(pick);
    v1 = host([v1Server && [v1Server, (t) => loadsOnV1(t, 'server')], v1Tui && [v1Tui, (t) => loadsOnV1(t, 'tui')]]);
    v2 = host([v2Server && [v2Server, loadsOnV2], v2Tui && [v2Tui, loadsOnV2]]);
  } catch {
    return null;
  }
  if (v1 === 'yes' && v2 === 'yes') return 'both';
  if (v2 === 'yes') return 'v2';
  if (v1 === 'yes') return 'v1';
  return null;
}

/**
 * `detectCompatFromCode` on files read from an npm tarball (`tarballFiles`):
 * the manifest is the tarball's own package.json.
 * @param {Map<string, Uint8Array>} files
 */
export function detectCompatFromTarball(files) {
  let manifest;
  try {
    manifest = JSON.parse(Buffer.from(files.get('package.json') ?? '').toString('utf8'));
  } catch {
    return null;
  }
  const code = new Map();
  for (const [name, data] of files) if (CODE_FILE.test(name)) code.set(name, Buffer.from(data).toString('utf8'));
  return detectCompatFromCode(code, manifest);
}
