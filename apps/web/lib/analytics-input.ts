/** Umami settings and how admin input is read. Pure, so tests can import it. */

export type AnalyticsSettings = {
  /** e.g. https://umami.example.com/script.js; null = off */
  umamiScriptUrl: string | null;
  umamiWebsiteId: string | null;
  /** Comma-separated hostnames the script reports from (data-domains); keeps dev and previews out. */
  umamiDomains: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOST = /^[a-z0-9.-]+(:\d+)?$/i;

/**
 * Accepts the fields, or the whole snippet Umami shows under "Tracking code"
 * (`<script defer src="…" data-website-id="…"></script>`), pasted into `snippet`.
 * Returns the settings to store or an error message.
 */
export function parseAnalyticsInput(input: {
  snippet?: unknown;
  umamiScriptUrl?: unknown;
  umamiWebsiteId?: unknown;
  umamiDomains?: unknown;
}): AnalyticsSettings | string {
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const snippet = str(input.snippet);
  let src = str(input.umamiScriptUrl);
  let id = str(input.umamiWebsiteId);
  let domains = str(input.umamiDomains);
  if (snippet) {
    src = snippet.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1] ?? src;
    id = snippet.match(/\bdata-website-id\s*=\s*["']([^"']+)["']/i)?.[1] ?? id;
    domains = snippet.match(/\bdata-domains\s*=\s*["']([^"']+)["']/i)?.[1] ?? domains;
  }
  if (!src && !id) return { umamiScriptUrl: null, umamiWebsiteId: null, umamiDomains: null };
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return 'The script URL is not valid.';
  }
  if (url.protocol !== 'https:') return 'The script URL must use https.';
  if (!UUID.test(id)) return 'The website ID must be the UUID Umami shows.';
  const hosts = domains.split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
  if (hosts.some((h) => !HOST.test(h))) return 'Domains must be host names separated by commas.';
  return { umamiScriptUrl: url.toString(), umamiWebsiteId: id.toLowerCase(), umamiDomains: hosts.join(',') || null };
}
