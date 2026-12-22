const { external } = require("./format.js");
/** @typedef {import('../types').ReadmeImage} ReadmeImage */
/** @typedef {import('../types').ReadmePart} ReadmePart */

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

module.exports = { readmeParts };
