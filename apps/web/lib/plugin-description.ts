/**
 * A plugin's description in the reader's language (server only).
 *
 *   zh            descriptionZh (admin override or the crawler's translation)
 *   other locales <snapshot>/descriptions/<locale>.json, written by the
 *                 crawler (scripts/lib/description-locales.mjs); zh-TW falls
 *                 back to the Simplified text
 *   anything else, or no translation yet: the English description
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Locale } from '@/i18n/routing';
import { snapshotGeneration, type Plugin } from './data';
import { dataDir } from './paths';

type Cache = { gen: number; maps: Map<string, Record<string, string> | null> };
const shared = globalThis as typeof globalThis & { __opendockDescriptions?: Cache };

function translations(locale: Locale): Record<string, string> | null {
  const gen = snapshotGeneration();
  let cache = shared.__opendockDescriptions;
  // A new snapshot was published: read the files again.
  if (!cache || cache.gen !== gen) cache = shared.__opendockDescriptions = { gen, maps: new Map() };
  if (!cache.maps.has(locale)) {
    let map: Record<string, string> | null = null;
    try {
      map = JSON.parse(fs.readFileSync(path.join(dataDir(), 'descriptions', `${locale}.json`), 'utf8'));
    } catch {
      /* not translated yet */
    }
    cache.maps.set(locale, map);
  }
  return cache.maps.get(locale) ?? null;
}

export function pluginDescription(p: Pick<Plugin, 'name' | 'description' | 'descriptionZh'>, locale: Locale): string | null {
  if (locale === 'en') return p.description;
  if (locale === 'zh') return p.descriptionZh ?? p.description;
  return translations(locale)?.[p.name] ?? (locale === 'zh-TW' ? p.descriptionZh : null) ?? p.description;
}
