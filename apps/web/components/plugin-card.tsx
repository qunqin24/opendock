import { Monitor } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { getCategory, isDesktop, type Plugin } from '@/lib/data';
import { COMPAT_LABEL, formatRelative } from '@/lib/format';
import { categoryLabel } from '@/lib/localize';
import { pluginDescription } from '@/lib/plugin-description';
import { Downloads, HealthMark, STROKE, Stars } from './icons';
import { PluginAvatar } from './plugin-avatar';

/** Grid card: header (avatar/tinted category tile, title, owner/category, compat), full-width description, stats footer. */
export function PluginCard({ p }: { p: Plugin }) {
  const t = useTranslations('common');
  const locale = useLocale() as Locale;
  const cat = getCategory(p.category);
  const catName = cat ? categoryLabel(cat, locale) : null;
  const subtitle = [p.owner, catName].filter(Boolean).join(' · ');

  return (
    <li data-anchor={p.slug}>
      <Link
        href={`/plugins/${p.slug}`}
        className="group flex h-full flex-col rounded-xl border border-[var(--line)] bg-[var(--card)] p-4 transition-colors hover:bg-[var(--card-hover)]"
      >
        <span className="flex items-start gap-3">
          <PluginAvatar avatar={p.ownerAvatar} categoryId={p.category} categoryIcon={cat?.icon} title={catName ?? undefined} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] leading-snug font-semibold tracking-[-0.01em] group-hover:underline group-hover:underline-offset-4">
              {p.title || p.name}
            </span>
            <span className="mt-0.5 flex items-center justify-between gap-2 text-[12px] text-[var(--faint)]">
              <span className="min-w-0 truncate">{subtitle}</span>
              {(p.opencode || isDesktop(p) || p.official) && (
                <span className="flex shrink-0 items-center gap-1 font-[family-name:var(--font-site-mono)] text-[10px]">
                  {p.official && (
                    <span className="rounded bg-[var(--official-bg)] px-1.5 py-0.5 font-sans font-medium text-[var(--official-fg)]" title={t('officialTitle')}>
                      {t('official')}
                    </span>
                  )}
                  {p.opencode && (
                    <span className="rounded bg-[var(--pill)] px-1.5 py-0.5 text-[var(--muted)]" title={t('compatTitle')}>
                      {COMPAT_LABEL[p.opencode]}
                    </span>
                  )}
                  {isDesktop(p) && (
                    <span className="inline-flex items-center rounded bg-[var(--pill)] p-1 text-[var(--muted)]" title={t('desktopTitle')}>
                      <Monitor aria-hidden className="size-3" strokeWidth={STROKE} />
                      <span className="sr-only">{t('desktop')}</span>
                    </span>
                  )}
                </span>
              )}
            </span>
          </span>
        </span>

        <span className="mt-3 line-clamp-2 text-[13.5px] leading-relaxed text-[var(--muted)]">
          {pluginDescription(p, locale) ?? t('noDescription')}
        </span>

        <span className="mt-auto pt-3">
          <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[var(--line)] pt-2.5 font-[family-name:var(--font-site-mono)] text-[11px] text-[var(--faint)]">
            <span className="flex items-center gap-3">
              <Downloads n={p.downloadsMonth} unknown={p.downloadsMonthUnknown} />
              {p.starsCredited > 0 && <Stars n={p.starsCredited} />}
            </span>
            <span className="ml-auto flex items-center gap-2">
              {p.pushedAt && (
                <span className="whitespace-nowrap" title={t('lastPushTitle')}>
                  {formatRelative(p.pushedAt, locale)}
                </span>
              )}
              <HealthMark level={p.healthLevel} className="size-3" />
            </span>
          </span>
        </span>
      </Link>
    </li>
  );
}
