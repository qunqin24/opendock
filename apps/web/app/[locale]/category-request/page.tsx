import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CategoryRequestForm } from '@/components/category-request-form';
import type { Locale } from '@/i18n/routing';
import { getCategories, getPlugin } from '@/lib/data';
import { categoryLabel } from '@/lib/localize';
import { syncOverrides } from '@/lib/overrides';
import { alternates } from '@/lib/seo';

type Props = {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ plugin?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'categoryRequest' });
  return { title: t('metaTitle'), description: t('metaDescription'), alternates: alternates(locale, '/category-request') };
}

export default async function CategoryRequestPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  await syncOverrides();
  const t = await getTranslations('categoryRequest');
  const { plugin: slug } = await searchParams;
  // Arriving from a plugin page: start with its URL filled in.
  const plugin = slug ? getPlugin(slug.toLowerCase()) : undefined;
  const categories = getCategories().map((c) => ({ id: c.id, label: categoryLabel(c, locale), icon: c.icon }));

  return (
    <div className="mx-auto max-w-2xl px-5 pt-20 sm:px-6 sm:pt-28">
      <header>
        <h1 className="text-[clamp(2.2rem,5vw,3.2rem)] leading-[1.05] font-semibold tracking-[-0.045em]">{t('title')}</h1>
        <p className="mt-5 text-lg text-[var(--muted)]">{t('lead')}</p>
      </header>
      <ol className="mt-8 grid gap-2 text-[15px] text-[var(--muted)]">
        {(['accepted', 'rejected', 'review'] as const).map((k) => (
          <li key={k} className="flex gap-2">
            <span aria-hidden className="text-[var(--faint)]">—</span>
            {t(`how.${k}`)}
          </li>
        ))}
      </ol>
      <CategoryRequestForm categories={categories} initialSlug={plugin?.slug ?? null} />
    </div>
  );
}
