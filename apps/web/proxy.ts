import createMiddleware from 'next-intl/middleware';
import type { NextRequest } from 'next/server';
import { localePrefix, routing } from './i18n/routing';

const localize = createMiddleware(routing);
const prefixes = routing.locales.map(localePrefix).filter(Boolean);

export default async function proxy(request: NextRequest) {
  const response = localize(request);
  if (response.headers.has('location')) return response;

  // Only paginated HTML routes need a status decision before streaming.
  const { pathname, searchParams } = request.nextUrl;
  const prefix = prefixes.find((p) => pathname.startsWith(p + '/'));
  const match = pathname.slice(prefix?.length ?? 0).match(/^\/(?:plugins|authors\/([^/]+))$/);
  if (!match) return response;
  try {
    const { paginationUnavailable } = await import('./lib/pagination');
    if (!(await paginationUnavailable(searchParams, match[1]))) return response;
  } catch (error) {
    console.error('[opendock] pagination data unavailable:', error);
  }
  return new Response('Service temporarily unavailable', {
    status: 503,
    headers: { 'Cache-Control': 'private, no-store', 'Retry-After': '15' },
  });
}

export const config = {
  // Everything except API routes, the English-only /admin app, Next internals
  // and static files. Only real file extensions are skipped: plugin slugs and
  // author names can contain dots (`hacky.software--…`, `albert.wu`) and still
  // need the locale rewrite.
  matcher:
    '/((?!api|admin(?:/|$)|_next|_vercel|.*\\.(?:ico|png|svg|jpe?g|gif|webp|avif|txt|xml|json|woff2?|ttf|css|js|mjs|map|webmanifest)$).*)',
};
