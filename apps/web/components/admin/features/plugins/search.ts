import { type CategorySource, type HealthLevel, type OpencodeCompat, type PluginSort } from '@/lib/admin/admin-api'

/** URL state of the plugins table (`/admin/plugins?q=&category=&…`). */
export type PluginsSearch = {
  q?: string
  category?: string
  health?: HealthLevel
  overridden?: boolean
  featured?: boolean
  blocked?: boolean
  compat?: OpencodeCompat
  source?: CategorySource
  sort?: PluginSort
  page?: number
  pageSize?: number
}

const HEALTH: HealthLevel[] = ['ok', 'warn', 'danger']
const SORTS: PluginSort[] = ['score', 'downloads', 'stars', 'updated']
const COMPATS: OpencodeCompat[] = ['v1', 'v2', 'both', 'unknown']
const SOURCES: CategorySource[] = ['curated', 'jev', 'rules']

function int(value: string | null, min: number, max = Infinity) {
  if (value === null) return undefined
  const n = Number(value)
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined
}

const flag = (value: string | null) =>
  value === '1' || value === 'true' ? true : undefined

/** Lenient parse: anything invalid is treated as absent. */
export function parsePluginsSearch(sp: URLSearchParams): PluginsSearch {
  const health = sp.get('health') as HealthLevel | null
  const sort = sp.get('sort') as PluginSort | null
  const compat = sp.get('compat') as OpencodeCompat | null
  const source = sp.get('source') as CategorySource | null
  return {
    q: sp.get('q') || undefined,
    category: sp.get('category') || undefined,
    health: health && HEALTH.includes(health) ? health : undefined,
    overridden: flag(sp.get('overridden')),
    featured: flag(sp.get('featured')),
    blocked: flag(sp.get('blocked')),
    compat: compat && COMPATS.includes(compat) ? compat : undefined,
    source: source && SOURCES.includes(source) ? source : undefined,
    sort: sort && SORTS.includes(sort) ? sort : undefined,
    page: int(sp.get('page'), 1),
    pageSize: int(sp.get('pageSize'), 1, 100),
  }
}
