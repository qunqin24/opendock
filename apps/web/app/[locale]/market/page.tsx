import { Bot, ListChecks, Monitor, Search } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { STROKE } from '@/components/icons';
import type { Locale } from '@/i18n/routing';
import { MARKET_INSTALL } from '@/lib/install';
import { pageMetadata } from '@/lib/seo';

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'market' });
  return pageMetadata({ locale, path: '/market', title: t('metaTitle'), description: t('metaDescription') });
}

const mono = 'font-[family-name:var(--font-site-mono)]';

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24 border-t border-[var(--line)] pt-10">
      <h2 id={`${id}-title`} className="text-[28px] font-semibold tracking-[-0.03em]">{title}</h2>
      <div className="mt-6">{children}</div>
    </section>
  );
}

const USES = [
  { id: 'browse', icon: Search, command: '/market git' },
  { id: 'installed', icon: ListChecks, command: '/market-installed' },
  { id: 'desktop', icon: Monitor, command: null },
  { id: 'agent', icon: Bot, command: null },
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

  return (
    <div className="mx-auto grid max-w-3xl gap-16 px-5 pt-20 sm:px-6 sm:pt-28">
      <header>
        <h1 className="text-[clamp(2.4rem,5vw,3.5rem)] leading-[1.05] font-semibold tracking-[-0.045em]">{t('title')}</h1>
        <p className="mt-5 text-lg text-[var(--muted)]">{t('lead')}</p>
      </header>

      <Section id="install" title={t('installTitle')}>
        <pre className={`overflow-x-auto rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 py-3 ${mono} text-[13px] leading-relaxed`}>
          <span className="text-[var(--faint)] select-none">$ </span>
          {MARKET_INSTALL}
        </pre>
        <p className="mt-3 text-sm text-[var(--muted)]">{t('installHint')}</p>
      </Section>

      <Section id="use" title={t('useTitle')}>
        <ul className="grid gap-8">
          {USES.map(({ id, icon: Icon, command }) => (
            <li key={id} className="flex gap-3">
              <Icon aria-hidden strokeWidth={STROKE} className="mt-1 size-5 shrink-0" />
              <div>
                <h3 className={command ? `${mono} text-[15px] font-medium` : 'font-medium'}>{command ?? (id === 'desktop' ? t('desktopLabel') : t('agentLabel'))}</h3>
                <p className="mt-1 text-[var(--muted)]">{t(`use.${id}`)}</p>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="notes" title={t('notesTitle')}>
        <ul className="grid list-disc gap-3 pl-5 text-[var(--muted)]">
          {(['scope', 'v1', 'remote'] as const).map((id) => (
            <li key={id}>{t(`notes.${id}`)}</li>
          ))}
        </ul>
      </Section>

      <Section id="api" title={t('apiTitle')}>
        <p className="text-[var(--muted)]">{t('apiIntro')}</p>
        <ul className="mt-6 grid gap-px overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--line)]">
          {ENDPOINTS.map(({ id, path }) => (
            <li key={id} className="bg-[var(--bg)] px-5 py-4">
              <a href={path} className={`${mono} text-[13px] break-all hover:underline hover:underline-offset-4`}>
                GET {path}
              </a>
              <p className="mt-1 text-sm text-[var(--muted)]">{t(`api.${id}`)}</p>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
