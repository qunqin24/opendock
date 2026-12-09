// Permanent redirects for URLs of earlier versions of the site that search
// engines and bookmarks still send people to. Plain JS so next.config.ts and
// the tests (scripts/test/legacy-redirects.test.mjs) read the same list.

/** URL prefixes of the non-English locales (English is unprefixed); must match i18n/routing.ts. */
export const LOCALE_PREFIXES = ['zh', 'zh-tw', 'ja', 'ko', 'es', 'fr', 'de', 'pt-br', 'ru'];

/**
 * Page moves, written once without a locale prefix and repeated under every
 * prefix. Query strings on the old URL carry over (Next appends them).
 */
const PAGES = [
  // Astro site (until 2026-11-30). The rankings board led with the score
  // ranking, which is the plugin list's default order.
  { source: '/rankings', destination: '/plugins' },
  // The category index and the per-category pages became the category filter of the list.
  { source: '/categories', destination: '/plugins' },
  { source: '/categories/:id', destination: '/plugins?category=:id' },
  // The opencode.json checker (duplicate, outdated or incompatible plugins) was
  // not carried over; the OpenDock plugin's /market-installed now shows what is
  // installed and what has an update.
  { source: '/config-check', destination: '/market' },
  // The category request form is now a tab of /submit (?plugin= carries over).
  { source: '/category-request', destination: '/submit?type=category' },
];

const localized = (path, prefix) => (prefix ? `/${prefix}${path}` : path);

export function legacyRedirects() {
  return [
    // The Astro site published its sitemap under these names.
    { source: '/sitemap-index.xml', destination: '/sitemap.xml', permanent: true },
    { source: '/sitemap-0.xml', destination: '/sitemap.xml', permanent: true },
    // The Astro list's dataset (English and Chinese); the public catalog API replaces it.
    { source: '/plugins-index.json', destination: '/api/v1/catalog', permanent: true },
    { source: '/zh/plugins-index.json', destination: '/api/v1/catalog?locale=zh', permanent: true },
    ...['', ...LOCALE_PREFIXES].flatMap((prefix) =>
      PAGES.map(({ source, destination }) => ({
        source: localized(source, prefix),
        destination: localized(destination, prefix),
        permanent: true,
      })),
    ),
  ];
}
