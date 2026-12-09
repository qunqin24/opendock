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
import path from 'node:path';
import { applyEdits, findNodeAtLocation, modify, parseTree, type Node } from 'jsonc-parser';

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

// ------------------------------------------------------------------ project config

const PROJECT_FILES = ['.opencode/opencode.jsonc', '.opencode/opencode.json', 'opencode.jsonc', 'opencode.json'];
const FORMAT = { formattingOptions: { insertSpaces: true, tabSize: 2, eol: '\n' } };

/** Package name of one `plugins` entry: a string spec or `{ "package": spec, "options": … }`. */
function entryName(node: Node): string | null {
  if (node.type === 'string') return packageName(String(node.value));
  if (node.type === 'object') {
    const pkg = findNodeAtLocation(node, ['package']);
    if (pkg?.type === 'string') return packageName(String(pkg.value));
  }
  return null;
}

/** The project config files that exist, in OpenCode's precedence (highest first). */
export function projectConfigFiles(directory: string): string[] {
  return PROJECT_FILES.map((f) => path.join(directory, f)).filter((f) => existsSync(f));
}

/** Specs this project's config lists, with the file each comes from. */
export async function projectPlugins(directory: string): Promise<{ name: string; file: string }[]> {
  const found: { name: string; file: string }[] = [];
  for (const file of projectConfigFiles(directory)) {
    const tree = parseTree(await readFile(file, 'utf8'));
    const list = tree && findNodeAtLocation(tree, ['plugins']);
    for (const item of list?.type === 'array' ? (list.children ?? []) : []) {
      const name = entryName(item);
      if (name && !name.startsWith('-')) found.push({ name, file });
    }
  }
  return found;
}

/**
 * Adds `spec` to this project's plugins (replacing an entry for the same
 * package), creating .opencode/opencode.jsonc when the project has no
 * config there. Returns the file written.
 */
export async function addToProject(directory: string, spec: string): Promise<string> {
  const existing = projectConfigFiles(directory).find((f) => f.includes(`${path.sep}.opencode${path.sep}`));
  const file = existing ?? path.join(directory, '.opencode', 'opencode.jsonc');
  if (!existing) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, `${JSON.stringify({ $schema: 'https://opencode.ai/config.json', plugins: [spec] }, null, 2)}\n`);
    return file;
  }
  let text = await readFile(file, 'utf8');
  const tree = parseTree(text);
  const list = tree && findNodeAtLocation(tree, ['plugins']);
  const items = list?.type === 'array' ? (list.children ?? []) : [];
  const index = items.findIndex((n) => entryName(n) === packageName(spec));
  const edits =
    index >= 0 && items[index].type === 'string'
      ? modify(text, ['plugins', index], spec, FORMAT)
      : index >= 0
        ? modify(text, ['plugins', index, 'package'], spec, FORMAT)
        : list?.type === 'array'
          ? modify(text, ['plugins', -1], spec, { ...FORMAT, isArrayInsertion: true })
          : modify(text, ['plugins'], [spec], FORMAT);
  text = applyEdits(text, edits);
  await writeFile(file, text);
  return file;
}

/** Removes every entry for `name` from this project's config files. Returns the files changed. */
export async function removeFromProject(directory: string, name: string): Promise<string[]> {
  const changed: string[] = [];
  const wanted = packageName(name);
  for (const file of projectConfigFiles(directory)) {
    let text = await readFile(file, 'utf8');
    let removed = false;
    // Remove from the end so earlier indexes stay valid.
    for (;;) {
      const tree = parseTree(text);
      const list = tree && findNodeAtLocation(tree, ['plugins']);
      const items = list?.type === 'array' ? (list.children ?? []) : [];
      const index = items.map(entryName).lastIndexOf(wanted);
      if (index < 0) break;
      text = applyEdits(text, modify(text, ['plugins', index], undefined, FORMAT));
      removed = true;
    }
    if (removed) {
      await writeFile(file, text);
      changed.push(file);
    }
  }
  return changed;
}
