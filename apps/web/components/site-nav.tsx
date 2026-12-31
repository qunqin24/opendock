'use client';

import { Menu, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { Link, usePathname } from '@/i18n/navigation';

const LINKS = [
  { href: '/', id: 'discover' },
  { href: '/plugins', id: 'plugins' },
  { href: '/market', id: 'market' },
  { href: '/submit', id: 'submit' },
  { href: '/about', id: 'about' },
] as const;

function Links({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  return LINKS.map(({ href, id }) => (
    <Link
      key={id}
      href={href}
      onClick={onNavigate}
      aria-current={pathname === href || (href !== '/' && pathname.startsWith(`${href}/`)) ? 'page' : undefined}
    >
      {t(id)}
    </Link>
  ));
}

/** The header's links on a wide screen. */
export function SiteNav() {
  const t = useTranslations('nav');
  return (
    <nav aria-label={t('main')} className="topnav">
      <Links />
    </nav>
  );
}

/** The same links behind a button on a narrow one. */
export function SiteMenu() {
  const t = useTranslations('nav');
  const id = useId();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.documentElement.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.documentElement.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button type="button" onClick={() => setOpen((o) => !o)} className="btn ic menu-btn" aria-label={t('menu')} aria-expanded={open} aria-controls={id}>
        {open ? <X aria-hidden strokeWidth={1.75} /> : <Menu aria-hidden strokeWidth={1.75} />}
      </button>
      <nav id={id} aria-label={t('main')} className="sheet" data-open={open || undefined}>
        <Links onNavigate={() => setOpen(false)} />
      </nav>
    </>
  );
}
