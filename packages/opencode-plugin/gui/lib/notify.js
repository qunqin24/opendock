// Says that installed plugins have updates, without anyone opening the page: a toast that leads to the
// Installed plugins page, at most once a day and only once for the same new versions.
/** @typedef {import('../types').PluginDetail} PluginDetail */
/** @typedef {ReturnType<typeof import("./state.js")>} App */

/** After the window opens, so that nothing waits for this. */
const FIRST_CHECK_MS = 20_000;
/** The registry is not asked more often than this when the window comes back. */
const CHECK_EVERY_MS = 6 * 60 * 60_000;
const TELL_EVERY_MS = 24 * 60 * 60_000;
/** Newer versions are looked up for this many; more are named by what is installed. */
const LOOKUPS = 10;

/** @param {App} app */
function createNotify(app) {
  const { ctx, Server, Store, Toast, t, locale, state, rpc, checkUpdates, openInstalled } = app;
  /** When the last toast was, and for which versions. */
  const told = Store.Value("updatesTold", { at: 0, versions: "" });
  /** Kept over a reload, which would otherwise check again at once. */
  const checkedAt = Store.Memory("updatesChecked", 0);
  /** @type {ToastHandle | null} */
  let toast = null;
  let asking = false;

  async function check() {
    if (asking || state.busy || !Server.IsLive()) return;
    if (Date.now() - told.Get().at < TELL_EVERY_MS || Date.now() - checkedAt.Get() < CHECK_EVERY_MS) return;
    asking = true;
    checkedAt.Set(Date.now());
    try {
      // The server part's list and OpenCode's own check: the catalog is not needed for this.
      await checkUpdates();
      const outdated = [...state.installed.values()].filter((p) => p.outdated && p.status !== "failed").sort((a, b) => a.name.localeCompare(b.name));
      if (!outdated.length) return;
      // OpenCode says only that there is something newer: OpenDock says which version, for those it lists.
      const versions = await Promise.all(
        outdated.map(async (p, i) => {
          const latest =
            i < LOOKUPS
              ? await rpc("plugin", { name: p.name, locale: locale() }).then(
                  (d) => /** @type {PluginDetail} */ (d).version,
                  () => null,
                )
              : null;
          return `${p.name}@${p.version ?? ""}>${latest ?? ""}`;
        }),
      );
      const all = versions.join(" ");
      if (all === told.Get().versions) return;
      told.Set({ at: Date.now(), versions: all });
      toast = Toast.Show({
        title: outdated.length === 1 ? t("updateFoundOne", { name: outdated[0].name }) : t("updateFound", { n: outdated.length }),
        duration: 15,
        actions: [{ label: t("show"), run: openInstalled }],
      });
    } finally {
      asking = false;
    }
  }

  setTimeout(() => void check(), FIRST_CHECK_MS);
  ctx.FocusChanged.Connect((gained) => {
    if (gained) void check();
  });
  // A reload would leave the toast with a button that does nothing.
  ctx.Disposing?.Connect(() => toast?.Dismiss());
}

module.exports = createNotify;
