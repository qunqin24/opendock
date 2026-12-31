'use client';

import { SunMoon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useLayoutEffect } from 'react';
import { THEME_KEY as KEY } from '@/lib/theme';

function saved() {
  try {
    const theme = localStorage.getItem(KEY);
    return theme === 'dark' || theme === 'light' ? theme : null;
  } catch {
    return null;
  }
}

/** Follows the system until it is pressed; then the choice is kept in this browser. */
export function ThemeButton() {
  const t = useTranslations('nav');

  // Changing the language mounts a new <html>, without the attribute the script had set.
  useLayoutEffect(() => {
    const theme = saved();
    if (theme) document.documentElement.dataset.theme = theme;
  }, []);

  function flip() {
    const root = document.documentElement;
    const now = root.dataset.theme ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = now === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* storage blocked: the choice lasts until the page is reloaded */
    }
  }

  return (
    <button type="button" onClick={flip} className="btn ic" aria-label={t('theme')} title={t('theme')}>
      <SunMoon aria-hidden strokeWidth={1.75} />
    </button>
  );
}
