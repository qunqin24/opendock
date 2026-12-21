// OpenDock market, OpenCode Desktop part (Psychoscript, OpenCode 2.6+): a Settings page that searches the
// OpenDock catalog, shows a plugin and installs, updates or removes it, and a palette command (also
// `/market` in the composer) that opens it.
//
// The work happens in the server part (src/rpc.ts, rpc id `opendock`) and in OpenCode's own plugin API,
// on the server of the last session on screen. A Psychoscript folder imports nothing outside itself, so
// the few helpers it shares with src/ (locale, counts, search) are copied here.
//
// Slim on purpose while Psychoscript is experimental: one list, one detail view, no README, no author
// pages, no remembered sort or layout.
const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");

/**
 * @typedef {{ name: string; title: string; description: string | null; keywords: string[]; category: string;
 *   owner: string | null; version: string | null; stars: number; downloadsMonth: number | null; score: number;
 *   opencode: "v1" | "v2" | "both" | null; surfaces?: string[]; health: "ok" | "warn" | "danger";
 *   installable: "yes" | "unknown" | "no" }} CatalogEntry
 * @typedef {{ id: string; name: string; count: number }} Category
 * @typedef {{ categories: Category[]; plugins: CatalogEntry[] }} Catalog
 * @typedef {Omit<CatalogEntry, "category"> & { category: { id: string; name: string }; url: string;
 *   license: string | null; healthLabel: string; healthReasons: string[];
 *   install: { spec: string; compatibility: string } | null }} PluginDetail
 * @typedef {{ name: string; target: string; version: string | null; outdated: boolean;
 *   status: "active" | "failed" | "configured"; error: string | null; project: boolean }} InstalledPlugin
 */

const PAGE_ID = "opendock";
/** Rows a list shows before "Show more"; the catalog has thousands. */
const PAGE = 50;
const RPC_TIMEOUT_S = 30;
/** npm installs can take a while. */
const WRITE_TIMEOUT_S = 180;

// --- Words. Chinese for zh and zh-TW (as src/i18n.ts), English for every other language. ---------------

const EN = {
  pageTitle: "OpenDock",
  pageDescription: "Browse, install, update and remove OpenCode plugins listed on OpenDock",
  commandTitle: "Browse OpenDock plugins",
  commandDescription: "Search the OpenDock plugin market",
  search: "Search plugins",
  allCategories: "All categories",
  installedOnly: "Installed",
  count: "{n} plugins",
  showMore: "Show more",
  refresh: "Reload the catalog",
  loading: "Loading the OpenDock catalog…",
  unreachable: "Cannot load OpenDock",
  retry: "Try again",
  noMatch: "No plugin matches.",
  installedTag: "installed",
  updateTag: "update available",
  v1Only: "OpenCode 1 only",
  perMonth: "/mo",
  back: "Back",
  openPage: "OpenDock page",
  installGlobal: "Install for all projects",
  installProject: "Install in this project only",
  noProject: "Open a session first: its project is where “this project only” installs.",
  tuiOnly: "Only has a terminal part, which loads from the global cli.json: install it for all projects.",
  update: "Update",
  remove: "Remove",
  removeProject: "Remove from this project",
  stars: "Stars",
  downloads: "Downloads per month",
  category: "Category",
  version: "Version",
  license: "License",
  health: "Health",
  compatibility: "Compatibility",
  installedAs: "Installed",
  scopeProject: "this project",
  scopeGlobal: "all projects",
  failedToLoad: "failed to load",
  pending: "waiting to install",
  compatYes: "Works with OpenCode 2",
  compatUnknown: "Does not say it supports OpenCode 2: it may not load",
  compatNo: "Written for OpenCode 1 only: OpenCode 2 does not load it",
  unknownTitle: "Install {name} anyway?",
  unknownBody: "It does not declare OpenCode 2 support, so it may fail to load.",
  install: "Install",
  confirmRemoveTitle: "Remove {name}?",
  confirmRemoveBody: "OpenCode stops loading it after the next config reload.",
  installing: "Installing {name}…",
  installed: "Installed {name}",
  removing: "Removing {name}…",
  removed: "Removed {name}",
  updating: "Updating {name}…",
  updated: "Updated {name}",
  failed: "Failed",
  noServer: "No OpenCode server is available",
};

