import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

/** "50", "50px" or "40%" → a CSS length, or null. */
function length(v: string | undefined): string | null {
  const m = v?.trim().match(/^(\d+(?:\.\d+)?)(px|%)?$/);
  return m ? `${m[1]}${m[2] ?? 'px'}` : null;
}

/**
 * README authors size images with width/height attributes (logo rows,
 * badges). The base stylesheet sets `height: auto` on every image, which
 * beats those attributes, so carry the size over as an inline style. With a
 * width the height follows it, so images shrunk by max-width keep their shape.
 */
function sizeStyle(attribs: Record<string, string>): string {
  const w = length(attribs.width);
  const h = length(attribs.height);
  if (w) return `width:${w}`;
  if (h) return `height:${h};width:auto`;
  return '';
}

const absolute = (url: string) => /^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(url);

/**
 * A link inside the README → its path from the repository root, the way
 * GitHub resolves it: relative to the folder the README sits in (`baseDir`,
 * e.g. `docs` for `docs/README.zh-CN.md`), a leading slash meaning the root,
 * and `..` never climbing above the root.
 */
export function repoRelative(url: string, baseDir = ''): string {
  const base = `https://repo.invalid/${baseDir.replace(/^\/+|\/+$/g, '')}${baseDir ? '/' : ''}`;
  const u = new URL(url, base);
  return u.pathname.slice(1) + u.search + u.hash;
}

/**
 * README Markdown → safe HTML, with repo-relative links resolved on GitHub.
 * `baseDir` is the README's folder in the repository ('' for the root).
 */
/**
 * Splits a srcset into candidates as browsers do: a URL runs to the next whitespace (so it may contain commas,
 * as shields.io badges do), and a comma only ends a candidate after its URL or descriptor.
 */
export function parseSrcset(srcset: string): { url: string; descriptor: string }[] {
  const out: { url: string; descriptor: string }[] = [];
  let i = 0;
  while (i < srcset.length) {
    while (i < srcset.length && /[\s,]/.test(srcset[i])) i++;
    if (i >= srcset.length) break;
    let start = i;
    while (i < srcset.length && !/\s/.test(srcset[i])) i++;
    let url = srcset.slice(start, i);
    let descriptor = '';
    if (url.endsWith(',')) url = url.replace(/,+$/, '');
    else {
      start = i;
      while (i < srcset.length && srcset[i] !== ',') i++;
      descriptor = srcset.slice(start, i).trim();
    }
    if (url) out.push({ url, descriptor });
  }
  return out;
}

export function renderReadme(markdown: string, repoSlug: string | null, baseDir = ''): string {
  const html = marked.parse(markdown, { async: false, gfm: true });
  const raw = repoSlug ? `https://raw.githubusercontent.com/${repoSlug}/HEAD/` : null;
  const blob = repoSlug ? `https://github.com/${repoSlug}/blob/HEAD/` : null;
  const resolve = (url: string | undefined, base: string | null) =>
    !url || absolute(url) || !base ? url : base + repoRelative(url, baseDir);

  return sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'h1', 'h2', 'details', 'summary', 'picture', 'source']),
    allowedAttributes: {
      a: ['href', 'title'],
      img: ['src', 'alt', 'title', 'width', 'height', 'loading', 'style'],
      source: ['srcset', 'media'],
      code: ['class'],
      th: ['align'],
      td: ['align'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    // Only the sizes set by sizeStyle survive; any other inline style is dropped.
    allowedStyles: { img: { width: [/^\d+(\.\d+)?(px|%)$/], height: [/^\d+(\.\d+)?px$/] } },
    transformTags: {
      a: (tag, attribs) => ({
        tagName: tag,
        attribs: { ...attribs, href: resolve(attribs.href, blob) ?? '', rel: 'nofollow noopener' },
      }),
      // <picture> light/dark variants: each candidate's URL resolves like an image's.
      source: (tag, attribs) => ({
        tagName: tag,
        attribs: {
          ...attribs,
          srcset: parseSrcset(attribs.srcset ?? '')
            .map(({ url, descriptor }) => [resolve(url, raw), descriptor].filter(Boolean).join(' '))
            .filter(Boolean)
            .join(', '),
        },
      }),
      img: (tag, attribs) => ({
        tagName: tag,
        attribs: { ...attribs, src: resolve(attribs.src, raw) ?? '', loading: 'lazy', style: sizeStyle(attribs) },
      }),
    },
  });
}
