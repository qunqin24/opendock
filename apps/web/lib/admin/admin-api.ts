import { queryOptions } from '@tanstack/react-query'
import { api } from '@/lib/admin/api'

export type HealthLevel = 'ok' | 'warn' | 'danger'
export type OpencodeCompat = 'v1' | 'v2' | 'both' | 'unknown'

export type PluginRef = { name: string; slug: string; title: string }

export type Overview = {
  dataRefreshedAt: string | null
  totals: {
    plugins: number
    downloadsMonth: number
    stars: number
    maintainers: number
  }
  health: Record<HealthLevel, number>
  compat: Record<OpencodeCompat, number>
  categories: { id: string; label: string; labelZh?: string; count: number }[]
  topDownloads: (PluginRef & { downloadsMonth: number })[]
  trending: (PluginRef & { starsDelta7d: number })[]
  overrides: {
    total: number
    blocked: number
    featured: number
    recategorized: number
  }
  installs: { last30d: number; last7d: number }
}

export type PluginOverride = {
  category: string | null
  featured: boolean | null
  blocked: boolean | null
  isPlugin?: boolean | null
  title?: string | null
  descriptionZh?: string | null
  note: string
  updatedAt: string
  updatedBy: string
}

export type CategorySource = 'curated' | 'jev' | 'rules'

export type AdminPlugin = PluginRef & {
  baseTitle: string
  owner: string
  description: string
  descriptionZh: string | null
  baseDescriptionZh: string | null
  npmUrl: string
  repoUrl: string | null
  category: string
  categoryLabel: string
  categoryLabelZh?: string | null
  /** Lucide icon name of the category, the same one the public site shows. */
  categoryIcon?: string
  downloadsMonth: number
  stars: number
  score: number
  healthLevel: HealthLevel
  opencode: OpencodeCompat
  pushedAt: string | null
  featured: boolean
  blocked: boolean
  /** Hidden because Jev or a reviewer decided it is not an OpenCode plugin. */
  excluded?: boolean
  /** 'review': Jev couldn't tell whether OpenCode loads this package as a plugin. */
  pluginCheck?: 'yes' | 'review' | 'no' | 'unknown'
  pluginP?: number | null
  jevCategory?: string | null
  jevCategoryP?: number | null
  categorySource?: CategorySource
  override: PluginOverride | null
}

export type PluginsResponse = {
  total: number
  page: number
  pageSize: number
  items: AdminPlugin[]
}

export type PluginSort = 'score' | 'downloads' | 'stars' | 'updated'

export type PluginsParams = {
  q?: string
  category?: string
  health?: HealthLevel
  overridden?: boolean
  featured?: boolean
  blocked?: boolean
  compat?: OpencodeCompat
  source?: CategorySource
  sort?: PluginSort
  page: number
  pageSize: number
}

export type Category = { id: string; label: string; labelZh?: string }

export type OverrideInput = {
  name: string
  category?: string | null
  featured?: boolean | null
  blocked?: boolean | null
  isPlugin?: boolean | null
  title?: string | null
  descriptionZh?: string | null
  note?: string
}

export type InstallsResponse = {
  days: number
  total: number
  byDay: { day: string; install: number; update: number; uninstall: number }[]
  topPlugins: { name: string; installs: number; uninstalls: number }[]
  byOpencodeVersion: { version: string; count: number }[]
}

export const overviewQueryOptions = queryOptions({
  queryKey: ['admin', 'overview'],
  queryFn: () => api<Overview>('/api/admin/overview'),
})

export const categoriesQueryOptions = queryOptions({
  queryKey: ['admin', 'categories'],
  queryFn: () => api<Category[]>('/api/admin/categories'),
  staleTime: 5 * 60 * 1000,
})

export const pluginsQueryKey = ['admin', 'plugins'] as const