/** @type {typeof EN} */
const ZH = {
  pageTitle: "OpenDock",
  pageDescription: "浏览、安装、更新和卸载 OpenDock 上的 OpenCode 插件",
  commandTitle: "浏览 OpenDock 插件",
  commandDescription: "搜索 OpenDock 插件市场",
  search: "搜索插件",
  allCategories: "全部分类",
  installedOnly: "已安装",
  count: "{n} 个插件",
  showMore: "显示更多",
  refresh: "重新加载插件目录",
  loading: "正在加载 OpenDock 插件目录…",
  unreachable: "无法加载 OpenDock",
  retry: "重试",
  noMatch: "没有匹配的插件。",
  installedTag: "已安装",
  updateTag: "有更新",
  v1Only: "只支持 OpenCode 1",
  perMonth: "/月",
  back: "返回",
  openPage: "OpenDock 页面",
  installGlobal: "安装到所有项目",
  installProject: "只安装到当前项目",
  noProject: "先打开一个会话：“只安装到当前项目”装在它的项目里。",
  tuiOnly: "只有终端部分，从全局 cli.json 加载：请安装到所有项目。",
  update: "更新",
  remove: "卸载",
  removeProject: "从当前项目卸载",
  stars: "Star",
  downloads: "月下载量",
  category: "分类",
  version: "版本",
  license: "许可证",
  health: "健康度",
  compatibility: "兼容性",
  installedAs: "已安装",
  scopeProject: "当前项目",
  scopeGlobal: "所有项目",
  failedToLoad: "加载失败",
  pending: "等待安装",
  compatYes: "支持 OpenCode 2",
  compatUnknown: "没有声明支持 OpenCode 2，可能加载不了",
  compatNo: "只支持 OpenCode 1，OpenCode 2 不会加载它",
  unknownTitle: "仍然安装 {name}？",
  unknownBody: "它没有声明支持 OpenCode 2，装上后可能加载失败。",
  install: "安装",
  confirmRemoveTitle: "卸载 {name}？",
  confirmRemoveBody: "下次重新加载配置后，OpenCode 就不再加载它。",
  installing: "正在安装 {name}…",
  installed: "已安装 {name}",
  removing: "正在卸载 {name}…",
  removed: "已卸载 {name}",
  updating: "正在更新 {name}…",
  updated: "已更新 {name}",
  failed: "失败",
  noServer: "没有可用的 OpenCode 服务器",
};

// --- Copied from src/opendock.ts (detectLocale without the environment, compact, searchCatalog). ---------

const LOCALES = ["en", "zh", "zh-TW", "ja", "ko", "es", "fr", "de", "pt-BR", "ru"];

/** OpenDock's language for a locale tag ("zh-Hant", "pt_BR", "de-DE"…). @param {unknown[]} candidates */
function detectLocale(candidates) {
  for (const raw of candidates) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    const tag = raw.split(".")[0].replace(/_/g, "-").toLowerCase();
    if (tag === "c" || tag === "posix") continue;
    const exact = LOCALES.find((l) => l.toLowerCase() === tag);
    if (exact) return exact;
    if (tag === "zht" || tag.startsWith("zh")) return /tw|hk|mo|hant|zht/.test(tag) ? "zh-TW" : "zh";
    if (tag.startsWith("pt")) return "pt-BR";
    const base = LOCALES.find((l) => l === tag.split("-")[0]);
    if (base) return base;
  }
  return "en";
}

