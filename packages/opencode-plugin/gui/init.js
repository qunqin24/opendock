// OpenDock market, OpenCode Desktop part (Psychoscript, OpenCode 2.6+): a Settings page with the whole
// OpenDock catalog, a plugin's own page (README, facts, versions, links) and an author's page, and palette
// commands (also `/market` in the composer) that open it.
//
// The work happens in the server part (src/rpc.ts, rpc id `opendock`) and in OpenCode's own plugin API,
// on the server of the last session on screen. A Psychoscript folder imports nothing outside itself, so
// the few helpers it shares with src/ (locale, counts, search) are copied here.
const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");

/**
 * @typedef {{ name: string; title: string; description: string | null; keywords: string[]; category: string;
 *   owner: string | null; avatar?: string | null; version: string | null; stars: number; downloadsMonth: number | null;
 *   score: number; opencode: "v1" | "v2" | "both" | null; surfaces?: string[]; desktop?: boolean;
 *   health: "ok" | "warn" | "danger"; official?: boolean; deprecated?: boolean; archived?: boolean;
 *   updatedAt?: string | null; installable: "yes" | "unknown" | "no" }} CatalogEntry
 * @typedef {{ id: string; name: string; count: number }} Category
 * @typedef {{ categories: Category[]; plugins: CatalogEntry[] }} Catalog
 * @typedef {Omit<CatalogEntry, "category"> & { category: { id: string; name: string }; url: string;
 *   npm?: string | null; repository?: string | null; homepage?: string | null; license: string | null;
 *   forks?: number | null; openIssues?: number | null; createdAt?: string | null;
 *   healthLabel: string; healthReasons: string[]; install: { spec: string; compatibility: string } | null;
 *   recentVersions?: { version: string; published: string }[];
 *   readme?: { html: string; language: string | null } | null }} PluginDetail
 * @typedef {{ login: string; avatar: string | null; github: boolean; profileUrl: string; url: string;
 *   name: string | null; bio: string | null; company: string | null; location: string | null; website: string | null;
 *   stars: number; downloadsMonth: number; plugins: CatalogEntry[] }} AuthorDetail
 * @typedef {{ name: string; target: string; version: string | null; outdated: boolean;
 *   status: "active" | "failed" | "configured"; error: string | null; project: boolean;
 *   file?: string; cli?: boolean }} InstalledPlugin
 * @typedef {"all" | "installed" | "updates"} Filter
 * @typedef {"all" | "v2" | "v1" | "desktop"} Compat
 * @typedef {"score" | "downloads" | "stars" | "updated" | "name"} Sort
 * @typedef {"list" | "grid"} Layout
 * @typedef {{ kind: "plugin"; name: string } | { kind: "author"; login: string }} View
 */

const PAGE_ID = "opendock";
const INSTALLED_PAGE_ID = "installed";
/** Plugins on one page of the list; the catalog has thousands. */
const PAGE = 50;
const RPC_TIMEOUT_S = 30;
/** npm installs can take a while. */
const WRITE_TIMEOUT_S = 180;
/** @type {Sort[]} */
const SORTS = ["score", "downloads", "stars", "updated", "name"];
/** @type {Compat[]} */
const COMPATS = ["all", "v2", "v1", "desktop"];
/** @type {Filter[]} */
const FILTERS = ["all", "installed", "updates"];
const CARDS_ICON = "cards";

// --- Words. English for every language OpenDock has no copy of; Chinese (simplified and traditional). ----

const EN = {
  pageDescription: "Browse every OpenCode plugin on OpenDock, install it, update it or remove it",
  pageTitle: "Plugin Market",
  commandTitle: "Browse OpenDock plugins",
  commandDescription: "Search the OpenDock plugin market",
  commandInstalled: "Installed plugins (OpenDock)",
  commandInstalledDescription: "Update or remove the plugins OpenCode loads",
  installedPageTitle: "Installed plugins",
  installedPageDescription: "Update or remove the plugins this OpenCode loads",
  checkUpdates: "Check for updates",
  installedSummary: "{n} installed",
  installedSummaryOne: "1 installed",
  updatesSummary: "{n} with updates",
  updatesSummaryOne: "1 with an update",
  upToDate: "All up to date",
  updateAllCount: "Update all ({n})",
  groupGlobal: "All projects",
  groupProject: "This project · {project}",
  browseMarket: "Browse the Plugin Market",
  search: "Search by name or what it does",
  searchLabel: "Search plugins",
  filterLabel: "Show",
  filterAll: "All plugins",
  filterInstalled: "Installed",
  filterUpdates: "Updates",
  categoryLabel: "Category",
  allCategories: "All categories",
  compatLabel: "OpenCode version",
  compatAll: "Any version",
  compatV2: "OpenCode 2",
  compatV1: "OpenCode 1",
  compatDesktop: "Desktop app",
  sortLabel: "Sort by",
  sortScore: "Ranking",
  sortDownloads: "Monthly downloads",
  sortStars: "Stars",
  sortUpdated: "Recently updated",
  sortName: "Name",
  layoutLabel: "Layout",
  layoutList: "List",
  layoutGrid: "Cards",
  count: "{n} plugins",
  countOne: "1 plugin",
  prev: "Previous",
  next: "Next",
  pageOf: "Page {page} of {pages}",
  refresh: "Reload the catalog",
  loading: "Loading the OpenDock catalog…",
  unreachable: "Cannot load OpenDock",
  retry: "Try again",
  noneSearch: "No plugin matches “{query}”.",
  noneFilter: "No plugin matches these filters.",
  noneInstalled: "No package plugins are installed yet.",
  noneUpdates: "Every installed plugin is up to date.",
  updateAll: "Update all",
  fromOpenDock: "Data from opendock.net, refreshed daily.",
  tagOfficial: "Official",
  tagInstalled: "Installed",
  tagUpdate: "Update available",
  tagFailed: "Failed to load",
  tagPending: "Waiting to install",
  tagTerminal: "Terminal only",
  tagProject: "This project",
  tagNotListed: "Not on OpenDock",
  tagDeprecated: "Deprecated",
  tagArchived: "Archived",
  v1Only: "OpenCode 1 only",
  perMonth: "/mo",
  back: "All plugins",
  install: "Install",
  installGlobal: "Install for all projects",
  installProject: "Install only in {project}",
  installed: "Installed",
  details: "Details",
  update: "Update",
  remove: "Remove",
  removeProject: "Remove from this project",
  tuiOnly: "Only has a terminal part: it works when you run OpenCode in a terminal and changes nothing in this app. Installs for all projects.",
  author: "Author",
  about: "About",
  status: "Status",
  versions: "Recent versions",
  links: "Links",
  readmeLanguage: "README in {language}",
  noReadme: "This package has no README. Its source repository or npm page shows how to use it.",
  readmeOlderSite: "This OpenDock site sends no README here. Open the plugin page to read it.",
  notListed: "OpenDock does not list this plugin, so there are no details to show. You can still remove it here.",
  stars: "Stars",
  downloads: "Downloads / month",
  score: "Score",
  category: "Category",
  version: "Version",
  license: "License",
  forks: "Forks",
  issues: "Open issues",
  created: "Created",
  updated: "Updated",
  installedAs: "Installed",
  scopeProject: "this project",
  scopeGlobal: "all projects",
  failedToLoad: "failed to load",
  pending: "waiting to install",
  linkPage: "OpenDock page",
  linkNpm: "npm",
  linkSource: "Source",
  linkHomepage: "Homepage",
  authorPlugins: "Plugins",
  authorCompany: "Company",
  authorLocation: "Location",
  authorGithub: "GitHub profile",
  authorNpm: "npm profile",
  authorOlderSite: "This OpenDock site has no author pages yet.",
  compatYes: "Works with OpenCode 2.",
  compatUnknown: "Does not say it supports OpenCode 2, so it may not load.",
  compatNo: "Written for OpenCode 1 only: OpenCode 2 does not load it.",
  unknownTitle: "Install {name} anyway?",
  unknownBody: "It does not declare OpenCode 2 support, so it may fail to load.",
  confirmRemoveTitle: "Remove {name}?",
  confirmRemoveBody: "OpenCode stops loading it once its config reloads.",
  installing: "Installing {name}…",
  installedToast: "Installed {name}",
  removing: "Removing {name}…",
  removed: "Removed {name}",
  updating: "Updating {name}…",
  updated_: "Updated {name}",
  updatingAll: "Updating plugins…",
  updatedAll: "Plugins updated",
  failed: "Failed",
  noServer: "No OpenCode server is available",
};

