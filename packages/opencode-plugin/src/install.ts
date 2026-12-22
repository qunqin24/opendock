/**
 * Installing and removing plugins.
 *
 * - All projects (global): OpenCode's own `opencode plugin add|remove|update`,
 *   which installs the package and edits the global opencode.json(c).
 * - This project: the `plugins` array in <project>/.opencode/opencode.jsonc
 *   (or .json), edited with jsonc-parser so comments and formatting stay.
 *
 * OpenCode watches its config directories and reloads plugins on a change.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { applyEdits, createScanner, findNodeAtLocation, modify, parseTree, printParseErrorCode, type Node, type ParseError } from 'jsonc-parser';

/** "@scope/pkg@1.2.0" → "@scope/pkg", "pkg@latest" → "pkg"; Git and path specs are returned as given. */
export function packageName(spec: string): string {
  const s = spec.trim();
  if (/^(github:|gitlab:|bitbucket:|git\+|git:|https?:|file:|\.|\/)/.test(s)) return s;
  if (s.startsWith('@')) {
    const at = s.indexOf('@', 1);
    return at === -1 ? s : s.slice(0, at);
  }
  const at = s.indexOf('@');
  return at === -1 ? s : s.slice(0, at);
}

/**
 * npm package names with an optional version or tag (what OpenDock lists):
 * no Git URLs, paths or ranges. Arguments go to `spawn` without a shell, so
 * this is about installing only what the market shows, not about quoting.
 */
export function isPackageSpec(spec: string): boolean {
  return /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(@[\w.^~-]+)?$/i.test(spec.trim());
}

export interface RunResult {
  code: number;
  output: string;
}

/**
 * The OpenCode executable: the one running this plugin when it is OpenCode
 * itself (the CLI or the desktop app's bundled `opencode-cli`), else
 * `opencode` on PATH.
 */
export function opencodeBinary(execPath: string = process.execPath): string {
  return /opencode/i.test(path.basename(execPath)) ? execPath : 'opencode';
}

export function runOpencode(
  args: string[],
  { signal, binary = opencodeBinary(), timeoutMs = 5 * 60_000 }: { signal?: AbortSignal; binary?: string; timeoutMs?: number } = {},
): Promise<RunResult> {
  return new Promise((resolve) => {
    let output = '';
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1' } });
    } catch (err) {
      resolve({ code: -1, output: err instanceof Error ? err.message : String(err) });
      return;
    }
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    const abort = () => child.kill('SIGTERM');
    signal?.addEventListener('abort', abort, { once: true });
    child.stdout?.on('data', (d) => (output += d));
    child.stderr?.on('data', (d) => (output += d));
    child.on('error', (err) => (output += `\n${err.message}`));
    child.on('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      // Drop OpenCode's own log lines ("timestamp=… level=INFO …"); keep what it says to the user.
      const said = output
        .split('\n')
        .filter((l) => !/^timestamp=\S+ level=/.test(l))
        .join('\n')
        .trim();
      resolve({ code: code ?? -1, output: said.slice(-4000) });
    });
  });
}

// ------------------------------------------------------------------ config files

const FILES = ['opencode.jsonc', 'opencode.json'];
const FORMAT = { formattingOptions: { insertSpaces: true, tabSize: 2, eol: '\n' } };

/** Something the user can act on, said as is. */
export class MarketError extends Error {}

/** One entry of a `plugins` list, and the file it is in. */
export interface ConfiguredPlugin {
  name: string;
  /** As written: "pkg" or "pkg@1.2.0". */
  spec: string;
  file: string;
}

/** Where OpenCode keeps the config for every project (opencode.json, cli.json). */
export const globalConfigDir = () => path.join(process.env.XDG_CONFIG_HOME || path.join(homedir(), '.config'), 'opencode');

/** The spec of one `plugins` entry: a string, or `{ "package": spec, "options": … }`. */
function entrySpec(node: Node): string | null {
  if (node.type === 'string') return String(node.value);
  if (node.type === 'object') {
    const pkg = findNodeAtLocation(node, ['package']);
    if (pkg?.type === 'string') return String(pkg.value);
  }
  return null;
}
const entryName = (node: Node) => {
  const spec = entrySpec(node);
  return spec === null ? null : packageName(spec);
};

/** The items of a config's `plugins` list, and why the text cannot be edited safely (null when it can). */
function readPlugins(text: string): { items: Node[]; isList: boolean; problem: string | null } {
  const errors: ParseError[] = [];
  const tree = parseTree(text, errors, { allowTrailingComma: true, allowEmptyContent: true });
  const list = tree && findNodeAtLocation(tree, ['plugins']);
  const isList = list?.type === 'array';
  let problem: string | null = null;
  if (errors.length) {
    const line = text.slice(0, errors[0].offset).split('\n').length;
    problem = `it is not valid JSON (line ${line}: ${printParseErrorCode(errors[0].error)})`;
  } else if (tree && tree.type !== 'object') problem = 'it is not a JSON object';
  else if (list && !isList) problem = 'its "plugins" is not a list';
  return { items: isList ? (list.children ?? []) : [], isList, problem };
}

const cannotEdit = (file: string, problem: string) => new MarketError(`${file} was not changed: ${problem}. Fix the file, then try again.`);

/**
 * Throws unless an edited config still parses and lists exactly these packages: a config OpenCode
 * cannot read takes every plugin in it down. Called before anything is written.
 */
