import type { Metadata } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Geist_Mono, Inter } from 'next/font/google';
import { notFound } from 'next/navigation';
import Script from 'next/script';
import { BackToTop } from '@/components/back-to-top';
import { ScrollRestore } from '@/components/scroll-restore';
import { LocaleSwitch } from '@/components/locale-switch';
import { Logo } from '@/components/logo';
import { SiteMenu, SiteNav } from '@/components/site-nav';
import { SearchButton, SearchPanel, type SearchItem } from '@/components/site-search';
import { ThemeButton } from '@/components/theme';
import { Toaster } from '@/components/toast';
import { Link } from '@/i18n/navigation';
import { LANG_TAG, routing, type Locale } from '@/i18n/routing';
import { umamiScript } from '@/lib/analytics';
import { getCategory, getMeta, getTrending } from '@/lib/data';
import { formatNumber } from '@/lib/format';
import { categoryLabel } from '@/lib/localize';
import { pluginDescription } from '@/lib/plugin-description';
import { absoluteUrl, alternates, SITE } from '@/lib/seo';
import { JsonLd } from '@/components/json-ld';
import '../globals.css';
import './site.css';
import './design.css';
import { syncOverrides } from '@/lib/overrides';
import { THEME_SCRIPT } from '@/lib/theme';

const sans = Inter({ subsets: ['latin'], variable: '--font-site-sans' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-site-mono' });

const REPO = 'https://github.com/qunqin24/opendock';

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };

/**
 * Pages without request data (home, about, submit) are prerendered. Rebuild
 * them at most every 5 minutes so the daily data refresh, admin overrides
 * and newly listed plugins reach them without a redeploy.
 */
export const revalidate = 300;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'meta' });
  return {
    metadataBase: new URL('https://www.opendock.net'),
    title: { default: t('title'), template: '%s · OpenDock' },
    description: t('description'),
    alternates: alternates(locale as Locale, '/'),
    openGraph: { siteName: 'OpenDock', type: 'website', images: ['/og.png'] },
    twitter: { card: 'summary_large_image', images: ['/og.png'] },
  };
}

/** Site shell: one header with the search, one footer, in the page's language. */
export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  await syncOverrides();
  const t = await getTranslations('footer');
  const nav = await getTranslations('nav');
  const meta = getMeta();
  const siteMeta = await getTranslations('meta');
  const about = await getTranslations('about');
  const umami = await umamiScript();
  // What the search panel shows before anything is typed.
  const trending: SearchItem[] = getTrending(6).map((p) => {
    const category = getCategory(p.category);
    return {
      slug: p.slug,
      name: p.name,
      title: p.title,
      description: pluginDescription(p, locale),
      ownerAvatar: p.ownerAvatar ?? null,
      categoryLabel: category ? categoryLabel(category, locale) : null,
    };
  });

  // Internal links go through the locale-aware Link; outside links are plain anchors.
  const footer = [
    {
      title: t('directory'),
      links: [
        { href: '/plugins', label: t('allPlugins') },
        { href: '/#categories', label: t('categories') },
        { href: '/plugins?sort=trending', label: t('trending') },
      ],
    },
    {
      title: t('authors'),
      links: [
        { href: '/submit', label: t('submit') },
        { href: '/about#ranking', label: t('ranking') },
        { href: '/about#listing', label: t('listing') },
        { href: '/submit?type=category', label: t('categoryRequest') },
        { href: '/submit?type=report', label: t('report') },
      ],
    },
    {
      title: t('project'),
      links: [
        { href: '/about', label: about('title') },
        { href: '/market', label: t('dock') },
        { href: '/about#mcp', label: t('mcp') },
        { href: REPO, label: 'GitHub', external: true },
      ],
    },
  ];

  return (
    // The theme script sets data-theme before React takes over.
    <html lang={LANG_TAG[locale]} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <NextIntlClientProvider>
          <div className={`${sans.variable} ${mono.variable} site antialiased`}>
            <a href="#main" className="site-skip">{nav('skip')}</a>
            <header className="top">
              <div className="wrap">
                <Link href="/" className="justify-self-start" aria-label={nav('home')}>
                  <Logo className="!h-5" />
                </Link>
                <SiteNav />
                <div className="acts">
                  <SearchButton />
                  <LocaleSwitch />
                  <ThemeButton />
                  <SiteMenu />
                </div>
              </div>
            </header>
            <main id="main" tabIndex={-1} className="outline-none">
              {children}
            </main>
            <BackToTop />
            <ScrollRestore />
            <footer className="foot">
              <div className="wrap">
                <div className="foot-cols">
                  <div>
                    <Logo className="!h-5 text-[var(--fg)]" />
                    <p className="mt-3 max-w-xs">{t('tagline')}</p>
                  </div>
                  {footer.map((col) => (
                    <nav key={col.title} aria-label={col.title}>
                      <h2>{col.title}</h2>
                      <ul>
                        {col.links.map((l) => (
                          <li key={l.label}>{'external' in l ? <a href={l.href}>{l.label}</a> : <Link href={l.href}>{l.label}</Link>}</li>
                        ))}
                      </ul>
                    </nav>
                  ))}
                </div>
                <p className="foot-end">{t('status', { count: formatNumber(meta.total, locale) })}</p>
              </div>
            </footer>
            <SearchPanel total={meta.total} trending={trending} />
            <Toaster />
          </div>
        </NextIntlClientProvider>
        <JsonLd
          data={[
            {
              '@context': 'https://schema.org',
              '@type': 'WebSite',
              name: 'OpenDock',
              url: absoluteUrl(locale, '/'),
              inLanguage: LANG_TAG[locale],
              description: siteMeta('description'),
              potentialAction: {
                '@type': 'SearchAction',
                target: { '@type': 'EntryPoint', urlTemplate: `${absoluteUrl(locale, '/plugins')}?q={search_term_string}` },
                'query-input': 'required name=search_term_string',
              },
            },
            {
              '@context': 'https://schema.org',
              '@type': 'Organization',
              name: 'OpenDock',
              url: SITE,
              logo: `${SITE}/icon.svg`,
              sameAs: [REPO],
            },
          ]}
        />
        {umami && (
          <Script
            src={umami.src}
            data-website-id={umami.websiteId}
            {...(umami.domains ? { 'data-domains': umami.domains } : {})}
            strategy="afterInteractive"
          />
        )}
      </body>
    </html>
  );
}
