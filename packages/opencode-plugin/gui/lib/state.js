// The host's services, what the page knows (the catalog, what is installed, where the user is) and how
// it is loaded from the server part.
const { EN, ZH, ZH_TW } = require("./strings.js");
const { PAGE_ID, INSTALLED_PAGE_ID, RPC_TIMEOUT_S, STALE_MS, STALE_RETRY_MS, SORTS, detectLocale, messageOf, fromOlderSite } = require("./format.js");
/** @typedef {import('../types').Catalog} Catalog */
/** @typedef {import('../types').CatalogEntry} CatalogEntry */
/** @typedef {import('../types').InstalledPlugin} InstalledPlugin */
/** @typedef {import('../types').PluginDetail} PluginDetail */
/** @typedef {import('../types').AuthorDetail} AuthorDetail */
/** @typedef {import('../types').ReadmePart} ReadmePart */
/** @typedef {import('../types').View} View */
/** @typedef {import('../types').Filter} Filter */
/** @typedef {import('../types').Compat} Compat */
/** @typedef {import('../types').Sort} Sort */
/** @typedef {import('../types').Layout} Layout */

/** @param {WindowContext} ctx */
function createState(ctx) {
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
  const Menu = ctx.GetService("Menu");
  const Store = ctx.GetService("Store");
  const Images = ctx.GetService("Images");

  const changed = ctx.CreateSignal();
  const query = ctx.CreateEditor("");
  // List or cards and the order, as the user last left them (kept between launches).
  const prefs = Store.Value("prefs", /** @type {{ sort: Sort; layout: Layout }} */ ({ sort: "score", layout: "list" }));
  /** @returns {Sort} */
  const sort = () => (SORTS.includes(prefs.Get()?.sort) ? prefs.Get().sort : "score");
  /** @returns {Layout} */
  const layout = () => (prefs.Get()?.layout === "grid" ? "grid" : "list");
  /** @param {Partial<{ sort: Sort; layout: Layout }>} next */
  const setPrefs = (next) => prefs.Set({ sort: sort(), layout: layout(), ...next });

  // Language: the plugin's `locale` option, else the app's interface language.
  const locale = () => detectLocale([ctx.options.locale, I18n.Locale().tag, I18n.Locale().id]);
  /** @param {keyof typeof EN} key @param {Record<string, string | number>} [values] */
  const t = (key, values = {}) => {
    const l = locale();
    const table = l === "zh-TW" ? ZH_TW : l === "zh" ? ZH : EN;
    return table[key].replace(/\{(\w+)\}/g, (m, k) => (values[k] !== undefined ? String(values[k]) : m));
  };
  /** @param {number} n */
  const countText = (n) => (n === 1 ? t("countOne") : t("count", { n }));

  // Everything that changes while the page is open, in one object the other modules share.
  const state = {
    /** Settings has no session of its own: the project of the last session or draft on screen is "this
     * project", and its server is where installs happen (as the old Desktop page did).
     * @type {{ directory: string; server?: string } | undefined} */
    project: undefined,
    /** The page has been drawn once: the catalog is loading or loaded. */
    started: false,
    /** @type {Catalog | undefined} */
    catalog: undefined,
    /** @type {Map<string, CatalogEntry>} */
    byName: new Map(),
    /** @type {string | undefined} */
    catalogError: undefined,
    catalogLocale: "",
    loading: false,
    /** @type {Map<string, InstalledPlugin>} */
    installed: new Map(),
    /** @type {Filter} */
    filter: "all",
    category: "",
    /** @type {Compat} */
    compat: "all",
    page: 0,
    /** Which Settings page was drawn last: only one is on screen. @type {"market" | "installed"} */
    at: "market",
    /** The name of the plugin being changed now (or `*` for every update): one change at a time. @type {string | undefined} */
    busy: undefined,
    /** The installed page is asking npm. */
    checking: false,
    /** When the installed page last asked npm (ms). */
    checkedAt: 0,
  };
  function remember() {
    const before = state.project?.directory;
    const s = Sessions.Routed();
    if (s && s.directory) state.project = { directory: s.directory, server: s.serverId };
    else if (Composer.Active() && Composer.Directory()) state.project = { directory: Composer.Directory(), server: Servers.Current() ?? undefined };
    // Another project has other project plugins.
    if (state.started && state.project?.directory !== before) void loadInstalled();
  }
  remember();
  Sessions.RoutedChanged.Connect(() => {
    remember();
    changed.Fire();
  });
  // A draft is not a session: follow the route too where the host has it (contract 1.22).
  if (typeof App.RouteChanged?.Connect === "function") App.RouteChanged.Connect(() => remember());

  /** @param {number} timeout @returns {ServerRequestOptions} */
  const where = (timeout) => (state.project ? { server: state.project.server, directory: state.project.directory, timeout } : { timeout });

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

  // What each Settings page has open above its list. They are apart, so "back" returns to the page a
  // plugin was opened from. Only one page is on screen: `at` is the one drawn last.
  /** @type {{ market: View[]; installed: View[] }} */
  const stacks = { market: [], installed: [] };
  /** Plugin and author answers already fetched, by locale and name: going back shows them at once. */
  /** @type {Map<string, PluginDetail>} */
  const details = new Map();
  /** @type {Map<string, AuthorDetail>} */
  const authors = new Map();
  /** @type {Map<string, string>} */
  const failures = new Map();
  /** README parts, converted once per plugin answer. @type {WeakMap<object, ReadmePart[]>} */
  const readmes = new WeakMap();

  /** @param {Catalog} next @param {string} wanted */
  function showCatalog(next, wanted) {
    state.catalog = next;
    state.byName = new Map(next.plugins.map((p) => [p.name, p]));
    state.catalogLocale = wanted;
    catalogAt = Date.now();
    changed.Fire();
  }

  async function loadCatalog(refresh = false) {
    if (state.loading) return;
    state.loading = true;
    state.catalogError = undefined;
    changed.Fire();
    const wanted = locale();
    try {
      showCatalog(/** @type {Catalog} */ (await rpc("catalog", { locale: wanted, refresh })), wanted);
      if (refresh) {
        details.clear();
        authors.clear();
        failures.clear();
      }
    } catch (error) {
      state.catalogError = messageOf(error);
    } finally {
      state.loading = false;
      changed.Fire();
    }
  }

  /** When the catalog on screen was fetched (ms). */
  let catalogAt = 0;
  let revalidating = false;
  /** Asks again for a catalog left open too long. No spinner and nothing moves; a failure keeps the old one. */
  async function freshen() {
    if (!state.catalog || state.loading || revalidating || Date.now() - catalogAt < STALE_MS) return;
    revalidating = true;
    const wanted = locale();
    try {
      const next = /** @type {Catalog} */ (await rpc("catalog", { locale: wanted }));
      // A reload or another language came meanwhile: theirs is newer.
      if (state.loading || wanted !== locale()) return;
      showCatalog(next, wanted);
      // What was read of single plugins and authors is as old: forgotten, except what is open, which is
      // fetched again underneath and replaced only when it arrives.
      const open = [...stacks.market, ...stacks.installed];
      const keep = new Set(open.map((v) => (v.kind === "plugin" ? detailKey(v.name) : authorKey(v.login))));
      for (const map of [details, authors, failures]) for (const key of map.keys()) if (!keep.has(key)) map.delete(key);
      for (const view of open) void (view.kind === "plugin" ? loadDetail(view.name, true) : loadAuthor(view.login, true));
      await loadInstalled();
    } catch {
      catalogAt = Date.now() - STALE_MS + STALE_RETRY_MS;
    } finally {
      revalidating = false;
    }
  }

  async function loadInstalled() {
    try {
      const res = /** @type {{ plugins: InstalledPlugin[] }} */ (await rpc("installed", {}));
      state.installed = new Map(res.plugins.map((p) => [p.name, p]));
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
  const detailKey = (name) => `${locale()}|plugin|${name}`;
  /** @param {string} login */
  const authorKey = (login) => `${locale()}|author|${login.toLowerCase()}`;

  /** @param {string} name @param {boolean} [again] fetch what is here already, keeping it on failure */
  async function loadDetail(name, again = false) {
    const key = detailKey(name);
    if (details.has(key) && !again) return;
    failures.delete(key);
    try {
      details.set(key, /** @type {PluginDetail} */ (await rpc("plugin", { name, locale: locale(), readme: true })));
    } catch (error) {
      if (!details.has(key)) failures.set(key, messageOf(error));
    }
    changed.Fire();
  }

  /** @param {string} login @param {boolean} [again] */
  async function loadAuthor(login, again = false) {
    const key = authorKey(login);
    if (authors.has(key) && !again) return;
    failures.delete(key);
    try {
      authors.set(key, /** @type {AuthorDetail} */ (await rpc("author", { login, locale: locale() })));
    } catch (error) {
      const text = messageOf(error);
      if (!authors.has(key)) failures.set(key, fromOlderSite(text) ? t("authorOlderSite") : text);
    }
    changed.Fire();
  }

  function start() {
    if (state.started) return;
    state.started = true;
    void loadCatalog().then(checkUpdates);
    // Pages restored after a reload.
    for (const view of [...stacks.market, ...stacks.installed]) void (view.kind === "plugin" ? loadDetail(view.name) : loadAuthor(view.login));
  }

  /** @param {View} view */
  function push(view) {
    stacks[state.at] = [...stacks[state.at], view];
    if (view.kind === "plugin") void loadDetail(view.name);
    else void loadAuthor(view.login);
    changed.Fire();
  }
  /** @param {string} name */
  const openPlugin = (name) => push({ kind: "plugin", name });
  /** @param {string} login */
  const openAuthor = (login) => push({ kind: "author", login });
  function back() {
    stacks[state.at] = stacks[state.at].slice(0, -1);
    changed.Fire();
  }
  /** What the back button returns to: the page underneath, or the list. */
  const backLabel = () => {
    const under = stacks[state.at].at(-2);
    return under?.kind === "author" ? under.login : under?.kind === "plugin" ? under.name : state.at === "installed" ? t("installedPageTitle") : t("back");
  };

  // The interface language changed: the catalog's descriptions and category names follow it.
  I18n.Changed.Connect(() => {
    if (state.catalog && state.catalogLocale !== locale()) void loadCatalog();
    for (const top of [stacks.market.at(-1), stacks.installed.at(-1)]) {
      if (top?.kind === "plugin") void loadDetail(top.name);
      else if (top?.kind === "author") void loadAuthor(top.login);
    }
    changed.Fire();
  });
  // OpenCode reloads its plugins a moment after a config change (an install or removal from here, the
  // terminal or the agent), and again when one has finished downloading: list them again once it has.
  for (const type of ["config.updated", "plugin.updated"]) {
    Server.OnEvent(type).Connect(() => {
      if (state.started) relistSoon();
    });
  }
  // Coming back to the window: a failed first load is tried again, an old catalog is asked for anew.
  ctx.FocusChanged.Connect((gained) => {
    if (!gained || !state.started) return;
    if (!state.catalog && !state.loading) void loadCatalog().then(loadInstalled);
    else void freshen();
  });
  prefs.Changed?.Connect?.(() => changed.Fire());


  /** Opens the page on the list, with this filter and these search words. @param {Filter} show @param {string} words */
  function openList(show, words) {
    remember();
    query.SetText(words);
    state.filter = show;
    stacks.market = [];
    state.page = 0;
    changed.Fire();
    Layout.OpenSettings(PAGE_ID);
    if (state.started && show !== "all") void checkUpdates();
  }

  /** Opens the installed plugins page on its list. */
  function openInstalled() {
    remember();
    stacks.installed = [];
    changed.Fire();
    Layout.OpenSettings(INSTALLED_PAGE_ID);
  }

  return { openInstalled, ctx, Store, Server, Toast, Dialog, Layout, System, Menu, Images, changed, query, prefs, sort, layout, setPrefs, locale, t, countText, state, remember, where, failureOf, rpc, stacks, details, authors, failures, readmes, loadCatalog, freshen, loadInstalled, checkUpdates, relistSoon, detailKey, authorKey, loadDetail, loadAuthor, start, openPlugin, openAuthor, back, backLabel, openList };
}

module.exports = createState;
