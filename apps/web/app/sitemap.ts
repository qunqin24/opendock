import type { MetadataRoute } from 'next';
import { getAuthorKeys } from '@/lib/authors';
import { getMeta, getPlugins } from '@/lib/data';
import { syncOverrides } from '@/lib/overrides';

const SITE = 'https://www.opendock.net';

/** Every public page in both languages, with hreflang alternates. Rebuilt on each request so new plugins show up. */
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await syncOverrides();
  const generated = new Date(getMeta().generatedAt);
  const entry = (path: string, lastModified: Date, priority: number): MetadataRoute.Sitemap[number] => ({
    url: `${SITE}${path === '/' ? '' : path}` || SITE,
    lastModified,
    priority,
    alternates: { languages: { en: `${SITE}${path === '/' ? '' : path}` || SITE, 'zh-CN': `${SITE}/zh${path === '/' ? '' : path}` } },
  });
  const pages = ['/', '/plugins', '/about', '/submit', '/category-request'].map((p) => entry(p, generated, p === '/' ? 1 : 0.8));
  const plugins = getPlugins().map((p) => entry(`/plugins/${p.slug}`, p.pushedAt ? new Date(p.pushedAt) : generated, 0.6));
  const authors = getAuthorKeys().map((key) => entry(`/authors/${key}`, generated, 0.4));
  return [...pages, ...plugins, ...authors];
}
