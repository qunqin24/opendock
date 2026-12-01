import { appSettings, getDb } from '@opendock/db';
import { eq } from 'drizzle-orm';
import { cacheDir, dataDir, scriptsDir, seedDirs, stateDir } from '../paths';

/** Directories the data refresh reads and writes (see lib/paths). */
export function refreshPaths() {
  return {
    data: dataDir(),
    state: stateDir(),
    cache: cacheDir(),
    scripts: scriptsDir(),
    /** curated.json as committed, used to seed an empty state directory. */
    seedState: seedDirs().state,
  };
}

export interface RefreshSettings {
  /** Run on the daily schedule. */
  enabled: boolean;
  /** Daily run time, UTC. */
  hourUtc: number;
  minuteUtc: number;
  /** Translate new descriptions to Chinese (Bing, best effort). */
  translate: boolean;
  /** After a refresh: Jev classifies new packages, then retries what failed once (lib/pipeline.ts). */
  pipelineJev: boolean;
  /** After a refresh: translate every missing description. */
  pipelineTranslations: boolean;
  githubToken: string | null;
  githubTokenSource: 'settings' | 'env' | null;
}

type Stored = Partial<Omit<RefreshSettings, 'githubTokenSource'>>;
const KEY = 'refresh';

export async function loadRefreshSettings(): Promise<RefreshSettings> {
  const [row] = await getDb().select().from(appSettings).where(eq(appSettings.key, KEY));
  const s = (row?.value ?? {}) as Stored;
  const envToken = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || null;
  return {
    enabled: s.enabled ?? false,
    hourUtc: s.hourUtc ?? 3,
    minuteUtc: s.minuteUtc ?? 0,
    translate: s.translate ?? true,
    pipelineJev: s.pipelineJev ?? true,
    pipelineTranslations: s.pipelineTranslations ?? true,
    githubToken: s.githubToken || envToken,
    githubTokenSource: s.githubToken ? 'settings' : envToken ? 'env' : null,
  };
}

export function publicRefreshSettings(s: RefreshSettings) {
  return {
    enabled: s.enabled,
    hourUtc: s.hourUtc,
    minuteUtc: s.minuteUtc,
    translate: s.translate,
    pipelineJev: s.pipelineJev,
    pipelineTranslations: s.pipelineTranslations,
    hasGithubToken: Boolean(s.githubToken),
    githubTokenSource: s.githubTokenSource,
    githubTokenHint: s.githubToken ? `…${s.githubToken.slice(-4)}` : null,
  };
}

export type RefreshSettingsInput = {
  enabled?: boolean;
  hourUtc?: number;
  minuteUtc?: number;
  translate?: boolean;
  pipelineJev?: boolean;
  pipelineTranslations?: boolean;
  /** A new token; '' or null removes the stored one. Omit to keep. */
  githubToken?: string | null;
};

export async function saveRefreshSettings(input: RefreshSettingsInput, userId: string): Promise<string | null> {
  const [row] = await getDb().select().from(appSettings).where(eq(appSettings.key, KEY));
  const next: Stored = { ...((row?.value ?? {}) as Stored) };
  if (input.enabled !== undefined) next.enabled = Boolean(input.enabled);
  if (input.translate !== undefined) next.translate = Boolean(input.translate);
  if (input.pipelineJev !== undefined) next.pipelineJev = Boolean(input.pipelineJev);
  if (input.pipelineTranslations !== undefined) next.pipelineTranslations = Boolean(input.pipelineTranslations);
  if (input.hourUtc !== undefined) {
    if (!Number.isInteger(input.hourUtc) || input.hourUtc < 0 || input.hourUtc > 23) return 'The hour must be from 0 to 23.';
    next.hourUtc = input.hourUtc;
  }
  if (input.minuteUtc !== undefined) {
    if (!Number.isInteger(input.minuteUtc) || input.minuteUtc < 0 || input.minuteUtc > 59) return 'The minute must be from 0 to 59.';
    next.minuteUtc = input.minuteUtc;
  }
  if (input.githubToken !== undefined) {
    const token = input.githubToken?.trim() ?? '';
    if (token && (token.length < 20 || /\s/.test(token))) return 'The GitHub token does not look valid.';
    next.githubToken = token || undefined;
  }
  const value = JSON.parse(JSON.stringify(next));
  await getDb()
    .insert(appSettings)
    .values({ key: KEY, value, updatedBy: userId })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date(), updatedBy: userId } });
  return null;
}

/** The next scheduled start after `from`, or null when the schedule is off. */
export function nextScheduledRun(s: Pick<RefreshSettings, 'enabled' | 'hourUtc' | 'minuteUtc'>, from = new Date()): Date | null {
  if (!s.enabled) return null;
  const at = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), s.hourUtc, s.minuteUtc));
  if (at <= from) at.setUTCDate(at.getUTCDate() + 1);
  return at;
}
