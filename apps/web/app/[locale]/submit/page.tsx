import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SubmitForm } from '@/components/submit-form';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { alternates } from '@/lib/seo';

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'submit' });
  return { title: t('metaTitle'), description: t('metaDescription'), alternates: alternates(locale, '/submit') };
}

export default async function SubmitPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('submit');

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
      <SubmitForm />
      <p className="mt-12 border-t border-[var(--line)] pt-6 text-[14px] text-[var(--muted)]">
        {t('keywordTip')}{' '}
        <Link href="/about#listing" className="underline underline-offset-4 hover:text-[var(--fg)]">{t('keywordLink')}</Link>
      </p>
    </div>
  );
}
