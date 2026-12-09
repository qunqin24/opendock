import type { MetadataRoute } from 'next';
import { getAuthorKeys } from '@/lib/authors';
import { getCategories, getMeta, getPlugins } from '@/lib/data';
import { syncOverrides } from '@/lib/overrides';
import { languageAlternates } from '@/lib/seo';

import { SITE } from '@/lib/seo';

/** Every public page in every language, with hreflang alternates. Rebuilt on each request so new plugins show up. */
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await syncOverrides();
  const generated = new Date(getMeta().generatedAt);
  const entry = (path: string, lastModified: Date, priority: number): MetadataRoute.Sitemap[number] => ({
    url: `${SITE}${path === '/' ? '' : path}` || SITE,
    lastModified,
    priority,
    alternates: { languages: languageAlternates(path, SITE) },
  });
  const pages = ['/', '/plugins', '/market', '/about', '/submit'].map((p) => entry(p, generated, p === '/' ? 1 : 0.8));
  // Category pages are the only filtered lists meant to be indexed (see plugins/page.tsx).
  const categories = getCategories().filter((c) => c.count > 0).map((c) => entry(`/plugins?category=${c.id}`, generated, 0.7));
  const plugins = getPlugins().map((p) => entry(`/plugins/${p.slug}`, p.pushedAt ? new Date(p.pushedAt) : generated, 0.6));
  const authors = getAuthorKeys().map((key) => entry(`/authors/${key}`, generated, 0.4));
  return [...pages, ...categories, ...plugins, ...authors];
}