/** "12.3k", "1.2M". @param {number | null | undefined} n */
function compact(n) {
  if (n === null || n === undefined) return "—";
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, "")}k`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

/** @param {string} s */
const fold = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Every word must match somewhere; name and title hits rank above the rest, then OpenDock's score.
 * @param {CatalogEntry[]} plugins @param {string} query @param {Record<string, string>} categoryNames
 */
function searchCatalog(plugins, query, categoryNames) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return plugins;
  /** @type {{ p: CatalogEntry; rank: number }[]} */
  const scored = [];
  for (const p of plugins) {
    const name = fold(p.name);
    const title = fold(p.title);
    const rest = fold([p.description ?? "", p.keywords.join(" "), p.owner ?? "", categoryNames[p.category] ?? p.category].join(" "));
    let rank = 0;
    let all = true;
    for (const w of words) {
      if (name === w || title === w) rank += 100;
      else if (name.includes(w) || title.includes(w)) rank += 30;
      else if (rest.includes(w)) rank += 10;
      else {
        all = false;
        break;
      }
    }
    if (all) scored.push({ p, rank: rank + p.score / 10 });
  }
  return scored.sort((a, b) => b.rank - a.rank).map((s) => s.p);
}

/** A package with only a TUI part goes in the global cli.json (src/service.ts isTuiOnly). @param {{ surfaces?: string[] }} p */
const tuiOnly = (p) => p.surfaces?.length === 1 && p.surfaces[0] === "tui";

/** @param {unknown} error */
const messageOf = (error) => (error instanceof Error ? error.message : String(error));

/** The last path segment of a folder. @param {string} dir */
const baseName = (dir) => dir.split(/[\\/]/).filter(Boolean).pop() ?? dir;

// --- Styles, frozen once (the host decodes them once). -------------------------------------------------

const NAME = Object.freeze({ size: 14, weight: "medium", truncate: true });
const BODY = Object.freeze({ size: 13, lineHeight: 19, color: "text-base", wrap: true });
const WEAK = Object.freeze({ size: 13, lineHeight: 19, color: "text-weak", wrap: true });
const MINOR = Object.freeze({ size: 12, color: "text-weaker" });
const MONO = Object.freeze({ size: 12, color: "text-weak", mono: true, selectable: true });
const ROW = Object.freeze({ gap: 12, px: 12, py: 10, radius: 8, align: "center", hover: "surface-hover", press: "surface-press", cursor: "pointer" });
const TAGS = Object.freeze({ gap: 6, align: "center", wrap: true });
const BUTTONS = Object.freeze({ gap: 8, wrap: true });
const FACT = Object.freeze({ gap: 16, py: 8, align: "start" });
const FACT_LABEL = Object.freeze({ size: 13, color: "text-weak", w: 160 });

module.exports = plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server");
  const Sessions = ctx.GetService("Sessions");
  const I18n = ctx.GetService("I18n");
  const Toast = ctx.GetService("Toast");
  const Dialog = ctx.GetService("Dialog");
  const Layout = ctx.GetService("Layout");
  const System = ctx.GetService("System");
  const Composer = ctx.GetService("Composer");
  const Servers = ctx.GetService("Servers");
  const App = ctx.GetService("App");

  const changed = ctx.CreateSignal();
  const query = ctx.CreateEditor("");

  // Language: the plugin's `locale` option, else the app's interface language.
  const locale = () => detectLocale([ctx.options.locale, I18n.Locale().tag, I18n.Locale().id]);
  /** @param {keyof typeof EN} key @param {Record<string, string | number>} [values] */
  const t = (key, values = {}) => {
    const l = locale();
    const table = l === "zh" || l === "zh-TW" ? ZH : EN;
    return table[key].replace(/\{(\w+)\}/g, (m, k) => (values[k] !== undefined ? String(values[k]) : m));
  };

  // Settings has no session of its own: the project of the last session or draft on screen is "this
  // project", and its server is where installs happen (as the old Desktop page did).
  /** @type {{ directory: string; server?: string } | undefined} */
  let project;
  /** The page has been drawn once: the catalog is loading or loaded. */
  let started = false;
  function remember() {
    const before = project?.directory;
    const s = Sessions.Routed();
    if (s && s.directory) project = { directory: s.directory, server: s.serverId };
    else if (Composer.Active() && Composer.Directory()) project = { directory: Composer.Directory(), server: Servers.Current() ?? undefined };
    // Another project has other project plugins.
    if (started && project?.directory !== before) void loadInstalled();
  }
  remember();
  Sessions.RoutedChanged.Connect(() => {
    remember();
    changed.Fire();
  });
  // A draft is not a session: follow the route too where the host has it (contract 1.22).
  if (typeof App.RouteChanged?.Connect === "function") App.RouteChanged.Connect(() => remember());

  /** @param {number} timeout @returns {ServerRequestOptions} */
  const where = (timeout) => (project ? { server: project.server, directory: project.directory, timeout } : { timeout });

  // --- Talking to the server. -------------------------------------------------------------------------

  /** Why a request failed: a declared RPC error carries its text in `data.message`. @param {ServerResponse} res */
  function failureOf(res) {
    const json = /** @type {any} */ (res && res.json);
    const text =
      json?.data?.message ?? json?.error?.data?.message ?? json?.error?.message ?? json?.message ?? (typeof json?.error === "string" ? json.error : undefined);
    if (typeof text === "string" && text) return text;
    if (res && res.error) return res.error;
    if (res && res.text) return res.text.slice(0, 300);
    return `HTTP ${(res && res.status) || 0}`;
  }

  /** @param {string} method @param {Record<string, unknown>} input @param {number} [timeout] */
  async function rpc(method, input, timeout = RPC_TIMEOUT_S) {
    if (!Server.IsLive()) throw new Error(t("noServer"));
    const res = await Server.RpcAsync(PAGE_ID, method, input, where(timeout));
    if (!res || !res.ok) throw new Error(failureOf(res));
    const json = /** @type {any} */ (res.json);
    const output = json && json.output !== undefined ? json.output : json?.data?.output;
    if (output === null || typeof output !== "object") throw new Error("empty answer");
    return output;
  }

  // --- State. ---------------------------------------------------------------------------------------

  /** @type {Catalog | undefined} */
  let catalog;
  /** @type {string | undefined} */
  let catalogError;
  let catalogLocale = "";
  let loading = false;
  /** @type {Map<string, InstalledPlugin>} */
  let installed = new Map();
  let category = "";
  let shown = PAGE;
  /** @type {string | undefined} */
  let selected;
  /** @type {PluginDetail | undefined} */
  let detail;
  /** @type {string | undefined} */
  let detailError;
  /** The change running now, as `<action>:<name>`: one at a time. @type {string | undefined} */
  let busy;

  async function loadCatalog(refresh = false) {
    if (loading) return;
    loading = true;
    catalogError = undefined;
    changed.Fire();
    const wanted = locale();
    try {
      catalog = /** @type {Catalog} */ (await rpc("catalog", { locale: wanted, refresh }));
      catalogLocale = wanted;
    } catch (error) {
      catalogError = messageOf(error);
    } finally {
      loading = false;
      changed.Fire();
    }
  }

  async function loadInstalled() {
    try {
      const res = /** @type {{ plugins: InstalledPlugin[] }} */ (await rpc("installed", {}));
      installed = new Map(res.plugins.map((p) => [p.name, p]));
    } catch {
      // the server part is not reachable: the list stays as it was
    }
    changed.Fire();
  }

  /** Asks npm which installed plugins have a newer version (OpenCode's own check), then lists them again. */
  async function checkUpdates() {
    if (Server.IsLive()) await Server.RequestAsync("POST", "/api/plugin/check", {}, where(RPC_TIMEOUT_S)).catch(() => undefined);
    await loadInstalled();
  }

  // OpenCode reloads its plugins a moment after a config change or an update: list them again then.
  /** @type {number | undefined} */
  let relist;
  function relistSoon() {
    if (relist !== undefined) clearTimeout(relist);
    relist = setTimeout(() => {
      relist = undefined;
      void loadInstalled();
    }, 3000);
  }

  /** @param {string} name */
  async function loadDetail(name) {
    detail = undefined;
    detailError = undefined;
    changed.Fire();
    try {
      const p = /** @type {PluginDetail} */ (await rpc("plugin", { name, locale: locale() }));
      if (selected === name) detail = p;
    } catch (error) {
      if (selected === name) detailError = messageOf(error);
    }
    changed.Fire();
  }

  function start() {
    if (started) return;
    started = true;
    void loadCatalog().then(checkUpdates);
  }

  /** @param {string} name */
  function open(name) {
    selected = name;
    void loadDetail(name);
  }

  function back() {
    selected = undefined;
    detail = undefined;
    detailError = undefined;
    changed.Fire();
  }

  /**
   * Runs one change with a toast that says what is happening, then lists what is installed again.
   * @param {string} action @param {string} name @param {string} doing @param {string} done @param {() => Promise<unknown>} work
   */
  async function run(action, name, doing, done, work) {
    busy = `${action}:${name}`;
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
      busy = undefined;
      await loadInstalled();
    }
  }

  /** @param {PluginDetail} p @param {"global" | "project"} scope */
  async function install(p, scope) {
    if (p.installable === "unknown") {
      const ok = await Dialog.ConfirmAsync({ title: t("unknownTitle", { name: p.name }), body: t("unknownBody"), confirmLabel: t("install") });
      if (!ok) return;
    }
    await run(`install-${scope}`, p.name, t("installing", { name: p.name }), t("installed", { name: p.name }), () =>
      rpc("install", { name: p.name, scope }, WRITE_TIMEOUT_S),
    );
  }

  /** @param {InstalledPlugin} mine */
  async function remove(mine) {
    const ok = await Dialog.ConfirmAsync({
      title: t("confirmRemoveTitle", { name: mine.name }),
      body: t("confirmRemoveBody"),
      confirmLabel: t("remove"),
      destructive: true,
    });
    if (!ok) return;
    await run("remove", mine.name, t("removing", { name: mine.name }), t("removed", { name: mine.name }), () =>
      rpc("remove", { name: mine.name, target: mine.target, scope: mine.project ? "project" : "global" }, WRITE_TIMEOUT_S),
    );
  }

  /** OpenCode's own plugin update (`POST /api/plugin/update`), as the TUI's `client.plugin.update`. @param {InstalledPlugin} mine */
  async function update(mine) {
    await run("update", mine.name, t("updating", { name: mine.name }), t("updated", { name: mine.name }), async () => {
      if (!Server.IsLive()) throw new Error(t("noServer"));
      const res = await Server.RequestAsync("POST", "/api/plugin/update", { targets: [mine.target] }, where(WRITE_TIMEOUT_S));
      if (!res.ok) throw new Error(failureOf(res));
      // An update changes no config, so no config.updated follows: OpenCode reloads the plugin on its own.
      relistSoon();
    });
  }

  // The interface language changed: the catalog's descriptions and category names follow it.
  I18n.Changed.Connect(() => {
    if (catalog && catalogLocale !== locale()) void loadCatalog();
    if (selected) void loadDetail(selected);
    changed.Fire();
  });
  // OpenCode reloads its plugins a moment after a config change (an install or removal from here, the
  // terminal or the agent): list them again once it has.
  Server.OnEvent("config.updated").Connect(() => {
    if (started) relistSoon();
  });
  // A failed first load: try again when the window comes back.
  ctx.FocusChanged.Connect((gained) => {
    if (gained && started && !catalog && !loading) void loadCatalog().then(loadInstalled);
  });

  // --- Drawing. ---------------------------------------------------------------------------------------

  /** @param {CatalogEntry | PluginDetail} p @param {InstalledPlugin | undefined} mine */
  function tags(p, mine) {
    /** @type {UiNode[]} */
    const out = [];
    if (mine) {
      out.push(
        mine.outdated
          ? ui.badge({ key: "tag-update", text: t("updateTag"), variant: "accent" })
          : ui.badge({ key: "tag-installed", text: t("installedTag"), variant: "success" }),
      );
    }
    if (p.installable === "no") out.push(ui.badge({ key: "tag-v1", text: t("v1Only"), variant: "warning" }));
    return out;
  }

  /** @param {CatalogEntry} p @param {Record<string, string>} categoryNames */
  function row(p, categoryNames) {
    const mine = installed.get(p.name);
    return ui.row(ROW, { key: `p:${p.name}`, w: "full", role: "button", label: p.name, onPress: () => open(p.name) }, [
      ui.col({ key: "main", grow: 1, shrink: true, gap: 3 }, [
        ui.row(TAGS, { key: "head" }, [ui.text(p.name, NAME, { key: "name" }), ...tags(p, mine)]),
        p.description ? ui.text(p.description, WEAK, { key: "description", maxLines: 2 }) : null,
        ui.text(
          `★ ${compact(p.stars)} · ↓ ${compact(p.downloadsMonth)}${t("perMonth")} · ${categoryNames[p.category] ?? p.category}`,
          MINOR,
          { key: "facts" },
        ),
      ]),
      ui.icon("chevron-right", { key: "go", color: "icon-weak" }),
    ]);
  }

  function listView() {
    if (!catalog) {
      if (catalogError) {
        return ui.col({ key: "error", gap: 12, py: 16, w: "full" }, [
          ui.text(t("unreachable"), NAME, { key: "title" }),
          ui.text(catalogError, WEAK, { key: "message" }),
          ui.row(BUTTONS, { key: "actions" }, [ui.button({ key: "retry", text: t("retry"), onPress: () => void loadCatalog().then(checkUpdates) })]),
        ]);
      }
      return ui.row({ key: "loading", gap: 10, py: 16, align: "center" }, [ui.loader({ key: "spinner" }), ui.text(t("loading"), WEAK, { key: "text" })]);
    }
    const data = catalog;
    const categoryNames = Object.fromEntries(data.categories.map((c) => [c.id, c.name]));
    let list = searchCatalog(data.plugins, query.Text(), categoryNames);
    if (category === "@installed") list = list.filter((p) => installed.has(p.name));
    else if (category) list = list.filter((p) => p.category === category);
    const visible = list.slice(0, shown);

    /** @type {UiSelectOption[]} */
    const options = [
      { value: "", label: t("allCategories") },
      { value: "@installed", label: `${t("installedOnly")} (${installed.size})` },
      ...data.categories.map((c) => ({ value: c.id, label: `${c.name} (${c.count})` })),
    ];
    return ui.col({ key: "list", gap: 12, w: "full" }, [
      ui.row({ key: "filters", gap: 8, align: "center", w: "full" }, [
        ui.field({ key: "search", editor: query, placeholder: t("search"), label: t("search"), icon: "magnifying-glass", clearable: true, grow: 1, shrink: true }),
        ui.select({
          key: "category",
          label: t("category"),
          value: category,
          options,
          onChange: (event) => {
            category = event.value ?? "";
            shown = PAGE;
            changed.Fire();
          },
        }),
      ]),
      ui.text(t("count", { n: list.length }), MINOR, { key: "count" }),
      list.length
        ? ui.col({ key: "rows", gap: 2, w: "full" }, ui.each(visible, "name", (p) => `${installed.get(p.name)?.outdated ?? installed.has(p.name)}`, (p) => row(p, categoryNames)))
        : ui.text(t("noMatch"), WEAK, { key: "none" }),
      list.length > shown
        ? ui.row(BUTTONS, { key: "more" }, [
            ui.button({
              key: "show-more",
              text: t("showMore"),
              variant: "ghost",
              onPress: () => {
                shown += PAGE;
                changed.Fire();
              },
            }),
          ])
        : null,
    ]);
  }

  /** @param {string} key @param {string} label @param {string} value */
  const fact = (key, label, value) => ui.row(FACT, { key, w: "full" }, [ui.text(label, FACT_LABEL, { key: "label" }), ui.text(value, BODY, { key: "value", grow: 1, shrink: true })]);

  /** @param {string} name */
  function detailView(name) {
    const entry = catalog?.plugins.find((p) => p.name === name);
    const p = detail;
    const mine = installed.get(name);
    /** @param {string} action */
    const working = (action) => busy === `${action}:${name}`;
    /** @type {(UiNode | null)[]} */
    const nodes = [
      ui.row(BUTTONS, { key: "nav" }, [ui.button({ key: "back", text: t("back"), icon: "arrow-left", variant: "ghost", onPress: back })]),
      ui.col({ key: "head", gap: 4, w: "full" }, [
        ui.row(TAGS, { key: "title-row" }, [
          ui.text(`${p?.title ?? entry?.title ?? name}${(p ?? entry)?.version ? ` ${(p ?? entry)?.version}` : ""}`, { size: 18, weight: "semibold", wrap: true }, { key: "title" }),
          ...(p ?? entry ? tags(/** @type {CatalogEntry | PluginDetail} */ (p ?? entry), mine) : []),
        ]),
        ui.text(name, MONO, { key: "npm" }),
      ]),
    ];
    const description = p?.description ?? entry?.description;
    if (description) nodes.push(ui.text(description, BODY, { key: "description" }));

    if (detailError) {
      nodes.push(ui.text(detailError, WEAK, { key: "error" }));
    } else if (!p) {
      nodes.push(ui.row({ key: "loading", py: 8 }, [ui.loader({ key: "spinner" })]));
    } else {
      /** @type {UiNode[]} */
      const buttons = [];
      if (mine) {
        if (mine.outdated) buttons.push(ui.button({ key: "update", text: t("update"), variant: "primary", loading: working("update"), disabled: !!busy, onPress: () => void update(mine) }));
        buttons.push(
          ui.button({ key: "remove", text: mine.project ? t("removeProject") : t("remove"), variant: "danger", loading: working("remove"), disabled: !!busy, onPress: () => void remove(mine) }),
        );
      } else if (p.install) {
        const projectHint = tuiOnly(p) ? t("tuiOnly") : project ? project.directory : t("noProject");
        buttons.push(
          ui.button({ key: "install-global", text: t("installGlobal"), variant: "primary", loading: working("install-global"), disabled: !!busy, onPress: () => void install(p, "global") }),
          ui.button({
            key: "install-project",
            text: project ? `${t("installProject")} (${baseName(project.directory)})` : t("installProject"),
            variant: "neutral",
            loading: working("install-project"),
            disabled: !!busy || !project || tuiOnly(p),
            help: projectHint,
            onPress: () => void install(p, "project"),
          }),
        );
      }
      buttons.push(ui.button({ key: "page", text: t("openPage"), icon: "square-arrow-top-right", variant: "ghost", onPress: () => System.OpenExternal(p.url) }));
      nodes.push(ui.row(BUTTONS, { key: "actions" }, buttons));

      const compat = p.installable === "yes" ? t("compatYes") : p.installable === "unknown" ? t("compatUnknown") : t("compatNo");
      const facts = [
        fact("stars", t("stars"), compact(p.stars)),
        fact("downloads", t("downloads"), compact(p.downloadsMonth)),
        fact("category", t("category"), p.category.name),
        fact("version", t("version"), p.version ?? "—"),
        fact("license", t("license"), p.license ?? "—"),
        fact("health", t("health"), `${p.healthLabel}${p.healthReasons.length ? `: ${p.healthReasons.join("; ")}` : ""}`),
        fact("compat", t("compatibility"), compat),
      ];
      if (mine) {
        const state = mine.status === "failed" ? `${t("failedToLoad")}: ${mine.error ?? ""}` : mine.status === "configured" ? t("pending") : "";
        facts.push(
          fact(
            "installed",
            t("installedAs"),
            [mine.version, mine.project ? t("scopeProject") : t("scopeGlobal"), state].filter(Boolean).join(" · "),
          ),
        );
      }
      nodes.push(ui.divider({ key: "rule", color: "border-weak" }), ui.col({ key: "facts", w: "full" }, facts));
    }
    return ui.col({ key: `detail:${name}`, gap: 14, w: "full" }, nodes);
  }

  ctx.AddSettingsPage({
    id: PAGE_ID,
    icon: "extensions",
    title: "OpenDock",
    description: t("pageDescription"),
    render: (view) => {
      start();
      const version = [changed.Version(), query.Version(), locale()].join(":");
      return view.Memo("opendock-page", version, () => (selected ? detailView(selected) : listView()));
    },
    renderActions: () =>
      ui.iconButton({
        key: "refresh",
        icon: "refresh",
        label: t("refresh"),
        help: t("refresh"),
        variant: "ghost",
        disabled: loading,
        onPress: () => void loadCatalog(true).then(checkUpdates),
      }),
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
    run: (input) => {
      remember();
      const words = typeof input === "string" ? input.trim() : "";
      if (words) query.SetText(words);
      selected = undefined;
      shown = PAGE;
      changed.Fire();
      Layout.OpenSettings(PAGE_ID);
    },
  });
});