/** @type {typeof EN} */
const ZH = {
  pageDescription: "浏览 OpenDock 上的所有 OpenCode 插件，安装、更新或卸载",
  pageTitle: "插件市场",
  commandTitle: "浏览 OpenDock 插件",
  commandDescription: "搜索 OpenDock 插件市场",
  commandInstalled: "已安装的插件（OpenDock）",
  commandInstalledDescription: "更新或卸载 OpenCode 加载的插件",
  installedPageTitle: "已安装插件",
  installedPageDescription: "更新或卸载这个 OpenCode 加载的插件",
  checkUpdates: "检查更新",
  installedSummary: "已安装 {n} 个",
  installedSummaryOne: "已安装 1 个",
  updatesSummary: "{n} 个有更新",
  updatesSummaryOne: "1 个有更新",
  upToDate: "全部已是最新",
  updateAllCount: "全部更新（{n}）",
  groupGlobal: "所有项目",
  groupProject: "本项目 · {project}",
  browseMarket: "去插件市场看看",
  search: "按名称或功能搜索",
  searchLabel: "搜索插件",
  filterLabel: "显示",
  filterAll: "全部插件",
  filterInstalled: "已安装",
  filterUpdates: "可更新",
  categoryLabel: "分类",
  allCategories: "全部分类",
  compatLabel: "OpenCode 版本",
  compatAll: "全部版本",
  compatV2: "支持 OpenCode 2",
  compatV1: "支持 OpenCode 1",
  compatDesktop: "有桌面界面",
  sortLabel: "排序",
  sortScore: "综合排名",
  sortDownloads: "月下载量",
  sortStars: "星标数",
  sortUpdated: "最近更新",
  sortName: "名称",
  layoutLabel: "布局",
  layoutList: "列表",
  layoutGrid: "卡片",
  count: "{n} 个插件",
  countOne: "1 个插件",
  prev: "上一页",
  next: "下一页",
  pageOf: "第 {page} / {pages} 页",
  refresh: "重新加载插件目录",
  loading: "正在加载 OpenDock 插件目录…",
  unreachable: "无法加载 OpenDock",
  retry: "重试",
  noneSearch: "没有插件匹配“{query}”。",
  noneFilter: "没有符合这些筛选条件的插件。",
  noneInstalled: "还没有安装任何插件包。",
  noneUpdates: "已安装的插件都是最新版。",
  updateAll: "全部更新",
  fromOpenDock: "数据来自 opendock.net，每天更新。",
  tagOfficial: "官方",
  tagInstalled: "已安装",
  tagUpdate: "有更新",
  tagFailed: "加载失败",
  tagPending: "等待安装",
  tagTerminal: "仅终端",
  tagProject: "当前项目",
  tagNotListed: "不在 OpenDock 上",
  tagDeprecated: "已弃用",
  tagArchived: "已归档",
  v1Only: "只支持 OpenCode 1",
  perMonth: "/月",
  back: "全部插件",
  install: "安装",
  installGlobal: "安装到所有项目",
  installProject: "只安装到 {project}",
  installed: "已安装",
  details: "详情",
  update: "更新",
  remove: "卸载",
  removeProject: "从当前项目卸载",
  tuiOnly: "只有终端部分：在终端里运行 OpenCode 时才起作用，对桌面版没有影响。只能安装到所有项目。",
  author: "作者",
  about: "概况",
  status: "状态",
  versions: "最近版本",
  links: "链接",
  readmeLanguage: "README（{language}）",
  noReadme: "这个包没有 README，用法请看它的源码仓库或 npm 页面。",
  readmeOlderSite: "这个 OpenDock 网站没有发来 README，可以打开插件页面阅读。",
  notListed: "OpenDock 没有收录这个插件，所以没有详情可看。仍然可以在这里卸载。",
  stars: "星标",
  downloads: "每月下载",
  score: "评分",
  category: "分类",
  version: "版本",
  license: "许可证",
  forks: "Fork",
  issues: "未关闭 issue",
  created: "创建于",
  updated: "更新于",
  installedAs: "已安装",
  scopeProject: "当前项目",
  scopeGlobal: "所有项目",
  failedToLoad: "加载失败",
  pending: "等待安装",
  linkPage: "OpenDock 页面",
  linkNpm: "npm",
  linkSource: "源码",
  linkHomepage: "主页",
  authorPlugins: "插件",
  authorCompany: "公司",
  authorLocation: "所在地",
  authorGithub: "GitHub 主页",
  authorNpm: "npm 主页",
  authorOlderSite: "这个 OpenDock 网站还没有作者页面。",
  compatYes: "支持 OpenCode 2。",
  compatUnknown: "没有声明支持 OpenCode 2，可能加载不了。",
  compatNo: "只支持 OpenCode 1，OpenCode 2 不会加载它。",
  unknownTitle: "仍然安装 {name}？",
  unknownBody: "它没有声明支持 OpenCode 2，装上后可能加载失败。",
  confirmRemoveTitle: "卸载 {name}？",
  confirmRemoveBody: "配置重新加载后，OpenCode 就不再加载它。",
  installing: "正在安装 {name}…",
  installedToast: "已安装 {name}",
  removing: "正在卸载 {name}…",
  removed: "已卸载 {name}",
  updating: "正在更新 {name}…",
  updated_: "已更新 {name}",
  updatingAll: "正在更新插件…",
  updatedAll: "插件已更新",
  failed: "失败",
  noServer: "没有可用的 OpenCode 服务器",
};