export function pluginsQueryOptions(params: PluginsParams) {
  return queryOptions({
    queryKey: [...pluginsQueryKey, params],
    queryFn: () => {
      const qs = new URLSearchParams()
      if (params.q) qs.set('q', params.q)
      if (params.category) qs.set('category', params.category)
      if (params.health) qs.set('health', params.health)
      if (params.overridden) qs.set('overridden', '1')
      if (params.featured) qs.set('featured', '1')
      if (params.blocked) qs.set('blocked', '1')
      if (params.compat) qs.set('compat', params.compat)
      if (params.source) qs.set('source', params.source)
      if (params.sort) qs.set('sort', params.sort)
      qs.set('page', String(params.page))
      qs.set('pageSize', String(params.pageSize))
      return api<PluginsResponse>(`/api/admin/plugins?${qs}`)
    },
    // Keep the previous page on screen while the next one loads.
    placeholderData: (prev) => prev,
  })
}

export function installsQueryOptions(days: number) {
  return queryOptions({
    queryKey: ['admin', 'installs', days],
    queryFn: () => api<InstallsResponse>(`/api/admin/installs?days=${days}`),
  })
}

export function saveOverride(input: OverrideInput) {
  return api<{ override: PluginOverride }>('/api/admin/overrides', {
    method: 'PUT',
    body: input,
  })
}

export function deleteOverride(name: string) {
  return api(`/api/admin/overrides?name=${encodeURIComponent(name)}`, {
    method: 'DELETE',
  })
}

/** Public site page for a plugin (served by apps/web outside /admin). */
export function publicPluginUrl(slug: string) {
  return `/plugins/${encodeURIComponent(slug)}`
}

export type BulkAction =
  | 'feature'
  | 'unfeature'
  | 'block'
  | 'unblock'
  | 'category'
  | 'reset'
  | 'confirm-plugin'
  | 'exclude-plugin'

/** Applies one curation action to many plugins (at most 500). */
export function bulkOverride(input: {
  names: string[]
  action: BulkAction
  category?: string
}) {
  return api<{ updated: number }>('/api/admin/overrides/bulk', {
    method: 'POST',
    body: input,
  })
}

// ---------------------------------------------------------------- Jev

export type JevThresholds = { category: number; pluginNo: number; pluginYes: number }

export type JevSettings = {
  hasApiKey: boolean
  /** Where the key in use comes from: saved here, or OPENCODE_API_KEY on the server. */
  apiKeySource: 'settings' | 'env' | null
  /** Last four characters, e.g. "…a1b2". The key itself is never sent to the browser. */
  apiKeyHint: string | null
  endpoint: string
  model: string
  concurrency: number
  thresholds: JevThresholds
  defaults: { endpoint: string; model: string; concurrency: number; thresholds: JevThresholds }
}

export type JevRunStatus = 'running' | 'done' | 'failed' | 'cancelled' | 'interrupted'

export type JevRun = {
  id: string
  status: JevRunStatus
  scope: 'missing' | 'all'
  model: string
  total: number
  processed: number
  asked: number
  cached: number
  failed: number
  error: string | null
  startedAt: string
  heartbeatAt: string
  finishedAt: string | null
  active: boolean
}

export type ReviewType = 'plugin' | 'category' | 'excluded'

/** Queue sizes, plus category change requests from maintainers waiting for a reviewer. */
export type ReviewCounts = Record<ReviewType, number> & { requests: number; submissions: number; reports: number }

export type JevStatus = {
  run: JevRun | null
  settings: JevSettings
  /** Packages with an answer for their current version (current), an older one, or none. */
  coverage: { total: number; current: number; outdated: number; missing: number }
  review: ReviewCounts
}

export type JevSettingsInput = {
  apiKey?: string | null
  endpoint?: string
  model?: string
  concurrency?: number
  thresholds?: Partial<JevThresholds>
}

export const jevStatusQueryKey = ['admin', 'jev', 'status'] as const

export const jevStatusQueryOptions = queryOptions({
  queryKey: jevStatusQueryKey,
  queryFn: () => api<JevStatus>('/api/admin/jev/status'),
  // Poll while a run is going; otherwise refresh now and then.
  refetchInterval: (query) => (query.state.data?.run?.status === 'running' ? 1500 : 60_000),
})

