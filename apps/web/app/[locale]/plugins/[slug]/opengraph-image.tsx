import { ImageResponse } from 'next/og';
import { getCategory, getPlugin } from '@/lib/data';
import { formatCount } from '@/lib/format';
import { syncOverrides } from '@/lib/overrides';

/**
 * The share card for a plugin page (Open Graph and Twitter). Text is the
 * English data: the bundled font covers Latin script only, and a link
 * preview is read before anyone picks a language.
 */
export const alt = 'OpenCode plugin on OpenDock';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const ascii = (s: string | null | undefined) => (s && /^[\x20-\x7e -ɏ–-…]*$/.test(s) ? s : null);
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await syncOverrides();
  const p = getPlugin(slug);
  const title = clip(ascii(p?.title) ?? p?.name ?? 'OpenDock', 48);
  const description = clip(ascii(p?.description) ?? 'An OpenCode plugin.', 150);
  const category = p ? getCategory(p.category)?.labelEn : null;
  const stats = p
    ? [
        p.downloadsMonthUnknown ? null : `${formatCount(p.downloadsMonth, 'en')} downloads / month`,
        p.starsCredited > 0 ? `${formatCount(p.starsCredited, 'en')} stars` : null,
        p.version ? `v${p.version}` : null,
      ].filter(Boolean)
    : [];

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, background: '#fafafa', color: '#111' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 30, color: '#555' }}>
          <div style={{ width: 44, height: 44, borderRadius: 10, background: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ width: 18, height: 18, border: '4px solid #fafafa', borderRadius: 3 }} />
          </div>
          OpenDock{category ? ` · ${category}` : ''}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div style={{ fontSize: 84, fontWeight: 700, letterSpacing: -3, lineHeight: 1.05 }}>{title}</div>
          <div style={{ fontSize: 34, color: '#444', lineHeight: 1.35 }}>{description}</div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 28, color: '#666' }}>
          <div style={{ display: 'flex', gap: 36 }}>
            {stats.map((s) => (
              <span key={s}>{s}</span>
            ))}
          </div>
          <span>opendock.net</span>
        </div>
      </div>
    ),
    size,
  );
}
