import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

/** "Page 2 of 5" with Previous and Next. Renders nothing for a single page. */
export async function Pager({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages <= 1) return null;
  const t = await getTranslations('list');
  return (
    <nav aria-label={t('pages')} className="pager">
      <span>{t('page', { page: String(page), pages: String(pages) })}</span>
      <span className="flex gap-2">
        {page > 1 && <Link href={href(page - 1)} className="btn">{t('previous')}</Link>}
        {page < pages && <Link href={href(page + 1)} className="btn">{t('next')}</Link>}
      </span>
    </nav>
  );
}