export function saveJevSettings(input: JevSettingsInput) {
  return api<JevSettings>('/api/admin/jev/settings', { method: 'PUT', body: input })
}

export function startJevRun(scope: 'missing' | 'all') {
  return api<{ id: string }>('/api/admin/jev/run', { method: 'POST', body: { scope } })
}

export function cancelJevRun() {
  return api('/api/admin/jev/run', { method: 'DELETE' })
}

export type ReviewCategory = { id: string; label: string; labelZh?: string; icon: string }

export type ReviewItem = PluginRef & {
  description: string | null
  owner: string | null
  downloadsMonth: number
  stars: number
  npmUrl: string
  repoUrl: string | null
  hasReadme: boolean
  category: ReviewCategory | null
  categorySource: 'curated' | 'jev' | 'rules'
  /** Jev's top category and its probability, even when below the threshold. */
  jevCategory: ReviewCategory | null
  jevCategoryP: number | null
  /** Jev's probability that OpenCode loads it as a plugin. */
  pluginP: number | null
  /** Jev could not answer in two runs in a row; the last error. */
  jevError?: string | null
}

export type ReviewResponse = {
  type: ReviewType
  total: number
  page: number
  pageSize: number
  counts: ReviewCounts
  items: ReviewItem[]
}

export const reviewQueryKey = ['admin', 'review'] as const

export function reviewQueryOptions(params: { type: ReviewType; q?: string; page: number; pageSize: number }) {
  return queryOptions({
    queryKey: [...reviewQueryKey, params],
    queryFn: () => {
      const qs = new URLSearchParams({ type: params.type, page: String(params.page), pageSize: String(params.pageSize) })
      if (params.q) qs.set('q', params.q)
      return api<ReviewResponse>(`/api/admin/jev/review?${qs}`)
    },
    placeholderData: (prev) => prev,
  })
}

export type CategoryRequestItem = {
  id: string
  packageName: string
  slug: string | null
  title: string
  description: string | null
  /** Category the site shows now (may have changed since the request came in). */
  category: ReviewCategory | null
  current: ReviewCategory | null
  requested: ReviewCategory | null
  jevCategory: ReviewCategory | null
  jevCategoryP: number | null
  /** Jev: how well the requested / current category fits, 0–1. */
  requestedP: number | null
  currentP: number | null
  reason: string
  /** Set when Jev could not be asked (no key, outage). */
  error: string | null
  createdAt: string
}

export type CategoryRequestsResponse = {
  total: number
  page: number
  pageSize: number
  items: CategoryRequestItem[]
}

export const categoryRequestsQueryKey = ['admin', 'category-requests'] as const

export function categoryRequestsQueryOptions(page: number, pageSize: number, q?: string) {
  return queryOptions({
    queryKey: [...categoryRequestsQueryKey, { page, pageSize, q }],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
      if (q) qs.set('q', q)
      return api<CategoryRequestsResponse>(`/api/admin/category-requests?${qs}`)
    },
    placeholderData: (prev) => prev,
  })
}

export function decideCategoryRequest(id: string, decision: 'accept' | 'reject') {
  return api(`/api/admin/category-requests/${encodeURIComponent(id)}`, { method: 'POST', body: { decision } })
}

export type SubmissionItem = {
  id: string
  packageName: string
  version: string | null
  title: string
  description: string | null
  npmUrl: string
  repoUrl: string | null
  hasReadme: boolean
  downloadsMonth: number
  keywords: string[]
  /** Category it will be listed under (Jev's pick); a reviewer can change it. */
  category: ReviewCategory | null
  jevCategory: ReviewCategory | null
  jevCategoryP: number | null
  pluginP: number | null
  /** The manifest declares the OpenCode plugin SDK or engines.opencode. */
  manifestSignal: boolean
  error: string | null
  createdAt: string
}

