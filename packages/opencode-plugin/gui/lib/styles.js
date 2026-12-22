/** The icon in gui/icons/ for the cards layout. */
const CARDS_ICON = "cards";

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

module.exports = { CARDS_ICON, NAME, BODY, WEAK, MINOR, MONO, HEADING, ROW, CARD, TAGS, BUTTONS, FACT, SIDE, AVATAR_TILES };
