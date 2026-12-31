import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CopyCommand } from '@/components/get-button';
import type { Locale } from '@/i18n/routing';
import { MARKET_INSTALL } from '@/lib/install';
import { hasChineseContent } from '@/lib/localize';
import { pageMetadata } from '@/lib/seo';

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'market' });
  return pageMetadata({ locale, path: '/market', title: t('metaTitle'), description: t('metaDescription') });
}

const USES = [
  { id: 'browse', command: '/market git' },
  { id: 'installed', command: '/market-installed' },
  { id: 'desktop', command: null },
  { id: 'agent', command: null },
] as const;

const ENDPOINTS = [
  { id: 'catalog', path: '/api/v1/catalog?locale=en' },
  { id: 'plugin', path: '/api/v1/plugin?name=opencode-opendock' },
  { id: 'search', path: '/api/v1/search?q=git&compat=v2' },
  { id: 'author', path: '/api/v1/author?login=dietrichgebert' },
  { id: 'categories', path: '/api/v1/categories' },
] as const;

export default async function MarketPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('market');

  const shots = hasChineseContent(locale) ? 'zh' : 'en';

  return (
    <>
      <section id="install" className="show">
        <div className="wrap">
          <h1>{t('title')}</h1>
          <p>{t('lead')}</p>
          <CopyCommand command={MARKET_INSTALL} />
          <p className="!mt-3.5 !text-[15px]">{t('installHint')}</p>
        </div>
        <div className="win">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/shots/market-${shots}.webp`} alt={t('shotDesktop')} width={1554} height={1139} />
        </div>
      </section>

      <div className="page !pt-0">
        <section id="use" aria-labelledby="use-title" className="blk">
          <h2 id="use-title">{t('useTitle')}</h2>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/shots/terminal-${shots}.webp`} alt={t('shotTerminal')} width={1594} height={556} loading="lazy" className="mb-4 h-auto w-full rounded-[20px]" />
          <ul className="quad">
            {USES.map(({ id, command }) => (
              <li key={id}>
                <h3>{command ? <code>{command}</code> : id === 'desktop' ? t('desktopLabel') : t('agentLabel')}</h3>
                <p>{t(`use.${id}`)}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="notes" aria-labelledby="notes-title" className="blk">
          <h2 id="notes-title">{t('notesTitle')}</h2>
          <ul className="how">
            {(['scope', 'v1', 'remote'] as const).map((id) => <li key={id}>{t(`notes.${id}`)}</li>)}
          </ul>
        </section>

        <section id="api" aria-labelledby="api-title" className="blk">
          <h2 id="api-title">{t('apiTitle')}</h2>
          <p className="mute">{t('apiIntro')}</p>
          <ul className="kv [--k:380px] [--km:1fr] max-sm:[&>li]:grid-cols-1 max-sm:[&>li]:gap-1">
            {ENDPOINTS.map(({ id, path }) => (
              <li key={id}>
                <a href={path} className="hover:underline hover:underline-offset-4"><code>{path}</code></a>
                <span>{t(`api.${id}`)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
