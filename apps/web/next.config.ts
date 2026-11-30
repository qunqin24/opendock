import path from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const root = path.join(import.meta.dirname, '../..');

const config: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@opendock/db', '@opendock/core'],
  // postgres.js uses Node APIs; keep it out of the bundle.
  serverExternalPackages: ['postgres'],
  outputFileTracingRoot: root,
  turbopack: { root },
  // The legacy Astro site published its sitemap under these names; search
  // engines still ask for them.
  async redirects() {
    return [
      { source: '/sitemap-index.xml', destination: '/sitemap.xml', permanent: true },
      { source: '/sitemap-0.xml', destination: '/sitemap.xml', permanent: true },
    ];
  },
  images: {
    remotePatterns: [{ protocol: 'https', hostname: 'avatars.githubusercontent.com' }],
  },
};

export default createNextIntlPlugin('./i18n/request.ts')(config);
