import { hasDatabase } from '@opendock/db';
import { json } from '@/lib/api';
import { acceptedSubmissions } from '@/lib/submissions';

/**
 * Package names listed through a maintainer submission. The daily crawl
 * (scripts/fetch-plugins.mjs) reads this and crawls them like packages with
 * the opencode-plugin keyword.
 */
export async function GET() {
  const names = hasDatabase() ? (await acceptedSubmissions()).map((s) => s.name).sort() : [];
  return json({ packages: names }, { headers: { 'cache-control': 'public, max-age=300' } });
}