/** @type {typeof EN} */
const ZH_TW = {
  ...ZH,
  pageDescription: "瀏覽 OpenDock 上的所有 OpenCode 外掛，安裝、更新或移除",
  pageTitle: "外掛市集",
  commandTitle: "瀏覽 OpenDock 外掛",
  commandDescription: "搜尋 OpenDock 外掛市集",
  commandInstalled: "已安裝的外掛（OpenDock）",
  commandInstalledDescription: "更新或移除 OpenCode 載入的外掛",
  installedPageTitle: "已安裝外掛",
  installedPageDescription: "更新或移除這個 OpenCode 載入的外掛",
  checkUpdates: "檢查更新",
  installedSummary: "已安裝 {n} 個",
  installedSummaryOne: "已安裝 1 個",
  updatesSummary: "{n} 個有更新",
  updatesSummaryOne: "1 個有更新",
  upToDate: "全部已是最新",
  updateAllCount: "全部更新（{n}）",
  groupGlobal: "所有專案",
  groupProject: "本專案 · {project}",
  browseMarket: "去外掛市集看看",
  search: "依名稱或功能搜尋",
  searchLabel: "搜尋外掛",
  filterLabel: "顯示",
  filterAll: "全部外掛",
  categoryLabel: "分類",
  allCategories: "全部分類",
  compatAll: "全部版本",
  compatV2: "支援 OpenCode 2",
  compatV1: "支援 OpenCode 1",
  compatDesktop: "有桌面介面",
  sortScore: "綜合排名",
  sortDownloads: "月下載量",
  sortStars: "星標數",
  sortUpdated: "最近更新",
  sortName: "名稱",
  layoutLabel: "版面",
  layoutList: "清單",
  count: "{n} 個外掛",
  countOne: "1 個外掛",
  prev: "上一頁",
  next: "下一頁",
  pageOf: "第 {page} / {pages} 頁",
  refresh: "重新載入外掛目錄",
  loading: "正在載入 OpenDock 外掛目錄…",
  unreachable: "無法載入 OpenDock",
  retry: "重試",
  noneSearch: "沒有外掛符合「{query}」。",
  noneFilter: "沒有符合這些篩選條件的外掛。",
  noneInstalled: "還沒有安裝任何外掛套件。",
  noneUpdates: "已安裝的外掛都是最新版。",
  updateAll: "全部更新",
  fromOpenDock: "資料來自 opendock.net，每天更新。",
  tagOfficial: "官方",
  tagUpdate: "有更新",
  tagFailed: "載入失敗",
  tagPending: "等待安裝",
  tagTerminal: "僅終端",
  tagProject: "目前專案",
  tagNotListed: "不在 OpenDock 上",
  tagDeprecated: "已棄用",
  tagArchived: "已封存",
  v1Only: "只支援 OpenCode 1",
  back: "全部外掛",
  install: "安裝",
  installGlobal: "安裝到所有專案",
  installProject: "只安裝到 {project}",
  installed: "已安裝",
  details: "詳情",
  update: "更新",
  remove: "移除",
  removeProject: "從目前專案移除",
  tuiOnly: "只有終端部分：在終端裡執行 OpenCode 時才有作用，對桌面版沒有影響。只能安裝到所有專案。",
  about: "概況",
  status: "狀態",
  versions: "最近版本",
  links: "連結",
  noReadme: "這個套件沒有 README，用法請看它的原始碼儲存庫或 npm 頁面。",
  readmeOlderSite: "這個 OpenDock 網站沒有傳來 README，可以打開外掛頁面閱讀。",
  notListed: "OpenDock 沒有收錄這個外掛，所以沒有詳細資料。仍然可以在這裡移除。",
  downloads: "每月下載",
  category: "分類",
  version: "版本",
  license: "授權",
  issues: "未關閉 issue",
  created: "建立於",
  updated: "更新於",
  installedAs: "已安裝",
  scopeProject: "目前專案",
  scopeGlobal: "所有專案",
  failedToLoad: "載入失敗",
  pending: "等待安裝",
  linkPage: "OpenDock 頁面",
  linkSource: "原始碼",
  linkHomepage: "首頁",
  authorPlugins: "外掛",
  authorCompany: "公司",
  authorLocation: "所在地",
  authorOlderSite: "這個 OpenDock 網站還沒有作者頁面。",
  compatYes: "支援 OpenCode 2。",
  compatUnknown: "沒有宣告支援 OpenCode 2，可能載入不了。",
  compatNo: "只支援 OpenCode 1，OpenCode 2 不會載入它。",
  unknownTitle: "仍然安裝 {name}？",
  unknownBody: "它沒有宣告支援 OpenCode 2，裝上後可能載入失敗。",
  confirmRemoveTitle: "移除 {name}？",
  confirmRemoveBody: "設定重新載入後，OpenCode 就不再載入它。",
  installing: "正在安裝 {name}…",
  installedToast: "已安裝 {name}",
  removing: "正在移除 {name}…",
  removed: "已移除 {name}",
  updating: "正在更新 {name}…",
  updated_: "已更新 {name}",
  updatingAll: "正在更新外掛…",
  updatedAll: "外掛已更新",
  failed: "失敗",
  noServer: "沒有可用的 OpenCode 伺服器",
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

/** Which OpenCode a plugin must work with; the same rule as the website's filter (lib/data.ts). @param {CatalogEntry} p @param {Compat} c */
const fitsCompat = (p, c) => (c === "all" ? true : c === "desktop" ? !!p.desktop : p.opencode === c || p.opencode === "both");

/** @type {Record<Exclude<Sort, "score">, (a: CatalogEntry, b: CatalogEntry) => number>} */
const ORDER = {
  downloads: (a, b) => (b.downloadsMonth ?? -1) - (a.downloadsMonth ?? -1),
  stars: (a, b) => b.stars - a.stars,
  updated: (a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""),
  name: (a, b) => a.name.replace(/^@/, "").localeCompare(b.name.replace(/^@/, "")),
};

/** A package with only a TUI part goes in the global cli.json (src/service.ts isTuiOnly). @param {{ surfaces?: string[] }} p */
const tuiOnly = (p) => p.surfaces?.length === 1 && p.surfaces[0] === "tui";

/** Owners that have an author page: the website's `authorSlug` rule. CI names such as "GitHub Actions" have none. @param {string | null | undefined} owner */
const hasAuthorPage = (owner) => !!owner && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(owner);

/** Twice the largest avatar drawn (an author's page). One size everywhere: each size is a picture of its own to download. */
const AVATAR_PX = 128;
/** GitHub avatars take a size; other hosts get the URL as is. @param {string} url */
const avatarUrl = (url) => (/^https:\/\/avatars\.githubusercontent\.com\//.test(url) ? `${url}${url.includes("?") ? "&" : "?"}s=${AVATAR_PX}` : url);

/** @param {unknown} error */
const messageOf = (error) => (error instanceof Error ? error.message : String(error));

/** An OpenDock site older than this plugin answers new endpoints with its plain 404 page. @param {string} message */
const fromOlderSite = (message) => /OpenDock answered 404/.test(message);

/** The last path segment of a folder. @param {string} dir */
const baseName = (dir) => dir.split(/[\\/]/).filter(Boolean).pop() ?? dir;

/** @param {string | null | undefined} url */
const external = (url) => !!url && /^(https?:|mailto:)/i.test(url);

// --- README: OpenDock sends it as sanitized HTML (apps/web/lib/readme.ts, marked's output); the host draws
// Markdown. The tags that sanitizer lets through are turned back into Markdown here. ------------------------

const ENTITIES = /** @type {Record<string, string>} */ ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", "#39": "'" });

/** @param {string} s */
function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** @typedef {{ tag: string; attrs: Record<string, string>; children: HtmlNode[] } | string} HtmlNode */

const VOID = new Set(["img", "br", "hr", "source", "input", "wbr"]);
/** Tags that close an open `<p>` or `<li>` when they start, as HTML parsers do. */
const BLOCK = new Set(["p", "div", "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6", "pre", "blockquote", "table", "details", "hr"]);

/** @param {string} raw */
function parseAttrs(raw) {
  /** @type {Record<string, string>} */
  const attrs = {};
  for (const m of raw.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return attrs;
}

/** A forgiving tree of the README's HTML. @param {string} html @returns {HtmlNode[]} */
function parseHtml(html) {
  /** @type {{ tag: string; attrs: Record<string, string>; children: HtmlNode[] }} */
  const root = { tag: "#root", attrs: {}, children: [] };
  const stack = [root];
  const top = () => stack[stack.length - 1];
  const re = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9]*)([^>]*)>|[^<]+|</g;
  for (const m of html.matchAll(re)) {
    const token = m[0];
    if (token.startsWith("<!--")) continue;
    if (!m[1]) {
      top().children.push(decodeEntities(token));
      continue;
    }
    const tag = m[1].toLowerCase();
    if (token.startsWith("</")) {
      const at = stack.map((n) => n.tag).lastIndexOf(tag);
      if (at > 0) stack.length = at;
      continue;
    }
    if (BLOCK.has(tag) && (top().tag === "p" || (tag === "li" && top().tag === "li"))) stack.pop();
    const node = { tag, attrs: parseAttrs(m[2]), children: /** @type {HtmlNode[]} */ ([]) };
    top().children.push(node);
    if (!VOID.has(tag) && !/\/\s*$/.test(m[2])) stack.push(node);
  }
  return root.children;
}

/** Characters Markdown would read as formatting. @param {string} s */
const escapeMd = (s) => s.replace(/([\\`*_[\]<>|])/g, "\\$1");

/** @param {HtmlNode} n @returns {string} */
const textOf = (n) => (typeof n === "string" ? n : n.children.map(textOf).join(""));

/** @param {string} url */
const mdUrl = (url) => url.replace(/[()\s]/g, (c) => encodeURIComponent(c));

/** Inline content, whitespace folded. @param {HtmlNode[]} nodes @returns {string} */
function inline(nodes) {
  let out = "";
  for (const n of nodes) {
    if (typeof n === "string") {
      out += escapeMd(n.replace(/\s+/g, " "));
      continue;
    }
    const inner = () => inline(n.children);
    switch (n.tag) {
      case "strong":
      case "b": {
        const s = inner().trim();
        out += s ? `**${s}**` : "";
        break;
      }
      case "em":
      case "i": {
        const s = inner().trim();
        out += s ? `*${s}*` : "";
        break;
      }
      case "del":
      case "s":
        out += `~~${inner()}~~`;
        break;
      case "code": {
        const s = textOf(n);
        const fence = s.includes("`") ? "``" : "`";
        out += `${fence}${fence === "``" ? " " : ""}${s}${fence === "``" ? " " : ""}${fence}`;
        break;
      }
      case "br":
        out += "  \n";
        break;
      case "img":
        // The host's Markdown draws no remote image: one inside text keeps its words. Paragraphs of
        // images alone are drawn as images (imageRun).
        if (n.attrs.alt) out += escapeMd(n.attrs.alt);
        break;
      case "picture": {
        const img = n.children.find((c) => typeof c !== "string" && c.tag === "img");
        if (img) out += inline([img]);
        break;
      }
      case "a": {
        const href = n.attrs.href ?? "";
        const label = inner().trim();
        // In-page anchors have nowhere to go here: their text stays.
        if (external(href)) out += `[${label || escapeMd(href)}](${mdUrl(href)})`;
        else out += label;
        break;
      }
      case "source":
        break;
      default:
        out += blockish(n) ? ` ${block([n]).trim()} ` : inner();
    }
  }
  return out;
}

/** @typedef {{ src: string; alt: string; href: string | null; width: number | null; height: number | null }} ReadmeImage */

/** The images of a paragraph that holds nothing else (badges, screenshots, a logo), or null. @param {HtmlNode[]} nodes @returns {ReadmeImage[] | null} */
function imageRun(nodes) {
  /** @type {ReadmeImage[]} */
  const out = [];
  /** @param {HtmlNode} n @param {string | null} href @returns {boolean} */
  const take = (n, href) => {
    if (typeof n === "string") return !n.trim();
    if (n.tag === "br" || n.tag === "source") return true;
    if (n.tag === "img") {
      const width = Number.parseInt(n.attrs.width ?? "", 10);
      const height = Number.parseInt(n.attrs.height ?? "", 10);
      if (external(n.attrs.src)) out.push({ src: n.attrs.src, alt: n.attrs.alt ?? "", href, width: width > 0 ? width : null, height: height > 0 ? height : null });
      return true;
    }
    if (n.tag === "picture") return n.children.every((c) => take(c, href));
    if (n.tag === "a" && !href) return n.children.every((c) => take(c, external(n.attrs.href) ? n.attrs.href : null));
    return false;
  };
  return nodes.every((n) => take(n, null)) && out.length ? out : null;
}

/** Image runs found while converting, by index (`@@odimg:<n>@@` lines in the Markdown). @type {ReadmeImage[][] | null} */
let imageRuns = null;

/** @param {HtmlNode} n */
const blockish = (n) => typeof n !== "string" && (BLOCK.has(n.tag) || n.tag === "summary");

/** @param {string} text @param {string} prefix @param {string} [first] */
const indent = (text, prefix, first = prefix) =>
  text
    .split("\n")
    .map((line, i) => (line ? (i === 0 ? first : prefix) + line : line))
    .join("\n");

/** @param {{ tag: string; attrs: Record<string, string>; children: HtmlNode[] }} table */
function tableMd(table) {
  /** @type {{ cells: string[]; head: boolean; aligns: string[] }[]} */
  const rows = [];
  /** @param {HtmlNode} n */
  const walk = (n) => {
    if (typeof n === "string") return;
    if (n.tag === "tr") {
      const cells = n.children.filter((c) => typeof c !== "string" && (c.tag === "th" || c.tag === "td"));
      rows.push({
        cells: cells.map((c) => inline(typeof c === "string" ? [] : c.children).replace(/\n/g, " ").trim()),
        head: cells.some((c) => typeof c !== "string" && c.tag === "th"),
        aligns: cells.map((c) => (typeof c === "string" ? "" : c.attrs.align ?? "")),
      });
      return;
    }
    n.children.forEach(walk);
  };
  walk(table);
  if (!rows.length) return "";
  const width = Math.max(...rows.map((r) => r.cells.length));
  const line = (/** @type {string[]} */ cells) => `| ${Array.from({ length: width }, (_, i) => cells[i] ?? "").join(" | ")} |`;
  const head = rows[0];
  const rule = Array.from({ length: width }, (_, i) => {
    const a = head.aligns[i];
    return a === "center" ? ":---:" : a === "right" ? "---:" : a === "left" ? ":---" : "---";
  });
  return [line(head.cells), `| ${rule.join(" | ")} |`, ...rows.slice(1).map((r) => line(r.cells))].join("\n");
}

/** Block content: paragraphs, headings, lists, code, quotes, tables. @param {HtmlNode[]} nodes @returns {string} */
function block(nodes) {
  /** @type {string[]} */
  const parts = [];
  /** @type {HtmlNode[]} */
  let run = [];
  const flush = () => {
    const s = inline(run).replace(/[ \t]+\n/g, "  \n").trim();
    if (s) parts.push(s);
    run = [];
  };
  for (const n of nodes) {
    if (typeof n === "string" || !blockish(n)) {
      run.push(n);
      continue;
    }
    flush();
    const tag = n.tag;
    if (/^h[1-6]$/.test(tag)) parts.push(`${"#".repeat(Number(tag[1]))} ${inline(n.children).trim()}`);
    else if (tag === "p" || tag === "div") {
      const images = imageRuns ? imageRun(n.children) : null;
      if (images && imageRuns) {
        parts.push(`@@odimg:${imageRuns.length}@@`);
        imageRuns.push(images);
      } else parts.push(block(n.children));
    }
    else if (tag === "hr") parts.push("---");
    else if (tag === "pre") {
      const code = n.children.find((c) => typeof c !== "string" && c.tag === "code");
      const lang = code && typeof code !== "string" ? /language-([\w+-]+)/.exec(code.attrs.class ?? "")?.[1] ?? "" : "";
      const text = textOf(n).replace(/\n$/, "");
      const fence = text.includes("```") ? "````" : "```";
      parts.push(`${fence}${lang}\n${text}\n${fence}`);
    } else if (tag === "blockquote") parts.push(indent(block(n.children), "> ").replace(/^$/gm, ">"));
    else if (tag === "ul" || tag === "ol") {
      let i = Number(n.attrs.start) || 1;
      const items = n.children.filter((c) => typeof c !== "string" && c.tag === "li");
      parts.push(
        items
          .map((li) => {
            const marker = tag === "ol" ? `${i++}. ` : "- ";
            const body = block(typeof li === "string" ? [] : li.children).replace(/\n\n+/g, "\n") || " ";
            return indent(body, " ".repeat(marker.length), marker);
          })
          .join("\n"),
      );
    } else if (tag === "table") parts.push(tableMd(n));
    else if (tag === "details") parts.push(block(n.children));
    else if (tag === "summary") parts.push(`**${inline(n.children).trim()}**`);
    else if (tag === "li") parts.push(`- ${block(n.children)}`);
  }
  flush();
  return parts.filter(Boolean).join("\n\n");
}

/** @typedef {{ markdown: string } | { images: ReadmeImage[] }} ReadmePart */

/** The README's HTML as Markdown for `ui.markdown`, cut where a paragraph is images alone. @param {string} html @returns {ReadmePart[]} */
function readmeParts(html) {
  /** @type {ReadmeImage[][]} */
  const runs = [];
  imageRuns = runs;
  let markdown;
  try {
    markdown = block(parseHtml(html)).replace(/\n{3,}/g, "\n\n").trim();
  } finally {
    imageRuns = null;
  }
  /** @type {ReadmePart[]} */
  const parts = [];
  markdown.split(/^@@odimg:(\d+)@@$/m).forEach((piece, i) => {
    if (i % 2) parts.push({ images: runs[Number(piece)] });
    else if (piece.trim()) parts.push({ markdown: piece.trim() });
  });
  return parts;
}

// --- Styles, frozen once (the host decodes them once). -------------------------------------------------

const NAME = Object.freeze({ size: 14, weight: "medium", truncate: true });
const BODY = Object.freeze({ size: 13, lineHeight: 19, color: "text-base", wrap: true });
const WEAK = Object.freeze({ size: 13, lineHeight: 19, color: "text-weak", wrap: true });
const MINOR = Object.freeze({ size: 12, color: "text-weaker" });
const MONO = Object.freeze({ size: 12, color: "text-weak", mono: true, selectable: true });
const HEADING = Object.freeze({ size: 12, weight: "semibold", color: "text-weak" });
const ROW = Object.freeze({ gap: 12, px: 12, py: 10, radius: 8, align: "center", hover: "surface-hover", press: "surface-press", cursor: "pointer" });
const CARD = Object.freeze({ gap: 8, pad: 14, radius: 10, border: "border-weak", fill: "surface-1", hover: "surface-hover", press: "surface-press", cursor: "pointer" });
const TAGS = Object.freeze({ gap: 6, align: "center", wrap: true });
const BUTTONS = Object.freeze({ gap: 8, wrap: true, align: "center" });
const FACT = Object.freeze({ gap: 12, py: 3, align: "start", justify: "between" });
const SIDE = Object.freeze({ gap: 18, w: 240, shrink: false });
/** @type {Color[]} */
const AVATAR_TILES = ["avatar-orange", "avatar-yellow", "avatar-cyan", "avatar-green", "avatar-red", "avatar-pink", "avatar-blue", "avatar-purple"];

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
  /** @type {Map<string, CatalogEntry>} */
  let byName = new Map();
  /** @type {string | undefined} */
  let catalogError;
  let catalogLocale = "";
  let loading = false;
  /** @type {Map<string, InstalledPlugin>} */
  let installed = new Map();
  /** @type {Filter} */
  let filter = "all";
  let category = "";
  /** @type {Compat} */
  let compat = "all";
  let page = 0;
  // What each Settings page has open above its list. They are apart, so "back" returns to the page a
  // plugin was opened from. Only one page is on screen: `at` is the one drawn last.
  /** @type {{ market: View[]; installed: View[] }} */
  const stacks = { market: [], installed: [] };
  /** @type {keyof typeof stacks} */
  let at = "market";
  /** Plugin and author answers already fetched, by locale and name: going back shows them at once. */
  /** @type {Map<string, PluginDetail>} */
  const details = new Map();
  /** @type {Map<string, AuthorDetail>} */
  const authors = new Map();
  /** @type {Map<string, string>} */
  const failures = new Map();
  /** README parts, converted once per plugin answer. @type {WeakMap<object, ReadmePart[]>} */
  const readmes = new WeakMap();
  /** The name of the plugin being changed now (or `*` for every update): one change at a time. @type {string | undefined} */
  let busy;

  async function loadCatalog(refresh = false) {
    if (loading) return;
    loading = true;
    catalogError = undefined;
    changed.Fire();
    const wanted = locale();
    try {
      catalog = /** @type {Catalog} */ (await rpc("catalog", { locale: wanted, refresh }));
      byName = new Map(catalog.plugins.map((p) => [p.name, p]));
      catalogLocale = wanted;
      if (refresh) {
        details.clear();
        authors.clear();
        failures.clear();
      }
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
  const detailKey = (name) => `${locale()}|plugin|${name}`;
  /** @param {string} login */
  const authorKey = (login) => `${locale()}|author|${login.toLowerCase()}`;

  /** @param {string} name */
  async function loadDetail(name) {
    const key = detailKey(name);
    if (details.has(key)) return;
    failures.delete(key);
    try {
      details.set(key, /** @type {PluginDetail} */ (await rpc("plugin", { name, locale: locale(), readme: true })));
    } catch (error) {
      failures.set(key, messageOf(error));
    }
    changed.Fire();
  }

  /** @param {string} login */
  async function loadAuthor(login) {
    const key = authorKey(login);
    if (authors.has(key)) return;
    failures.delete(key);
    try {
      authors.set(key, /** @type {AuthorDetail} */ (await rpc("author", { login, locale: locale() })));
    } catch (error) {
      const text = messageOf(error);
      failures.set(key, fromOlderSite(text) ? t("authorOlderSite") : text);
    }
    changed.Fire();
  }

  function start() {
    if (started) return;
    started = true;
    void loadCatalog().then(checkUpdates);
  }

  /** @param {View} view */
  function push(view) {
    stacks[at] = [...stacks[at], view];
    if (view.kind === "plugin") void loadDetail(view.name);
    else void loadAuthor(view.login);
    changed.Fire();
  }
  /** @param {string} name */
  const openPlugin = (name) => push({ kind: "plugin", name });
  /** @param {string} login */
  const openAuthor = (login) => push({ kind: "author", login });
  function back() {
    stacks[at] = stacks[at].slice(0, -1);
    changed.Fire();
  }
  /** What the back button returns to: the page underneath, or the list. */
  const backLabel = () => {
    const under = stacks[at].at(-2);
    return under?.kind === "author" ? under.login : under?.kind === "plugin" ? under.name : at === "installed" ? t("installedPageTitle") : t("back");
  };

  /**
   * Runs one change with a toast that says what is happening, then lists what is installed again.
   * @param {string} name @param {string} doing @param {string} done @param {() => Promise<unknown>} work
   */
  async function run(name, doing, done, work) {
    busy = name;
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

  // The interface language changed: the catalog's descriptions and category names follow it.
  I18n.Changed.Connect(() => {
    if (catalog && catalogLocale !== locale()) void loadCatalog();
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
      if (started) relistSoon();
    });
  }
  // A failed first load: try again when the window comes back.
  ctx.FocusChanged.Connect((gained) => {
    if (gained && started && !catalog && !loading) void loadCatalog().then(loadInstalled);
  });
  prefs.Changed?.Connect?.(() => changed.Fire());

  // --- Drawing: shared parts. ---------------------------------------------------------------------------

  // Pictures (avatars, README images). OpenCode Desktop does not fetch a remote image for a package
  // plugin, so the server part does (the `images` RPC) and hands back data URLs, which the Images service
  // loads. A drawing is memoized, so the images it drew are listed and their states read in the render:
  // one landing (or failing) redraws the page and its row.
  /** @type {ImageId[]} */
  let drawnImages = [];
  /** URL → data URL; null when it cannot be had; the URL itself when the server cannot fetch (loaded directly). @type {Map<string, string | null>} */
  const pictures = new Map();
  const PICTURES_PER_CALL = 40;
  // Asked for apart: an avatar does not wait for a README's large pictures.
  /** @typedef {{ wanted: Set<string>; asking: boolean; timer: ReturnType<typeof setTimeout> | undefined }} PictureQueue */
  /** @type {PictureQueue} */
  const avatarQueue = { wanted: new Set(), asking: false, timer: undefined };
  /** @type {PictureQueue} */
  const readmeQueue = { wanted: new Set(), asking: false, timer: undefined };

  /** @param {PictureQueue} queue */
  async function askPictures(queue) {
    queue.timer = undefined;
    if (queue.asking || !queue.wanted.size) return;
    queue.asking = true;
    const urls = [...queue.wanted].slice(0, PICTURES_PER_CALL);
    try {
      const out = /** @type {{ images?: Record<string, string>; failed?: string[] }} */ (await rpc("images", { urls }));
      if (!out.images || typeof out.images !== "object") throw new Error("no images");
      for (const url of urls) {
        const data = out.images[url];
        if (typeof data === "string") pictures.set(url, data);
        else if (out.failed?.includes(url)) pictures.set(url, null);
        else continue; // over the answer's budget: asked again
        queue.wanted.delete(url);
      }
    } catch {
      // An older server part, or none: let the host try them itself.
      for (const url of urls) {
        pictures.set(url, url);
        queue.wanted.delete(url);
      }
    } finally {
      queue.asking = false;
    }
    changed.Fire();
    if (queue.wanted.size) queue.timer = setTimeout(() => void askPictures(queue), 0);
  }

  /** Has the server fetch a picture, unless it is here or on its way. @param {string} src @param {PictureQueue} queue */
  function wantPicture(src, queue) {
    if (pictures.has(src) || queue.wanted.has(src)) return;
    queue.wanted.add(src);
    if (!queue.timer && !queue.asking) queue.timer = setTimeout(() => void askPictures(queue), 0);
  }

  // Asked again on every drawing: the same source is the same image, and an image nothing draws any more
  // may be let go by the host. Undefined while the picture is on its way or cannot be had.
  /** @param {string} src @param {PictureQueue} [queue] @returns {ImageId | undefined} */
  const imageOf = (src, queue = readmeQueue) => {
    if (!/^https:/i.test(src)) return Images.Load(src);
    const data = pictures.get(src);
    if (data) return Images.Load(data);
    wantPicture(src, queue);
    return undefined;
  };
  /** "l" loaded, "f" failed, "-" loading or none. @param {string | null | undefined} src */
  const avatarStatus = (src) => {
    if (!src) return "-";
    const image = imageOf(avatarUrl(src), avatarQueue);
    if (image === undefined) return pictures.get(avatarUrl(src)) === null ? "f" : "-";
    drawnImages.push(image);
    const status = Images.State(image).status;
    return status === "loaded" ? "l" : status === "failed" ? "f" : "-";
  };

  /** The plugin's mark: its owner's avatar, as on the website, or its first letter on a tile. @param {string | null | undefined} src @param {string} name @param {number} size @param {string} key */
  function avatar(src, name, size, key) {
    const letter = (name.replace(/^@[^/]+\//, "").match(/[a-z0-9]/i)?.[0] ?? "?").toUpperCase();
    let hash = 0;
    for (const c of name) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
    const tile = ui.box(
      { key: `${key}-letter`, w: size, h: size, radius: Math.round(size / 4), fill: AVATAR_TILES[hash % AVATAR_TILES.length], center: true, shrink: false },
      [ui.text(letter, { size: Math.round(size * 0.45), weight: "semibold", color: "avatar-text" }, { key: "letter" })],
    );
    if (!src) return tile;
    const image = imageOf(avatarUrl(src), avatarQueue);
    if (image === undefined) return tile;
    drawnImages.push(image);
    if (Images.State(image).status !== "loaded") return tile;
    return ui.image({ key, image, w: size, h: size, radius: Math.round(size / 4), fit: "cover", placeholder: "surface-2", shrink: false }, tile);
  }

  /** @param {CatalogEntry | PluginDetail} p @param {InstalledPlugin | undefined} mine @param {boolean} [grouped] listed under its scope already: no project tag */
  function tags(p, mine, grouped = false) {
    /** @type {UiNode[]} */
    const out = [];
    if (p.official) out.push(ui.badge({ key: "tag-official", text: t("tagOfficial"), variant: "accent" }));
    if (mine) {
      if (mine.status === "failed") out.push(ui.badge({ key: "tag-failed", text: t("tagFailed"), variant: "danger" }));
      else if (mine.status === "configured" && !mine.cli) out.push(ui.badge({ key: "tag-pending", text: t("tagPending"), variant: "neutral" }));
      else if (mine.outdated) out.push(ui.badge({ key: "tag-update", text: t("tagUpdate"), variant: "accent" }));
      else out.push(ui.badge({ key: "tag-installed", text: t("tagInstalled"), variant: "success" }));
      if (mine.project && !grouped) out.push(ui.badge({ key: "tag-project", text: t("tagProject"), variant: "subtle" }));
      if (!byName.has(p.name) && catalog) out.push(ui.badge({ key: "tag-unlisted", text: t("tagNotListed"), variant: "subtle" }));
    }
    if (tuiOnly(p) || mine?.cli) out.push(ui.badge({ key: "tag-terminal", text: t("tagTerminal"), variant: "subtle" }));
    if (p.installable === "no") out.push(ui.badge({ key: "tag-v1", text: t("v1Only"), variant: "warning" }));
    if (p.deprecated) out.push(ui.badge({ key: "tag-deprecated", text: t("tagDeprecated"), variant: "warning" }));
    else if (p.archived) out.push(ui.badge({ key: "tag-archived", text: t("tagArchived"), variant: "subtle" }));
    return out;
  }

  /** @param {CatalogEntry} p */
  const factsLine = (p, /** @type {string | undefined} */ hideOwner) => {
    const categoryName = catalog?.categories.find((c) => c.id === p.category)?.name ?? p.category;
    /** @type {UiRichItem[]} */
    const items = [{ text: [`★ ${compact(p.stars)}`, `↓ ${compact(p.downloadsMonth)}${t("perMonth")}`, categoryName].filter(Boolean).join(" · ") }];
    if (p.owner && p.owner.toLowerCase() !== hideOwner?.toLowerCase()) {
      items.push({ text: " · " });
      items.push(hasAuthorPage(p.owner) ? { text: p.owner, href: `opendock-author:${p.owner}`, color: "text-interactive" } : { text: p.owner });
    }
    return items;
  };

  /** An author link inside a rich text opens their page. @param {UiEvent} event */
  const onAuthorLink = (event) => {
    const href = /** @type {any} */ (event)?.href;
    if (typeof href === "string" && href.startsWith("opendock-author:")) openAuthor(href.slice("opendock-author:".length));
  };

  /** Install choices: every project, or only the open one (when there is one and the plugin can). @param {CatalogEntry | PluginDetail} p @param {string} key */
  async function installMenu(p, key) {
    if (!project || tuiOnly(p)) return void install(p, "global");
    const choice = await Menu.OpenAsync({
      anchorKey: key,
      items: [
        { id: "global", title: t("installGlobal") },
        { id: "project", title: t("installProject", { project: baseName(project.directory) }), detail: project.directory },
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

  /** The action at the end of a row or card: install, the installed menu, or why not. @param {CatalogEntry} p @param {InstalledPlugin | undefined} mine @param {string} key */
  function action(p, mine, key) {
    const working = busy === p.name || busy === "*";
    if (mine) {
      return ui.row({ key: `${key}-actions`, gap: 6, align: "center", shrink: false }, [
        mine.outdated
          ? ui.button({ key: `${key}-update`, text: t("update"), size: "small", variant: "contrast", loading: working, disabled: !!busy, onPress: () => void update([mine]) })
          : null,
        ui.button({
          key: `${key}-installed`,
          text: t("installed"),
          icon: "chevron-down",
          size: "small",
          variant: "outline",
          menuTrigger: true,
          disabled: !!busy,
          onPress: () => void installedMenu(mine, `${key}-installed`),
        }),
      ]);
    }
    if (p.installable === "no") return ui.text(t("v1Only"), MINOR, { key: `${key}-manual`, shrink: false });
    return ui.button({
      key: `${key}-install`,
      text: t("install"),
      icon: project && !tuiOnly(p) ? "chevron-down" : undefined,
      size: "small",
      variant: "outline",
      menuTrigger: !!project && !tuiOnly(p),
      loading: working,
      disabled: !!busy,
      onPress: () => void installMenu(p, `${key}-install`),
    });
  }

  /** A version string for `ui.each`: what a row or card draws besides the catalog entry. @param {CatalogEntry} p */
  const rowVersion = (p) => {
    const mine = installed.get(p.name);
    return [layout(), locale(), mine ? `${mine.status}:${mine.outdated}:${mine.project}` : "-", busy ?? "", project?.directory ?? "", byName.has(p.name), avatarStatus(p.avatar)].join("|");
  };

  /** @param {CatalogEntry} p @param {string | undefined} hideOwner */
  function row(p, hideOwner) {
    const mine = installed.get(p.name);
    const key = `p:${p.name}`;
    return ui.row(ROW, { key, w: "full", role: "button", label: p.name, onPress: () => openPlugin(p.name) }, [
      avatar(p.avatar, p.owner ?? p.name, 36, "avatar"),
      ui.col({ key: "main", grow: 1, shrink: true, gap: 3 }, [
        ui.row(TAGS, { key: "head" }, [ui.text(p.name, NAME, { key: "name" }), ...tags(p, mine)]),
        p.description ? ui.text(p.description, WEAK, { key: "description", maxLines: 2 }) : null,
        ui.rich(factsLine(p, hideOwner), MINOR, { key: "facts", onLink: onAuthorLink }),
      ]),
      action(p, mine, key),
    ]);
  }

  /** @param {CatalogEntry} p @param {string | undefined} hideOwner */
  function card(p, hideOwner) {
    const mine = installed.get(p.name);
    const key = `c:${p.name}`;
    return ui.col(CARD, { key, w: "full", minW: 0, shrink: true, role: "button", label: p.name, onPress: () => openPlugin(p.name) }, [
      ui.row({ key: "head", gap: 10, align: "center", w: "full" }, [
        avatar(p.avatar, p.owner ?? p.name, 36, "avatar"),
        ui.col({ key: "names", grow: 1, shrink: true, gap: 4 }, [ui.text(p.name, NAME, { key: "name" }), ui.row(TAGS, { key: "tags" }, tags(p, mine))]),
      ]),
      ui.text(p.description ?? "", WEAK, { key: "description", maxLines: 3, grow: 1 }),
      ui.row({ key: "foot", gap: 8, align: "center", w: "full", justify: "between" }, [
        ui.rich(factsLine(p, hideOwner), { size: 12, color: "text-weaker", truncate: true }, { key: "facts", onLink: onAuthorLink, grow: 1, shrink: true, minW: 0 }),
        action(p, mine, key),
      ]),
    ]);
  }

  /** A set of plugins in the chosen layout. @param {CatalogEntry[]} plugins @param {string} key @param {string} [hideOwner] */
  function plugins(plugins, key, hideOwner) {
    if (layout() === "grid") {
      return ui.box({ key: `${key}-grid`, cols: 2, gap: 10, w: "full" }, ui.each(plugins, "name", (p) => `card|${rowVersion(p)}`, (p) => card(p, hideOwner)));
    }
    return ui.col({ key: `${key}-rows`, gap: 2, w: "full" }, ui.each(plugins, "name", (p) => `row|${rowVersion(p)}`, (p) => row(p, hideOwner)));
  }

  /** @param {string} key @param {string} label @param {() => void} onBack */
  const backRow = (key, label, onBack) =>
    ui.row(BUTTONS, { key }, [ui.button({ key: "back", text: label, icon: "arrow-left", variant: "ghost", size: "small", onPress: onBack })]);

  /** @param {string} key @param {string} title @param {(UiNode | null)[]} children */
  const section = (key, title, children) => ui.col({ key, gap: 6, w: "full" }, [ui.text(title, HEADING, { key: "title" }), ...children]);

  /** @param {string} key @param {string} label @param {string} value */
  const fact = (key, label, value) =>
    ui.row(FACT, { key, w: "full" }, [ui.text(label, { size: 13, color: "text-weak" }, { key: "label" }), ui.text(value, { size: 13, color: "text-base", textAlign: "end" }, { key: "value", shrink: true })]);

  /** @param {string} key @param {[string, string][]} links */
  const linkButtons = (key, links) =>
    ui.col(
      { key, gap: 2, align: "start" },
      links.map(([label, url], i) =>
        ui.button({ key: `link-${i}`, text: label, icon: "square-arrow-top-right", variant: "ghost", size: "small", help: url, onPress: () => System.OpenExternal(url) }),
      ),
    );

  // --- The list. -------------------------------------------------------------------------------------

  /** Installed packages OpenDock does not list still show under Installed, with what is known. @param {InstalledPlugin} p @returns {CatalogEntry} */
  const stub = (p) => ({
    name: p.name,
    title: p.name,
    description: p.error,
    keywords: [],
    category: "",
    owner: null,
    version: p.version,
    stars: 0,
    downloadsMonth: null,
    score: 0,
    opencode: null,
    health: "ok",
    installable: "unknown",
  });

  /** @param {Catalog} data */
  function results(data) {
    const categoryNames = Object.fromEntries(data.categories.map((c) => [c.id, c.name]));
    /** @type {CatalogEntry[]} */
    let list =
      filter === "all"
        ? data.plugins
        : [...installed.values()].filter((p) => filter === "installed" || p.outdated).map((p) => byName.get(p.name) ?? stub(p));
    if (category) list = list.filter((p) => p.category === category);
    if (compat !== "all") list = list.filter((p) => fitsCompat(p, compat));
    const words = query.Text().trim();
    if (words) list = searchCatalog(list, words, categoryNames);
    // "Ranking" keeps OpenDock's order, or the search's best matches first.
    const by = sort();
    return by === "score" ? list : [...list].sort(ORDER[by]);
  }

  /** @param {string} key @param {string} label @param {string} value @param {UiSelectOption[]} options @param {(value: string) => void} set */
  const select = (key, label, value, options, set) =>
    ui.select({
      key,
      label,
      help: label,
      value,
      options,
      onChange: (event) => {
        set(String(event.value ?? ""));
        page = 0;
        changed.Fire();
      },
    });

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
    const list = results(data);
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    // Stays in range when a filter or a reload shortens the list.
    const current = Math.min(page, pages - 1);
    const visible = list.slice(current * PAGE, (current + 1) * PAGE);
    // The next page's avatars too, after this page's own: they are there when it is opened.
    for (const p of [...visible, ...list.slice((current + 1) * PAGE, (current + 2) * PAGE)]) if (p.avatar) wantPicture(avatarUrl(p.avatar), avatarQueue);
    const all = data.plugins;
    const outdated = [...installed.values()].filter((p) => p.outdated);

    const filters = ui.row({ key: "filters", gap: 8, align: "center", wrap: true, w: "full" }, [
      select(
        "filter",
        t("filterLabel"),
        filter,
        FILTERS.map((value) => ({
          value,
          label:
            value === "all"
              ? t("filterAll")
              : value === "installed"
                ? `${t("filterInstalled")} (${installed.size})`
                : `${t("filterUpdates")} (${outdated.length})`,
        })),
        (v) => {
          filter = /** @type {Filter} */ (FILTERS.includes(/** @type {Filter} */ (v)) ? v : "all");
          if (filter === "updates") void checkUpdates();
        },
      ),
      select(
        "category",
        t("categoryLabel"),
        category,
        [{ value: "", label: t("allCategories") }, ...data.categories.map((c) => ({ value: c.id, label: `${c.name} (${c.count})` }))],
        (v) => (category = v),
      ),
      select(
        "compat",
        t("compatLabel"),
        compat,
        COMPATS.map((value) => ({
          value,
          label:
            value === "all"
              ? t("compatAll")
              : `${t(value === "v2" ? "compatV2" : value === "v1" ? "compatV1" : "compatDesktop")} (${all.filter((p) => fitsCompat(p, value)).length})`,
        })),
        (v) => (compat = /** @type {Compat} */ (COMPATS.includes(/** @type {Compat} */ (v)) ? v : "all")),
      ),
      ui.spacer({ key: "gap" }),
      select(
        "sort",
        t("sortLabel"),
        sort(),
        SORTS.map((value) => ({
          value,
          label: t(value === "score" ? "sortScore" : value === "downloads" ? "sortDownloads" : value === "stars" ? "sortStars" : value === "updated" ? "sortUpdated" : "sortName"),
        })),
        (v) => setPrefs({ sort: /** @type {Sort} */ (SORTS.includes(/** @type {Sort} */ (v)) ? v : "score") }),
      ),
      ui.segmented({
        key: "layout",
        label: t("layoutLabel"),
        value: layout(),
        items: [
          { id: "list", icon: "bullet-list", label: t("layoutList") },
          { id: "grid", icon: CARDS_ICON, label: t("layoutGrid") },
        ],
        onChange: (event) => setPrefs({ layout: event.value === "grid" ? "grid" : "list" }),
      }),
    ]);

    const words = query.Text().trim();
    const empty = words
      ? t("noneSearch", { query: words })
      : filter === "updates"
        ? t("noneUpdates")
        : filter === "installed" && !category && compat === "all"
          ? t("noneInstalled")
          : t("noneFilter");

    const pager =
      pages > 1
        ? ui.row({ key: "pager", gap: 8, align: "center", justify: "center", w: "full" }, [
            ui.button({
              key: "prev",
              text: t("prev"),
              icon: "chevron-left",
              variant: "ghost",
              size: "small",
              disabled: current === 0,
              onPress: () => {
                page = current - 1;
                changed.Fire();
              },
            }),
            ui.text(t("pageOf", { page: current + 1, pages }), MINOR, { key: "of" }),
            ui.button({
              key: "next",
              text: t("next"),
              variant: "ghost",
              size: "small",
              disabled: current >= pages - 1,
              onPress: () => {
                page = current + 1;
                changed.Fire();
              },
            }),
          ])
        : null;

    return ui.col({ key: "list", gap: 12, w: "full" }, [
      ui.field({ key: "search", editor: query, placeholder: t("search"), label: t("searchLabel"), icon: "magnifying-glass", clearable: true, w: "full" }),
      filters,
      ui.row({ key: "count-row", gap: 8, align: "center", w: "full", justify: "between" }, [
        ui.text(countText(list.length), MINOR, { key: "count" }),
        filter === "updates" && outdated.length > 1
          ? ui.button({ key: "update-all", text: t("updateAll"), size: "small", variant: "contrast", loading: busy === "*", disabled: !!busy, onPress: () => void update(outdated) })
          : null,
      ]),
      list.length ? plugins(visible, "results") : ui.text(empty, WEAK, { key: "none" }),
      pager,
      ui.text(t("fromOpenDock"), MINOR, { key: "source" }),
    ]);
  }

  // --- A plugin's page. ----------------------------------------------------------------------------------

  /** @param {PluginDetail} p */
  function readmeOf(p) {
    if (p.readme === undefined) return ui.text(t("readmeOlderSite"), WEAK, { key: "readme-none" });
    if (!p.readme || !p.readme.html) return ui.text(t("noReadme"), WEAK, { key: "readme-none" });
    let parts = readmes.get(p.readme);
    if (parts === undefined) {
      parts = readmeParts(p.readme.html);
      readmes.set(p.readme, parts);
    }
    return ui.col({ key: "readme", gap: 12, w: "full" }, [
      p.readme.language ? ui.text(t("readmeLanguage", { language: p.readme.language }), MINOR, { key: "language" }) : null,
      ...parts.map((part, i) =>
        "markdown" in part
          ? ui.markdown({
              key: `md-${i}`,
              source: part.markdown,
              size: "normal",
              w: "full",
              // Links open in the browser; the app's own window never navigates.
              onLink: (event) => {
                const href = /** @type {any} */ (event)?.href;
                if (external(href)) System.OpenExternal(href);
              },
            })
          : imagesRow(part.images, `img-${i}`),
      ),
    ]);
  }

  /** Wider than this, a README image takes the column's width (capped at its own) rather than a fixed size. */
  const README_SMALL_W = 240;
  /** Tallest a badge (an image beside others, with no size of its own) is drawn: shields.io's are 20. */
  const BADGE_H = 20;

  /** A paragraph of images: each once it has loaded, at its own size (a wide one scaled down), a press opening its link. @param {ReadmeImage[]} images @param {string} key */
  function imagesRow(images, key) {
    /** @type {UiNode[]} */
    const nodes = [];
    images.forEach((img, i) => {
      const image = imageOf(img.src);
      if (image === undefined) return;
      drawnImages.push(image);
      const state = Images.State(image);
      if (state.status !== "loaded") return;
      if (!state.width || !state.height) return;
      // The size the README asks for (a logo at width="200"); a badge in a row of them at a badge's
      // height (an SVG lands at twice its size); else its own, kept to the column.
      const ratio = state.width / state.height;
      let w = state.width;
      let h = state.height;
      if (img.width) [w, h] = [img.width, img.height ?? img.width / ratio];
      else if (img.height) [w, h] = [img.height * ratio, img.height];
      else if (images.length > 1 && h > BADGE_H) [w, h] = [BADGE_H * ratio, BADGE_H];
      const href = img.href;
      const picture = ui.image({ key: "pic", image, w: "full", h: "full", fit: "contain", label: img.alt || undefined });
      /** @type {UiBoxProps} */
      const frame = w > README_SMALL_W ? { w: "full", maxW: Math.round(w), aspect: w / h, shrink: true } : { w: Math.round(w), h: Math.round(h), shrink: false };
      nodes.push(
        ui.box(
          { key: `i-${i}`, ...frame, ...(href ? { cursor: "pointer", role: "link", label: img.alt || href, help: href, onPress: () => System.OpenExternal(href) } : {}) },
          [picture],
        ),
      );
    });
    return nodes.length ? ui.row({ key, gap: 6, wrap: true, align: "center", w: "full" }, nodes) : null;
  }

  /** @param {string} name */
  function pluginView(name) {
    const key = detailKey(name);
    const p = details.get(key);
    const entry = byName.get(name);
    const mine = installed.get(name);
    const failure = failures.get(key);
    const working = busy === name || busy === "*";

    /** @type {UiNode[]} */
    const buttons = [];
    if (mine) {
      if (mine.outdated) buttons.push(ui.button({ key: "update", text: t("update"), variant: "contrast", loading: working, disabled: !!busy, onPress: () => void update([mine]) }));
      buttons.push(ui.button({ key: "remove", text: mine.project ? t("removeProject") : t("remove"), variant: "danger", loading: working, disabled: !!busy, onPress: () => void remove(mine) }));
    } else if (p?.install) {
      buttons.push(ui.button({ key: "install-global", text: t("installGlobal"), variant: "contrast", loading: working, disabled: !!busy, onPress: () => void install(p, "global") }));
      if (project && !tuiOnly(p)) {
        buttons.push(
          ui.button({
            key: "install-project",
            text: t("installProject", { project: baseName(project.directory) }),
            variant: "neutral",
            help: project.directory,
            disabled: !!busy,
            onPress: () => void install(p, "project"),
          }),
        );
      }
    }

    const shown = p ?? entry;
    const head = ui.row({ key: "head", gap: 14, align: "start", w: "full" }, [
      avatar(shown?.avatar, shown?.owner ?? name, 48, "avatar"),
      ui.col({ key: "names", gap: 4, grow: 1, shrink: true }, [
        ui.row(TAGS, { key: "title-row" }, [
          ui.text(shown?.title ?? name, { size: 18, weight: "semibold", wrap: true }, { key: "title" }),
          ...(shown ? tags(/** @type {CatalogEntry} */ (shown), mine) : []),
        ]),
        ui.text(`${name}${shown?.version ? ` · ${shown.version}` : ""}`, MONO, { key: "npm" }),
      ]),
      ui.row(BUTTONS, { key: "actions", shrink: false }, buttons),
    ]);

    /** @type {(UiNode | null)[]} */
    const nodes = [backRow("nav", backLabel(), back), head];
    if (shown?.description) nodes.push(ui.text(shown.description, { size: 14, lineHeight: 21, color: "text-base", wrap: true }, { key: "description" }));

    if (!p) {
      if (failure) nodes.push(ui.text(mine && /not listed on OpenDock|answered 404/i.test(failure) ? t("notListed") : failure, WEAK, { key: "error" }));
      else nodes.push(ui.row({ key: "loading", py: 12 }, [ui.loader({ key: "spinner" })]));
      return ui.col({ key: `plugin:${name}`, gap: 14, w: "full" }, nodes);
    }

    const compatText = p.installable === "yes" ? t("compatYes") : p.installable === "unknown" ? t("compatUnknown") : t("compatNo");
    if (p.installable !== "yes") nodes.push(ui.text(compatText, { size: 13, color: "status-warning", wrap: true }, { key: "compat-warning" }));
    if (tuiOnly(p)) nodes.push(ui.text(t("tuiOnly"), { size: 13, color: "status-warning", wrap: true }, { key: "terminal-only" }));

    const installedState = mine
      // Without a version, the pinned part of the spec; the name alone says nothing and does not fit.
      ? [mine.version ?? mine.target.slice(mine.name.length + 1), mine.project ? t("scopeProject") : t("scopeGlobal"), mine.status === "failed" ? `${t("failedToLoad")}: ${mine.error ?? ""}` : mine.status === "configured" && !mine.cli ? t("pending") : ""]
          .filter(Boolean)
          .join(" · ")
      : null;
    /** @type {[string, string, string | null | undefined][]} */
    const about = [
      ["stars", t("stars"), compact(p.stars)],
      ["downloads", t("downloads"), compact(p.downloadsMonth)],
      ["score", t("score"), `${p.score} / 100`],
      ["category", t("category"), p.category.name],
      ["license", t("license"), p.license],
      ["forks", t("forks"), p.forks ? compact(p.forks) : null],
      ["issues", t("issues"), p.openIssues ? compact(p.openIssues) : null],
      ["created", t("created"), p.createdAt?.slice(0, 10)],
      ["updated", t("updated"), p.updatedAt?.slice(0, 10)],
      ["installed", t("installedAs"), installedState],
    ];
    /** @type {[string, string][]} */
    const links = /** @type {[string, string][]} */ (
      [
        [t("linkPage"), p.url],
        [t("linkNpm"), p.npm],
        [t("linkSource"), p.repository],
        [t("linkHomepage"), p.homepage !== p.repository ? p.homepage : null],
      ].filter((l) => external(l[1]))
    );

    const owner = p.owner;
    const side = ui.col(SIDE, { key: "side" }, [
      owner
        ? section("author", t("author"), [
            hasAuthorPage(owner)
              ? ui.row(
                  { key: "owner", gap: 8, align: "center", px: 6, py: 4, radius: 6, hover: "surface-hover", press: "surface-press", cursor: "pointer", role: "button", label: owner, onPress: () => openAuthor(owner) },
                  [avatar(p.avatar, owner, 24, "owner-avatar"), ui.text(owner, { size: 13, color: "text-interactive", truncate: true }, { key: "login" })],
                )
              : ui.row({ key: "owner", gap: 8, align: "center" }, [avatar(p.avatar, owner, 24, "owner-avatar"), ui.text(owner, BODY, { key: "login" })]),
          ])
        : null,
      section(
        "about",
        t("about"),
        about.filter((f) => !!f[2]).map(([key, label, value]) => fact(key, label, /** @type {string} */ (value))),
      ),
      section("status", t("status"), [
        ui.text(p.healthLabel, BODY, { key: "health" }),
        ...p.healthReasons.map((reason, i) => ui.text(reason, WEAK, { key: `reason-${i}` })),
        p.installable === "yes" ? ui.text(compatText, WEAK, { key: "compat" }) : null,
      ]),
      p.recentVersions?.length
        ? section(
            "versions",
            t("versions"),
            p.recentVersions.slice(0, 5).map((v, i) => fact(`v-${i}`, v.version, v.published.slice(0, 10))),
          )
        : null,
      links.length ? section("links", t("links"), [linkButtons("link-list", links)]) : null,
    ]);

    nodes.push(
      ui.divider({ key: "rule", color: "border-weak" }),
      ui.row({ key: "body", gap: 28, align: "start", w: "full" }, [ui.col({ key: "main", grow: 1, shrink: true, minW: 0 }, [readmeOf(p)]), side]),
    );
    return ui.col({ key: `plugin:${name}`, gap: 14, w: "full" }, nodes);
  }

  // --- An author's page. ---------------------------------------------------------------------------------

  /** @param {string} login */
  function authorView(login) {
    const key = authorKey(login);
    const a = authors.get(key);
    const failure = failures.get(key);
    /** @type {(UiNode | null)[]} */
    const nodes = [backRow("nav", backLabel(), back)];
    if (!a) {
      nodes.push(
        ui.text(login, { size: 18, weight: "semibold" }, { key: "title" }),
        failure ? ui.text(failure, WEAK, { key: "error" }) : ui.row({ key: "loading", py: 12 }, [ui.loader({ key: "spinner" })]),
      );
      return ui.col({ key: `author:${login}`, gap: 14, w: "full" }, nodes);
    }
    /** @type {[string, string | null][]} */
    const stats = [
      [t("authorPlugins"), String(a.plugins.length)],
      [t("stars"), compact(a.stars)],
      [t("downloads"), compact(a.downloadsMonth)],
      [t("authorCompany"), a.company],
      [t("authorLocation"), a.location],
    ];
    /** @type {[string, string][]} */
    const links = /** @type {[string, string][]} */ (
      [
        [a.github ? t("authorGithub") : t("authorNpm"), a.profileUrl],
        [t("linkPage"), a.url],
        [t("linkHomepage"), a.website ? (/^https?:/i.test(a.website) ? a.website : `https://${a.website}`) : null],
      ].filter((l) => external(l[1]))
    );
    nodes.push(
      ui.row({ key: "head", gap: 16, align: "start", w: "full" }, [
        avatar(a.avatar, a.login, 64, "avatar"),
        ui.col({ key: "names", gap: 6, grow: 1, shrink: true }, [
          ui.text(a.name ?? a.login, { size: 18, weight: "semibold", wrap: true }, { key: "title" }),
          a.name ? ui.text(a.login, MONO, { key: "login" }) : null,
          a.bio ? ui.text(a.bio, BODY, { key: "bio" }) : null,
          ui.row(
            { key: "stats", gap: 14, wrap: true },
            stats
              .filter((s) => !!s[1])
              .map(([label, value], i) =>
                ui.rich([{ text: `${label} `, color: "text-weak" }, { text: /** @type {string} */ (value) }], { size: 13 }, { key: `stat-${i}` }),
              ),
          ),
        ]),
        ui.row({ key: "links", gap: 4, wrap: true, shrink: false }, [
          ...links.map(([label, url], i) =>
            ui.button({ key: `link-${i}`, text: label, icon: "square-arrow-top-right", variant: "ghost", size: "small", help: url, onPress: () => System.OpenExternal(url) }),
          ),
        ]),
      ]),
      ui.divider({ key: "rule", color: "border-weak" }),
      ui.row({ key: "list-head", gap: 8, align: "center", w: "full", justify: "between" }, [
        ui.text(countText(a.plugins.length), HEADING, { key: "count" }),
        ui.segmented({
          key: "layout",
          label: t("layoutLabel"),
          value: layout(),
          items: [
            { id: "list", icon: "bullet-list", label: t("layoutList") },
            { id: "grid", icon: CARDS_ICON, label: t("layoutGrid") },
          ],
          onChange: (event) => setPrefs({ layout: event.value === "grid" ? "grid" : "list" }),
        }),
      ]),
      plugins(a.plugins, "author-plugins", a.login),
    );
    return ui.col({ key: `author:${a.login}`, gap: 14, w: "full" }, nodes);
  }

  // --- The page and its commands. --------------------------------------------------------------------

  ctx.AddSettingsPage({
    id: PAGE_ID,
    icon: "extensions",
    title: t("pageTitle"),
    description: t("pageDescription"),
    render: (view) => {
      start();
      const pictures = drawnImages.map((id) => Images.State(id).status[0]).join("");
      const version = [changed.Version(), query.Version(), prefs.Version?.() ?? 0, locale(), pictures].join(":");
      at = "market";
      const top = stacks.market.at(-1);
      return view.Memo("opendock-page", version, () => {
        drawnImages = [];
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
        disabled: loading,
        onPress: () => void loadCatalog(true).then(checkUpdates),
      }),
  });

  // --- The installed-plugins page: what this OpenCode loads, with updates and removal at hand. -----------

  let checking = false;
  /** When the installed page last asked npm (ms); it asks again when opened after a minute. */
  let checkedAt = 0;
  async function checkNow() {
    if (checking) return;
    checking = true;
    changed.Fire();
    try {
      await checkUpdates();
    } finally {
      checking = false;
      checkedAt = Date.now();
      changed.Fire();
    }
  }

  /** Failed first, then those with an update, then by name. @param {InstalledPlugin} a @param {InstalledPlugin} b */
  const installedOrder = (a, b) =>
    Number(b.status === "failed") - Number(a.status === "failed") || Number(b.outdated) - Number(a.outdated) || a.name.localeCompare(b.name);

  /** @param {InstalledPlugin} mine */
  function installedRow(mine) {
    const p = byName.get(mine.name);
    const shown = p ?? stub(mine);
    const working = busy === mine.name || busy === "*";
    const latest = mine.outdated && p?.version && p.version !== mine.version ? p.version : null;
    const version = mine.version ? (latest ? `${mine.version} → ${latest}` : mine.version) : latest;
    const note =
      mine.status === "failed" && mine.error
        ? ui.text(mine.error, { size: 12, lineHeight: 17, color: "status-danger", wrap: true }, { key: "error", maxLines: 3 })
        : p?.description
          ? ui.text(p.description, WEAK, { key: "description", maxLines: 1 })
          : null;
    return ui.row(
      ROW,
      { key: `i:${mine.project ? "project" : "global"}:${mine.name}`, w: "full", role: p ? "button" : undefined, label: mine.name, onPress: p ? () => openPlugin(mine.name) : undefined, cursor: p ? "pointer" : "default" },
      [
        avatar(p?.avatar, p?.owner ?? mine.name, 36, "avatar"),
        ui.col({ key: "main", grow: 1, shrink: true, gap: 3 }, [
          ui.row(TAGS, { key: "head" }, [ui.text(mine.name, NAME, { key: "name" }), ...tags(shown, mine, true)]),
          version ? ui.text(version, MONO, { key: "version" }) : null,
          note,
        ]),
        ui.row({ key: "actions", gap: 6, align: "center", shrink: false }, [
          mine.outdated
            ? ui.button({ key: "update", text: t("update"), size: "small", variant: "contrast", loading: working && busy !== "*", disabled: !!busy, onPress: () => void update([mine]) })
            : null,
          ui.button({ key: "remove", text: t("remove"), size: "small", variant: "outline", loading: working && busy === mine.name && !mine.outdated, disabled: !!busy, onPress: () => void remove(mine) }),
        ]),
      ],
    );
  }

  function installedView() {
    const all = [...installed.values()].sort(installedOrder);
    const outdated = all.filter((p) => p.outdated && p.status !== "failed");
    const summary = [
      all.length === 1 ? t("installedSummaryOne") : t("installedSummary", { n: all.length }),
      outdated.length === 0 ? t("upToDate") : outdated.length === 1 ? t("updatesSummaryOne") : t("updatesSummary", { n: outdated.length }),
    ].join(" · ");
    /** @type {UiNode[]} */
    const nodes = [
      ui.row({ key: "bar", gap: 8, align: "center", w: "full" }, [
        ui.text(all.length ? summary : "", WEAK, { key: "summary", grow: 1, shrink: true }),
        ui.button({ key: "check", text: t("checkUpdates"), icon: "refresh", size: "small", variant: "outline", loading: checking, disabled: checking || !!busy, onPress: () => void checkNow() }),
        outdated.length > 1
          ? ui.button({ key: "update-all", text: t("updateAllCount", { n: outdated.length }), size: "small", variant: "contrast", loading: busy === "*", disabled: !!busy, onPress: () => void update(outdated) })
          : null,
      ]),
    ];
    if (!all.length) {
      nodes.push(
        ui.col({ key: "empty", gap: 12, py: 24, align: "center", w: "full" }, [
          ui.text(t("noneInstalled"), WEAK, { key: "text" }),
          ui.button({ key: "browse", text: t("browseMarket"), size: "small", variant: "outline", onPress: () => openList("all", "") }),
        ]),
      );
      return ui.col({ key: "installed-page", gap: 14, w: "full" }, nodes);
    }
    const groups = /** @type {const} */ ([
      ["global", t("groupGlobal"), all.filter((p) => !p.project)],
      ["project", project ? t("groupProject", { project: baseName(project.directory) }) : t("tagProject"), all.filter((p) => p.project)],
    ]);
    for (const [id, title, list] of groups) {
      if (!list.length) continue;
      nodes.push(
        ui.col({ key: `group-${id}`, gap: 4, w: "full" }, [
          ui.text(title, HEADING, { key: "title", px: 12 }),
          ui.col({ key: "rows", gap: 2, w: "full" }, list.map(installedRow)),
        ]),
      );
    }
    return ui.col({ key: "installed-page", gap: 16, w: "full" }, nodes);
  }

  ctx.AddSettingsPage({
    id: INSTALLED_PAGE_ID,
    icon: "cube",
    title: t("installedPageTitle"),
    description: t("installedPageDescription"),
    render: (view) => {
      at = "installed";
      start();
      remember();
      if (!checking && Date.now() - checkedAt > 60_000) {
        checkedAt = Date.now();
        void checkNow();
      }
      const pictures = drawnImages.map((id) => Images.State(id).status[0]).join("");
      const version = [changed.Version(), locale(), pictures, project?.directory ?? ""].join(":");
      return view.Memo("opendock-installed", version, () => {
        drawnImages = [];
        const top = stacks.installed.at(-1);
        return top?.kind === "plugin" ? pluginView(top.name) : top?.kind === "author" ? authorView(top.login) : installedView();
      });
    },
  });

  /** Opens the page on the list, with this filter and these search words. @param {Filter} show @param {string} words */
  function openList(show, words) {
    remember();
    query.SetText(words);
    filter = show;
    stacks.market = [];
    page = 0;
    changed.Fire();
    Layout.OpenSettings(PAGE_ID);
    if (started && show !== "all") void checkUpdates();
  }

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