export type SubmissionsResponse = { total: number; page: number; pageSize: number; items: SubmissionItem[] }

export const submissionsQueryKey = ['admin', 'submissions'] as const

export function submissionsQueryOptions(page: number, pageSize: number, q?: string) {
  return queryOptions({
    queryKey: [...submissionsQueryKey, { page, pageSize, q }],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
      if (q) qs.set('q', q)
      return api<SubmissionsResponse>(`/api/admin/submissions?${qs}`)
    },
    placeholderData: (prev) => prev,
  })
}

export function decideSubmission(id: string, decision: 'accept' | 'reject', category?: string) {
  return api(`/api/admin/submissions/${encodeURIComponent(id)}`, { method: 'POST', body: { decision, category } })
}

// ---------------------------------------------------------------- Jev log

export type JevLogKind = 'classify' | 'category_request' | 'submission'
export type JevLogOutcomeFilter = 'changed' | 'review' | 'hidden' | 'error'

/** What the code made of an answer (shape depends on `kind`; see lib/jev). */
export type JevLogOutcome = {
  decision?: 'accepted' | 'rejected' | 'review'
  reason?: string
  thresholds?: Record<string, number>
  category?: {
    before?: string | null
    after?: string | null
    requested?: string
    source?: string
    jevPick?: string | null
    jevP?: number | null
    changed?: boolean
  }
  plugin?: {
    before?: string
    after?: string
    verdict?: string
    p?: number | null
    manifestSignal?: boolean
    changed?: boolean
  }
  requestedP?: number | null
  currentP?: number | null
  jevPick?: string | null
  jevP?: number | null
  listed?: boolean
} | null

export type JevLogItem = {
  id: number
  kind: JevLogKind
  packageName: string
  version: string | null
  runId: string | null
  model: string
  outcome: JevLogOutcome
  inputTokens: number | null
  cost: number | null
  durationMs: number | null
  error: string | null
  createdAt: string
}

export type JevLogResponse = {
  total: number
  sums: { inputTokens: number; cost: number; allowance: number }
  page: number
  pageSize: number
  items: JevLogItem[]
}

export type JevLogDetail = JevLogItem & {
  refId: string | null
  promptVersion: number
  request: { state: Record<string, unknown>; questions: Record<string, unknown>; attempts?: number }
  answers: Record<string, { type?: string; choice?: string; confidence?: number; probabilities?: Record<string, number>; noul?: number }> | null
  outputTokens: number | null
  allowance: number | null
}

export type JevLogParams = { kind?: JevLogKind; outcome?: JevLogOutcomeFilter; q?: string; run?: string; page: number; pageSize: number }

export function jevLogQueryOptions(params: JevLogParams) {
  return queryOptions({
    queryKey: ['admin', 'jev', 'log', params],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) })
      for (const k of ['kind', 'outcome', 'q', 'run'] as const) if (params[k]) qs.set(k, params[k]!)
      return api<JevLogResponse>(`/api/admin/jev/log?${qs}`)
    },
    placeholderData: (prev) => prev,
  })
}

export function jevLogEntryQueryOptions(id: number | null) {
  return queryOptions({
    queryKey: ['admin', 'jev', 'log', 'entry', id],
    queryFn: () => api<JevLogDetail>(`/api/admin/jev/log/${id}`),
    enabled: id !== null,
    staleTime: Infinity,
  })
}

// ---------------------------------------------------------------- data refresh

export type RefreshSettings = {
  enabled: boolean
  hourUtc: number
  minuteUtc: number
  translate: boolean
  pipelineJev: boolean
  pipelineTranslations: boolean
  hasGithubToken: boolean
  githubTokenSource: 'settings' | 'env' | null
  githubTokenHint: string | null
}

export type RefreshRun = {
  id: string
  status: 'running' | 'done' | 'failed' | 'cancelled' | 'interrupted'
  trigger: 'schedule' | 'manual'
  step: string | null
  summary: {
    plugins?: number
    previous?: number
    addedCount?: number
    removedCount?: number
    added?: string[]
    removed?: string[]
    durationMs?: number
  } | null
  error: string | null
  startedAt: string
  heartbeatAt: string
  finishedAt: string | null
  active: boolean
}

