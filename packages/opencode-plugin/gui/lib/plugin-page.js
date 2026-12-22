// A plugin's page.
const ui = require("@opencode/ui");
const { compact, tuiOnly, hasAuthorPage, baseName, external } = require("./format.js");
const { readmeParts } = require("./readme.js");
const { BODY, WEAK, MINOR, MONO, TAGS, BUTTONS, SIDE } = require("./styles.js");
/** @typedef {import('../types').CatalogEntry} CatalogEntry */
/** @typedef {import('../types').PluginDetail} PluginDetail */
/** @typedef {import('../types').ReadmeImage} ReadmeImage */
/** @typedef {ReturnType<typeof import("./state.js")>} App */
/** @typedef {ReturnType<typeof import("./pictures.js")>} Pictures */
/** @typedef {ReturnType<typeof import("./actions.js")>} Actions */
/** @typedef {ReturnType<typeof import("./rows.js")>} Rows */

/** @param {App} app @param {Pictures} pictures @param {Actions} actions @param {Rows} rows */
function createPluginPage(app, pictures, actions, rows) {
  const { System, Images, t, state, details, failures, readmes, detailKey, openAuthor, back, backLabel } = app;
  const { drawn, imageOf, avatar } = pictures;
  const { install, remove, update } = actions;
  const { tags, backRow, section, fact, linkButtons } = rows;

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
      drawn(image);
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
    const entry = state.byName.get(name);
    const mine = state.installed.get(name);
    const failure = failures.get(key);
    const working = state.busy === name || state.busy === "*";

    /** @type {UiNode[]} */
    const buttons = [];
    if (mine) {
      if (mine.outdated) buttons.push(ui.button({ key: "update", text: t("update"), variant: "contrast", loading: working, disabled: !!state.busy, onPress: () => void update([mine]) }));
      buttons.push(ui.button({ key: "remove", text: mine.project ? t("removeProject") : t("remove"), variant: "danger", loading: working, disabled: !!state.busy, onPress: () => void remove(mine) }));
    } else if (p?.install) {
      buttons.push(ui.button({ key: "install-global", text: t("installGlobal"), variant: "contrast", loading: working, disabled: !!state.busy, onPress: () => void install(p, "global") }));
      if (state.project && !tuiOnly(p)) {
        buttons.push(
          ui.button({
            key: "install-project",
            text: t("installProject", { project: baseName(state.project.directory) }),
            variant: "neutral",
            help: state.project.directory,
            disabled: !!state.busy,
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

  return { pluginView };
}

module.exports = createPluginPage;
