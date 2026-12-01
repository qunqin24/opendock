import { auditLog, getDb, pluginOverrides, pluginSubmissions } from '@opendock/db';
import { askJev, jevCategory, pluginVerdict, type JevAnswer, type JevTrace } from '@opendock/core/jev';
import { fetchNpmReadme } from '@opendock/core/npm-readme';
import { and, desc, eq, ilike, sql } from 'drizzle-orm';
import { getAnyPlugin, getCategories, getCategory, getPlugin, type Compat, type Plugin } from './data';
import { jevLogRow, writeJevLog } from './jev/log';
import { loadJevSettings } from './jev/settings';
import { reloadOverrides } from './overrides';

/**
 * Maintainers submit their own package for listing. The crawl only finds
 * packages with the `opencode-plugin` npm keyword; this is the way in for
 * the rest. Jev decides whether it is an OpenCode plugin at all: a clear
 * yes is listed right away (from a record built here, until the next crawl
 * replaces it with full data), a clear no is turned down, the rest wait for
 * a reviewer.
 */

const NPM_NAME = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;
const V1_SDK = ['@opencode-ai/plugin', '@opencode-ai/sdk'];
const V2_SDK = ['@opencode/plugin', '@opencode/client', '@opencode/schema'];
const UA = 'OpenDock/1.0 (+https://github.com/opendock; opencode plugin directory)';

