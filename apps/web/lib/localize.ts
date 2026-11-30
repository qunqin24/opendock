/** Picks the reader's language from data that carries both (descriptions, categories). */
import type { Locale } from '@/i18n/routing';
import { CATEGORY_I18N } from './category-i18n';
import type { Category } from './data';

/**
 * Descriptions and category names. The snapshot carries English and
 * Simplified Chinese; category names for the other locales live in
 * lib/category-i18n.ts, and plugin descriptions for them in
 * <snapshot>/descriptions/<locale>.json (see lib/plugin-description.ts).
 * Traditional Chinese falls back to the Simplified text, everyone else to
 * English.
 */
export const hasChineseContent = (locale: Locale) => locale === 'zh' || locale === 'zh-TW';

export const categoryLabel = (c: Pick<Category, 'id' | 'label' | 'labelEn'>, locale: Locale) =>
  CATEGORY_I18N[locale]?.[c.id]?.label ?? (hasChineseContent(locale) ? c.label : c.labelEn);

export const categoryDescription = (c: Pick<Category, 'id' | 'description' | 'descriptionEn'>, locale: Locale) =>
  CATEGORY_I18N[locale]?.[c.id]?.description ?? (hasChineseContent(locale) ? c.description : c.descriptionEn);
