import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CategoryRequestForm } from '@/components/category-request-form';
import { ReportForm } from '@/components/report-form';
import { SubmitForm } from '@/components/submit-form';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { getCategories, getPlugin } from '@/lib/data';
import { categoryLabel } from '@/lib/localize';
import { syncOverrides } from '@/lib/overrides';
import { pageMetadata } from '@/lib/seo';

/**
 * The one page for plugin authors: get a package listed (default) or move a
 * listed plugin to another category (?type=category, optionally with
 * &plugin=<slug> from a plugin page). /category-request redirects here.
 */

type Tab = 'listing' | 'category' | 'report';
type Props = {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ type?: string; plugin?: string }>;
};

const tabOf = (type: string | undefined): Tab => (type === 'category' || type === 'report' ? type : 'listing');
const NAMESPACE = { listing: 'submit', category: 'categoryRequest', report: 'report' } as const;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  const tab = tabOf((await searchParams).type);
  const t = await getTranslations({ locale, namespace: NAMESPACE[tab] });
  return pageMetadata({ locale, path: '/submit', title: t('metaTitle'), description: t('metaDescription') });
}

export default async function SubmitPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { type, plugin: slug } = await searchParams;
  const tab = tabOf(type);
  const hub = await getTranslations('submitHub');
  const t = await getTranslations(NAMESPACE[tab]);

  let form: React.ReactNode;
  if (tab === 'report') {
    await syncOverrides();
    const plugin = slug ? getPlugin(slug.toLowerCase()) : undefined;
    form = <ReportForm initialSlug={plugin?.slug ?? null} />;
  } else if (tab === 'category') {
    await syncOverrides();
    // Arriving from a plugin page: start with its URL filled in.
    const plugin = slug ? getPlugin(slug.toLowerCase()) : undefined;
    const categories = getCategories().map((c) => ({ id: c.id, label: categoryLabel(c, locale), icon: c.icon }));
    form = <CategoryRequestForm categories={categories} initialSlug={plugin?.slug ?? null} />;
  } else {
    form = <SubmitForm />;
  }

  const tabs: { id: Tab; href: string }[] = [
    { id: 'listing', href: '/submit' },
    { id: 'category', href: '/submit?type=category' },
    { id: 'report', href: '/submit?type=report' },
  ];

  return (
    <div className="mx-auto max-w-2xl px-5 pt-16 sm:px-6 sm:pt-24">
      <nav aria-label={hub('tabsLabel')} className="mb-10 inline-flex rounded-lg border border-[var(--line)] p-1 text-[14px]">
        {tabs.map(({ id, href }) => (
          <Link
            key={id}
            href={href}
            aria-current={id === tab ? 'page' : undefined}
            className={
              id === tab
                ? 'rounded-md bg-[var(--fg)] px-3.5 py-1.5 font-medium text-[var(--bg)]'
                : 'rounded-md px-3.5 py-1.5 text-[var(--muted)] transition-colors hover:text-[var(--fg)]'
            }
          >
            {hub(`tabs.${id}`)}
          </Link>
        ))}
      </nav>
      <header>
        <h1 className="text-[clamp(2.2rem,5vw,3.2rem)] leading-[1.05] font-semibold tracking-[-0.045em]">{t('title')}</h1>
        <p className="mt-5 text-lg text-[var(--muted)]">{t('lead')}</p>
      </header>
      {tab !== 'report' && (
        <ol className="mt-8 grid gap-2 text-[15px] text-[var(--muted)]">
          {(['accepted', 'rejected', 'review'] as const).map((k) => (
            <li key={k} className="flex gap-2">
              <span aria-hidden className="text-[var(--faint)]">—</span>
              {(t as unknown as (key: string) => string)(`how.${k}`)}
            </li>
          ))}
        </ol>
      )}
      {form}
      <p className="mt-12 border-t border-[var(--line)] pt-6 text-[14px] text-[var(--muted)]">
        {tab === 'listing' ? (
          <>
            {t('keywordTip')}{' '}
            <Link href="/about#listing" className="underline underline-offset-4 hover:text-[var(--fg)]">{t('keywordLink')}</Link>
          </>
        ) : tab === 'report' ? (
          <>
            {hub('reportGithub')}{' '}
            <a href="https://github.com/qunqin24/opendock/issues/new?template=data-correction.yml" className="underline underline-offset-4 hover:text-[var(--fg)]">GitHub</a>
          </>
        ) : (
          <>
            {hub('notListed')}{' '}
            <Link href="/submit" className="underline underline-offset-4 hover:text-[var(--fg)]">{hub('notListedLink')}</Link>
          </>
        )}
      </p>
    </div>
  );
}
