/**
 * OpenDock market, TUI part: `/market [words]` opens a searchable list of
 * every plugin on OpenDock, Enter opens one, and from there it installs,
 * updates or removes it. `/market-installed` lists what is installed.
 *
 * The work happens in the server part (rpc.ts), on the machine OpenCode's
 * server runs on, so this also works against a remote server.
 */
import { Plugin } from '@opencode/plugin/tui';
import { messages } from './i18n.ts';
import { compact, detectLocale, searchCatalog, type Catalog, type CatalogEntry, type PluginDetail } from './opendock.ts';
import { Market } from './rpc.ts';
import { clip, wrap } from './text.ts';
import { isPackageSpec, terminalPlugins } from './install.ts';
import { isTuiOnly, type InstalledPlugin, type Scope } from './service.ts';

type Context = Parameters<Parameters<typeof Plugin.define>[0]['setup']>[0];

/** How many rows a search shows; the catalog has thousands. */
const MAX_ROWS = 200;

/**
 * OpenCode answers an update before it has reloaded the plugin, and lists the old version for a few
 * seconds more: how often to look again, and how many times before giving up (ten seconds).
 */
const RELOAD_WAIT = { everyMs: 500, tries: 20 };

/** The message from an RPC error (declared errors carry it in `data.message`) or any other error. */
function errorText(err: unknown): string {
  const e = err as { data?: { message?: string }; message?: string } | null;
  return e?.data?.message ?? e?.message ?? String(err);
}

