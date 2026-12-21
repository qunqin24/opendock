import { defineRouting } from 'next-intl/routing';

/**
 * English owns the bare paths (`/plugins`), Chinese lives under `/zh`
 * (`/zh/plugins`) — the same URLs as the legacy site. Every other language
 * has a lowercase prefix (`/ja`, `/zh-tw`, `/pt-br`). No automatic redirect
 * by browser language: every URL shows one language, which keeps links and
 * search results stable. The header menu changes language.
 */
const PREFIXES = { 'zh-TW': '/zh-tw', 'pt-BR': '/pt-br' } as const;

export const routing = defineRouting({
  locales: ['en', 'zh', 'zh-TW', 'ja', 'ko', 'es', 'fr', 'de', 'pt-BR', 'ru'],
  defaultLocale: 'en',
  localePrefix: {
    mode: 'as-needed',
    // The locale id keeps BCP 47 casing (`zh-TW`); the URL is lowercase.
    prefixes: PREFIXES,
  },
  localeDetection: false,
  // Page metadata owns hreflang. Middleware links omit category and page.
  alternateLinks: false,
});

export type Locale = (typeof routing.locales)[number];

/** BCP 47 tags for `<html lang>`, Intl formatters and hreflang. */
export const LANG_TAG: Record<Locale, string> = {
  en: 'en',
  zh: 'zh-CN',
  'zh-TW': 'zh-TW',
  ja: 'ja',
  ko: 'ko',
  es: 'es',
  fr: 'fr',
  de: 'de',
  'pt-BR': 'pt-BR',
  ru: 'ru',
};

/** Each language in its own words, for the language menu. */
export const LOCALE_LABEL: Record<Locale, string> = {
  en: 'English',
  zh: '简体中文',
  'zh-TW': '繁體中文',
  ja: '日本語',
  ko: '한국어',
  es: 'Español',
  fr: 'Français',
  de: 'Deutsch',
  'pt-BR': 'Português (Brasil)',
  ru: 'Русский',
};

/** URL prefix of a locale: '' for English, `/zh`, `/zh-tw`, … */
export const localePrefix = (locale: Locale): string =>
  locale === routing.defaultLocale ? '' : (PREFIXES as Record<string, string>)[locale] ?? `/${locale}`;

/** The admin app is English and Chinese only; it has its own message files. */
export const ADMIN_LOCALES = ['en', 'zh'] as const;
export type AdminLocale = (typeof ADMIN_LOCALES)[number];
