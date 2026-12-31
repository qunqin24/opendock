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
    <div className="page">
      <nav aria-label={hub('tabsLabel')} className="tabs mb-8">
        {tabs.map(({ id, href }) => (
          <Link key={id} href={href} aria-current={id === tab ? 'page' : undefined}>{hub(`tabs.${id}`)}</Link>
        ))}
      </nav>
      <h1>{t('title')}</h1>
      <p className="lead">{t('lead')}</p>
      <div className={tab === 'report' ? 'form one' : 'form'}>
        <div>
          {form}
          <p className="mute mt-10 border-t border-[var(--line)] pt-5 text-[15px]">
            {tab === 'listing' ? (
              <>
                {t('keywordTip')}{' '}
                <Link href="/about#listing" className="u">{t('keywordLink')}</Link>
              </>
            ) : tab === 'report' ? (
              <>
                {hub('reportGithub')}{' '}
                <a href="https://github.com/qunqin24/opendock/issues/new?template=data-correction.yml" className="u">GitHub</a>
              </>
            ) : (
              <>
                {hub('notListed')}{' '}
                <Link href="/submit" className="u">{hub('notListedLink')}</Link>
              </>
            )}
          </p>
        </div>
        {tab !== 'report' && (
          <section aria-labelledby="after-title">
            <h2 id="after-title" className="mb-3 text-[17px]">{hub('after')}</h2>
            <ol className="how">
              {(['accepted', 'rejected', 'review'] as const).map((k) => (
                <li key={k}>{(t as unknown as (key: string) => string)(`how.${k}`)}</li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </div>
  );
}
