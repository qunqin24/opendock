import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';

export default createMiddleware(routing);

export const config = {
  // Everything except API routes, the English-only /admin app, Next internals
  // and static files. Only real file extensions are skipped: plugin slugs and
  // author names can contain dots (`hacky.software--…`, `albert.wu`) and still
  // need the locale rewrite.
  matcher:
    '/((?!api|admin(?:/|$)|_next|_vercel|.*\\.(?:ico|png|svg|jpe?g|gif|webp|avif|txt|xml|json|woff2?|ttf|css|js|mjs|map|webmanifest)$).*)',
};
