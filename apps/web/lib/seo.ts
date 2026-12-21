import type { Metadata } from 'next';
import { LANG_TAG, localePrefix, routing, type Locale } from '../i18n/routing.ts';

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

export const SITE = 'https://www.opendock.net';

/** Reject duplicate, non-decimal and out-of-range page parameters. */
export function validPage(raw: string | string[] | undefined, pages: number): number | null {
  if (raw === undefined) return 1;
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) return null;
  const page = Number(raw);
  return Number.isSafeInteger(page) && page <= pages ? page : null;
}

export function pagePath(base: string, page: number): string {
  return page === 1 ? base : `${base}${base.includes('?') ? '&' : '?'}page=${page}`;
}

/** Only the default ordering of the full catalog and categories has indexable pagination. */
export function pluginListSeo(sp: Record<string, string | string[] | undefined>, category: string | undefined, page: number) {
  const base = category ? `/plugins?category=${encodeURIComponent(category)}` : '/plugins';
  const search = Boolean(Array.isArray(sp.q) ? sp.q[0] : sp.q);
  const sorted = sp.sort !== undefined;
  const filtered = sp.compat !== undefined || sp.opencode !== undefined || sp.maintained !== undefined;
  return {
    path: search ? '/plugins' : sorted || filtered ? base : pagePath(base, page),
    noindex: search || sorted,
  };
}

/** Open Graph wants `en_US`-style tags. */
const ogLocale = (l: Locale) => LANG_TAG[l].replace('-', '_');

/**
 * Everything a page's metadata needs in one place: title, description,
 * canonical + hreflang, Open Graph and Twitter cards, and noindex for pages
 * search engines should not list (search results). `image: false` leaves
 * the image to a route's opengraph-image file.
 */
export function pageMetadata(opts: {
  locale: Locale;
  path: string;
  title?: string;
  description?: string | null;
  type?: 'website' | 'article' | 'profile';
  image?: string | false;
  noindex?: boolean;
}): Metadata {
  const { locale, path, title, type = 'website', image = '/og.png', noindex = false } = opts;
  const description = opts.description ?? undefined;
  const url = localizedPath(locale, path);
  const images = image === false ? undefined : [image];
  return {
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    alternates: { canonical: url, languages: languageAlternates(path) },
    openGraph: {
      type,
      siteName: 'OpenDock',
      url,
      locale: ogLocale(locale),
      alternateLocale: routing.locales.filter((l) => l !== locale).map(ogLocale),
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      ...(images ? { images } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      ...(images ? { images } : {}),
    },
    ...(noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

/** Absolute URL of a page in one language, for structured data. */
export const absoluteUrl = (locale: Locale, path: string) => {
  const p = localizedPath(locale, path);
  return p === '/' ? SITE : `${SITE}${p}`;
};
