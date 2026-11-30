/**
 * Plugin classification with Jev, TypeSafe's decision model, served by
 * OpenCode Go. Shared by the data pipeline (scripts/) and the admin panel
 * (apps/web), so both ask the same questions and read answers the same way.
 *
 * One request per package asks two typed questions:
 *
 *   category            Choice over the directory's categories
 *   is_opencode_plugin  Noul: probability that OpenCode loads it as a plugin
 *
 * Jev returns probabilities rather than text; thresholds decide in code when
 * an answer is sure enough to act on, and the rest goes to human review.
 */

export const JEV_DEFAULTS = Object.freeze({
  endpoint: 'https://opencode.ai/inference/go/systemone/v1/systemone',
  model: 'jev-1.14',
  concurrency: 8,
  thresholds: Object.freeze({
    // Top category probability needed to use Jev's category.
    category: 0.6,
    // is_opencode_plugin below this: hidden as "not a plugin".
    pluginNo: 0.2,
    // From pluginNo up to this: kept, sent to review.
    pluginYes: 0.6,
  }),
});

// Bump when the state or the questions change: answers given to an older
// prompt must not be reused.
export const JEV_PROMPT_VERSION = 1;

const README_CHARS = 6000;
const UA = 'OpenDock/1.0 (+https://github.com/opendock; opencode plugin directory)';
const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)), { once: true });
  });
const round = (n) => Math.round(n * 1000) / 1000;

/** Cache key: an answer belongs to one published version and one prompt. */
export const jevCacheKey = (name, version) => `${name}@${version ?? '?'}#p${JEV_PROMPT_VERSION}`;

/** Categories Jev chooses from: everything but the "other" catch-all. */
export const choiceCategories = (categories) => categories.filter((c) => c.id !== 'other');

/**
 * Badges, HTML and image links carry no meaning for the decision and eat
 * the context window, so drop them before cutting the README down.
 */
