/**
 * Site locales that get machine-translated plugin descriptions, and the Bing
 * target for each. Simplified Chinese is separate: it is `descriptionZh` on
 * each plugin (admin can override it). The rest are written to
 * <snapshot>/descriptions/<locale>.json and read by
 * apps/web/lib/plugin-description.ts. Keep in step with apps/web/i18n/routing.ts.
 */
export const DESCRIPTION_LOCALES = {
  'zh-TW': 'zh-Hant',
  ja: 'ja',
  ko: 'ko',
  es: 'es',
  fr: 'fr',
  de: 'de',
  'pt-BR': 'pt',
  ru: 'ru',
};
