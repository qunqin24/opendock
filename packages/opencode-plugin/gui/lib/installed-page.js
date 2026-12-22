// The installed-plugins page: what this OpenCode loads, with updates and removal at hand.
const ui = require("@opencode/ui");
const { baseName } = require("./format.js");
const { NAME, WEAK, MONO, HEADING, ROW, TAGS } = require("./styles.js");
/** @typedef {import('../types').InstalledPlugin} InstalledPlugin */
/** @typedef {ReturnType<typeof import("./state.js")>} App */
/** @typedef {ReturnType<typeof import("./pictures.js")>} Pictures */
/** @typedef {ReturnType<typeof import("./actions.js")>} Actions */
/** @typedef {ReturnType<typeof import("./rows.js")>} Rows */

/** @param {App} app @param {Pictures} pictures @param {Actions} actions @param {Rows} rows */
function createInstalledPage(app, pictures, actions, rows) {
  const { changed, t, state, checkUpdates, openPlugin, openList } = app;
  const { avatar } = pictures;
  const { remove, update } = actions;
  const { tags, stub } = rows;

  async function checkNow() {
    if (state.checking) return;
    state.checking = true;
    changed.Fire();
    try {
      await checkUpdates();
    } finally {
      state.checking = false;
      state.checkedAt = Date.now();
      changed.Fire();
    }
  }

  /** Failed first, then those with an update, then by name. @param {InstalledPlugin} a @param {InstalledPlugin} b */
  const installedOrder = (a, b) =>
    Number(b.status === "failed") - Number(a.status === "failed") || Number(b.outdated) - Number(a.outdated) || a.name.localeCompare(b.name);

  /** @param {InstalledPlugin} mine */
  function installedRow(mine) {
    const p = state.byName.get(mine.name);
    const shown = p ?? stub(mine);
    const working = state.busy === mine.name || state.busy === "*";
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
            ? ui.button({ key: "update", text: t("update"), size: "small", variant: "contrast", loading: working && state.busy !== "*", disabled: !!state.busy, onPress: () => void update([mine]) })
            : null,
          ui.button({ key: "remove", text: t("remove"), size: "small", variant: "outline", loading: working && state.busy === mine.name && !mine.outdated, disabled: !!state.busy, onPress: () => void remove(mine) }),
        ]),
      ],
    );
  }

  function installedView() {
    const all = [...state.installed.values()].sort(installedOrder);
    const outdated = all.filter((p) => p.outdated && p.status !== "failed");
    // A terminal-only plugin's version is not known here: nothing says it is up to date.
    const terminal = all.filter((p) => p.cli).length;
    const current = terminal === 0 ? t("upToDate") : terminal === all.length ? t("terminalUnchecked") : t("upToDateButTerminal");
    const summary = [
      all.length === 1 ? t("installedSummaryOne") : t("installedSummary", { n: all.length }),
      outdated.length === 0 ? current : outdated.length === 1 ? t("updatesSummaryOne") : t("updatesSummary", { n: outdated.length }),
    ].join(" · ");
    /** @type {UiNode[]} */
    const nodes = [
      ui.row({ key: "bar", gap: 8, align: "center", w: "full" }, [
        ui.text(all.length ? summary : "", WEAK, { key: "summary", grow: 1, shrink: true }),
        ui.button({ key: "check", text: t("checkUpdates"), icon: "refresh", size: "small", variant: "outline", loading: state.checking, disabled: state.checking || !!state.busy, onPress: () => void checkNow() }),
        outdated.length > 1
          ? ui.button({ key: "update-all", text: t("updateAllCount", { n: outdated.length }), size: "small", variant: "contrast", loading: state.busy === "*", disabled: !!state.busy, onPress: () => void update(outdated) })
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
      ["project", state.project ? t("groupProject", { project: baseName(state.project.directory) }) : t("tagProject"), all.filter((p) => p.project)],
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

  return { installedView, checkNow };
}

module.exports = createInstalledPage;
