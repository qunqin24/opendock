import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { legacyRedirects } from './lib/legacy-redirects.mjs';

const root = path.join(import.meta.dirname, '../..');

// Baked into the build for lib/version.ts: the release version (root
// package.json, bumped by release-please), the commit and the build time.
// Docker builds have no .git and pass OPENDOCK_COMMIT as a build arg.
const version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version as string;
function gitCommit() {
  if (process.env.OPENDOCK_COMMIT) return process.env.OPENDOCK_COMMIT;
  try {
    return execSync('git rev-parse HEAD', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
}

const config: NextConfig = {
  output: 'standalone',
  env: {
    OPENDOCK_VERSION: version,
    OPENDOCK_COMMIT: gitCommit(),
    OPENDOCK_BUILT_AT: new Date().toISOString(),
  },
  transpilePackages: ['@opendock/db', '@opendock/core'],
  // postgres.js uses Node APIs; keep it out of the bundle.
  serverExternalPackages: ['postgres'],
  outputFileTracingRoot: root,
  turbopack: { root },
  // Old URLs search engines and bookmarks still ask for (lib/legacy-redirects.mjs).
  async redirects() {
    return legacyRedirects();
  },
  images: {
    remotePatterns: [{ protocol: 'https', hostname: 'avatars.githubusercontent.com' }],
  },
};

export default createNextIntlPlugin('./i18n/request.ts')(config);
