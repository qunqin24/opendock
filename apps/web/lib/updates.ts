import { renderReadme } from './readme';
import { compareVersions, parseVersion } from './semver';
import { APP_BUILT_AT, APP_COMMIT, APP_VERSION } from './version';

/**
 * "Is there a newer release?" for the admin. Asks GitHub for the latest
 * release of OPENDOCK_UPDATE_REPO (default qunqin24/opendock) and compares
 * it with the running version. One unauthenticated GET, no data about this
 * install is sent. Answers are cached for 6 hours (15 minutes after an
 * error); OPENDOCK_UPDATE_CHECK=0 turns the check off.
 */

export type LatestRelease = {
  version: string;
  tag: string;
  name: string;
  url: string;
  publishedAt: string | null;
  notesHtml: string;
};

export type UpdateStatus = {
  enabled: boolean;
  repo: string;
  current: { version: string; commit: string | null; builtAt: string | null };
  latest: LatestRelease | null;
  updateAvailable: boolean;
  checkedAt: string | null;
  error: string | null;
};

const TTL_MS = 6 * 60 * 60_000;
const ERROR_TTL_MS = 15 * 60_000;
const FORCE_MIN_MS = 30_000;
const NOTES_MAX = 20_000;

type Cached = { at: number; latest: LatestRelease | null; error: string | null };
const shared = globalThis as typeof globalThis & { __opendockUpdate?: Cached; __opendockUpdateInflight?: Promise<Cached> };

export const updateRepo = () => process.env.OPENDOCK_UPDATE_REPO || 'qunqin24/opendock';
export const updateCheckEnabled = () => process.env.OPENDOCK_UPDATE_CHECK !== '0';

async function fetchLatest(): Promise<Cached> {
  const repo = updateRepo();
  try {
    // The newest site release: the CLI has its own releases (cli-vX.Y.Z) in
    // the same repository, so GitHub's "latest" is not reliable for this.
    const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=30`, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': `OpenDock/${APP_VERSION}` },
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
    });
    // No release published yet.
    if (res.status === 404) return { at: Date.now(), latest: null, error: null };
    if (!res.ok) return { at: Date.now(), latest: null, error: `GitHub answered ${res.status}` };
    type Release = { tag_name?: string; name?: string; html_url?: string; published_at?: string; body?: string; draft?: boolean; prerelease?: boolean };
    const body = ((await res.json()) as Release[]).find((r) => !r.draft && !r.prerelease && /^v\d/i.test(r.tag_name ?? '') && parseVersion(r.tag_name ?? ''));
    if (!body) return { at: Date.now(), latest: null, error: null };
    const tag = body.tag_name ?? '';
    return {
      at: Date.now(),
      error: null,
      latest: {
        version: tag.replace(/^v/i, ''),
        tag,
        name: body.name || tag,
        url: body.html_url ?? `https://github.com/${repo}/releases/tag/${tag}`,
        publishedAt: body.published_at ?? null,
        notesHtml: renderReadme((body.body ?? '').slice(0, NOTES_MAX), repo),
      },
    };
  } catch (error) {
    return { at: Date.now(), latest: null, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function getUpdateStatus({ force = false } = {}): Promise<UpdateStatus> {
  const current = { version: APP_VERSION, commit: APP_COMMIT, builtAt: APP_BUILT_AT };
  const repo = updateRepo();
  if (!updateCheckEnabled()) {
    return { enabled: false, repo, current, latest: null, updateAvailable: false, checkedAt: null, error: null };
  }
  const cached = shared.__opendockUpdate;
  const age = cached ? Date.now() - cached.at : Infinity;
  const fresh = cached && age < (cached.error ? ERROR_TTL_MS : TTL_MS) && !(force && age > FORCE_MIN_MS);
  let result = fresh ? cached : null;
  if (!result) {
    shared.__opendockUpdateInflight ??= fetchLatest().finally(() => {
      shared.__opendockUpdateInflight = undefined;
    });
    result = await shared.__opendockUpdateInflight;
    // Keep the last good answer when a re-check fails.
    shared.__opendockUpdate = result.error && cached?.latest ? { ...cached, at: result.at, error: result.error } : result;
    result = shared.__opendockUpdate;
  }
  return {
    enabled: true,
    repo,
    current,
    latest: result.latest,
    updateAvailable: Boolean(result.latest && compareVersions(result.latest.version, APP_VERSION) > 0),
    checkedAt: new Date(result.at).toISOString(),
    error: result.error,
  };
}
