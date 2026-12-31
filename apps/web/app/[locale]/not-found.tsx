import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

export default async function NotFound() {
  const t = await getTranslations('notFound');
  return (
    <div className="page text-center">
      <h1>{t('title')}</h1>
      <p className="lead">{t('body')}</p>
      <Link href="/plugins" className="btn pri mt-8">{t('cta')}</Link>
    </div>
  );
}
