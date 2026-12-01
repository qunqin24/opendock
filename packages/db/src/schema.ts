/**
 * Database schema. Phase 0 starts with what the admin needs: accounts and
 * sessions, manual curation (overrides), opt-in install telemetry and an
 * audit log. Plugin data itself still comes from the JSON snapshot; its
 * tables arrive with the worker (see docs/rewrite/DESIGN.md).
 */
import { sql } from 'drizzle-orm';
import { bigint, boolean, date, index, integer, jsonb, pgEnum, pgTable, real, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const userRole = pgEnum('user_role', ['admin']);

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  username: text('username').notNull().unique(),
  /** scrypt: `scrypt$N$r$p$salt$hash`, base64url parts. */
  passwordHash: text('password_hash').notNull(),
  role: userRole('role').notNull().default('admin'),
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
});

export const sessions = pgTable(
  'sessions',
  {
    /** SHA-256 of the cookie token; the token itself is never stored. */
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

/** Manual curation. A null field means "no override, use the data". */
export const pluginOverrides = pgTable('plugin_overrides', {
  packageName: text('package_name').primaryKey(),
  category: text('category'),
  featured: boolean('featured'),
  blocked: boolean('blocked'),
  /**
   * Human answer to "is this an OpenCode plugin", usually from the review
   * queue: true keeps it whatever Jev says, false hides it like `blocked`.
   */
  isPlugin: boolean('is_plugin'),
  /** Manual display copy overrides; null falls back to snapshot data. */
  title: text('title'),
  descriptionZh: text('description_zh'),
  note: text('note'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
});

export const installAction = pgEnum('install_action', ['install', 'update', 'uninstall']);

/** Anonymous, opt-in events from the OpenDock plugin. No IP, no user id. */
export const installEvents = pgTable(
  'install_events',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    day: date('day').notNull().default(sql`current_date`),
    packageName: text('package_name').notNull(),
    action: installAction('action').notNull(),
    opencodeVersion: text('opencode_version'),
    clientVersion: text('client_version'),
  },
  (t) => [index('install_events_day_idx').on(t.day), index('install_events_package_idx').on(t.packageName)],
);

/**
 * Keys for the external API (/api/v1), created by an admin for scripts and
 * agents. Only the SHA-256 of the key is stored; the key is shown once.
 * Actions taken with a key are recorded under its creator, with the key
 * named in the audit detail.
 */
export const apiKeys = pgTable(
  'api_keys',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    /** First characters of the key (`odk_ab12…`), to tell keys apart. */
    prefix: text('prefix').notNull(),
    hash: text('hash').notNull().unique(),
    scopes: text('scopes').array().notNull().default(sql`'{admin}'::text[]`),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
);

export const auditLog = pgTable('audit_log', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  target: text('target'),
  detail: jsonb('detail'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Admin-editable settings, one JSON value per key (e.g. `jev`). */
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
});

export const jevRunStatus = pgEnum('jev_run_status', ['running', 'done', 'failed', 'cancelled', 'interrupted']);

/** One Jev classification run started from the admin, with live progress. */
export const jevRuns = pgTable(
  'jev_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    status: jevRunStatus('status').notNull().default('running'),
    /** 'missing': only packages without a current answer; 'all': ask again. */
    scope: text('scope').notNull(),
    model: text('model').notNull(),
    promptVersion: integer('prompt_version').notNull(),
    total: integer('total').notNull().default(0),
    processed: integer('processed').notNull().default(0),
    asked: integer('asked').notNull().default(0),
    cached: integer('cached').notNull().default(0),
    failed: integer('failed').notNull().default(0),
    error: text('error'),
    startedBy: uuid('started_by').references(() => users.id, { onDelete: 'set null' }),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    /** Bumped while the run makes progress; a stale one means the server stopped mid-run. */
    heartbeatAt: timestamp('heartbeat_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [index('jev_runs_started_idx').on(t.startedAt)],
);

/** Jev's latest answer per package, for the version and prompt it was asked about. */
export const jevResults = pgTable('jev_results', {
  packageName: text('package_name').primaryKey(),
  version: text('version'),
  promptVersion: integer('prompt_version').notNull(),
  model: text('model').notNull(),
  category: text('category'),
  categoryP: real('category_p'),
  pluginP: real('plugin_p'),
  answeredAt: timestamp('answered_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Packages Jev could not answer for (429, timeouts …), per Jev run that tried.
 * Cleared when an answer arrives. After two failed runs the package goes to
 * the "is it a plugin" review queue (lib/data.ts), so a person decides.
 */
export const jevFailures = pgTable('jev_failures', {
  packageName: text('package_name').primaryKey(),
  version: text('version'),
  attempts: integer('attempts').notNull().default(1),
  lastError: text('last_error'),
  failedAt: timestamp('failed_at', { withTimezone: true }).notNull().defaultNow(),
});

export const appealStatus = pgEnum('appeal_status', ['accepted', 'rejected', 'review', 'error']);

export const reportStatus = pgEnum('report_status', ['open', 'resolved', 'dismissed']);

/**
 * "This plugin's data is wrong" reports from the public site (they used to
 * be GitHub issues). A reviewer fixes the data and marks them resolved, or
 * dismisses them. No IP or contact details are stored.
 */
export const dataReports = pgTable(
  'data_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    packageName: text('package_name').notNull(),
    /** downloads | stars | version | description | category | author | not-plugin | other */
    field: text('field').notNull(),
    details: text('details').notNull(),
    status: reportStatus('status').notNull().default('open'),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [index('data_reports_status_idx').on(t.status), index('data_reports_package_idx').on(t.packageName)],
);

/**
 * "This plugin is in the wrong category" reports from the public site.
 * Jev judges each one: clear cases are applied or turned down right away,
 * unclear ones wait for a reviewer. No IP or contact details are stored.
 */
export const categoryAppeals = pgTable(
  'category_appeals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    packageName: text('package_name').notNull(),
    /** Category shown on the site when the report came in. */
    currentCategory: text('current_category').notNull(),
    requestedCategory: text('requested_category').notNull(),
    reason: text('reason').notNull(),
    status: appealStatus('status').notNull(),
    /** Jev: probability that the requested / current category fits, and its own pick. */
    requestedP: real('requested_p'),
    currentP: real('current_p'),
    jevCategory: text('jev_category'),
    jevCategoryP: real('jev_category_p'),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** Set when a reviewer (or Jev, with decidedBy null) settled it. */
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [index('category_appeals_status_idx').on(t.status), index('category_appeals_package_idx').on(t.packageName)],
);

export const submissionStatus = pgEnum('submission_status', ['accepted', 'rejected', 'review', 'error']);

/**
 * Plugins submitted by their maintainers on the public site. Jev judges
 * whether each is an OpenCode plugin; accepted ones are listed right away
 * from `record` and picked up by the next daily crawl, which replaces that
 * record with full data. No IP or contact details are stored.
 */
export const pluginSubmissions = pgTable(
  'plugin_submissions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    packageName: text('package_name').notNull(),
    version: text('version'),
    status: submissionStatus('status').notNull(),
    /** Jev: probability that OpenCode loads it as a plugin, and its category pick. */
    pluginP: real('plugin_p'),
    category: text('category'),
    categoryP: real('category_p'),
    /** True when the manifest declares the plugin SDK or engines.opencode. */
    manifestSignal: boolean('manifest_signal').notNull().default(false),
    /** Plugin record shown until the crawl lists the package (same shape as plugins.json). */
    record: jsonb('record').notNull(),
    readme: text('readme'),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [index('plugin_submissions_status_idx').on(t.status), index('plugin_submissions_package_idx').on(t.packageName)],
);

export const jevLogKind = pgEnum('jev_log_kind', ['classify', 'category_request', 'submission']);

/**
 * Every Jev call with what it was shown, what it answered and what that
 * changed, for the admin's Jev log. Kept for 90 days.
 */
export const jevLog = pgTable(
  'jev_log',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    kind: jevLogKind('kind').notNull(),
    packageName: text('package_name').notNull(),
    version: text('version'),
    /** The classification run, category request or submission this call belongs to. */
    runId: uuid('run_id'),
    refId: uuid('ref_id'),
    model: text('model').notNull(),
    promptVersion: integer('prompt_version').notNull(),
    /** The state and questions sent (README cut to what Jev saw). */
    request: jsonb('request').notNull(),
    /** Jev's raw answers: every option's probability, nouls, confidence. */
    answers: jsonb('answers'),
    /** What the code decided from the answers, and what it changed on the site. */
    outcome: jsonb('outcome'),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    /** List price in USD, and how much it counted against the Go allowance. */
    cost: real('cost'),
    allowance: real('allowance'),
    durationMs: integer('duration_ms'),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('jev_log_created_idx').on(t.createdAt),
    index('jev_log_package_idx').on(t.packageName),
    index('jev_log_run_idx').on(t.runId),
  ],
);

export const refreshRunStatus = pgEnum('refresh_run_status', ['running', 'done', 'failed', 'cancelled', 'interrupted']);

/**
 * Data refreshes run by the web app itself (crawl npm + GitHub, rebuild the
 * snapshot), on its schedule or started from the admin. Replaces the daily
 * GitHub Actions job once the site is served by this app.
 */
export const refreshRuns = pgTable(
  'refresh_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    status: refreshRunStatus('status').notNull().default('running'),
    /** 'schedule' or 'manual'. */
    trigger: text('trigger').notNull(),
    /** Current step: crawl, authors, publish. */
    step: text('step'),
    /** Output of the crawl, capped (see lib/refresh). */
    log: text('log').notNull().default(''),
    /** Counts after a successful run: plugins, readmes, categories, changes. */
    summary: jsonb('summary'),
    error: text('error'),
    startedBy: uuid('started_by').references(() => users.id, { onDelete: 'set null' }),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    heartbeatAt: timestamp('heartbeat_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    index('refresh_runs_started_idx').on(t.startedAt),
    // At most one running refresh, even with two server processes.
    uniqueIndex('refresh_runs_one_running_idx').on(t.status).where(sql`${t.status} = 'running'`),
  ],
);
