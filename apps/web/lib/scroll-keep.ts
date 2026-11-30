/**
 * Keeps the reader's place when the language changes. The two languages never
 * have the same page height, so a pixel offset would land somewhere else.
 * Before the switch we remember the element at the top of the viewport (an
 * `id` or `data-anchor` that exists in every language: sections, plugin list
 * items) and how far below the top edge it sits; after the switch we scroll
 * that element back to the same spot. If it is not there (README headings are
 * translated, for instance) we fall back to the scrolled fraction of the page.
 */
const KEY = 'od-scroll-keep';
/** Sticky header height: elements above this line count as "already scrolled past". */
const TOP = 80;
const MAX_AGE_MS = 15_000;

type Saved = { to: string; anchor: string | null; offset: number; ratio: number; at: number };

const STABLE_ID = /^[A-Za-z][\w.-]*$/;

function anchorSelector(el: Element): string | null {
  const key = el.getAttribute('data-anchor');
  if (key) return `[data-anchor="${CSS.escape(key)}"]`;
  return el.id && STABLE_ID.test(el.id) ? `[id="${CSS.escape(el.id)}"]` : null;
}

/** Remember where the reader is, to be restored on the page of language `to`. */
export function rememberScroll(to: string) {
  try {
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    let anchor: string | null = null;
    let offset = 0;
    let best = -Infinity;
    for (const el of document.querySelectorAll('main [id], main [data-anchor]')) {
      const top = el.getBoundingClientRect().top;
      const selector = anchorSelector(el);
      // The last anchor that has reached the top of the viewport; with equal tops the deeper one wins.
      if (selector && top <= TOP && top >= best) {
        best = top;
        anchor = selector;
        offset = top;
      }
    }
    const saved: Saved = { to, anchor, offset, ratio: scrollable > 0 ? window.scrollY / scrollable : 0, at: Date.now() };
    sessionStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    /* storage blocked: the page opens at the top, as before */
  }
}

/** Put the reader back where `rememberScroll` left them, if a switch to `locale` is pending. */
export function restoreScroll(locale: string): void {
  let saved: Saved;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return;
    saved = JSON.parse(raw);
    if (saved.to !== locale || Date.now() - saved.at > MAX_AGE_MS) return;
    sessionStorage.removeItem(KEY);
  } catch {
    return;
  }

  const anchorEl = () => (saved.anchor ? document.querySelector(saved.anchor) : null);
  const scrollTo = (y: number) => window.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
  const byAnchor = (el: Element) => scrollTo(el.getBoundingClientRect().top + window.scrollY - saved.offset);
  const byRatio = () => scrollTo(saved.ratio * Math.max(0, document.documentElement.scrollHeight - window.innerHeight));

  // The new page may still be streaming in, and images or fonts move things for a moment:
  // re-apply every 50 ms for up to 1.5 s, until the reader scrolls on their own. With an anchor
  // we wait for it to show up and fall back to the fraction only when it never does.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
  const stop = () => {
    clearTimeout(timer);
    for (const e of events) window.removeEventListener(e, stop);
  };
  for (const e of events) window.addEventListener(e, stop, { passive: true });
  const started = Date.now();
  const tick = () => {
    const el = anchorEl();
    const elapsed = Date.now() - started;
    if (el) byAnchor(el);
    else if (!saved.anchor || elapsed > 600) byRatio();
    if (elapsed < 1500) timer = setTimeout(tick, 50);
    else stop();
  };
  tick();
}
