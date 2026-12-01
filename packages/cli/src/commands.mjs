/**
 * Every command: its words, arguments, options and the admin API request it
 * makes. `opendock commands` prints this table as JSON so an agent can read
 * what exists without parsing help text.
 *
 * Option kinds: string, int, number, bool (a flag), tri (true | false | null, where
 * null hands the value back to the data), text (a string, or "null" to clear),
 * enum (one of `values`).
 */

const page = {
  page: { kind: 'int', help: 'Page number (1-based)' },
  'page-size': { kind: 'int', help: 'Items per page (max 100)' },
};
const q = { q: { kind: 'string', help: 'Filter by name or text' } };

const QUEUES = { plugins: 'plugin', categories: 'category', excluded: 'excluded' };
const BULK_ACTIONS = ['feature', 'unfeature', 'block', 'unblock', 'category', 'reset', 'confirm-plugin', 'exclude-plugin'];

export const COMMANDS = [
  // ------------------------------------------------------------------ session
  {
    name: 'login',
    summary: 'Check a key against a site and save both for later commands',
    options: { url: { kind: 'string', help: 'Site URL, e.g. https://www.opendock.net' }, key: { kind: 'string', help: 'API key (odk_…)' } },
    local: 'login',
  },
  { name: 'logout', summary: 'Forget the saved site and key', local: 'logout' },
  { name: 'whoami', summary: 'The admin account the key acts as', request: () => ({ path: '/api/auth/me' }) },

  // ---------------------------------------------------------------- overview
  { name: 'overview', summary: 'Totals, health, categories, top plugins, installs', request: () => ({ path: '/api/admin/overview' }) },
  { name: 'categories', summary: 'Category ids, names and plugin counts', request: () => ({ path: '/api/admin/categories' }) },
  {
    name: 'installs',
    summary: 'Installs reported by the OpenCode plugin manager',
    options: { days: { kind: 'enum', values: ['7', '30', '90'], help: 'Window in days (default 30)' } },
    request: (_, o) => ({ path: '/api/admin/installs', query: { days: o.days } }),
  },
  {
    name: 'updates',
    summary: 'Running version and the latest OpenDock release',
    options: { force: { kind: 'bool', help: 'Ask GitHub again instead of the cached answer' } },
    request: (_, o) => ({ path: '/api/admin/updates', query: { force: o.force } }),
  },

  // ----------------------------------------------------------------- plugins
  {
    name: 'plugins list',
    summary: 'Search every package, including hidden ones',
    options: {
      ...q,
      category: { kind: 'string', help: 'Category id' },
      health: { kind: 'enum', values: ['ok', 'warn', 'danger'] },
      compat: { kind: 'enum', values: ['v1', 'v2', 'both', 'unknown'] },
      source: { kind: 'enum', values: ['curated', 'jev', 'rules'], help: 'Where the category came from' },
      sort: { kind: 'enum', values: ['score', 'downloads', 'stars', 'updated', 'trending'] },
      featured: { kind: 'bool' },
      blocked: { kind: 'bool' },
      overridden: { kind: 'bool', help: 'Only packages with a manual override' },
      ...page,
    },
    request: (_, o) => ({
      path: '/api/admin/plugins',
      query: {
        q: o.q, category: o.category, health: o.health, compat: o.compat, source: o.source, sort: o.sort,
        featured: o.featured, blocked: o.blocked, overridden: o.overridden, page: o.page, pageSize: o['page-size'],
      },
    }),
  },
  {
    name: 'plugins set',
    summary: 'Override what the site shows for one package (only the options given change)',
    args: ['name'],
    options: {
      category: { kind: 'text', help: 'Category id, or null for the data’s own' },
      featured: { kind: 'tri' },
      blocked: { kind: 'tri', help: 'true hides the package everywhere' },
      'is-plugin': { kind: 'tri', help: 'Your answer to “is this an OpenCode plugin”; null lets Jev decide' },
      title: { kind: 'text', help: 'Display title, or null' },
      'description-zh': { kind: 'text', help: 'Chinese description, or null' },
      note: { kind: 'text', help: 'Internal note, or null' },
    },
    validate: (_, o) =>
      ['category', 'featured', 'blocked', 'is-plugin', 'title', 'description-zh', 'note'].some((k) => o[k] !== undefined)
        ? null
        : 'give at least one of --category, --featured, --blocked, --is-plugin, --title, --description-zh, --note',
    request: ([name], o) => ({
      method: 'PUT',
      path: '/api/admin/overrides',
      body: {
        name,
        category: o.category, featured: o.featured, blocked: o.blocked, isPlugin: o['is-plugin'],
        title: o.title, descriptionZh: o['description-zh'], note: o.note,
      },
    }),
  },
  {
    name: 'plugins reset',
    summary: 'Remove every override of one package',
    args: ['name'],
    request: ([name]) => ({ method: 'DELETE', path: '/api/admin/overrides', query: { name } }),
  },
  {
    name: 'plugins bulk',
    summary: `One action on up to 500 packages: ${BULK_ACTIONS.join(', ')}`,
    args: ['action', 'name...'],
    options: { category: { kind: 'string', help: 'Category id, for the category action' } },
    validate: ([action]) => (BULK_ACTIONS.includes(action) ? null : `action must be one of ${BULK_ACTIONS.join(', ')}`),
    request: ([action, ...names], o) => ({ method: 'POST', path: '/api/admin/overrides/bulk', body: { action, names, category: o.category } }),
  },

  // ------------------------------------------------------------------ review
  {
    name: 'review counts',
    summary: 'How many items wait in each review queue',
    request: () => ({ path: '/api/admin/jev/status' }),
    pick: (d) => d.review,
  },
  {
    name: 'review list',
    summary: 'One page of a Jev review queue: plugins (is it a plugin?), categories (which category?), excluded (hidden as not a plugin)',
    args: ['queue'],
    options: { ...q, ...page },
    validate: ([queue]) => (QUEUES[queue] ? null : 'queue must be plugins, categories or excluded'),
    request: ([queue], o) => ({ path: '/api/admin/jev/review', query: { type: QUEUES[queue], q: o.q, page: o.page, pageSize: o['page-size'] } }),
  },
  {
    name: 'review confirm',
    summary: 'These packages are OpenCode plugins: keep them listed (or restore them)',
    args: ['name...'],
    request: (names) => ({ method: 'POST', path: '/api/admin/overrides/bulk', body: { action: 'confirm-plugin', names } }),
  },
  {
    name: 'review exclude',
    summary: 'These packages are not OpenCode plugins: hide them',
    args: ['name...'],
    request: (names) => ({ method: 'POST', path: '/api/admin/overrides/bulk', body: { action: 'exclude-plugin', names } }),
  },
  {
    name: 'review category',
    summary: 'Settle a plugin’s category (keeping the current one also settles it)',
    args: ['name', 'category'],
    request: ([name, category]) => ({ method: 'PUT', path: '/api/admin/overrides', body: { name, category } }),
  },

  // ------------------------------------------------- submissions and requests
  {
    name: 'submissions list',
    summary: 'Packages maintainers submitted that wait for a decision',
    options: { ...q, ...page },
    request: (_, o) => ({ path: '/api/admin/submissions', query: { q: o.q, page: o.page, pageSize: o['page-size'] } }),
  },
  {
    name: 'submissions accept',
    summary: 'List a submitted package',
    args: ['id'],
    options: { category: { kind: 'string', help: 'Put it in this category instead' } },
    request: ([id], o) => ({ method: 'POST', path: `/api/admin/submissions/${id}`, body: { decision: 'accept', category: o.category ?? null } }),
  },
  {
    name: 'submissions reject',
    summary: 'Turn down a submitted package',
    args: ['id'],
    request: ([id]) => ({ method: 'POST', path: `/api/admin/submissions/${id}`, body: { decision: 'reject' } }),
  },
  {
    name: 'requests list',
    summary: 'Maintainers’ category change requests that wait for a decision',
    options: { ...q, ...page },
    request: (_, o) => ({ path: '/api/admin/category-requests', query: { q: o.q, page: o.page, pageSize: o['page-size'] } }),
  },
  {
    name: 'requests accept',
    summary: 'Move the plugin to the requested category',
    args: ['id'],
    request: ([id]) => ({ method: 'POST', path: `/api/admin/category-requests/${id}`, body: { decision: 'accept' } }),
  },
  {
    name: 'requests reject',
    summary: 'Keep the plugin where it is',
    args: ['id'],
    request: ([id]) => ({ method: 'POST', path: `/api/admin/category-requests/${id}`, body: { decision: 'reject' } }),
  },

  {
    name: 'reports list',
    summary: 'Open data error reports from the site, newest first, with what the site shows now',
    options: { ...q, ...page },
    request: (_, o) => ({ path: '/api/admin/reports', query: { q: o.q, page: o.page, pageSize: o['page-size'] } }),
  },
  {
    name: 'reports resolve',
    summary: 'Mark a data report handled (after fixing the data, e.g. with plugins set)',
    args: ['id'],
    options: { note: { kind: 'string', help: 'What was done (kept in the audit log)' } },
    request: ([id], o) => ({ method: 'POST', path: `/api/admin/reports/${id}`, body: { decision: 'resolved', note: o.note } }),
  },
  {
    name: 'reports dismiss',
    summary: 'Close a data report without a change (the data was right)',
    args: ['id'],
    options: { note: { kind: 'string' } },
    request: ([id], o) => ({ method: 'POST', path: `/api/admin/reports/${id}`, body: { decision: 'dismissed', note: o.note } }),
  },

  // --------------------------------------------------------------------- jev
  { name: 'jev status', summary: 'Jev settings, coverage, queues and the current run', request: () => ({ path: '/api/admin/jev/status' }) },
  {
    name: 'jev run',
    summary: 'Classify packages with Jev (new and changed ones; --all for everything)',
    options: { all: { kind: 'bool' } },
    request: (_, o) => ({ method: 'POST', path: '/api/admin/jev/run', body: { scope: o.all ? 'all' : 'missing' } }),
  },
  { name: 'jev cancel', summary: 'Stop the running Jev run', request: () => ({ method: 'DELETE', path: '/api/admin/jev/run' }) },
  { name: 'jev settings show', summary: 'Jev endpoint, model, concurrency and thresholds', request: () => ({ path: '/api/admin/jev/settings' }) },
  {
    name: 'jev settings set',
    summary: 'Change Jev settings (only the options given change)',
    options: {
      'api-key': { kind: 'text', help: 'OpenCode Go key, or null to remove the stored one' },
      endpoint: { kind: 'string' },
      model: { kind: 'string' },
      concurrency: { kind: 'int', help: '1 to 32' },
      'category-threshold': { kind: 'number', help: 'Below this, a category goes to review (0–1)' },
      'plugin-no-threshold': { kind: 'number', help: 'Below this, a package is hidden as not a plugin (0–1)' },
      'plugin-yes-threshold': { kind: 'number', help: 'From this, a package counts as a plugin (0–1)' },
    },
    request: (_, o) => {
      const thresholds = { category: o['category-threshold'], pluginNo: o['plugin-no-threshold'], pluginYes: o['plugin-yes-threshold'] };
      const any = Object.values(thresholds).some((v) => v !== undefined);
      return {
        method: 'PUT',
        path: '/api/admin/jev/settings',
        body: { apiKey: o['api-key'], endpoint: o.endpoint, model: o.model, concurrency: o.concurrency, ...(any ? { thresholds } : {}) },
      };
    },
  },
  {
    name: 'jev log',
    summary: 'Jev calls, newest first',
    options: {
      kind: { kind: 'enum', values: ['classify', 'category_request', 'submission'] },
      outcome: { kind: 'string' },
      run: { kind: 'string', help: 'Only this run id' },
      ...q,
      ...page,
    },
    request: (_, o) => ({ path: '/api/admin/jev/log', query: { kind: o.kind, outcome: o.outcome, run: o.run, q: o.q, page: o.page, pageSize: o['page-size'] } }),
  },
  { name: 'jev log-entry', summary: 'One Jev call with its prompt and answer', args: ['id'], request: ([id]) => ({ path: `/api/admin/jev/log/${id}` }) },

  // ----------------------------------------------------------------- refresh
  { name: 'refresh status', summary: 'The latest data refresh, its log, history and schedule', request: () => ({ path: '/api/admin/refresh/status' }) },
  {
    name: 'refresh run',
    summary: 'Run the data pipeline now: refresh (~20 min), Jev with a retry round, missing translations',
    options: { 'refresh-only': { kind: 'bool', help: 'Stop after the refresh' } },
    request: (_, o) => ({ method: 'POST', path: '/api/admin/refresh/run', body: o['refresh-only'] ? { refreshOnly: true } : {} }),
  },
  { name: 'refresh cancel', summary: 'Stop the pipeline step running now; the published data stays', request: () => ({ method: 'DELETE', path: '/api/admin/refresh/run' }) },
  { name: 'refresh run-log', summary: 'One past refresh with its log', args: ['id'], request: ([id]) => ({ path: `/api/admin/refresh/runs/${id}` }) },
  { name: 'refresh settings show', summary: 'Schedule, translation and GitHub token status', request: () => ({ path: '/api/admin/refresh/settings' }) },
  {
    name: 'refresh settings set',
    summary: 'Change the refresh schedule (only the options given change)',
    options: {
      enabled: { kind: 'tri', help: 'Run every day' },
      hour: { kind: 'int', help: 'UTC hour, 0–23' },
      minute: { kind: 'int', help: 'UTC minute, 0–59' },
      translate: { kind: 'tri', help: 'Translate new descriptions during the crawl (up to 500 per language)' },
      'auto-jev': { kind: 'tri', help: 'After each refresh, run Jev and retry its failures once' },
      'auto-translate': { kind: 'tri', help: 'After each refresh, translate every missing description' },
      'github-token': { kind: 'text', help: 'GitHub token, or null to remove the stored one' },
    },
    request: (_, o) => ({
      method: 'PUT',
      path: '/api/admin/refresh/settings',
      body: {
        enabled: o.enabled ?? undefined, hourUtc: o.hour, minuteUtc: o.minute,
        translate: o.translate ?? undefined, githubToken: o['github-token'],
        pipelineJev: o['auto-jev'] ?? undefined, pipelineTranslations: o['auto-translate'] ?? undefined,
      },
    }),
  },

  // ------------------------------------------------------------ translations
  { name: 'translations status', summary: 'Translated descriptions per language and the current or last run', request: () => ({ path: '/api/admin/translations' }) },
  {
    name: 'translations run',
    summary: 'Translate every missing description now (Bing); the site switches as each language finishes',
    options: { only: { kind: 'string', help: 'Comma-separated languages, e.g. ja,de (zh, zh-TW, ja, ko, es, fr, de, pt-BR, ru)' } },
    request: (_, o) => ({ method: 'POST', path: '/api/admin/translations', body: o.only ? { only: o.only.split(',').map((l) => l.trim()).filter(Boolean) } : {} }),
  },
  { name: 'translations cancel', summary: 'Stop the translation; what was translated so far stays', request: () => ({ method: 'DELETE', path: '/api/admin/translations' }) },

  // ------------------------------------------------------------ audit, analytics
  {
    name: 'audit',
    summary: 'The audit log, newest first',
    options: { action: { kind: 'string', help: 'e.g. override.set, refresh.started' }, ...q, ...page },
    request: (_, o) => ({ path: '/api/admin/audit', query: { action: o.action, q: o.q, page: o.page, pageSize: o['page-size'] } }),
  },
  { name: 'analytics show', summary: 'Umami settings', request: () => ({ path: '/api/admin/analytics' }) },
  {
    name: 'analytics set',
    summary: 'Set Umami from its tracking code or fields; empty values turn it off',
    options: {
      snippet: { kind: 'string', help: 'The whole <script …> tracking code' },
      'script-url': { kind: 'string' },
      'website-id': { kind: 'string' },
      domains: { kind: 'string', help: 'Comma-separated hosts to count, e.g. www.opendock.net' },
    },
    request: (_, o) => ({
      method: 'PUT',
      path: '/api/admin/analytics',
      body: { snippet: o.snippet, umamiScriptUrl: o['script-url'], umamiWebsiteId: o['website-id'], umamiDomains: o.domains },
    }),
  },

  // ---------------------------------------------------------------- escape hatch
  {
    name: 'api',
    summary: 'Any admin API request: opendock api GET /api/admin/overview',
    args: ['method', 'path'],
    options: { data: { kind: 'string', help: 'JSON body' }, query: { kind: 'string', help: 'Query string, e.g. "page=2&q=git"' } },
    validate: ([method, path], o) => {
      if (!/^(GET|POST|PUT|PATCH|DELETE)$/i.test(method)) return 'method must be GET, POST, PUT, PATCH or DELETE';
      if (!path.startsWith('/api/')) return 'path must start with /api/';
      if (o.data !== undefined) {
        try {
          JSON.parse(o.data);
        } catch {
          return '--data must be JSON';
        }
      }
      return null;
    },
    request: ([method, path], o) => ({
      method: method.toUpperCase(),
      path,
      query: o.query ? Object.fromEntries(new URLSearchParams(o.query)) : undefined,
      body: o.data !== undefined ? JSON.parse(o.data) : undefined,
    }),
  },
  { name: 'version', summary: 'This CLI’s version and the latest one on npm', local: 'version' },
  {
    name: 'upgrade',
    summary: 'Update this CLI to the latest version on npm (npm install -g)',
    options: { check: { kind: 'bool', help: 'Only say whether an update exists' } },
    local: 'upgrade',
  },
  { name: 'commands', summary: 'Every command as JSON (for agents)', local: 'commands' },
  { name: 'help', summary: 'Help for all commands or one', local: 'help' },
];

/** Longest command name that the words start with. */
export function findCommand(words) {
  let best = null;
  for (const c of COMMANDS) {
    const parts = c.name.split(' ');
    if (parts.every((p, i) => words[i] === p) && (!best || parts.length > best.name.split(' ').length)) best = c;
  }
  return best;
}
