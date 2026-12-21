/**
 * What the market does, independent of how it is called (RPC from the TUI,
 * or a tool the agent calls): list what is installed, install, remove.
 * Everything that touches OpenCode's config happens here, on the
 * machine the OpenCode server runs on.
 */
import { addToProject, isPackageSpec, packageName, projectPlugins, removeFromProject, runOpencode, type RunResult } from './install.ts';
import { OpenDockError, type Locale, type OpenDock, type PluginDetail } from './opendock.ts';

export type Scope = 'global' | 'project';

/** One entry of OpenCode's plugin list (Plugin.Info), as much as the market reads. */
export interface LoadedPlugin {
  id?: string;
  source: { type: string; target?: string; version?: string; outdated?: true; updating?: true; path?: string };
  state: { status: 'active' } | { status: 'failed'; error: string };
}

export interface InstalledPlugin {
  /** npm package name. */
  name: string;
  /** The spec as configured ("pkg", "pkg@1.2.0"): what `opencode plugin remove` and `update` take. */
  target: string;
  version: string | null;
  outdated: boolean;
  status: 'active' | 'failed' | 'configured';
  error: string | null;
  /** Listed in this project's config (otherwise in the global one, or both). */
  project: boolean;
  /** From cli.json: a TUI-only plugin the terminal loads itself. */
  cli?: boolean;
}

export class MarketError extends Error {}

/**
 * A package with only a TUI part goes in cli.json, which has no per-project
 * file; `opencode plugin add` puts it there itself.
 */
export const isTuiOnly = (p: { surfaces?: readonly string[] }) => p.surfaces?.length === 1 && p.surfaces[0] === 'tui';

export interface MarketDeps {
  opendock: OpenDock;
  /** The project directory this OpenCode instance runs in. */
  directory: string;
  locale: Locale;
  listLoaded: () => Promise<readonly LoadedPlugin[]>;
  run?: (args: string[], signal?: AbortSignal) => Promise<RunResult>;
}

const ensureSpec = (name: string) => {
  const spec = name.trim();
  if (!isPackageSpec(spec)) throw new MarketError(`"${name}" is not an npm package name.`);
  return spec;
};

export class Market {
  private readonly deps: MarketDeps;

  constructor(deps: MarketDeps) {
    this.deps = deps;
  }

  private run(args: string[], signal?: AbortSignal) {
    return (this.deps.run ?? ((a, s) => runOpencode(a, { signal: s })))(args, signal);
  }

  async installed(): Promise<InstalledPlugin[]> {
    const loaded = await this.deps.listLoaded();
    const project = await projectPlugins(this.deps.directory).catch(() => []);
    const inProject = new Set(project.map((p) => p.name));
    const out = new Map<string, InstalledPlugin>();
    for (const p of loaded) {
      if (p.source.type !== 'package' || !p.source.target) continue;
      const name = packageName(p.source.target);
      out.set(name, {
        name,
        target: p.source.target,
        version: p.source.version ?? null,
        outdated: p.source.outdated === true,
        status: p.state.status,
        error: p.state.status === 'failed' ? p.state.error : null,
        project: inProject.has(name),
      });
    }
    // Listed in the project but not (yet) loaded: OpenCode is still installing it, or it failed to install.
    for (const p of project) {
      if (!out.has(p.name) && isPackageSpec(p.name)) {
        out.set(p.name, { name: p.name, target: p.name, version: null, outdated: false, status: 'configured', error: null, project: true });
      }
    }
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  /** The OpenDock entry for a package, or an error saying why the market will not install it. */
  async listing(name: string, signal?: AbortSignal): Promise<PluginDetail> {
    let detail: PluginDetail;
    try {
      detail = await this.deps.opendock.plugin(packageName(name), this.deps.locale, signal);
    } catch (err) {
      throw new MarketError(err instanceof OpenDockError ? err.message : String(err));
    }
    if (!detail.install) {
      throw new MarketError(`${detail.name} is written for OpenCode 1 only; OpenCode 2 does not load it. See ${detail.url}`);
    }
    return detail;
  }

  async install(name: string, scope: Scope, signal?: AbortSignal) {
    const spec = ensureSpec(name);
    const detail = await this.listing(spec, signal);
    if (scope === 'project' && isTuiOnly(detail)) {
      throw new MarketError(`${detail.name} only has a TUI part; OpenCode loads those from the global cli.json, so install it for all projects.`);
    }
    if (scope === 'project') {
      const file = await addToProject(this.deps.directory, spec);
      return { name: detail.name, scope, file, message: `Added ${spec} to ${file}. OpenCode installs and loads it on its next config reload.` };
    }
    const result = await this.run(['plugin', 'add', spec], signal);
    if (result.code !== 0) throw new MarketError(result.output || `opencode plugin add exited with ${result.code}`);
    return { name: detail.name, scope, file: null, message: result.output || `Installed ${spec}.` };
  }

  async remove(name: string, scope: Scope, target?: string, signal?: AbortSignal) {
    const spec = ensureSpec(name);
    if (scope === 'project') {
      const files = await removeFromProject(this.deps.directory, spec);
      if (!files.length) throw new MarketError(`${packageName(spec)} is not listed in this project's config.`);
      return { name: packageName(spec), scope, files, message: `Removed ${packageName(spec)} from ${files.join(', ')}.` };
    }
    const configured = target ? ensureSpec(target) : ((await this.installed()).find((p) => p.name === packageName(spec))?.target ?? spec);
    const result = await this.run(['plugin', 'remove', configured], signal);
    if (result.code !== 0) throw new MarketError(result.output || `opencode plugin remove exited with ${result.code}`);
    // OpenCode 2 only edits the "plugins" list of the global config and exits 0 when the entry is not
    // there (listed under OpenCode 1's "plugin" key, or in another config file): nothing was removed.
    if (/is not configured/i.test(result.output)) {
      throw new MarketError(
        `${configured} is not in the "plugins" list of OpenCode's global config, so it was not removed. ` +
          'It may be listed under the older "plugin" key or in another config file: remove it there.',
      );
    }
    return { name: packageName(spec), scope, files: [], message: result.output || `Removed ${configured}.` };
  }
}