export default Plugin.define({
  id: 'opendock.tui',
  setup(context: Context) {
    const locale = detectLocale(context.options.locale);
    const t = messages(locale);
    // Read the client where it is used: it changes when the server restarts.
    const rpc = () => context.client.rpc(Market);
    // The server part is loaded per project: every call names the TUI's current one.
    const at = () => ({ location: context.location });
    let catalog: Catalog | null = null;
    // The tests shorten the wait.
    const reloadWait = { ...RELOAD_WAIT, ...(context.options.reloadWait as Partial<typeof RELOAD_WAIT> | undefined) };

    const toast = (message: string, variant: 'info' | 'success' | 'error' = 'info') =>
      context.ui.toast.show({ title: 'OpenDock', message, variant, duration: variant === 'error' ? 6000 : 3000 });

    async function loadCatalog(refresh = false): Promise<Catalog | null> {
      if (catalog && !refresh) return catalog;
      if (!catalog) toast(t('loading'));
      try {
        catalog = (await rpc().catalog({ locale, refresh }, at())) as Catalog;
        return catalog;
      } catch (err) {
        await context.ui.dialog.alert({ title: t('unreachable'), message: errorText(err) });
        return null;
      }
    }

    /** Installed package plugins. `check` first asks npm which are outdated (slower; for the installed list). */
    async function loadInstalled(check = false): Promise<Map<string, InstalledPlugin>> {
      if (check) await context.client.plugin.check({ location: context.location }).catch(() => {});
      const found = new Map<string, InstalledPlugin>();
      try {
        const res = (await rpc().installed({}, at())) as { plugins: InstalledPlugin[] };
        for (const p of res.plugins) found.set(p.name, p);
      } catch {
        // the server part is not loaded; still show the TUI-only ones below
      }
      // This terminal's own cli.json, which is another file than the server's when that is on another machine.
      for (const { name, spec } of await terminalPlugins()) {
        if (found.has(name) || !isPackageSpec(spec)) continue;
        found.set(name, { name, target: spec, version: null, outdated: false, status: 'configured', error: null, project: false, cli: true });
      }
      return found;
    }

    function row(p: CatalogEntry, installed: Map<string, InstalledPlugin>, categoryNames: Record<string, string>) {
      const mine = installed.get(p.name);
      const tags = [
        mine ? (mine.outdated ? t('updateTag') : t('installedTag')) : null,
        p.installable === 'no' ? t('v1Only') : null,
      ].filter(Boolean);
      // The npm name is what gets installed and tells apart the many plugins titled "Git".
      return {
        title: `${mine ? '✓ ' : ''}${p.name}${tags.length ? `  [${tags.join(', ')}]` : ''}`,
        value: p.name,
        description: clip(p.description ?? p.title, 120),
        footer: `★ ${compact(p.stars)} · ↓ ${compact(p.downloadsMonth)}${t('perMonth')}`,
        category: categoryNames[p.category] ?? p.category,
      };
    }

    async function browse(query = ''): Promise<void> {
      const data = await loadCatalog();
      if (!data) return;
      const installed = await loadInstalled();
      const categoryNames = Object.fromEntries(data.categories.map((c) => [c.id, c.name]));
      const byName = new Map(data.plugins.map((p) => [p.name, p]));
      const find = (q: string) => searchCatalog(data.plugins, q, categoryNames).slice(0, MAX_ROWS);
      const options = (query.trim() ? find(query) : data.plugins.slice(0, MAX_ROWS)).map((p) => row(p, installed, categoryNames));
      const chosen = await context.ui.dialog.select<string>({
        title: query.trim() ? `${t('marketTitle')} · ${query.trim()}` : t('marketTitle'),
        placeholder: t('searchPlaceholder'),
        options,
        // Search the whole catalog, not only the rows shown before typing.
        search: (q) => {
          const words = `${query} ${q}`.trim();
          return (words ? find(words) : data.plugins.slice(0, MAX_ROWS)).map((p) => row(p, installed, categoryNames));
        },
        actions: [
          { bind: 'ctrl+o', title: t('showInstalled'), selection: 'none', onTrigger: () => void showInstalled() },
          { bind: 'ctrl+r', title: t('refresh'), selection: 'none', side: 'right', onTrigger: () => void loadCatalog(true).then(() => browse(query)) },
        ],
      });
      if (chosen && byName.has(chosen)) await detail(chosen, () => browse(query));
    }

    async function detail(name: string, back: () => Promise<void>): Promise<void> {
      let p: PluginDetail;
      try {
        p = (await rpc().plugin({ name, locale }, at())) as PluginDetail;
      } catch (err) {
        await context.ui.dialog.alert({ title: name, message: errorText(err) });
        return back();
      }
      const mine = (await loadInstalled()).get(p.name);
      const compat = p.installable === 'yes' ? t('compatYes') : p.installable === 'unknown' ? t('compatUnknown') : t('compatNo');
      type Choice = 'install-global' | 'install-project' | 'update' | 'remove' | 'page' | 'back' | 'info';
      // Actions first (the cursor starts there), then what OpenDock says about it. A select dialog hides
      // disabled rows, so the facts are ordinary rows that only reopen this dialog.
      const actions: { title: string; value: Choice; description?: string; category: string }[] = [];
      const doing = p.name;
      if (mine) {
        if (mine.outdated) actions.push({ title: t('update'), description: `${mine.version ?? '?'} → ${p.version ?? '?'}`, value: 'update', category: doing });
        actions.push({ title: mine.project ? t('removeProject') : t('remove'), value: 'remove', category: doing });
      } else if (p.install) {
        actions.push({ title: t('installGlobal'), value: 'install-global', category: doing });
        // TUI-only packages load from the global cli.json; there is no per-project place for them.
        if (!isTuiOnly(p)) actions.push({ title: t('installProject'), value: 'install-project', category: doing });
      }
      actions.push({ title: t('openPage'), description: p.url, value: 'page', category: doing }, { title: t('back'), value: 'back', category: doing });
      const about = t('about');
      const fact = (title: string) => ({ title, value: 'info' as Choice, category: about });

      const choice = await context.ui.dialog.select<Choice>({
        title: `${p.title}${p.version ? ` ${p.version}` : ''}`,
        options: [
          ...actions,
          ...(p.description ? wrap(p.description, 56).map(fact) : []),
          fact(`★ ${compact(p.stars)} · ↓ ${compact(p.downloadsMonth)}${t('perMonth')} · ${p.category.name}`),
          fact(`${p.healthLabel}${p.healthReasons.length ? `: ${p.healthReasons.join('; ')}` : ''}`),
          fact(compat),
          ...(mine ? [fact(`${t('installedTag')} ${mine.version ?? ''} · ${mine.project ? t('scopeProject') : t('scopeGlobal')}`)] : []),
        ],
      });
      switch (choice) {
        case 'install-global':
        case 'install-project':
          await install(p, choice === 'install-global' ? 'global' : 'project');
          return detail(name, back);
        case 'update':
          if (mine) await update([mine]);
          return detail(name, back);
        case 'remove':
          if (mine && (await remove(mine))) return back();
          return detail(name, back);
        case 'page':
          await context.ui.dialog.alert({ title: t('pageTitle'), message: p.url });
          return detail(name, back);
        case 'back':
          return back();
        case 'info':
          return detail(name, back);
        default:
          return;
      }
    }

    /** What to think about before installing this one. */
    function warnings(p: PluginDetail): string[] {
      const reasons: string[] = [];
      if (p.installable === 'unknown') reasons.push(t('warnUnknown'));
      // OpenDock's reasons for a poor rating already say "deprecated" and "archived": do not say them twice.
      if (p.health === 'danger' && p.healthReasons.length) reasons.push(`${p.healthLabel}: ${p.healthReasons.join('; ')}`);
      else {
        if (p.deprecated) reasons.push(t('warnDeprecated'));
        if (p.archived) reasons.push(t('warnArchived'));
        if (p.health === 'danger') reasons.push(p.healthLabel);
      }
      return reasons;
    }

    async function install(p: PluginDetail, scope: Scope) {
      const reasons = warnings(p);
      if (reasons.length) {
        const message = [t('warnIntro', { name: p.name }), ...reasons.map((r) => `• ${r}`), t('warnAsk')].join('\n');
        if (!(await context.ui.dialog.confirm({ title: t('warnTitle'), message }))) return;
      }
      toast(t('installing', { name: p.name }));
      try {
        await rpc().install({ name: p.name, scope }, at());
        toast(t('installed', { name: p.name }), 'success');
      } catch (err) {
        await context.ui.dialog.alert({ title: t('failed'), message: errorText(err) });
      }
    }

    async function remove(p: InstalledPlugin): Promise<boolean> {
      const ok = await context.ui.dialog.confirm({ title: t('confirmRemoveTitle', { name: p.name }), message: [t('confirmRemoveMessage'), p.file].filter(Boolean).join('\n') });
      if (!ok) return false;
      toast(t('removing', { name: p.name }));
      try {
        await rpc().remove({ name: p.name, target: p.target, scope: p.project ? 'project' : 'global' }, at());
        // OpenCode lists it until it has reloaded; removed from one scope, it can stay in the other.
        await reloaded((now) => {
          const left = now.get(p.name);
          return !left || (p.project ? !left.project && !left.unlisted : left.project);
        });
        toast(t('removed', { name: p.name }), 'success');
        return true;
      } catch (err) {
        await context.ui.dialog.alert({ title: t('failed'), message: errorText(err) });
        return false;
      }
    }

    /**
     * Waits until the installed list shows a change, looking again when OpenCode says it reloaded
     * plugins and every so often besides. False when it still does not.
     */
    async function reloaded(done: (now: Map<string, InstalledPlugin>) => boolean): Promise<boolean> {
      let heard = false;
      let wake = () => {};
      const off = context.data.on('plugin.updated', () => {
        heard = true;
        wake();
      });
      try {
        for (let i = 0; i < reloadWait.tries; i++) {
          heard = false;
          const now = await loadInstalled();
          if (done(now)) return true;
          // An event during the look above: what it read may be from before the reload.
          if (heard) continue;
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, reloadWait.everyMs);
            wake = () => {
              clearTimeout(timer);
              resolve();
            };
          });
        }
        return false;
      } finally {
        off();
      }
    }

    async function update(outdated: InstalledPlugin[]) {
      // Every target by name: OpenCode 2.6 answers an empty list at once and updates nothing.
      const targets = outdated.map((p) => p.target);
      if (!targets.length) {
        toast(t('upToDate'));
        return;
      }
      toast(t('updating'));
      try {
        // OpenCode's own plugin API on the server this TUI is attached to; it takes configured targets.
        await context.client.plugin.update({ location: context.location, targets });
      } catch (err) {
        await context.ui.dialog.alert({ title: t('failed'), message: errorText(err) });
        return;
      }
      // While it reloads, a plugin can be missing or have no version yet.
      const updated = (now: Map<string, InstalledPlugin>) => outdated.every((p) => (now.get(p.name)?.version ?? p.version) !== p.version);
      if (await reloaded(updated)) toast(t('updated'), 'success');
      else toast(t('notReloaded'));
    }

    async function showInstalled(check = true): Promise<void> {
      if (check) toast(t('checking'));
      const installed = [...(await loadInstalled(check)).values()];
      if (!installed.length) {
        await context.ui.dialog.alert({ title: t('installedListTitle'), message: t('noInstalled') });
        return;
      }
      const data = await loadCatalog();
      const listed = new Set(data?.plugins.map((p) => p.name) ?? []);
      // An action leaves the dialog open: redraw only if the user has not left it meanwhile.
      let open = true;
      const updateAll = async () => {
        await update(installed.filter((p) => p.outdated));
        if (open) await showInstalled(false);
      };
      const chosen = await context.ui.dialog.select<string>({
        title: t('installedListTitle'),
        options: installed.map((p) => ({
          title: `${p.name}${p.version ? ` ${p.version}` : ''}`,
          value: p.name,
          description: [
            p.outdated ? t('updateTag') : null,
            p.status === 'failed' ? `${t('failedToLoad')}: ${p.error ?? ''}` : p.cli ? t('cliOnly') : p.status === 'configured' ? t('pending') : null,
            p.project ? t('scopeProject') : t('scopeGlobal'),
            listed.has(p.name) ? null : t('notListed'),
          ]
            .filter(Boolean)
            .join(' · '),
        })),
        actions: [{ bind: 'ctrl+u', title: t('updateAll'), selection: 'none', onTrigger: () => void updateAll() }],
      });
      open = false;
      if (!chosen) return;
      if (listed.has(chosen)) return detail(chosen, showInstalled);
      const mine = installed.find((p) => p.name === chosen);
      if (mine && (await remove(mine))) return showInstalled();
    }

    context.keymap.layer(() => ({
      mode: 'global',
      commands: [
        {
          id: 'opendock.market',
          title: t('commandTitle'),
          group: 'OpenDock',
          palette: true,
          slash: { name: 'market', aliases: ['dock'], arguments: true },
          run: (input?: string) => void browse(input ?? ''),
        },
        {
          id: 'opendock.installed',
          title: t('installedTitle'),
          group: 'OpenDock',
          palette: true,
          slash: { name: 'market-installed' },
          run: () => void showInstalled(),
        },
      ],
    }));
  },
});
