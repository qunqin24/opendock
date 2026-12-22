// Pictures (avatars, README images). OpenCode Desktop does not fetch a remote image for a package
// plugin, so the server part does (the `images` RPC) and hands back data URLs, which the Images service
// loads. A drawing is memoized, so the images it drew are listed and their states read in the render:
// one landing (or failing) redraws the page and its row.
const ui = require("@opencode/ui");
const { avatarUrl } = require("./format.js");
const { AVATAR_TILES } = require("./styles.js");
/** @typedef {ReturnType<typeof import("./state.js")>} App */

/** @param {App} app */
function createPictures(app) {
  const { Images, changed, rpc } = app;

  /** @type {ImageId[]} */
  let drawnImages = [];
  /** URL → data URL; null when it cannot be had; the URL itself when the server cannot fetch (loaded directly). @type {Map<string, string | null>} */
  const pictures = new Map();
  const PICTURES_PER_CALL = 40;
  /** A picture that could not be had is asked for again after this long, four times longer after each failure. */
  const RETRY_MS = 3 * 60_000;
  const RETRY_MAX_MS = 60 * 60_000;
  /** How often each URL failed, and when last. @type {Map<string, { times: number; at: number }>} */
  const failed = new Map();
  /** @param {string} url */
  const fail = (url) => failed.set(url, { times: (failed.get(url)?.times ?? 0) + 1, at: Date.now() });
  /** Forgets a failed picture once it is time to try it again. @param {string} url */
  function retry(url) {
    const last = failed.get(url);
    if (!last || Date.now() - last.at < Math.min(RETRY_MS * 4 ** (last.times - 1), RETRY_MAX_MS)) return;
    const data = pictures.get(url);
    // One left to the host to load (below) failed only if the host says so.
    if (data !== null && !(data === url && Images.State(Images.Load(url)).status === "failed")) return;
    pictures.delete(url);
  }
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
        if (typeof data === "string") {
          pictures.set(url, data);
          failed.delete(url);
        } else if (out.failed?.includes(url)) {
          pictures.set(url, null);
          fail(url);
        } else continue; // over the answer's budget: asked again
        queue.wanted.delete(url);
      }
    } catch {
      // An older server part, or none: let the host try them itself.
      for (const url of urls) {
        pictures.set(url, url);
        fail(url);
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
    retry(src);
    if (pictures.has(src) || queue.wanted.has(src)) return;
    queue.wanted.add(src);
    if (!queue.timer && !queue.asking) queue.timer = setTimeout(() => void askPictures(queue), 0);
  }

  // Asked again on every drawing: the same source is the same image, and an image nothing draws any more
  // may be let go by the host. Undefined while the picture is on its way or cannot be had.
  /** @param {string} src @param {PictureQueue} [queue] @returns {ImageId | undefined} */
  const imageOf = (src, queue = readmeQueue) => {
    if (!/^https:/i.test(src)) return Images.Load(src);
    retry(src);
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
    drawn(image);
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
    drawn(image);
    if (Images.State(image).status !== "loaded") return tile;
    return ui.image({ key, image, w: size, h: size, radius: Math.round(size / 4), fit: "cover", placeholder: "surface-2", shrink: false }, tile);
  }

  /** A drawing used this image. @param {ImageId} image */
  function drawn(image) {
    drawnImages.push(image);
  }
  /** A drawing starts: its images are listed afresh. */
  function begin() {
    drawnImages = [];
  }
  /** Changes when a drawn image lands or fails: part of a drawing's memo version. */
  const version = () => drawnImages.map((id) => Images.State(id).status[0]).join("");
  /** Fetch an avatar before anything draws it. @param {string} src */
  const prefetchAvatar = (src) => wantPicture(avatarUrl(src), avatarQueue);

  return { drawn, begin, prefetchAvatar, wantPicture, imageOf, avatarStatus, avatar, version };
}

module.exports = createPictures;
