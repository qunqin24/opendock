import { Download, Star } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { isDesktop, type Plugin } from '@/lib/data';
import { COMPAT_LABEL, formatCount, formatNumber, formatRelative } from '@/lib/format';
import { terminalCommand } from '@/lib/install';
import { pluginDescription } from '@/lib/plugin-description';
import { GetButton } from './get-button';
import { HealthMark, STROKE } from './icons';
import { PluginAvatar } from './plugin-avatar';

/** Copies the install command; a plugin OpenCode 2 cannot install links to its page, which says how. */
export function Get({ p }: { p: Plugin }) {
  const t = useTranslations('common');
  const command = terminalCommand(p);
  const name = p.title || p.name;
  if (command) return <GetButton slug={p.slug} name={name} command={command} />;
  return (
    <Link href={`/plugins/${p.slug}`} className="get" tabIndex={-1} aria-hidden>
      {t('view')}
    </Link>
  );
}

export function OfficialTag() {
  const t = useTranslations('common');
  return <span className="tag" title={t('officialTitle')}>{t('official')}</span>;
}

/** Monthly downloads in short form, or a dash while npm has not answered yet. */
export function useDownloads() {
  const t = useTranslations('common');
  const locale = useLocale() as Locale;
  return (p: Plugin) =>
    p.downloadsMonthUnknown
      ? { text: '—', title: t('downloadsUnknown') }
      : { text: formatCount(p.downloadsMonth, locale), title: t('downloadsTitle', { count: formatNumber(p.downloadsMonth, locale) }) };
}

/** One plugin as a card. The title link covers the card; the button sits above it. */
export function PluginCard({ p }: { p: Plugin }) {
  const t = useTranslations('common');
  const locale = useLocale() as Locale;
  const downloads = useDownloads()(p);
  return (
    <li data-anchor={p.slug} className="card">
      <div className="card-top">
        <PluginAvatar avatar={p.ownerAvatar} name={p.title || p.name} />
        <Get p={p} />
      </div>
      <div>
        <p className="row-title">
          <Link href={`/plugins/${p.slug}`} className="hit card-name cut">{p.title || p.name}</Link>
          {p.official && <OfficialTag />}
        </p>
        <p className="card-desc line-clamp-2">{pluginDescription(p, locale) ?? t('noDescription')}</p>
      </div>
      <div className="card-foot">
        <span title={downloads.title}>
          <Download aria-hidden strokeWidth={STROKE} className="size-3.5" />
          {downloads.text}
          <span className="sr-only"> {t('downloadsSr')}</span>
        </span>
        {p.starsCredited > 0 && (
          <span title={t('starsTitle', { count: formatNumber(p.starsCredited, locale) })}>
            <Star aria-hidden strokeWidth={STROKE} className="size-3.5" />
            {formatCount(p.starsCredited, locale)}
            <span className="sr-only"> {t('starsSr')}</span>
          </span>
        )}
        <span title={t('lastPushTitle')}>
          <HealthMark level={p.healthLevel} />
          {p.pushedAt && formatRelative(p.pushedAt, locale)}
        </span>
        {(p.opencode || isDesktop(p)) && (
          <span title={t('compatTitle')}>{[p.opencode && COMPAT_LABEL[p.opencode], isDesktop(p) && t('desktop')].filter(Boolean).join(' · ')}</span>
        )}
      </div>
    </li>
  );
}
