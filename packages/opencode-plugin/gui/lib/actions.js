// Installing, removing and updating, and the menus that lead there.
const { WRITE_TIMEOUT_S, tuiOnly, messageOf, baseName } = require("./format.js");
/** @typedef {import('../types').CatalogEntry} CatalogEntry */
/** @typedef {import('../types').InstalledPlugin} InstalledPlugin */
/** @typedef {import('../types').PluginDetail} PluginDetail */
/** @typedef {ReturnType<typeof import("./state.js")>} App */

/** @param {App} app */
function createActions(app) {
  const { Server, Toast, Dialog, Menu, changed, t, state, where, failureOf, rpc, loadInstalled, relistSoon, openPlugin } = app;

  /**
   * Runs one change with a toast that says what is happening, then lists what is installed again.
   * @param {string} name @param {string} doing @param {string} done @param {() => Promise<unknown>} work
   */
  async function run(name, doing, done, work) {
    state.busy = name;
    changed.Fire();
    const toast = Toast.Show({ variant: "loading", title: doing, persistent: true });
    try {
      await work();
      toast.Dismiss();
      Toast.Success(done);
    } catch (error) {
      toast.Dismiss();
      Toast.Error(t("failed"), messageOf(error));
    } finally {
      state.busy = undefined;
      await loadInstalled();
    }
  }

  /** @param {Pick<CatalogEntry, "name" | "installable">} p @param {"global" | "project"} scope */
  async function install(p, scope) {
    if (p.installable === "unknown") {
      const ok = await Dialog.ConfirmAsync({ title: t("unknownTitle", { name: p.name }), body: t("unknownBody"), confirmLabel: t("install") });
      if (!ok) return;
    }
    await run(p.name, t("installing", { name: p.name }), t("installedToast", { name: p.name }), () => rpc("install", { name: p.name, scope }, WRITE_TIMEOUT_S));
  }

  /** @param {InstalledPlugin} mine */
  async function remove(mine) {
    const ok = await Dialog.ConfirmAsync({
      title: t("confirmRemoveTitle", { name: mine.name }),
      // Which file it goes from: a folder above the open one shares it with its other folders.
      body: [t("confirmRemoveBody"), mine.file].filter(Boolean).join("\n"),
      confirmLabel: t("remove"),
      destructive: true,
    });
    if (!ok) return;
    await run(mine.name, t("removing", { name: mine.name }), t("removed", { name: mine.name }), () =>
      rpc("remove", { name: mine.name, target: mine.target, scope: mine.project ? "project" : "global" }, WRITE_TIMEOUT_S),
    );
  }

  /** OpenCode's own plugin update (`POST /api/plugin/update`), as the TUI's `client.plugin.update`. @param {InstalledPlugin[]} plugins */
  async function update(plugins) {
    const one = plugins.length === 1 ? plugins[0].name : undefined;
    await run(
      one ?? "*",
      one ? t("updating", { name: one }) : t("updatingAll"),
      one ? t("updated_", { name: one }) : t("updatedAll"),
      async () => {
        if (!Server.IsLive()) throw new Error(t("noServer"));
        const res = await Server.RequestAsync("POST", "/api/plugin/update", { targets: plugins.map((p) => p.target) }, where(WRITE_TIMEOUT_S));
        if (!res.ok) throw new Error(failureOf(res));
        // An update changes no config, so no config.updated follows: OpenCode reloads the plugin on its own.
        relistSoon();
      },
    );
  }

  /** Install choices: every project, or only the open one (when there is one and the plugin can). @param {CatalogEntry | PluginDetail} p @param {string} key */
  async function installMenu(p, key) {
    if (!state.project || tuiOnly(p)) return void install(p, "global");
    const choice = await Menu.OpenAsync({
      anchorKey: key,
      items: [
        { id: "global", title: t("installGlobal") },
        { id: "project", title: t("installProject", { project: baseName(state.project.directory) }), detail: state.project.directory },
      ],
    });
    if (choice === "global" || choice === "project") void install(p, choice);
  }

  /** @param {InstalledPlugin} mine @param {string} key */
  async function installedMenu(mine, key) {
    const choice = await Menu.OpenAsync({
      anchorKey: key,
      items: [
        { id: "details", title: t("details") },
        ...(mine.outdated ? [{ id: "update", title: t("update") }] : []),
        { kind: /** @type {const} */ ("separator") },
        { id: "remove", title: mine.project ? t("removeProject") : t("remove"), danger: true },
      ],
    });
    if (choice === "details") openPlugin(mine.name);
    else if (choice === "update") void update([mine]);
    else if (choice === "remove") void remove(mine);
  }

  return { install, remove, update, installMenu, installedMenu };
}

module.exports = createActions;
