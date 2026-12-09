import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { getCategory, isDesktop, type Plugin } from '@/lib/data';
import { COMPAT_LABEL, formatRelative } from '@/lib/format';
import { categoryLabel } from '@/lib/localize';
import { pluginDescription } from '@/lib/plugin-description';
import { Downloads, HealthMark, Stars } from './icons';
import { PluginAvatar } from './plugin-avatar';

/** One plugin in a list: category tile, name, description, and the numbers that decide a pick. */
export function PluginListItem({ p }: { p: Plugin }) {
  const t = useTranslations('common');
  const locale = useLocale() as Locale;
  const cat = getCategory(p.category);
  return (
    <li data-anchor={p.slug} className="border-b border-[var(--line)] last:border-b-0">
      <Link href={`/plugins/${p.slug}`} className="group flex gap-4 py-4">
        <PluginAvatar
          avatar={p.ownerAvatar}
          categoryId={p.category}
          categoryIcon={cat?.icon}
          title={cat ? categoryLabel(cat, locale) : undefined}
          ringClass="ring-[var(--bg)]"
        />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-[15px] font-semibold tracking-[-0.01em] group-hover:underline group-hover:underline-offset-4">{p.title || p.name}</span>
            {p.official && (
              <span className="rounded bg-[var(--official-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--official-fg)]" title={t('officialTitle')}>
                {t('official')}
              </span>
            )}
            {p.owner && <span className="text-[13px] text-[var(--faint)]">{t('by', { owner: p.owner })}</span>}
          </span>
          <span className="mt-1 line-clamp-2 text-[14px] leading-snug text-[var(--muted)]">{pluginDescription(p, locale) ?? t('noDescription')}</span>
          <span className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-[family-name:var(--font-site-mono)] text-[12px] text-[var(--faint)]">
            <Downloads n={p.downloadsMonth} unknown={p.downloadsMonthUnknown} />
            <Stars n={p.starsCredited} />
            <span title={t('lastPushTitle')}>{formatRelative(p.pushedAt, locale)}</span>
            {p.opencode && <span title={t('compatTitle')}>{t('opencode', { versions: COMPAT_LABEL[p.opencode] })}</span>}
            {isDesktop(p) && <span title={t('desktopTitle')}>{t('desktop')}</span>}
            <HealthMark level={p.healthLevel} withLabel className="size-3" />
          </span>
        </span>
      </Link>
    </li>
  );
}
