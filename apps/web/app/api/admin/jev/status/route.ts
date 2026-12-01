import { getDb, jevResults } from '@opendock/db';
import { JEV_PROMPT_VERSION } from '@opendock/core/jev';
import { eq } from 'drizzle-orm';
import { json, requireAdmin } from '@/lib/api';
import { getBasePluginsForJev, getReviewCounts } from '@/lib/data';
import { countPendingRequests } from '@/lib/category-requests';
import { countOpenReports } from '@/lib/data-reports';
import { countPendingSubmissions } from '@/lib/submissions';
import { activeRunId, latestJevRun } from '@/lib/jev/runner';
import { loadJevSettings, publicJevSettings } from '@/lib/jev/settings';
import { syncOverrides } from '@/lib/overrides';

export async function GET() {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  await syncOverrides();
  const [run, settings, answers, requests, submissions, reports] = await Promise.all([
    latestJevRun(),
    loadJevSettings(),
    getDb()
      .select({ name: jevResults.packageName, version: jevResults.version, model: jevResults.model })
      .from(jevResults)
      .where(eq(jevResults.promptVersion, JEV_PROMPT_VERSION)),
    countPendingRequests(),
    countPendingSubmissions(),
    countOpenReports(),
  ]);
  const packages = getBasePluginsForJev();
  const versionOf = new Map(packages.map((p) => [p.name, p.version]));
  let current = 0;
  let outdated = 0;
  for (const a of answers) {
    if (!versionOf.has(a.name)) continue;
    if (a.version === versionOf.get(a.name) && a.model === settings.model) current++;
    else outdated++;
  }
  return json({
    run: run
      ? {
          id: run.id,
          status: run.status,
          scope: run.scope,
          model: run.model,
          total: run.total,
          processed: run.processed,
          asked: run.asked,
          cached: run.cached,
          failed: run.failed,
          error: run.error,
          startedAt: run.startedAt.toISOString(),
          heartbeatAt: run.heartbeatAt.toISOString(),
          finishedAt: run.finishedAt?.toISOString() ?? null,
          active: run.id === activeRunId(),
        }
      : null,
    settings: publicJevSettings(settings),
    coverage: { total: packages.length, current, outdated, missing: packages.length - current - outdated },
    review: { ...getReviewCounts(), requests, submissions, reports },
  });
}
