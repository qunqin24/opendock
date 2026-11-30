import type { Metadata } from 'next';
import { LANG_TAG, localePrefix, routing, type Locale } from '@/i18n/routing';

/** Path of a page in one language: English owns the bare path, the others add their prefix. */
export const localizedPath = (locale: Locale, path: string) => `${localePrefix(locale)}${path === '/' ? '' : path}` || '/';

/** hreflang map for a page that exists in every language; `x-default` is English. */
export function languageAlternates(path: string, base = ''): Record<string, string> {
  const url = (l: Locale) => {
    const p = localizedPath(l, path);
    return base ? (p === '/' ? base : `${base}${p}`) : p;
  };
  return {
    ...Object.fromEntries(routing.locales.map((l) => [LANG_TAG[l], url(l)])),
    'x-default': url(routing.defaultLocale),
  };
}

/** Canonical + hreflang for a path that exists in every language. */
export function alternates(locale: Locale, path: string): Metadata['alternates'] {
  return { canonical: localizedPath(locale, path), languages: languageAlternates(path) };
}
