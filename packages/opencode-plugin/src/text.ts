/** Fitting text into terminal rows. */

export const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Terminal columns: CJK and other wide characters take two. */
const cells = (s: string) => [...s].reduce((n, ch) => n + (/[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/.test(ch) ? 2 : 1), 0);

/** Splits text into lines at most `width` columns wide, at spaces where there are any (CJK text has none). */
export function wrap(text: string, width: number, maxLines = 4): string[] {
  const lines: string[] = [];
  const chars = [...text.replace(/\s+/g, ' ').trim()];
  let i = 0;
  while (i < chars.length && lines.length < maxLines) {
    let end = i;
    let used = 0;
    while (end < chars.length && used + cells(chars[end]) <= width) used += cells(chars[end++]);
    if (end < chars.length) {
      const space = chars.lastIndexOf(' ', end);
      if (space > i + (end - i) / 2) end = space;
    }
    lines.push(chars.slice(i, end).join('').trim());
    i = end;
    while (chars[i] === ' ') i++;
  }
  if (i < chars.length) {
    const last = [...lines[lines.length - 1]];
    while (last.length && cells(last.join('')) > width - 1) last.pop();
    lines[lines.length - 1] = `${last.join('').trimEnd()}…`;
  }
  return lines;
}