export type RefreshStatus = {
  latest: (RefreshRun & { log: string }) | null
  history: RefreshRun[]
  settings: RefreshSettings
  nextRun: string | null
  dataGeneratedAt: string
  pipeline: {
    trigger: 'schedule' | 'manual'
    status: 'running' | 'done' | 'failed' | 'cancelled'
    startedAt: string
    finishedAt: string | null
    steps: { name: 'refresh' | 'jev' | 'jev-retry' | 'translations'; status: 'pending' | 'running' | 'done' | 'failed' | 'skipped' | 'cancelled'; detail: string | null }[]
  } | null
}

export type RefreshSettingsInput = {
  enabled?: boolean
  hourUtc?: number
  minuteUtc?: number
  translate?: boolean
  pipelineJev?: boolean
  pipelineTranslations?: boolean
  githubToken?: string | null
}

export const refreshStatusQueryKey = ['admin', 'refresh', 'status'] as const

export const refreshStatusQueryOptions = queryOptions({
  queryKey: refreshStatusQueryKey,
  queryFn: () => api<RefreshStatus>('/api/admin/refresh/status'),
  refetchInterval: (query) => (query.state.data?.latest?.status === 'running' ? 2000 : 60_000),
})

export function saveRefreshSettings(input: RefreshSettingsInput) {
  return api<RefreshSettings>('/api/admin/refresh/settings', { method: 'PUT', body: input })
}

export function startRefresh() {
  return api<{ id: string }>('/api/admin/refresh/run', { method: 'POST' })
}

export function cancelRefresh() {
  return api('/api/admin/refresh/run', { method: 'DELETE' })
}

export type RefreshRunDetail = RefreshRun & { log: string }

export function refreshRunDetailQueryOptions(id: string | null) {
  return queryOptions({
    queryKey: ['admin', 'refresh', 'run', id],
    queryFn: () => api<RefreshRunDetail>(`/api/admin/refresh/runs/${encodeURIComponent(id!)}`),
    enabled: id !== null,
  })
}

// ---------------------------------------------------------------- audit log

export type AuditLogItem = {
  id: number
  action: string
  target: string | null
  detail: Record<string, unknown> | null
  username: string | null
  createdAt: string
}

export type AuditLogResponse = {
  total: number
  page: number
  pageSize: number
  actions: string[]
  items: AuditLogItem[]
}

export function auditLogQueryOptions(params: { action?: string; q?: string; page: number; pageSize: number }) {
  return queryOptions({
    queryKey: ['admin', 'audit', params],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) })
      if (params.action) qs.set('action', params.action)
      if (params.q) qs.set('q', params.q)
      return api<AuditLogResponse>(`/api/admin/audit?${qs}`)
    },
    placeholderData: (prev) => prev,
  })
}

// ---------------------------------------------------------------- sessions

export type AdminSessionItem = {
  idPrefix: string
  current: boolean
  createdAt: string
  expiresAt: string
}

export const sessionsQueryKey = ['admin', 'sessions'] as const

export const sessionsQueryOptions = queryOptions({
  queryKey: sessionsQueryKey,
  queryFn: () => api<{ items: AdminSessionItem[] }>('/api/admin/sessions'),
})

export function revokeOtherSessions() {
  return api<{ revoked: number }>('/api/admin/sessions', { method: 'DELETE' })
}

// ---------------------------------------------------------------- updates

export type UpdateStatus = {
  enabled: boolean
  repo: string
  current: { version: string; commit: string | null; builtAt: string | null }
  latest: {
    version: string
    tag: string
    name: string
    url: string
    publishedAt: string | null
    notesHtml: string
  } | null
  updateAvailable: boolean
  checkedAt: string | null
  error: string | null
}

export const updateStatusQueryKey = ['admin', 'updates'] as const

