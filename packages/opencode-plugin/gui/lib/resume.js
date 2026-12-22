// OpenCode reloads plugins after an install, a removal or an update, and this script starts afresh. What
// was on screen, and a change still under way, are kept in the Store's memory (which lives through a
// reload, not through a restart of the app) and taken up by the next run.
const { WRITE_TIMEOUT_S } = require("./format.js");
/** @typedef {import('../types').Change} Change */
/** @typedef {import('../types').Resume} Resume */
/** @typedef {import('../types').Place} Place */
/** @typedef {ReturnType<typeof import("./state.js")>} App */

/** A reload comes right after a change; later than this the page opens as usual. */
const RECENT_MS = 2 * 60_000;
/** A success toast younger than this may have gone with the old script: it is shown again. */
const SAID_MS = 5000;
const POLL_MS = 3000;
/** OpenCode takes about half a second to unload a plugin, a few to load a new version. */
const SETTLE_MS = 30_000;
const SETTLE_POLL_MS = 300;

/** @param {App} app */
function createResume(app) {
  const { ctx, Store, Toast, t, changed, query, state, stacks, loadInstalled, checkUpdates } = app;
  const kept = Store.Memory("resume", /** @type {Resume | null} */ (null));

  /** Until when a reload should come back to this place. */
  let recentUntil = 0;
  /** The change under way. @type {Change | null} */
  let change = null;
  /** The success last said. @type {{ text: string; at: number; toast: ToastHandle } | null} */
  let said = null;
  /** The loading toast of the change under way. @type {ToastHandle | null} */
  let loading = null;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let poll;

  /** @param {Change} c */
  const words = (c) => {
    const [name] = c.names;
    if (c.kind === "install") return { doing: t("installing", { name }), done: t("installedToast", { name }) };
    if (c.kind === "remove") return { doing: t("removing", { name }), done: t("removed", { name }) };
    return c.names.length === 1
      ? { doing: t("updating", { name }), done: t("updated_", { name }) }
      : { doing: t("updatingAll"), done: t("updatedAll") };
  };

  /** @returns {Place} */
  const place = () => ({
    at: state.at,
    market: stacks.market,
    installed: stacks.installed,
    filter: state.filter,
    category: state.category,
    compat: state.compat,
    page: state.page,
    words: query.Text(),
  });

  const save = () =>
    kept.Set({ at: Date.now(), place: place(), change, said: said && Date.now() - said.at < SAID_MS ? said.text : null });

  /** A change starts: from here on a reload comes back to where the user is. @param {Change} next */
  function begin(next) {
    change = next;
    said = null;
    recentUntil = Date.now() + RECENT_MS;
    state.busy = next.names.length === 1 ? next.names[0] : "*";
    loading = Toast.Show({ variant: "loading", title: words(next).doing, persistent: true });
    save();
    changed.Fire();
  }

  /** The change is over. @param {string} [error] why it failed */
  function end(error) {
    if (!change) return;
    const done = words(change).done;
    change = null;
    state.busy = undefined;
    loading?.Dismiss();
    loading = null;
    recentUntil = Date.now() + RECENT_MS;
    if (error === undefined) said = { text: done, at: Date.now(), toast: Toast.Success(done) };
    else Toast.Error(t("failed"), error);
    save();
  }

  /** Whether what is installed now shows that the change happened. @param {Change} c */
  function happened(c) {
    if (c.kind === "update") {
      // While OpenCode reloads, a plugin can be missing or have no version yet: that is not done.
      return c.names.every((name) => {
        const version = state.installed.get(name)?.version;
        return !!version && version !== c.versions?.[name];
      });
    }
    const mine = state.installed.get(c.names[0]);
    if (c.kind === "install") return !!mine && (c.scope === "project" ? mine.project : true);
    // Removed from one scope, it can stay in the other. OpenCode still lists it until it has reloaded.
    return !mine || (c.scope === "global" ? mine.project : !mine.project && !mine.unlisted);
  }

  /**
   * Waits until what is installed shows the change, so that nothing is called done while the list
   * still says otherwise. Throws when it never does.
   * @param {Change} c
   */
  async function settled(c) {
    const deadline = Date.now() + SETTLE_MS;
    for (;;) {
      await loadInstalled();
      if (happened(c)) return;
      if (Date.now() > deadline) throw new Error(t("unconfirmed", { name: c.names.join(", ") }));
      await new Promise((resolve) => setTimeout(() => resolve(undefined), SETTLE_POLL_MS));
    }
  }

  /** The script that asked is gone and its answer with it: watch what is installed instead. @param {number} deadline */
  async function watch(deadline) {
    poll = undefined;
    if (!change) return;
    await (change.kind === "update" ? checkUpdates() : loadInstalled());
    if (!change) return;
    if (happened(change)) end();
    else if (Date.now() > deadline) end(t("unconfirmed", { name: change.names.join(", ") }));
    else poll = setTimeout(() => void watch(deadline), POLL_MS);
    changed.Fire();
  }

  /** Takes up what the script before this one left, if it was just now. */
  function restore() {
    const record = kept.Get();
    if (!record) return;
    kept.Set(null);
    if (Date.now() - record.at > RECENT_MS) return;
    const p = record.place;
    state.at = p.at;
    stacks.market = [...p.market];
    stacks.installed = [...p.installed];
    state.filter = p.filter;
    state.category = p.category;
    state.compat = p.compat;
    state.page = p.page;
    query.SetText(p.words);
    recentUntil = Date.now() + RECENT_MS;
    if (record.change) {
      begin(record.change);
      poll = setTimeout(() => void watch(Date.now() + WRITE_TIMEOUT_S * 1000), 0);
    } else if (record.said) said = { text: record.said, at: Date.now(), toast: Toast.Success(record.said) };
  }

  // The host leaves this script's toasts on screen when it reloads it, with nothing to close them.
  ctx.Disposing?.Connect((reason) => {
    if (poll !== undefined) clearTimeout(poll);
    loading?.Dismiss();
    if (said && Date.now() - said.at < SAID_MS) said.toast.Dismiss();
    if (reason !== "quit" && Date.now() < recentUntil) save();
  });

  restore();
  return { begin, end, settled };
}

module.exports = createResume;