function checkEdit(file: string, text: string, names: (string | null)[]) {
  const after = readPlugins(text);
  if (after.problem || after.items.map(entryName).join('\n') !== names.join('\n')) throw cannotEdit(file, 'the edit would have broken it');
}

/** The plugins these config files list; a file that cannot be read lists none. */
async function pluginsIn(files: string[]): Promise<ConfiguredPlugin[]> {
  const found: ConfiguredPlugin[] = [];
  for (const file of files) {
    const text = await readFile(file, 'utf8').catch(() => '');
    for (const item of readPlugins(text).items) {
      const spec = entrySpec(item);
      if (spec && !spec.startsWith('-')) found.push({ name: packageName(spec), spec, file });
    }
  }
  return found;
}

/**
 * The project config files that exist, nearest first. OpenCode reads them
 * from the opened folder and from every folder above it (past the Git root
 * too), so a subfolder also has what its project lists.
 */
export function projectConfigFiles(directory: string): string[] {
  const found: string[] = [];
  const global = globalConfigDir();
  for (let dir = path.resolve(directory); ; dir = path.dirname(dir)) {
    if (dir !== global) {
      for (const f of [...FILES.map((f) => path.join(dir, '.opencode', f)), ...FILES.map((f) => path.join(dir, f))]) if (existsSync(f)) found.push(f);
    }
    if (dir === path.dirname(dir)) return found;
  }
}

/** What the project's config lists, for the folder OpenCode has open. */
export const projectPlugins = (directory: string) => pluginsIn(projectConfigFiles(directory));

/** What the config for every project lists, loaded or not. */
export const globalPlugins = () => pluginsIn(FILES.map((f) => path.join(globalConfigDir(), f)));

/** Plugins with only a terminal part: OpenCode keeps them in cli.json and the terminal loads them itself. */
export const terminalPlugins = () => pluginsIn([path.join(globalConfigDir(), 'cli.json')]);

/**
 * Adds `spec` to this project's plugins (replacing an entry for the same
 * package), creating .opencode/opencode.jsonc when the opened folder has no
 * config there. Returns the file written.
 */
export async function addToProject(directory: string, spec: string): Promise<string> {
  const existing = FILES.map((f) => path.join(directory, '.opencode', f)).find((f) => existsSync(f));
  const file = existing ?? path.join(directory, '.opencode', 'opencode.jsonc');
  if (!existing) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, `${JSON.stringify({ $schema: 'https://opencode.ai/config.json', plugins: [spec] }, null, 2)}\n`);
    return file;
  }
  const text = await readFile(file, 'utf8');
  const { items, isList, problem } = readPlugins(text);
  if (problem) throw cannotEdit(file, problem);
  const index = items.findIndex((n) => entryName(n) === packageName(spec));
  const edits =
    index >= 0 && items[index].type === 'string'
      ? modify(text, ['plugins', index], spec, FORMAT)
      : index >= 0
        ? modify(text, ['plugins', index, 'package'], spec, FORMAT)
        : isList
          ? modify(text, ['plugins', -1], spec, { ...FORMAT, isArrayInsertion: true })
          : modify(text, ['plugins'], [spec], FORMAT);
  const names = items.map(entryName);
  const edited = applyEdits(text, edits);
  checkEdit(file, edited, index >= 0 ? names : [...names, packageName(spec)]);
  await writeFile(file, edited);
  return file;
}

/**
 * The text without the list's item at `index`. The last of several is cut out here: jsonc-parser's
 * `modify` expects a line break before the `]`, and leaves half of the item in a list on one line.
 */
function withoutItem(text: string, items: Node[], index: number): string {
  if (index === 0 || index < items.length - 1) return applyEdits(text, modify(text, ['plugins', index], undefined, FORMAT));
  const item = items[index];
  const before = items[index - 1].offset + items[index - 1].length;
  const scanner = createScanner(text, true);
  scanner.setPosition(before);
  scanner.scan(); // the comma between the two, whatever comments are around it
  const comma = scanner.getTokenOffset();
  // From the end of what stays before the item: its line goes with it.
  const start = before + text.slice(before, item.offset).trimEnd().length;
  return text.slice(0, comma) + text.slice(comma + 1, Math.max(comma + 1, start)) + text.slice(item.offset + item.length);
}

/**
 * Removes every entry for `name` from the project's config files, those in
 * the folders above included: any one left would still load it. Returns the
 * files changed; when one of them cannot be edited, none is.
 */
export async function removeFromProject(directory: string, name: string): Promise<string[]> {
  const changed: { file: string; text: string }[] = [];
  const wanted = packageName(name);
  for (const file of projectConfigFiles(directory)) {
    const before = await readFile(file, 'utf8').catch(() => '');
    let text = before;
    const names = readPlugins(before).items.map(entryName).filter((n) => n !== wanted);
    // Remove from the end so earlier indexes stay valid.
    for (;;) {
      const { items, problem } = readPlugins(text);
      const index = items.map(entryName).lastIndexOf(wanted);
      if (index < 0) break;
      if (problem) throw cannotEdit(file, problem);
      text = withoutItem(text, items, index);
    }
    if (text === before) continue;
    checkEdit(file, text, names);
    changed.push({ file, text });
  }
  for (const { file, text } of changed) await writeFile(file, text);
  return changed.map((c) => c.file);
}
