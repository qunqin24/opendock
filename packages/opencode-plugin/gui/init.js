// OpenDock market, OpenCode Desktop part (Psychoscript, OpenCode 2.6+): a Settings page with the whole
// OpenDock catalog, a plugin's own page (README, facts, versions, links) and an author's page, and palette
// commands (also `/market` in the composer) that open it.
//
// The work happens in the server part (src/rpc.ts, rpc id `opendock`) and in OpenCode's own plugin API,
// on the server of the last session on screen. The modules in lib/ are loaded with `require`; a
// Psychoscript folder imports nothing outside itself.
const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");
const { PAGE_ID, INSTALLED_PAGE_ID } = require("./lib/format.js");
const createState = require("./lib/state.js");
const createPictures = require("./lib/pictures.js");
const createActions = require("./lib/actions.js");
const createResume = require("./lib/resume.js");
const createRows = require("./lib/rows.js");
const createList = require("./lib/list.js");
const createPluginPage = require("./lib/plugin-page.js");
const createAuthorPage = require("./lib/author-page.js");
const createInstalledPage = require("./lib/installed-page.js");

module.exports = plugin.defineWindow((ctx) => {
  const app = createState(ctx);
  const { Layout, changed, query, prefs, locale, t, state, stacks, remember, start, loadCatalog, freshen, checkUpdates, openList } = app;
  const pictures = createPictures(app);
  // Takes up where the script before a reload left off.
  const actions = createActions(app, createResume(app));
  const rows = createRows(app, pictures, actions);
  const { listView } = createList(app, pictures, actions, rows);
  const { pluginView } = createPluginPage(app, pictures, actions, rows);
  const { authorView } = createAuthorPage(app, pictures, rows);
  const { installedView, checkNow } = createInstalledPage(app, pictures, actions, rows);

  ctx.AddSettingsPage({
    id: PAGE_ID,
    icon: "extensions",
    title: t("pageTitle"),
    description: t("pageDescription"),
    render: (view) => {
      start();
      void freshen();
      const version = [changed.Version(), query.Version(), prefs.Version?.() ?? 0, locale(), pictures.version()].join(":");
      state.at = "market";
      const top = stacks.market.at(-1);
      return view.Memo("opendock-page", version, () => {
        pictures.begin();
        return top?.kind === "plugin" ? pluginView(top.name) : top?.kind === "author" ? authorView(top.login) : listView();
      });
    },
    renderActions: () =>
      ui.iconButton({
        key: "refresh",
        icon: "refresh",
        label: t("refresh"),
        help: t("refresh"),
        variant: "ghost",
        disabled: state.loading,
        onPress: () => void loadCatalog(true).then(checkUpdates),
      }),
  });

  // --- The installed-plugins page. --------------------------------------------------------------------

  ctx.AddSettingsPage({
    id: INSTALLED_PAGE_ID,
    icon: "cube",
    title: t("installedPageTitle"),
    description: t("installedPageDescription"),
    render: (view) => {
      state.at = "installed";
      start();
      remember();
      void freshen();
      if (!state.checking && Date.now() - state.checkedAt > 60_000) {
        state.checkedAt = Date.now();
        void checkNow();
      }
      const version = [changed.Version(), locale(), pictures.version(), state.project?.directory ?? ""].join(":");
      return view.Memo("opendock-installed", version, () => {
        pictures.begin();
        const top = stacks.installed.at(-1);
        return top?.kind === "plugin" ? pluginView(top.name) : top?.kind === "author" ? authorView(top.login) : installedView();
      });
    },
  });

  // The palette's "Browse OpenDock plugins", and `/market [words]` in the composer: opens the page,
  // searching for the words.
  ctx.AddCommand({
    id: "market",
    title: t("commandTitle"),
    description: t("commandDescription"),
    keywords: "opendock plugins plugin market install marketplace 插件 市场",
    group: "OpenDock",
    slash: { name: "market", arguments: true },
    run: (input) => openList("all", typeof input === "string" ? input.trim() : ""),
  });

  // "Installed plugins (OpenDock)" and `/market-installed`: what is installed, and what has an update.
  ctx.AddCommand({
    id: "market-installed",
    title: t("commandInstalled"),
    description: t("commandInstalledDescription"),
    keywords: "opendock installed update remove plugins 已安装 更新 卸载 插件",
    group: "OpenDock",
    slash: { name: "market-installed", arguments: false },
    run: () => {
      remember();
      stacks.installed = [];
      changed.Fire();
      Layout.OpenSettings(INSTALLED_PAGE_ID);
    },
  });
});
