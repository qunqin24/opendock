import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { isDesktop, type Plugin } from '@/lib/data';
import { COMPAT_LABEL, formatCount, formatNumber, formatRelative } from '@/lib/format';
import { pluginDescription } from '@/lib/plugin-description';
import { HealthMark } from './icons';
import { PluginAvatar } from './plugin-avatar';
import { Get, OfficialTag, useDownloads } from './plugin-card';

/** One plugin as a table-like row; the numbers drop out on narrow screens. */
function PluginRow({ p }: { p: Plugin }) {
  const t = useTranslations('common');
  const locale = useLocale() as Locale;
  const downloads = useDownloads()(p);
  return (
    <li data-anchor={p.slug} className="row">
      <PluginAvatar avatar={p.ownerAvatar} name={p.title || p.name} />
      <div>
        <p className="row-title">
          <Link href={`/plugins/${p.slug}`} className="hit li-name cut">{p.title || p.name}</Link>
          {p.official && <OfficialTag />}
          <HealthMark level={p.healthLevel} />
        </p>
        <p className="li-desc cut">{pluginDescription(p, locale) ?? t('noDescription')}</p>
      </div>
      <span className="row-num mute" title={isDesktop(p) ? t('desktopTitle') : t('compatTitle')}>
        {[p.opencode && COMPAT_LABEL[p.opencode], isDesktop(p) && t('desktop')].filter(Boolean).join(' · ')}
      </span>
      <span className="row-num" title={downloads.title}>{downloads.text}</span>
      <span className="row-num mute" title={t('starsTitle', { count: formatNumber(p.starsCredited, locale) })}>{formatCount(p.starsCredited, locale)}</span>
      <span className="row-num mute" title={t('lastPushTitle')}>{p.pushedAt ? formatRelative(p.pushedAt, locale) : '—'}</span>
      <Get p={p} />
    </li>
  );
}

export function PluginRows({ plugins }: { plugins: Plugin[] }) {
  const t = useTranslations('plugin');
  return (
    <ul className="rows">
      <li aria-hidden className="rows-head">
        <span />
        <span />
        <span>{t('worksWith')}</span>
        <span>{t('downloads')}</span>
        <span>{t('stars')}</span>
        <span>{t('lastUpdated')}</span>
        <span />
      </li>
      {plugins.map((p) => <PluginRow key={p.name} p={p} />)}
    </ul>
  );
}
