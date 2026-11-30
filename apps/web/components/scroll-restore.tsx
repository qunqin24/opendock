'use client';

import { useLocale } from 'next-intl';
import { useEffect } from 'react';
import { restoreScroll } from '@/lib/scroll-keep';

/** Renders nothing; puts the reader back in place after a language switch (see lib/scroll-keep.ts). */
export function ScrollRestore() {
  const locale = useLocale();
  // No cleanup on purpose: React's dev double-run would cancel the restore it just started.
  useEffect(() => {
    restoreScroll(locale);
  }, [locale]);
  return null;
}
