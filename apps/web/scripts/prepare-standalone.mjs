// After `next build`: copy what the standalone server needs but Next does not
// copy itself (.next/static for the browser's JS/CSS, and public/), so the
// output of `pnpm build` runs as is with `pnpm start`.
import { cp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const web = path.resolve(import.meta.dirname, '..');
// outputFileTracingRoot is the repo root, so the app sits at apps/web inside standalone/.
const target = path.join(web, '.next/standalone/apps/web');
if (!existsSync(target)) {
  console.error(`prepare-standalone: ${target} is missing; is output: 'standalone' still set?`);
  process.exit(1);
}
for (const [from, to] of [
  ['.next/static', '.next/static'],
  ['public', 'public'],
]) {
  await rm(path.join(target, to), { recursive: true, force: true });
  await cp(path.join(web, from), path.join(target, to), { recursive: true });
}
console.log('prepare-standalone: copied .next/static and public into .next/standalone/apps/web');
