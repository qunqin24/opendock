// The Plugin Market list: search, filters, pages.
const ui = require("@opencode/ui");
const { PAGE, SORTS, COMPATS, FILTERS, searchCatalog, fitsCompat, ORDER } = require("./format.js");
const { CARDS_ICON, NAME, WEAK, MINOR, BUTTONS } = require("./styles.js");
/** @typedef {import('../types').CatalogEntry} CatalogEntry */
/** @typedef {import('../types').Catalog} Catalog */
/** @typedef {import('../types').Filter} Filter */
/** @typedef {import('../types').Compat} Compat */
/** @typedef {import('../types').Sort} Sort */
/** @typedef {ReturnType<typeof import("./state.js")>} App */
/** @typedef {ReturnType<typeof import("./pictures.js")>} Pictures */
/** @typedef {ReturnType<typeof import("./actions.js")>} Actions */
/** @typedef {ReturnType<typeof import("./rows.js")>} Rows */

/** @param {App} app @param {Pictures} pictures @param {Actions} actions @param {Rows} rows */
function createList(app, pictures, actions, rows) {
  const { changed, query, sort, layout, setPrefs, t, countText, state, loadCatalog, checkUpdates } = app;
  const { prefetchAvatar } = pictures;
  const { update } = actions;
  const { plugins, stub } = rows;

  /** @param {Catalog} data */
  function results(data) {
    const categoryNames = Object.fromEntries(data.categories.map((c) => [c.id, c.name]));
    /** @type {CatalogEntry[]} */
    let list =
      state.filter === "all"
        ? data.plugins
        : [...state.installed.values()].filter((p) => state.filter === "installed" || p.outdated).map((p) => state.byName.get(p.name) ?? stub(p));
    if (state.category) list = list.filter((p) => p.category === state.category);
    if (state.compat !== "all") list = list.filter((p) => fitsCompat(p, state.compat));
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
        state.page = 0;
        changed.Fire();
      },
    });

  function listView() {
    if (!state.catalog) {
      if (state.catalogError) {
        return ui.col({ key: "error", gap: 12, py: 16, w: "full" }, [
          ui.text(t("unreachable"), NAME, { key: "title" }),
          ui.text(state.catalogError, WEAK, { key: "message" }),
          ui.row(BUTTONS, { key: "actions" }, [ui.button({ key: "retry", text: t("retry"), onPress: () => void loadCatalog().then(checkUpdates) })]),
        ]);
      }
      return ui.row({ key: "loading", gap: 10, py: 16, align: "center" }, [ui.loader({ key: "spinner" }), ui.text(t("loading"), WEAK, { key: "text" })]);
    }
    const data = state.catalog;
    const list = results(data);
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    // Stays in range when a filter or a reload shortens the list.
    const current = Math.min(state.page, pages - 1);
    const visible = list.slice(current * PAGE, (current + 1) * PAGE);
    // The next page's avatars too, after this page's own: they are there when it is opened.
    for (const p of [...visible, ...list.slice((current + 1) * PAGE, (current + 2) * PAGE)]) if (p.avatar) prefetchAvatar(p.avatar);
    const all = data.plugins;
    const outdated = [...state.installed.values()].filter((p) => p.outdated);

    const filters = ui.row({ key: "filters", gap: 8, align: "center", wrap: true, w: "full" }, [
      select(
        "filter",
        t("filterLabel"),
        state.filter,
        FILTERS.map((value) => ({
          value,
          label:
            value === "all"
              ? t("filterAll")
              : value === "installed"
                ? `${t("filterInstalled")} (${state.installed.size})`
                : `${t("filterUpdates")} (${outdated.length})`,
        })),
        (v) => {
          state.filter = /** @type {Filter} */ (FILTERS.includes(/** @type {Filter} */ (v)) ? v : "all");
          if (state.filter === "updates") void checkUpdates();
        },
      ),
      select(
        "category",
        t("categoryLabel"),
        state.category,
        [{ value: "", label: t("allCategories") }, ...data.categories.map((c) => ({ value: c.id, label: `${c.name} (${c.count})` }))],
        (v) => (state.category = v),
      ),
      select(
        "compat",
        t("compatLabel"),
        state.compat,
        COMPATS.map((value) => ({
          value,
          label:
            value === "all"
              ? t("compatAll")
              : `${t(value === "v2" ? "compatV2" : value === "v1" ? "compatV1" : "compatDesktop")} (${all.filter((p) => fitsCompat(p, value)).length})`,
        })),
        (v) => (state.compat = /** @type {Compat} */ (COMPATS.includes(/** @type {Compat} */ (v)) ? v : "all")),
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
      : state.filter === "updates"
        ? t([...state.installed.values()].some((p) => p.cli) ? "noneUpdatesTerminal" : "noneUpdates")
        : state.filter === "installed" && !state.category && state.compat === "all"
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
                state.page = current - 1;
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
                state.page = current + 1;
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
        state.filter === "updates" && outdated.length > 1
          ? ui.button({ key: "update-all", text: t("updateAll"), size: "small", variant: "contrast", loading: state.busy === "*", disabled: !!state.busy, onPress: () => void update(outdated) })
          : null,
      ]),
      list.length ? plugins(visible, "results") : ui.text(empty, WEAK, { key: "none" }),
      pager,
      ui.text(t("fromOpenDock"), MINOR, { key: "source" }),
    ]);
  }

  return { listView };
}

module.exports = createList;
