// Installing, removing and updating, and the menus that lead there.
const { WRITE_TIMEOUT_S, tuiOnly, messageOf, baseName } = require("./format.js");
/** @typedef {import('../types').CatalogEntry} CatalogEntry */
/** @typedef {import('../types').InstalledPlugin} InstalledPlugin */
/** @typedef {import('../types').PluginDetail} PluginDetail */
/** @typedef {ReturnType<typeof import("./state.js")>} App */

/** @typedef {import('../types').Change} Change */
/** @typedef {ReturnType<typeof import("./resume.js")>} Resume */

/** @param {App} app @param {Resume} resume */
function createActions(app, resume) {
  const { Server, Dialog, Menu, t, state, where, failureOf, rpc, loadInstalled, relistSoon, openPlugin } = app;

  /**
   * Runs one change, said by resume's toasts, then lists what is installed again.
   * @param {Change} change @param {() => Promise<unknown>} work
   */
  async function run(change, work) {
    resume.begin(change);
    try {
      await work();
      await resume.settled(change);
      resume.end();
    } catch (error) {
      resume.end(messageOf(error));
    } finally {
      await loadInstalled();
    }
  }

  /** Everything to know before installing this one, a line each. @param {CatalogEntry | PluginDetail} p */
  function warnings(p) {
    const lines = [];
    if (p.installable === "unknown") lines.push(t("unknownBody"));
    if (p.deprecated) lines.push(t("warnDeprecated"));
    if (p.archived) lines.push(t("warnArchived"));
    // Deprecated and archived are why OpenDock rates such a plugin "danger": said above already.
    if (p.health === "danger" && !p.deprecated && !p.archived) {
      lines.push(t("warnHealth"), ...("healthReasons" in p ? p.healthReasons : []));
    }
    return lines;
  }

  /** @param {CatalogEntry | PluginDetail} p @param {"global" | "project"} scope */
  async function install(p, scope) {
    const lines = warnings(p);
    if (lines.length) {
      const ok = await Dialog.ConfirmAsync({ title: t("warnTitle", { name: p.name }), body: lines.join("\n"), confirmLabel: t("install") });
      if (!ok) return;
    }
    await run({ kind: "install", names: [p.name], scope }, () => rpc("install", { name: p.name, scope }, WRITE_TIMEOUT_S));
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
    const scope = mine.project ? "project" : "global";
    await run({ kind: "remove", names: [mine.name], scope }, () => rpc("remove", { name: mine.name, target: mine.target, scope }, WRITE_TIMEOUT_S));
  }

  /** OpenCode's own plugin update (`POST /api/plugin/update`), as the TUI's `client.plugin.update`. @param {InstalledPlugin[]} plugins */
  async function update(plugins) {
    const names = plugins.map((p) => p.name);
    const versions = Object.fromEntries(plugins.map((p) => [p.name, p.version]));
    await run({ kind: "update", names, versions }, async () => {
      if (!Server.IsLive()) throw new Error(t("noServer"));
      const res = await Server.RequestAsync("POST", "/api/plugin/update", { targets: plugins.map((p) => p.target) }, where(WRITE_TIMEOUT_S));
      if (!res.ok) throw new Error(failureOf(res));
      // An update changes no config, so no config.updated follows: OpenCode reloads the plugin on its own.
      relistSoon();
    });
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
