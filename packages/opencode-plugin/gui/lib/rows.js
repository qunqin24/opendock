// What the pages draw alike: tags, rows, cards and the small parts around them.
const ui = require("@opencode/ui");
const { compact, tuiOnly, hasAuthorPage } = require("./format.js");
const { NAME, WEAK, MINOR, HEADING, ROW, CARD, TAGS, BUTTONS, FACT } = require("./styles.js");
/** @typedef {import('../types').CatalogEntry} CatalogEntry */
/** @typedef {import('../types').InstalledPlugin} InstalledPlugin */
/** @typedef {import('../types').PluginDetail} PluginDetail */
/** @typedef {ReturnType<typeof import("./state.js")>} App */
/** @typedef {ReturnType<typeof import("./pictures.js")>} Pictures */
/** @typedef {ReturnType<typeof import("./actions.js")>} Actions */

/** @param {App} app @param {Pictures} pictures @param {Actions} actions */
function createRows(app, pictures, actions) {
  const { System, layout, locale, t, state, openPlugin, openAuthor } = app;
  const { avatarStatus, avatar } = pictures;
  const { install, update, installMenu, installedMenu } = actions;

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
      if (!state.byName.has(p.name) && state.catalog) out.push(ui.badge({ key: "tag-unlisted", text: t("tagNotListed"), variant: "subtle" }));
    }
    if (tuiOnly(p) || mine?.cli) out.push(ui.badge({ key: "tag-terminal", text: t("tagTerminal"), variant: "subtle" }));
    if (p.installable === "no") out.push(ui.badge({ key: "tag-v1", text: t("v1Only"), variant: "warning" }));
    if (p.deprecated) out.push(ui.badge({ key: "tag-deprecated", text: t("tagDeprecated"), variant: "warning" }));
    else if (p.archived) out.push(ui.badge({ key: "tag-archived", text: t("tagArchived"), variant: "subtle" }));
    return out;
  }

  /** @param {CatalogEntry} p */
  const factsLine = (p, /** @type {string | undefined} */ hideOwner) => {
    const categoryName = state.catalog?.categories.find((c) => c.id === p.category)?.name ?? p.category;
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

  /** The action at the end of a row or card: install, the installed menu, or why not. @param {CatalogEntry} p @param {InstalledPlugin | undefined} mine @param {string} key */
  function action(p, mine, key) {
    const working = state.busy === p.name || state.busy === "*";
    if (mine) {
      return ui.row({ key: `${key}-actions`, gap: 6, align: "center", shrink: false }, [
        mine.outdated
          ? ui.button({ key: `${key}-update`, text: t("update"), size: "small", variant: "contrast", loading: working, disabled: !!state.busy, onPress: () => void update([mine]) })
          : null,
        ui.button({
          key: `${key}-installed`,
          text: t("installed"),
          icon: "chevron-down",
          size: "small",
          variant: "outline",
          menuTrigger: true,
          disabled: !!state.busy,
          onPress: () => void installedMenu(mine, `${key}-installed`),
        }),
      ]);
    }
    if (p.installable === "no") return ui.text(t("v1Only"), MINOR, { key: `${key}-manual`, shrink: false });
    return ui.button({
      key: `${key}-install`,
      text: t("install"),
      icon: state.project && !tuiOnly(p) ? "chevron-down" : undefined,
      size: "small",
      variant: "outline",
      menuTrigger: !!state.project && !tuiOnly(p),
      loading: working,
      disabled: !!state.busy,
      onPress: () => void installMenu(p, `${key}-install`),
    });
  }

  /** A version string for `ui.each`: what a row or card draws besides the catalog entry. @param {CatalogEntry} p */
  const rowVersion = (p) => {
    const mine = state.installed.get(p.name);
    return [layout(), locale(), mine ? `${mine.status}:${mine.outdated}:${mine.project}` : "-", state.busy ?? "", state.project?.directory ?? "", state.byName.has(p.name), avatarStatus(p.avatar)].join("|");
  };

  /** @param {CatalogEntry} p @param {string | undefined} hideOwner */
  function row(p, hideOwner) {
    const mine = state.installed.get(p.name);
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
    const mine = state.installed.get(p.name);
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

  return { tags, plugins, backRow, section, fact, linkButtons, stub };
}

module.exports = createRows;
