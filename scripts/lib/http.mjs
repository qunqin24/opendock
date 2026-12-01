import { execSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const UA = 'OpenDock/1.0 (+https://github.com/opendock; opencode plugin directory)';

let cachedToken;
/** Prefer CI's GITHUB_TOKEN, fall back to the local `gh` CLI so dev runs aren't rate-limited. */
export function githubToken() {
  if (cachedToken !== undefined) return cachedToken;
  cachedToken = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || null;
  if (!cachedToken) {
    try {
      cachedToken = execSync('gh auth token', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || null;
    } catch {
      cachedToken = null;
    }
  }
  return cachedToken;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** JSON fetch with bounded attempts (including body reads) and abortable backoff. */
export async function getJSON(url, {
  headers = {}, retries = 4, allow404 = true, timeoutMs = 20_000,
  maxRetryDelayMs = 30_000, signal,
} = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    signal?.throwIfAborted();
    let retryDelay = 400 * 2 ** attempt;
    try {
      const attemptSignal = AbortSignal.timeout(timeoutMs);
      const res = await fetch(url, {
        headers: { 'user-agent': UA, ...headers },
        signal: signal ? AbortSignal.any([signal, attemptSignal]) : attemptSignal,
      });
      if (res.status === 404 && allow404) {
        await res.body?.cancel();
        return null;
      }
      if (!res.ok) {
        await res.body?.cancel();
        const err = new Error(`${res.status} ${res.statusText} for ${url}`);
        // Permanent client failures should not consume the retry budget.
        if (res.status !== 429 && res.status < 500) throw Object.assign(err, { permanent: true });
        lastErr = err;
        const raw = res.headers.get('retry-after');
        const seconds = raw === null ? NaN : Number(raw);
        const retryAfter = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(raw) - Date.now();
        retryDelay = retryAfter > 0 ? retryAfter : (res.status === 429 ? 3000 : 500) * 2 ** attempt;
      } else {
        return await res.json();
      }
    } catch (err) {
      if (signal?.aborted) throw signal.reason;
      if (err.permanent) throw err;
      lastErr = err;
    }
    // No unnecessary sleep after the final failure; a stage abort interrupts sleep too.
    if (attempt < retries) await delay(Math.min(retryDelay, maxRetryDelayMs), undefined, { signal });
  }
  throw lastErr ?? new Error(`failed: ${url}`);
}

/** Not worth retrying: the token is wrong or GitHub refused the query outright. */
class GitHubFatal extends Error {}

/**
 * One GraphQL query. Returns `{ data, errors }`: per-alias errors are normal
 * (a deleted repo resolves to null with a NOT_FOUND error), but a refused
 * token or an answer without data throws, so a refresh fails instead of
 * publishing a snapshot where every repo looks deleted.
 */
export async function graphqlResult(query, variables = {}) {
  const token = githubToken();
  if (!token) throw new Error('No GitHub token. Paste one under GitHub token in /admin/data or set GITHUB_TOKEN on the server (locally, `gh auth login` also works).');

  let lastErr;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await fetch('https://api.github.com/graphql', {
        method: 'POST',
        headers: {
          'user-agent': UA,
          authorization: `bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(60_000),
      });

      const limited =
        res.status === 429 ||
        (res.status === 403 && (res.headers.get('retry-after') || res.headers.get('x-ratelimit-remaining') === '0'));
      if (limited || res.status >= 500) {
        await sleep(Math.max(2000 * 2 ** attempt, Number(res.headers.get('retry-after') ?? 0) * 1000));
        continue;
      }
      if (res.status === 401) throw new GitHubFatal('GitHub rejected the token (401). Check the GitHub token in /admin/data.');
      if (!res.ok) throw new GitHubFatal(`GitHub GraphQL: HTTP ${res.status}`);
      const body = await res.json();
      if (body.errors?.some((e) => e.type === 'RATE_LIMITED')) {
        await sleep(30_000);
        continue;
      }
      if (!body.data) throw new GitHubFatal(`GitHub GraphQL: ${body.errors?.[0]?.message ?? 'answer without data'}`);
      return { data: body.data, errors: body.errors ?? [] };
    } catch (err) {
      if (err instanceof GitHubFatal) throw err;
      // Long batched queries hit transient connect/read timeouts; retry them
      // rather than losing the whole crawl.
      lastErr = err;
      await sleep(2000 * 2 ** attempt);
    }
  }
  throw new Error(`GitHub GraphQL: exhausted retries (${lastErr?.message ?? 'unknown'})`);
}

export async function graphql(query, variables = {}) {
  return (await graphqlResult(query, variables)).data;
}

/** Aliases (`r0`, `a3`, …) that GitHub says do not exist, as opposed to failing for another reason. */
export function notFoundAliases(errors) {
  return new Set(errors.filter((e) => e.type === 'NOT_FOUND' && e.path?.length).map((e) => String(e.path[0])));
}

/** Runs `worker` over `items` with bounded concurrency, preserving order. */
export async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const i = cursor++;
      results[i] = await worker(items[i], i);
    }
  });
  await Promise.all(runners);
  return results;
}