export const updateStatusQueryOptions = queryOptions({
  queryKey: updateStatusQueryKey,
  queryFn: () => api<UpdateStatus>('/api/admin/updates'),
  // The server caches GitHub's answer for hours; this only picks it up.
  staleTime: 30 * 60_000,
  refetchInterval: 60 * 60_000,
})

export function checkForUpdates() {
  return api<UpdateStatus>('/api/admin/updates?force=1')
}

// ---------------------------------------------------------------- API keys

export type ApiKeyItem = {
  id: string
  name: string
  prefix: string
  scopes: string[]
  createdAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

export const apiKeysQueryKey = ['admin', 'api-keys'] as const

export const apiKeysQueryOptions = queryOptions({
  queryKey: apiKeysQueryKey,
  queryFn: () => api<{ items: ApiKeyItem[] }>('/api/admin/api-keys'),
})

export function createApiKey(name: string) {
  return api<{ key: string; item: ApiKeyItem }>('/api/admin/api-keys', { method: 'POST', body: { name, scopes: ['review'] } })
}

export function revokeApiKey(id: string) {
  return api<null>(`/api/admin/api-keys/${id}`, { method: 'DELETE' })
}

// ---------------------------------------------------------------- analytics

export type AnalyticsSettings = {
  umamiScriptUrl: string | null
  umamiWebsiteId: string | null
  umamiDomains: string | null
}

export const analyticsQueryKey = ['admin', 'analytics'] as const

export const analyticsQueryOptions = queryOptions({
  queryKey: analyticsQueryKey,
  queryFn: () => api<AnalyticsSettings>('/api/admin/analytics'),
})

export function saveAnalytics(input: Partial<AnalyticsSettings> & { snippet?: string }) {
  return api<AnalyticsSettings>('/api/admin/analytics', { method: 'PUT', body: input })
}

// ---------------------------------------------------------------- translations

export type TranslationStatus = {
  run: {
    status: 'running' | 'done' | 'cancelled' | 'failed'
    startedAt: string
    finishedAt: string | null
    only: string[] | null
    error: string | null
    log: string
    progress: { locale: string; done: number; total: number } | null
  } | null
  refreshRunning: boolean
  coverage: { locale: string; translated: number; total: number }[]
}

export const translationsQueryKey = ['admin', 'translations'] as const

export const translationsQueryOptions = queryOptions({
  queryKey: translationsQueryKey,
  queryFn: () => api<TranslationStatus>('/api/admin/translations'),
  refetchInterval: (query) => (query.state.data?.run?.status === 'running' ? 2000 : 60_000),
})

export function startTranslations(only?: string[]) {
  return api<TranslationStatus>('/api/admin/translations', { method: 'POST', body: only?.length ? { only } : {} })
}

export function cancelTranslations() {
  return api<null>('/api/admin/translations', { method: 'DELETE' })
}

// ---------------------------------------------------------------- data reports

export type DataReportItem = {
  id: string
  packageName: string
  slug: string | null
  title: string
  field: 'downloads' | 'stars' | 'version' | 'description' | 'category' | 'author' | 'not-plugin' | 'other'
  details: string
  createdAt: string
  current: {
    version: string | null
    downloadsMonth: number
    stars: number
    category: string
    owner: string | null
    description: string | null
    npmUrl: string
    repoUrl: string | null
  } | null
}

export const reportsQueryKey = ['admin', 'reports'] as const

export function reportsQueryOptions(page: number, pageSize: number, q?: string) {
  return queryOptions({
    queryKey: [...reportsQueryKey, page, pageSize, q ?? ''],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
      if (q) qs.set('q', q)
      return api<{ total: number; page: number; pageSize: number; items: DataReportItem[] }>(`/api/admin/reports?${qs}`)
    },
  })
}

export function decideReport(id: string, decision: 'resolved' | 'dismissed', note?: string) {
  return api<null>(`/api/admin/reports/${id}`, { method: 'POST', body: { decision, note } })
}
