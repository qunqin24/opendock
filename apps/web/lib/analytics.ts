/**
 * Umami analytics for the public site. Set in /admin/settings/analytics
 * (stored in app_settings under `analytics`); without a database, or until
 * it is set there, UMAMI_SCRIPT_URL / UMAMI_WEBSITE_ID / UMAMI_DOMAINS are
 * used. Only the public pages load the script, never the admin.
 */
import { appSettings, getDb, hasDatabase } from '@opendock/db';
import { eq } from 'drizzle-orm';
import { type AnalyticsSettings } from './analytics-input';

export { parseAnalyticsInput, type AnalyticsSettings } from './analytics-input';

const KEY = 'analytics';
const TTL_MS = 60_000;
const shared = globalThis as typeof globalThis & { __opendockAnalytics?: { at: number; value: AnalyticsSettings } };

const fromEnv = (): AnalyticsSettings => ({
  umamiScriptUrl: process.env.UMAMI_SCRIPT_URL || null,
  umamiWebsiteId: process.env.UMAMI_WEBSITE_ID || null,
  umamiDomains: process.env.UMAMI_DOMAINS || null,
});

export async function loadAnalytics({ fresh = false } = {}): Promise<AnalyticsSettings> {
  const cached = shared.__opendockAnalytics;
  if (!fresh && cached && Date.now() - cached.at < TTL_MS) return cached.value;
  let value = fromEnv();
  if (hasDatabase()) {
    try {
      const [row] = await getDb().select().from(appSettings).where(eq(appSettings.key, KEY));
      if (row) value = row.value as AnalyticsSettings;
    } catch {
      /* database down: keep the env values */
    }
  }
  shared.__opendockAnalytics = { at: Date.now(), value };
  return value;
}

/** The script tag to render, or null when analytics is off. */
export async function umamiScript(): Promise<{ src: string; websiteId: string; domains: string | null } | null> {
  const s = await loadAnalytics();
  return s.umamiScriptUrl && s.umamiWebsiteId ? { src: s.umamiScriptUrl, websiteId: s.umamiWebsiteId, domains: s.umamiDomains } : null;
}

export async function saveAnalytics(value: AnalyticsSettings, userId: string) {
  const row = { value, updatedAt: new Date(), updatedBy: userId };
  await getDb()
    .insert(appSettings)
    .values({ key: KEY, ...row })
    .onConflictDoUpdate({ target: appSettings.key, set: row });
  shared.__opendockAnalytics = { at: Date.now(), value };
}
