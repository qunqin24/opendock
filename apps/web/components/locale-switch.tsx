'use client';

import { Check, ChevronDown, Languages } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import NextLink from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useId, useRef, useState } from 'react';
import { usePathname } from '@/i18n/navigation';
import { rememberScroll } from '@/lib/scroll-keep';
import { LANG_TAG, LOCALE_LABEL, localePrefix, routing, type Locale } from '@/i18n/routing';

function Switch() {
  const t = useTranslations('nav');
  const current = useLocale() as Locale;
  const pathname = usePathname();
  const search = useSearchParams();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const query = search.toString();
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        rootRef.current?.querySelector('button')?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Close after navigating (the header stays mounted across language changes).
  useEffect(() => setOpen(false), [current, pathname]);

  // Each prefix is spelled out so the links work without a redirect hop.
  const href = (target: Locale) => {
    const path = `${localePrefix(target)}${pathname === '/' ? '' : pathname}` || '/';
    return query ? `${path}?${query}` : path;
  };

  // Plain click: switch in place and keep the reader's spot (the new page restores it). Other clicks behave as links.
  const onSwitch = (e: React.MouseEvent<HTMLAnchorElement>, target: Locale) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (target === current) return setOpen(false);
    rememberScroll(target);
    // The hash is not part of usePathname/useSearchParams; keep it from the address bar.
    router.push(`${href(target)}${window.location.hash}`, { scroll: false });
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t('languageLabel')}
        title={t('languageLabel')}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={menuId}
        className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm text-[var(--muted)] transition-colors hover:bg-[var(--pill)] hover:text-[var(--fg)]"
      >
        <Languages aria-hidden strokeWidth={1.75} className="size-4" />
        <span lang={LANG_TAG[current]} className="max-sm:hidden">
          {LOCALE_LABEL[current]}
        </span>
        <ChevronDown aria-hidden strokeWidth={1.75} className="size-3.5 max-sm:hidden" />
      </button>
      {open && (
        <ul
          id={menuId}
          aria-label={t('languageLabel')}
          className="absolute top-[calc(100%+6px)] right-0 z-50 min-w-44 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-1.5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)]"
        >
          {routing.locales.map((l) => (
            <li key={l}>
              <NextLink
                href={href(l)}
                onClick={(e) => onSwitch(e, l)}
                data-umami-event="language-switch"
                data-umami-event-to={l}
                hrefLang={LANG_TAG[l]}
                lang={LANG_TAG[l]}
                aria-current={l === current ? 'true' : undefined}
                className={`flex items-center justify-between gap-4 rounded-lg px-2.5 py-2 text-[14px] hover:bg-[var(--card-hover)] ${
                  l === current ? 'font-medium text-[var(--fg)]' : 'text-[var(--muted)] hover:text-[var(--fg)]'
                }`}
              >
                {LOCALE_LABEL[l]}
                {l === current && <Check aria-hidden strokeWidth={2} className="size-3.5" />}
              </NextLink>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Same page in any language, keeping the query string (filters, tabs). */
export function LocaleSwitch() {
  return (
    <Suspense fallback={null}>
      <Switch />
    </Suspense>
  );
}
