import { getDb, jevLog } from '@opendock/db';
import { JEV_PROMPT_VERSION, readUsage, type JevTrace } from '@opendock/core/jev';
import { lt } from 'drizzle-orm';

/**
 * The admin's Jev log: one row per Jev call, with the state and questions
 * sent, Jev's raw answers, what the code decided and what it changed.
 */

export type JevLogKind = 'classify' | 'category_request' | 'submission';

const RETENTION_DAYS = 90;

export function jevLogRow(entry: {
  kind: JevLogKind;
  packageName: string;
  version?: string | null;
  runId?: string | null;
  refId?: string | null;
  model: string;
  trace: JevTrace;
  outcome?: unknown;
}): typeof jevLog.$inferInsert {
  const { trace } = entry;
  const usage = readUsage(trace.response);
  return {
    kind: entry.kind,
    packageName: entry.packageName,
    version: entry.version ?? null,
    runId: entry.runId ?? null,
    refId: entry.refId ?? null,
    model: trace.response?.model ?? entry.model,
    promptVersion: JEV_PROMPT_VERSION,
    request: { state: trace.payload.state, questions: trace.payload.questions, attempts: trace.attempts },
    answers: trace.response?.answers ?? null,
    outcome: entry.outcome ?? null,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    cost: usage.cost,
    allowance: usage.allowance,
    durationMs: trace.durationMs,
    error: trace.error,
  };
}

export async function writeJevLog(rows: (typeof jevLog.$inferInsert)[]) {
  if (rows.length) await getDb().insert(jevLog).values(rows);
}

export async function pruneJevLog() {
  await getDb()
    .delete(jevLog)
    .where(lt(jevLog.createdAt, new Date(Date.now() - RETENTION_DAYS * 24 * 3600_000)));
}
