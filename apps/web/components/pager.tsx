import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

/** Previous · "Page 2 of 5" · Next. Renders nothing for a single page. */
export async function Pager({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages <= 1) return null;
  const t = await getTranslations('list');
  const link = 'inline-flex items-center gap-1 rounded-lg px-3 py-1.5 hover:bg-[var(--pill)]';
  return (
    <nav aria-label={t('pages')} className="mt-10 flex items-center justify-between text-[14px]">
      {page > 1 ? (
        <Link href={href(page - 1)} className={link}>
          <ChevronLeft aria-hidden className="size-4" strokeWidth={1.75} /> {t('previous')}
        </Link>
      ) : (
        <span />
      )}
      <span className="font-[family-name:var(--font-site-mono)] text-[13px] text-[var(--faint)]">{t('page', { page: String(page), pages: String(pages) })}</span>
      {page < pages ? (
        <Link href={href(page + 1)} className={link}>
          {t('next')} <ChevronRight aria-hidden className="size-4" strokeWidth={1.75} />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
