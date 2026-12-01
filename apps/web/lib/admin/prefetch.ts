'use client'

import type { QueryClient } from '@tanstack/react-query'
import {
  auditLogQueryOptions,
  categoriesQueryOptions,
  installsQueryOptions,
  jevStatusQueryOptions,
  overviewQueryOptions,
  pluginsQueryOptions,
  refreshStatusQueryOptions,
  reviewQueryOptions,
  translationsQueryOptions,
  updateStatusQueryOptions,
} from './admin-api'

/**
 * The data each sidebar page asks for first, with the same parameters the
 * page uses, so hovering a link can start those requests before the click.
 * Each request to the server costs a full round trip (about a second from
 * far away); this overlaps it with loading the page itself.
 */
const FIRST_QUERIES: Record<string, () => { queryKey: readonly unknown[] }[]> = {
  '/admin': () => [overviewQueryOptions, jevStatusQueryOptions, refreshStatusQueryOptions, updateStatusQueryOptions],
  '/admin/plugins': () => [categoriesQueryOptions, pluginsQueryOptions({ sort: 'score', page: 1, pageSize: 20 })],
  '/admin/review': () => [jevStatusQueryOptions, reviewQueryOptions({ type: 'plugin', q: '', page: 1, pageSize: 20 })],
  '/admin/data': () => [refreshStatusQueryOptions, translationsQueryOptions],
  '/admin/jev': () => [jevStatusQueryOptions, categoriesQueryOptions],
  '/admin/installs': () => [installsQueryOptions(30)],
  '/admin/audit': () => [auditLogQueryOptions({ page: 1, pageSize: 30 })],
}

export function prefetchAdminPage(queryClient: QueryClient, url: string) {
  const path = url.split('?')[0]
  for (const options of FIRST_QUERIES[path]?.() ?? []) {
    // Fresh data in the cache is left alone (staleTime), so repeated hovers cost nothing.
    void queryClient.prefetchQuery(options as Parameters<QueryClient['prefetchQuery']>[0])
  }
}