export function readmeExcerpt(readme, max = README_CHARS) {
  if (!readme) return null;
  const text = readme
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/<img\b[^>]*>/gi, '')
    .replace(/<\/?(p|div|a|picture|source|br|span|sup|sub|center)\b[^>]*>/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max)}\n…` : text;
}

/** What Jev sees about one package. */
export function jevState(pkg) {
  const state = {
    npm_package: pkg.name,
    description: pkg.description || null,
    keywords: pkg.keywords?.length ? pkg.keywords : null,
    github_topics: pkg.topics?.length ? pkg.topics : null,
    repository: pkg.repoSlug ? `github.com/${pkg.repoSlug}` : null,
    readme: readmeExcerpt(pkg.readme),
  };
  return Object.fromEntries(Object.entries(state).filter(([, v]) => v !== null));
}

/** @param {{ id: string, labelEn: string, descriptionEn: string }[]} categories */
export function jevQuestions(categories) {
  return {
    category: {
      type: 'choice',
      instructions:
        'This npm package is listed in a directory of plugins for OpenCode, an AI coding agent. ' +
        'Which category describes what it mainly does for the OpenCode user?',
      criteria: Object.fromEntries(choiceCategories(categories).map((c) => [c.id, `${c.labelEn}: ${c.descriptionEn}`])),
    },
    is_opencode_plugin: {
      type: 'noul',
      instructions: 'Is this package a plugin that OpenCode, the AI coding agent, loads and runs?',
      criteria: {
        true:
          'OpenCode loads it as a plugin: a server, terminal UI or desktop plugin added through the ' +
          'OpenCode plugin config or `opencode plugin add`, or a package whose main purpose is to ship one.',
        false:
          'Not loaded by OpenCode as a plugin: a standalone CLI or app, an MCP server on its own, a ' +
          'library or SDK, a template or config preset, or a plugin for another editor or agent ' +
          'that only mentions OpenCode.',
      },
    },
  };
}

/** Pulls the two answers out of a System One response; anything malformed becomes null. */
export function readJevAnswers(res, categories) {
  const answers = res?.answers ?? {};
  const cat = answers.category;
  const ids = new Set(choiceCategories(categories).map((c) => c.id));
  const category = typeof cat?.choice === 'string' && ids.has(cat.choice) ? cat.choice : null;
  const categoryP = category && typeof cat.probabilities?.[category] === 'number' ? cat.probabilities[category] : null;
  const noul = answers.is_opencode_plugin?.noul;
  return {
    category,
    categoryP: categoryP === null ? null : round(categoryP),
    pluginP: typeof noul === 'number' && noul >= 0 && noul <= 1 ? round(noul) : null,
  };
}

/**
 * Asks Jev about one package. Retries 429, 5xx and network errors with
 * backoff; other failures throw at once (the caller leaves the package
 * unanswered so a later run asks again).
 */
export async function askJev(
  pkg,
  { apiKey, categories, endpoint = JEV_DEFAULTS.endpoint, model = JEV_DEFAULTS.model, retries = 3, timeoutMs = 30_000, signal, onTrace } = {},
) {
  const res = await postSystemOne(
    { model, state: jevState(pkg), questions: jevQuestions(categories) },
    { apiKey, endpoint, retries, timeoutMs, signal, onTrace },
  );
  return readJevAnswers(res, categories);
}

/**
 * POSTs one System One request; returns the parsed response body.
 * `onTrace({ payload, response, durationMs, attempts, error })` is called
 * once at the end, success or failure, for logging.
 */
async function postSystemOne(payload, { onTrace, ...options } = {}) {
  const started = Date.now();
  const trace = { attempts: 0 };
  try {
    const response = await sendSystemOne(payload, options, trace);
    await onTrace?.({ payload, response, durationMs: Date.now() - started, attempts: trace.attempts, error: null });
    return response;
  } catch (err) {
    await onTrace?.({ payload, response: null, durationMs: Date.now() - started, attempts: trace.attempts, error: err?.message ?? String(err) });
    throw err;
  }
}

async function sendSystemOne(payload, { apiKey, endpoint = JEV_DEFAULTS.endpoint, retries = 3, timeoutMs = 30_000, signal } = {}, trace) {
  if (!apiKey) throw new Error('No Jev API key configured');
  const body = JSON.stringify(payload);
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    signal?.throwIfAborted();
    trace.attempts++;
    const attemptSignal = AbortSignal.timeout(timeoutMs);
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', 'user-agent': UA },
      body,
      signal: signal ? AbortSignal.any([signal, attemptSignal]) : attemptSignal,
    }).catch((err) => {
      if (signal?.aborted) throw signal.reason;
      lastErr = err;
      return null;
    });
    if (res?.ok) return res.json();
    if (res) {
      const detail = (await res.text().catch(() => '')).slice(0, 200);
      lastErr = new Error(`Jev ${res.status} ${res.statusText}${detail ? `: ${detail}` : ''}`);
      if (res.status !== 429 && res.status < 500) throw lastErr;
    }
    if (attempt < retries) await sleep(Math.min(1000 * 2 ** attempt, 15_000), signal);
  }
  throw lastErr;
}

/**
 * Verdict on "is this an OpenCode plugin". A curated decision settles it
 * either way; a manifest that depends on the plugin SDK (or declares
 * engines.opencode) settles it as yes; otherwise Jev's probability decides.
 * @returns {'yes' | 'review' | 'no' | 'unknown'}
 */
export function pluginVerdict({ pluginP, manifestSignal = false, curated }, thresholds = JEV_DEFAULTS.thresholds) {
  if (curated === true) return 'yes';
  if (curated === false) return 'no';
  if (manifestSignal) return 'yes';
  if (pluginP === null || pluginP === undefined) return 'unknown';
  if (pluginP < thresholds.pluginNo) return 'no';
  if (pluginP < thresholds.pluginYes) return 'review';
  return 'yes';
}

/** Jev's category when it is sure enough, else null (the caller falls back to the rules). */
export function jevCategory(answer, thresholds = JEV_DEFAULTS.thresholds) {
  return answer?.category && (answer.categoryP ?? 0) >= thresholds.category ? answer.category : null;
}

async function mapLimit(items, limit, worker) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const i = cursor++;
      await worker(items[i], i);
    }
  });
  await Promise.all(runners);
}

/**
 * Asks Jev about many packages, `concurrency` at a time, reusing cached
 * answers. `cache` needs get(key) / set(key, value) / save(). Failed
 * packages stay out of the result and the cache. An auth or quota error
 * (401/402/403) stops the run instead of failing every remaining package.
 */
export async function runJev(packages, cache, { ask, concurrency = JEV_DEFAULTS.concurrency, onProgress, onAnswer, signal } = {}) {
  const answers = new Map();
  const stats = { asked: 0, cached: 0, failed: 0, firstError: null, stopped: false };
  let processed = 0;
  await mapLimit(packages, concurrency, async (pkg) => {
    if (stats.stopped || signal?.aborted) return;
    const key = jevCacheKey(pkg.name, pkg.version);
    const hit = cache.get(key);
    if (hit) {
      stats.cached++;
      answers.set(pkg.name, hit);
    } else {
      try {
        const answer = await ask(pkg, { signal });
        cache.set(key, answer);
        answers.set(pkg.name, answer);
        stats.asked++;
        await onAnswer?.(pkg, answer);
        if (stats.asked % 100 === 0) await cache.save();
      } catch (err) {
        if (signal?.aborted) return;
        stats.failed++;
        stats.firstError ??= err?.message ?? String(err);
        if (/\b(401|402|403)\b/.test(err?.message ?? '')) stats.stopped = true;
      }
    }
    onProgress?.(++processed, packages.length, stats);
  });
  await cache.save();
  return { answers, ...stats, cancelled: Boolean(signal?.aborted) };
}

// ------------------------------------------------------------ appeals

/**
 * A maintainer says their plugin is in the wrong category. Jev judges from
 * the package's own content; the maintainer's statement is shown to it as a
 * claim, so a persuasive paragraph alone cannot move a plugin.
 */
export const APPEAL_THRESHOLDS = Object.freeze({
  // Requested category fits at least this well…
  accept: 0.7,
  // …and better than the current one by this much: applied automatically.
  margin: 0.15,
  // Requested category fits less than this: turned down.
  reject: 0.3,
});

const fitQuestion = (c) => ({
  type: 'noul',
  instructions:
    `Does the category "${c.labelEn}" (${c.descriptionEn}) describe what this package mainly does for the OpenCode user? ` +
    'Judge from the package description, keywords and README. `author_statement` is the maintainer\'s own claim: ' +
    'weigh it, but do not take it as evidence on its own.',
});

export function appealState(pkg, reason) {
  return { ...jevState(pkg), author_statement: reason };
}

export function appealQuestions(categories, current, requested) {
  return {
    requested_fits: fitQuestion(requested),
    current_fits: fitQuestion(current),
    category: jevQuestions(categories).category,
  };
}

/** @returns {'accepted' | 'rejected' | 'review'} */
export function judgeAppeal({ requestedP, currentP }, t = APPEAL_THRESHOLDS) {
  if (typeof requestedP !== 'number') return 'review';
  if (requestedP >= t.accept && requestedP - (currentP ?? 0) >= t.margin) return 'accepted';
  if (requestedP < t.reject) return 'rejected';
  return 'review';
}

/**
 * Asks Jev about one appeal. `current` and `requested` are category records
 * ({ id, labelEn, descriptionEn }).
 */
export async function askAppeal(pkg, { reason, current, requested, categories, ...options }) {
  const res = await postSystemOne(
    { model: options.model ?? JEV_DEFAULTS.model, state: appealState(pkg, reason), questions: appealQuestions(categories, current, requested) },
    options,
  );
  const a = res?.answers ?? {};
  const p = (v) => (typeof v === 'number' && v >= 0 && v <= 1 ? round(v) : null);
  const pick = readJevAnswers(res, categories);
  return {
    requestedP: p(a.requested_fits?.noul),
    currentP: p(a.current_fits?.noul),
    category: pick.category,
    categoryP: pick.categoryP,
  };
}

/** Token and cost figures from a System One response (OpenCode adds `usage.opencode`). */
export function readUsage(response) {
  const u = response?.usage ?? {};
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return {
    inputTokens: num(u.input_tokens),
    outputTokens: num(u.output_tokens),
    cost: num(u.opencode?.list_cost) ?? num(u.cost),
    allowance: num(u.opencode?.allowance),
  };
}
