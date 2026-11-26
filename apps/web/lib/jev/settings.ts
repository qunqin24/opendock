import { appSettings, getDb } from '@opendock/db';
import { JEV_DEFAULTS, type JevThresholds } from '@opendock/core/jev';
import { eq } from 'drizzle-orm';

/**
 * Jev settings, edited in the admin and stored in `app_settings` under `jev`.
 * The API key is write-only from the browser's side: it is stored here and
 * never sent back, only whether one is set and its last four characters.
 * Without a stored key, OPENCODE_API_KEY from the environment is used.
 */

export interface JevSettings {
  apiKey: string | null;
  apiKeySource: 'settings' | 'env' | null;
  endpoint: string;
  model: string;
  concurrency: number;
  thresholds: JevThresholds;
}

type Stored = Partial<Omit<JevSettings, 'apiKeySource' | 'thresholds'>> & { thresholds?: Partial<JevThresholds> };

const KEY = 'jev';

export async function loadJevSettings(): Promise<JevSettings> {
  const [row] = await getDb().select().from(appSettings).where(eq(appSettings.key, KEY));
  const stored = (row?.value ?? {}) as Stored;
  const envKey = process.env.OPENCODE_API_KEY || null;
  return {
    apiKey: stored.apiKey || envKey,
    apiKeySource: stored.apiKey ? 'settings' : envKey ? 'env' : null,
    endpoint: stored.endpoint || JEV_DEFAULTS.endpoint,
    model: stored.model || JEV_DEFAULTS.model,
    concurrency: stored.concurrency ?? JEV_DEFAULTS.concurrency,
    thresholds: { ...JEV_DEFAULTS.thresholds, ...stored.thresholds },
  };
}

/** What the admin UI may see. */
export function publicJevSettings(s: JevSettings) {
  return {
    hasApiKey: Boolean(s.apiKey),
    apiKeySource: s.apiKeySource,
    apiKeyHint: s.apiKey ? `…${s.apiKey.slice(-4)}` : null,
    endpoint: s.endpoint,
    model: s.model,
    concurrency: s.concurrency,
    thresholds: s.thresholds,
    defaults: JEV_DEFAULTS,
  };
}

export type JevSettingsInput = {
  /** A new key; '' or null removes the stored one (falls back to the environment). Omit to keep. */
  apiKey?: string | null;
  endpoint?: string;
  model?: string;
  concurrency?: number;
  thresholds?: Partial<JevThresholds>;
};

const prob = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

/** Validates and stores a partial update. Returns an error message, or null. */
export async function saveJevSettings(input: JevSettingsInput, userId: string): Promise<string | null> {
  const [row] = await getDb().select().from(appSettings).where(eq(appSettings.key, KEY));
  const next: Stored = { ...((row?.value ?? {}) as Stored) };

  if (input.apiKey !== undefined) {
    const key = input.apiKey?.trim() ?? '';
    if (key && (key.length < 8 || /\s/.test(key))) return 'The API key does not look valid.';
    next.apiKey = key || undefined;
  }
  if (input.endpoint !== undefined) {
    try {
      const url = new URL(input.endpoint);
      if (url.protocol !== 'https:') return 'The endpoint must use https.';
    } catch {
      return 'The endpoint is not a valid URL.';
    }
    next.endpoint = input.endpoint;
  }
  if (input.model !== undefined) {
    const model = input.model.trim();
    if (!/^[\w.:-]{1,64}$/.test(model)) return 'The model id is not valid.';
    next.model = model;
  }
  if (input.concurrency !== undefined) {
    if (!Number.isInteger(input.concurrency) || input.concurrency < 1 || input.concurrency > 32) {
      return 'Concurrency must be a whole number from 1 to 32.';
    }
    next.concurrency = input.concurrency;
  }
  if (input.thresholds !== undefined) {
    const t = { ...JEV_DEFAULTS.thresholds, ...next.thresholds, ...input.thresholds };
    if (![t.category, t.pluginNo, t.pluginYes].every(prob)) return 'Thresholds must be between 0 and 1.';
    if (t.pluginNo > t.pluginYes) return 'The "not a plugin" threshold must not be above the "review" threshold.';
    next.thresholds = t;
  }

  const value = JSON.parse(JSON.stringify(next));
  await getDb()
    .insert(appSettings)
    .values({ key: KEY, value, updatedBy: userId })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date(), updatedBy: userId } });
  return null;
}
