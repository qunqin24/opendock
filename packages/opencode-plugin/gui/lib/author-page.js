// An author's page.
const ui = require("@opencode/ui");
const { compact, external } = require("./format.js");
const { CARDS_ICON, BODY, WEAK, MONO, HEADING } = require("./styles.js");
/** @typedef {ReturnType<typeof import("./state.js")>} App */
/** @typedef {ReturnType<typeof import("./pictures.js")>} Pictures */
/** @typedef {ReturnType<typeof import("./rows.js")>} Rows */

/** @param {App} app @param {Pictures} pictures @param {Rows} rows */
function createAuthorPage(app, pictures, rows) {
  const { System, layout, setPrefs, t, countText, authors, failures, authorKey, back, backLabel } = app;
  const { avatar } = pictures;
  const { plugins, backRow } = rows;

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

  return { authorView };
}

module.exports = createAuthorPage;
