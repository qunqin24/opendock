// `pnpm start`: run the standalone server built by `pnpm build` from a git
// checkout. The server chdirs into .next/standalone/apps/web, so before
// loading it:
//   - pin HOSTNAME to 0.0.0.0 (any other value, such as a Docker container
//     id, makes next-intl's rewrites external and English pages loop);
//   - load apps/web/.env.local, which Next does not copy into standalone
//     (variables already in the environment win);
//   - point OPENDOCK_REPO_DIR at this checkout, so the snapshot, crawler
//     scripts, seed data and migrations are read from here (lib/paths.ts).
// The Docker image lays those files out beside the server and runs
// server.js directly.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';

const web = path.resolve(import.meta.dirname, '..');
const server = path.join(web, '.next/standalone/apps/web/server.js');
if (!existsSync(server)) {
  console.error('No standalone build found. Run `pnpm build` first.');
  process.exit(1);
}

const envFile = path.join(web, '.env.local');
if (existsSync(envFile)) {
  for (const [key, value] of Object.entries(parseEnv(readFileSync(envFile, 'utf8')))) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
}
process.env.HOSTNAME = '0.0.0.0';
process.env.OPENDOCK_REPO_DIR ||= path.resolve(web, '../..');

await import(pathToFileURL(server).href);
