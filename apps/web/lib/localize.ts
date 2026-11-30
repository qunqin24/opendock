/** Picks the reader's language from data that carries both (descriptions, categories). */
import type { Locale } from '@/i18n/routing';
import type { Category, Plugin } from './data';

/**
 * Descriptions and category names exist in English and Simplified Chinese
 * only. Traditional Chinese readers get the Simplified text (close enough to
 * read), everyone else the English one.
 */
export const hasChineseContent = (locale: Locale) => locale === 'zh' || locale === 'zh-TW';

export const pluginDescription = (p: Pick<Plugin, 'description' | 'descriptionZh'>, locale: Locale) =>
  (hasChineseContent(locale) ? p.descriptionZh : null) ?? p.description;

export const categoryLabel = (c: Pick<Category, 'label' | 'labelEn'>, locale: Locale) => (hasChineseContent(locale) ? c.label : c.labelEn);

export const categoryDescription = (c: Pick<Category, 'description' | 'descriptionEn'>, locale: Locale) =>
  hasChineseContent(locale) ? c.description : c.descriptionEn;