/** "opencode-foo", "@me/foo" or an npmjs.com package URL → a package name, or null. */
export function parsePackageName(input: string): string | null {
  let value = input.trim();
  const fromUrl = value.match(/^https?:\/\/(?:www\.)?npmjs\.com\/package\/((?:@[^/]+\/)?[^/?#]+)/i);
  if (fromUrl) value = decodeURIComponent(fromUrl[1]);
  value = value.toLowerCase();
  return value.length <= 214 && NPM_NAME.test(value) ? value : null;
}

const slugify = (name: string) => name.replace(/^@/, '').replace(/\//g, '--').toLowerCase();

/** Same display name as the crawl (scripts/fetch-plugins.mjs). */
function displayName(name: string) {
  return (
    name
      .replace(/^@[^/]+\//, '')
      .replace(/^opencode[-_]?/, '')
      .replace(/[-_]/g, ' ')
      .replace(/\bplugin\b/gi, '')
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase()) || name
  );
}

async function getJson(url: string) {
  const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  return res.json();
}

type Manifest = {
  description?: string;
  keywords?: string[];
  license?: string | { type?: string };
  homepage?: string;
  repository?: string | { url?: string };
  deprecated?: string;
  engines?: Record<string, string>;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  dist?: { tarball?: string };
  _npmUser?: { name?: string };
};

/** Reads npm and builds the record the site shows until the crawl lists the package. */
async function loadPackage(name: string) {
  const doc = await getJson(`https://registry.npmjs.org/${name.replace('/', '%2f')}`);
  if (!doc) return null;
  const version: string | null = doc['dist-tags']?.latest ?? null;
  const m: Manifest = (version && doc.versions?.[version]) || {};
  const deps = { ...m.peerDependencies, ...m.devDependencies, ...m.dependencies };
  const v1 = V1_SDK.some((d) => d in deps);
  const v2 = V2_SDK.some((d) => d in deps);
  const opencode: Compat = v1 && v2 ? 'both' : v2 ? 'v2' : v1 ? 'v1' : null;
  const manifestSignal = Boolean(opencode) || Boolean(m.engines?.opencode);

  const packumentReadme = typeof doc.readme === 'string' && !doc.readme.startsWith('ERROR: No README') ? doc.readme : '';
  const readme = packumentReadme || (m.dist?.tarball ? await fetchNpmReadme(m.dist.tarball).catch(() => null) : null) || null;
  const downloads = await getJson(`https://api.npmjs.org/downloads/point/last-month/${name}`).catch(() => null);
  const repo = typeof m.repository === 'string' ? m.repository : (m.repository?.url ?? '');
  const gh = repo.replace(/^git\+/, '').replace(/\.git$/, '').match(/github\.com[/:]([^/]+)\/([^/#?]+)/i);
  const license = typeof m.license === 'string' ? m.license : (m.license?.type ?? null);

  const record: Plugin = {
    slug: slugify(name),
    name,
    title: displayName(name),
    version,
    description: m.description?.replace(/\s+/g, ' ').trim().slice(0, 260) || null,
    descriptionZh: null,
    keywords: (m.keywords ?? []).slice(0, 12),
    topics: [],
    license,
    deprecated: Boolean(m.deprecated),
    npmUrl: `https://www.npmjs.com/package/${name}`,
    homepage: m.homepage ?? null,
    repoUrl: gh ? `https://github.com/${gh[1]}/${gh[2]}` : null,
    repoSlug: gh ? `${gh[1]}/${gh[2]}` : null,
    owner: gh?.[1] ?? m._npmUser?.name ?? doc.maintainers?.[0]?.name ?? null,
    ownerAvatar: null,
    stars: 0,
    starsCredited: 0,
    starsInherited: false,
    forks: 0,
    openIssues: 0,
    archived: false,
    isFork: false,
    pushedAt: (version && doc.time?.[version]) ?? doc.time?.modified ?? null,
    createdAt: doc.time?.created ?? null,
    downloadsMonth: typeof downloads?.downloads === 'number' ? downloads.downloads : 0,
    downloadsWeek: 0,
    hasReadme: Boolean(readme && readme.length > 200),
    featured: false,
    opencode,
    opencodeInferred: false,
    starsDelta30d: 0,
    starsDelta7d: 0,
    category: 'other',
    categorySource: 'jev',
    // Scored by the next crawl; until then it sorts last.
    score: 0,
    health: [{ id: 'pending-sync', level: 'warn', label: 'Waiting for the daily sync' }],
    healthLevel: 'warn',
    surfaces: [],
  };
  return { record, readme, manifestSignal };
}

export type SubmissionResult =
  | { status: 'listed'; slug: string; title: string }
  | { id: string; status: 'accepted' | 'rejected' | 'review'; slug: string; title: string; reason?: 'deprecated' | 'not-a-plugin' };

export type SubmissionError = { error: string; status: number };

export async function submitPlugin(input: { package?: unknown }): Promise<SubmissionResult | SubmissionError> {
  const name = typeof input.package === 'string' ? parsePackageName(input.package) : null;
  if (!name) return { error: 'Enter an npm package name.', status: 400 };

  const shown = getPlugin(slugify(name));
  if (shown && shown.name === name) return { status: 'listed', slug: shown.slug, title: shown.title || shown.name };
  if (getAnyPlugin(name)) return { error: 'This package was reviewed and is not listed.', status: 409 };

  const db = getDb();
  const [last] = await db
    .select({ status: pluginSubmissions.status })
    .from(pluginSubmissions)
    .where(eq(pluginSubmissions.packageName, name))
    .orderBy(desc(pluginSubmissions.createdAt))
    .limit(1);
  if (last?.status === 'review' || last?.status === 'error') return { error: 'This package is already waiting for review.', status: 409 };

  let loaded: Awaited<ReturnType<typeof loadPackage>>;
  try {
    loaded = await loadPackage(name);
  } catch {
    return { error: 'Could not reach npm. Try again later.', status: 502 };
  }
  if (!loaded) return { error: 'There is no such package on npm.', status: 404 };
  const { record, readme, manifestSignal } = loaded;

  const settings = await loadJevSettings();
  let answer: JevAnswer | null = null;
  let trace: JevTrace | null = null;
  let error: string | null = null;
  if (!record.deprecated && settings.apiKey) {
    try {
      answer = await askJev(
        { ...record, readme },
        {
          apiKey: settings.apiKey,
          categories: getCategories(),
          endpoint: settings.endpoint,
          model: settings.model,
          retries: 2,
          timeoutMs: 20_000,
          onTrace: (t) => {
            trace = t;
          },
        },
      );
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
  } else if (!record.deprecated) {
    error = 'No Jev API key configured';
  }

  const verdict = record.deprecated ? 'no' : pluginVerdict({ pluginP: answer?.pluginP ?? null, manifestSignal }, settings.thresholds);
  const status = verdict === 'yes' ? 'accepted' : verdict === 'no' ? 'rejected' : 'review';
  // Jev's category when sure enough; its top pick otherwise, for a reviewer to confirm.
  record.category = (answer && (jevCategory(answer, settings.thresholds) ?? answer.category)) || 'other';
  record.pluginP = answer?.pluginP ?? null;

  const [row] = await db
    .insert(pluginSubmissions)
    .values({
      packageName: name,
      version: record.version,
      status: error && status === 'review' ? 'error' : status,
      pluginP: answer?.pluginP ?? null,
      category: answer?.category ?? null,
      categoryP: answer?.categoryP ?? null,
      manifestSignal,
      record,
      readme,
      error,
      decidedAt: status === 'review' ? null : new Date(),
    })
    .returning({ id: pluginSubmissions.id });

  if (trace) {
    await writeJevLog([
      jevLogRow({
        kind: 'submission',
        packageName: name,
        version: record.version,
        refId: row.id,
        model: settings.model,
        trace,
        outcome: {
          decision: status,
          thresholds: settings.thresholds,
          plugin: { p: answer?.pluginP ?? null, manifestSignal, verdict },
          category: { after: record.category, jevPick: answer?.category ?? null, jevP: answer?.categoryP ?? null },
          listed: status === 'accepted',
        },
      }),
    ]).catch((err) => console.error('[opendock] could not write the Jev log:', err));
  }
  await db.insert(auditLog).values({ action: `submission.${status}`, target: name, detail: { id: row.id, pluginP: answer?.pluginP ?? null, manifestSignal } });
  if (status === 'accepted') await reloadOverrides();

  return {
    id: row.id,
    status,
    slug: record.slug,
    title: record.title,
    ...(status === 'rejected' ? { reason: record.deprecated ? ('deprecated' as const) : ('not-a-plugin' as const) } : {}),
  };
}

/** Accepted submissions, for the data layer (lib/overrides) and the crawl. */
export async function acceptedSubmissions() {
  return getDb()
    .select({ name: pluginSubmissions.packageName, record: pluginSubmissions.record, readme: pluginSubmissions.readme })
    .from(pluginSubmissions)
    .where(eq(pluginSubmissions.status, 'accepted'));
}

// ------------------------------------------------------------ admin

const pending = sql`${pluginSubmissions.status} in ('review', 'error')`;

const pendingWhere = (q?: string) => {
  const term = q?.trim();
  if (!term) return pending;
  return and(pending, ilike(pluginSubmissions.packageName, `%${term}%`));
};

export async function countPendingSubmissions(q?: string): Promise<number> {
  const [row] = await getDb().select({ n: sql<number>`count(*)::int` }).from(pluginSubmissions).where(pendingWhere(q));
  return row?.n ?? 0;
}

export async function listPendingSubmissions(page: number, pageSize: number, q?: string) {
  const rows = await getDb()
    .select()
    .from(pluginSubmissions)
    .where(pendingWhere(q))
    .orderBy(pluginSubmissions.createdAt)
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return rows.map((r) => {
    const rec = r.record as Plugin;
    const cat = getCategory(rec.category);
    const pick = r.category ? getCategory(r.category) : undefined;
    const view = (c: typeof cat) => (c ? { id: c.id, label: c.labelEn, labelZh: c.label, icon: c.icon } : null);
    return {
      id: r.id,
      packageName: r.packageName,
      version: r.version,
      title: rec.title,
      description: rec.description,
      npmUrl: rec.npmUrl,
      repoUrl: rec.repoUrl,
      hasReadme: rec.hasReadme,
      downloadsMonth: rec.downloadsMonth,
      keywords: rec.keywords,
      category: view(cat),
      jevCategory: view(pick),
      jevCategoryP: r.categoryP,
      pluginP: r.pluginP,
      manifestSignal: r.manifestSignal,
      error: r.error,
      createdAt: r.createdAt.toISOString(),
    };
  });
}

/** A reviewer lists (optionally in another category) or turns down a waiting submission. */
export async function decideSubmission(
  id: string,
  decision: 'accept' | 'reject',
  category: string | null,
  userId: string | null,
): Promise<SubmissionError | null> {
  if (category !== null && !getCategory(category)) return { error: 'Unknown category.', status: 400 };
  const status = decision === 'accept' ? 'accepted' : 'rejected';
  // One transaction that only takes a submission still waiting (see decideRequest).
  const outcome = await getDb().transaction(async (tx): Promise<SubmissionError | null> => {
    const [row] = await tx
      .select()
      .from(pluginSubmissions)
      .where(eq(pluginSubmissions.id, id))
      .for('update');
    if (!row) return { error: 'No such submission.', status: 404 };
    if (row.status !== 'review' && row.status !== 'error') return { error: 'This submission was already decided.', status: 409 };
    const record = { ...(row.record as Plugin), ...(category ? { category, categorySource: 'curated' as const } : {}) };
    await tx.update(pluginSubmissions).set({ status, record, decidedAt: new Date(), decidedBy: userId }).where(eq(pluginSubmissions.id, id));
    if (status === 'accepted') {
      // A person said it is a plugin: that must survive the crawl, whatever Jev says there.
      const values = { isPlugin: true, ...(category ? { category } : {}), note: `Submission ${id}`, updatedAt: new Date(), updatedBy: userId };
      await tx
        .insert(pluginOverrides)
        .values({ packageName: row.packageName, ...values })
        .onConflictDoUpdate({ target: pluginOverrides.packageName, set: values });
    }
    await tx.insert(auditLog).values({ userId, action: `submission.${status}`, target: row.packageName, detail: { id, category } });
    return null;
  });
  if (!outcome && status === 'accepted') await reloadOverrides();
  return outcome;
}
