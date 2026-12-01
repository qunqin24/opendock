import { json, requireAdmin } from '@/lib/api';
import { getMeta } from '@/lib/data';
import { pipelineStatus } from '@/lib/pipeline';
import { activeRefreshId, recentRefreshes } from '@/lib/refresh/runner';
import { loadRefreshSettings, nextScheduledRun, publicRefreshSettings } from '@/lib/refresh/settings';

/** Latest refresh with its output, recent history, settings and the next scheduled run. */
export async function GET() {
  const user = await requireAdmin();
  if (user instanceof Response) return user;
  const [runs, settings] = await Promise.all([recentRefreshes(20), loadRefreshSettings()]);
  const iso = (d: Date | null) => d?.toISOString() ?? null;
  const view = (r: (typeof runs)[number]) => ({
    id: r.id,
    status: r.status,
    trigger: r.trigger,
    step: r.step,
    summary: r.summary,
    error: r.error,
    startedAt: r.startedAt.toISOString(),
    heartbeatAt: r.heartbeatAt.toISOString(),
    finishedAt: iso(r.finishedAt),
    active: r.id === activeRefreshId(),
  });
  return json({
    latest: runs[0] ? { ...view(runs[0]), log: runs[0].log } : null,
    history: runs.map(view),
    settings: publicRefreshSettings(settings),
    nextRun: iso(nextScheduledRun(settings)),
    dataGeneratedAt: getMeta().generatedAt,
    pipeline: pipelineStatus(),
  });
}
