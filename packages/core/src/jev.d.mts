export interface JevThresholds {
  category: number;
  pluginNo: number;
  pluginYes: number;
}

export interface JevAnswer {
  category: string | null;
  categoryP: number | null;
  pluginP: number | null;
}

export interface JevCategory {
  id: string;
  labelEn: string;
  descriptionEn: string;
}

export interface JevPackage {
  name: string;
  version?: string | null;
  description?: string | null;
  keywords?: string[];
  topics?: string[];
  repoSlug?: string | null;
  readme?: string | null;
}

export type PluginVerdict = 'yes' | 'review' | 'no' | 'unknown';

export interface JevCache {
  get(key: string): JevAnswer | undefined | null;
  set(key: string, value: JevAnswer): void;
  save(): Promise<void>;
}

export interface JevRunStats {
  asked: number;
  cached: number;
  failed: number;
  firstError: string | null;
  stopped: boolean;
}

export declare const JEV_DEFAULTS: Readonly<{
  endpoint: string;
  model: string;
  concurrency: number;
  thresholds: Readonly<JevThresholds>;
}>;
export declare const JEV_PROMPT_VERSION: number;

export declare function jevCacheKey(name: string, version?: string | null): string;
export declare function choiceCategories<T extends { id: string }>(categories: T[]): T[];
export declare function readmeExcerpt(readme: string | null | undefined, max?: number): string | null;
export declare function jevState(pkg: JevPackage): Record<string, unknown>;
export declare function jevQuestions(categories: JevCategory[]): Record<string, unknown>;
export declare function readJevAnswers(res: unknown, categories: JevCategory[]): JevAnswer;
export declare function askJev(
  pkg: JevPackage,
  options: {
    apiKey: string | null | undefined;
    categories: JevCategory[];
    endpoint?: string;
    model?: string;
    retries?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
    onTrace?: JevTraceHandler;
  },
): Promise<JevAnswer>;
export declare function pluginVerdict(
  input: { pluginP: number | null | undefined; manifestSignal?: boolean; curated?: boolean | null },
  thresholds?: JevThresholds,
): PluginVerdict;
export declare function jevCategory(answer: JevAnswer | null | undefined, thresholds?: JevThresholds): string | null;
export declare function runJev<P extends JevPackage>(
  packages: P[],
  cache: JevCache,
  options: {
    ask: (pkg: P, ctx: { signal?: AbortSignal }) => Promise<JevAnswer>;
    concurrency?: number;
    onProgress?: (processed: number, total: number, stats: JevRunStats) => void;
    onAnswer?: (pkg: P, answer: JevAnswer) => void | Promise<void>;
    signal?: AbortSignal;
  },
): Promise<JevRunStats & { answers: Map<string, JevAnswer>; cancelled: boolean }>;

export declare const APPEAL_THRESHOLDS: Readonly<{ accept: number; margin: number; reject: number }>;
export interface AppealAnswer {
  requestedP: number | null;
  currentP: number | null;
  category: string | null;
  categoryP: number | null;
}
export declare function appealState(pkg: JevPackage, reason: string): Record<string, unknown>;
export declare function appealQuestions(categories: JevCategory[], current: JevCategory, requested: JevCategory): Record<string, unknown>;
export declare function judgeAppeal(
  answer: { requestedP: number | null; currentP: number | null },
  thresholds?: { accept: number; margin: number; reject: number },
): 'accepted' | 'rejected' | 'review';
export declare function askAppeal(
  pkg: JevPackage,
  options: {
    reason: string;
    current: JevCategory;
    requested: JevCategory;
    categories: JevCategory[];
    apiKey: string | null | undefined;
    endpoint?: string;
    model?: string;
    retries?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
    onTrace?: JevTraceHandler;
  },
): Promise<AppealAnswer>;

export interface JevTrace {
  payload: { model: string; state: Record<string, unknown>; questions: Record<string, unknown> };
  /** Parsed response body, or null when the call failed. */
  response: { model?: string; answers?: Record<string, unknown>; usage?: Record<string, unknown> } | null;
  durationMs: number;
  attempts: number;
  error: string | null;
}
export type JevTraceHandler = (trace: JevTrace) => void | Promise<void>;
export declare function readUsage(response: unknown): {
  inputTokens: number | null;
  outputTokens: number | null;
  cost: number | null;
  allowance: number | null;
};
