import { hasLocale } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import { adminMessages, resolveAdminLocale } from './admin';
import { routing } from './routing';

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  // Public site: the `[locale]` URL segment decides, nothing else (no cookie, no header).
  if (hasLocale(routing.locales, requested)) {
    return { locale: requested, messages: (await import(`../messages/${requested}.json`)).default };
  }
  // A `[locale]` segment that is not a locale (`/rss.xml` and other unknown
  // files reach it): plain default messages, no cookie read, and the layout
  // answers 404. Reading cookies here would turn a 404 into a 500.
  if (requested !== undefined) {
    return { locale: routing.defaultLocale, messages: (await import(`../messages/${routing.defaultLocale}.json`)).default };
  }
  // No locale segment: the unprefixed /admin app. Language comes from a cookie or
  // Accept-Language, and only the admin messages are loaded (under the `admin` key).
  const locale = await resolveAdminLocale();
  return { locale, messages: { admin: adminMessages[locale] } };
});
