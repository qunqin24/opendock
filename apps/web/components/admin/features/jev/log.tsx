'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import {
  categoriesQueryOptions,
  jevLogEntryQueryOptions,
  jevLogQueryOptions,
  type Category,
  type JevLogDetail,
  type JevLogItem,
  type JevLogKind,
  type JevLogOutcomeFilter,
} from '@/lib/admin/admin-api'
import { categoryName } from '@/lib/admin/category'
import { useFormat } from '@/lib/admin/format'
import { useSearchNavigate } from '@/lib/admin/hooks/use-search-navigate'
import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import { Card, CardContent } from '@/components/admin/ui/card'
import { Input } from '@/components/admin/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/admin/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/admin/ui/sheet'
import { Skeleton } from '@/components/admin/ui/skeleton'
import { Main } from '@/components/admin/layout/main'
import { PageHeader } from '@/components/admin/page-header'
import { QueryError } from '@/components/admin/query-state'
import { JevNavTabs } from './nav-tabs'

const KINDS: JevLogKind[] = ['classify', 'category_request', 'submission']
const OUTCOMES: JevLogOutcomeFilter[] = ['changed', 'review', 'hidden', 'error']
const PAGE_SIZE = 50
const ALL = 'all'

const pct = (p: number | null | undefined) => (typeof p === 'number' ? `${Math.round(p * 100)}%` : '–')

/** Category id → name in the admin's language, falling back to the id. */
function useCategoryName() {
  const { locale } = useFormat()
  const { data } = useQuery(categoriesQueryOptions)
  const byId = useMemo(() => new Map((data ?? []).map((c: Category) => [c.id, c])), [data])
  return (id: string | null | undefined) => {
    if (!id) return '–'
    const c = byId.get(id)
    return c ? categoryName(c, locale) : id
  }
}

export function JevLog() {
  const t = useTranslations('admin.jevLog')
  const { formatNumber } = useFormat()
  const sp = useSearchParams()
  const kind = KINDS.includes(sp.get('kind') as JevLogKind) ? (sp.get('kind') as JevLogKind) : undefined
  const outcome = OUTCOMES.includes(sp.get('outcome') as JevLogOutcomeFilter) ? (sp.get('outcome') as JevLogOutcomeFilter) : undefined
  const q = sp.get('q') ?? ''
  const run = sp.get('run') ?? undefined
  const page = Math.max(1, Number(sp.get('page')) || 1)
  const current = useMemo(() => ({ kind, outcome, q: q || undefined, run, page: page === 1 ? undefined : page }), [kind, outcome, q, run, page])
  const navigate = useSearchNavigate(current)
  const [search, setSearch] = useState(q)
  const [openId, setOpenId] = useState<number | null>(null)
  const { data, error, isError, isPending, refetch } = useQuery(
    jevLogQueryOptions({ kind, outcome, q: q || undefined, run, page, pageSize: PAGE_SIZE })
  )
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1

  return (
    <>
      <PageHeader />
      <Main className='space-y-4'>
        <div className='flex flex-wrap items-end justify-between gap-3'>
          <div>
            <h1 className='text-2xl font-bold tracking-tight'>{t('title')}</h1>
            <p className='text-sm text-muted-foreground'>{t('description')}</p>
          </div>
          <JevNavTabs />
        </div>

        <div className='flex flex-wrap items-center gap-2'>
          <Select value={kind ?? ALL} onValueChange={(v) => navigate({ search: (prev) => ({ ...prev, kind: v === ALL ? undefined : v, page: undefined }) })}>
            <SelectTrigger className='w-40' aria-label={t('filters.kind')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t('filters.allKinds')}</SelectItem>
              {KINDS.map((k) => (
                <SelectItem key={k} value={k}>{t(`kind.${k}`)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={outcome ?? ALL} onValueChange={(v) => navigate({ search: (prev) => ({ ...prev, outcome: v === ALL ? undefined : v, page: undefined }) })}>
            <SelectTrigger className='w-44' aria-label={t('filters.outcome')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t('filters.allOutcomes')}</SelectItem>
              {OUTCOMES.map((o) => (
                <SelectItem key={o} value={o}>{t(`filters.${o}`)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <form
            className='w-full sm:w-64'
            onSubmit={(e) => {
              e.preventDefault()
              navigate({ search: (prev) => ({ ...prev, q: search.trim() || undefined, page: undefined }) })
            }}
          >
            <Input type='search' value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('filters.search')} aria-label={t('filters.search')} />
          </form>
          {run && (
            <Badge variant='secondary' className='gap-1.5'>
              {t('filters.run', { id: run.slice(0, 8) })}
              <button type='button' className='hover:text-foreground' onClick={() => navigate({ search: (prev) => ({ ...prev, run: undefined, page: undefined }) })} aria-label={t('filters.clearRun')}>
                ×
              </button>
            </Badge>
          )}
        </div>

        {data && (
          <p className='text-sm text-muted-foreground tabular-nums'>
            {t('summary', {
              count: formatNumber(data.total),
              tokens: formatNumber(data.sums.inputTokens),
              cost: data.sums.cost.toFixed(4),
              allowance: data.sums.allowance.toFixed(4),
            })}
          </p>
        )}

        {isError && <QueryError error={error} onRetry={() => refetch()} />}
        {isPending && !isError && <Skeleton className='h-96 w-full' />}
        {data && data.items.length === 0 && (
          <Card>
            <CardContent className='py-12 text-center text-sm text-muted-foreground'>{t('empty')}</CardContent>
          </Card>
        )}

        {data && data.items.length > 0 && (
          <div className='overflow-x-auto rounded-xl border'>
            <table className='w-full text-sm'>
              <thead className='border-b bg-muted/40 text-left text-xs text-muted-foreground'>
                <tr>
                  <th className='px-3 py-2 font-medium'>{t('columns.time')}</th>
                  <th className='px-3 py-2 font-medium'>{t('columns.kind')}</th>
                  <th className='px-3 py-2 font-medium'>{t('columns.package')}</th>
                  <th className='px-3 py-2 font-medium'>{t('columns.result')}</th>
                  <th className='px-3 py-2 text-right font-medium'>{t('columns.plugin')}</th>
                  <th className='px-3 py-2 text-right font-medium'>{t('columns.tokens')}</th>
                  <th className='px-3 py-2 text-right font-medium'>{t('columns.duration')}</th>
                </tr>
              </thead>
              <tbody className='divide-y'>
                {data.items.map((item) => (
                  <LogRow key={item.id} item={item} onOpen={() => setOpenId(item.id)} />
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && pages > 1 && (
          <div className='flex items-center justify-end gap-3 text-sm'>
            <span className='whitespace-nowrap text-muted-foreground'>{t('page', { page, total: pages })}</span>
            <Button variant='outline' size='sm' disabled={page <= 1} onClick={() => navigate({ search: (prev) => ({ ...prev, page: page - 1 === 1 ? undefined : page - 1 }) })}>
              {t('prev')}
            </Button>
            <Button variant='outline' size='sm' disabled={page >= pages} onClick={() => navigate({ search: (prev) => ({ ...prev, page: page + 1 }) })}>
              {t('next')}
            </Button>
          </div>
        )}
      </Main>
      <LogDetail id={openId} onClose={() => setOpenId(null)} />
    </>
  )
}

/** One line saying what Jev's answer led to. */
function useSummary() {
  const t = useTranslations('admin.jevLog.result')
  const cat = useCategoryName()
  const source = (v?: string) => t(`source.${v === 'curated' || v === 'jev' ? v : 'rules'}`)
  const verdict = (v?: string) => t(`verdict.${v === 'yes' || v === 'review' || v === 'no' ? v : 'unknown'}`)
  return (item: Pick<JevLogItem, 'kind' | 'outcome' | 'error'>) => {
    const o = item.outcome
    if (!o) return item.error ? t('error') : '–'
    if (item.kind === 'classify') {
      const parts: string[] = []
      if (o.category?.changed) parts.push(t('categoryChanged', { from: cat(o.category.before), to: cat(o.category.after) }))
      else parts.push(t('categoryKept', { category: cat(o.category?.after), source: source(o.category?.source) }))
      if (o.plugin?.changed) parts.push(t('pluginChanged', { from: verdict(o.plugin.before), to: verdict(o.plugin.after) }))
      else if (o.plugin?.after === 'review' || o.plugin?.after === 'no') parts.push(verdict(o.plugin.after))
      return parts.join(' · ')
    }
    if (item.kind === 'category_request') {
      return t(`request.${o.decision ?? 'review'}`, { from: cat(o.category?.before), to: cat(o.category?.requested) })
    }
    return t(`submission.${o.decision ?? 'review'}`, { category: cat(o.category?.after) })
  }
}

function LogRow({ item, onOpen }: { item: JevLogItem; onOpen: () => void }) {
  const t = useTranslations('admin.jevLog')
  const { formatNumber, timeAgo } = useFormat()
  const summary = useSummary()
  const changed = item.outcome?.category?.changed || item.outcome?.plugin?.changed || item.outcome?.decision === 'accepted'
  return (
    <tr className='cursor-pointer hover:bg-muted/40' onClick={onOpen}>
      <td className='px-3 py-2 whitespace-nowrap text-muted-foreground' title={item.createdAt}>{timeAgo(item.createdAt)}</td>
      <td className='px-3 py-2'>
        <Badge variant='outline' className='whitespace-nowrap'>{t(`kind.${item.kind}`)}</Badge>
      </td>
      <td className='max-w-64 overflow-hidden px-3 py-2'>
        <button type='button' onClick={onOpen} className='block w-full truncate text-left font-mono text-xs hover:underline'>
          {item.packageName}
          {item.version && <span className='text-muted-foreground'>@{item.version}</span>}
        </button>
      </td>
      <td className='px-3 py-2'>
        <span className={item.error ? 'text-destructive' : changed ? 'font-medium' : 'text-muted-foreground'}>
          {item.error && <AlertTriangle className='me-1 inline size-3.5' />}
          {summary(item)}
        </span>
      </td>
      <td className='px-3 py-2 text-right tabular-nums'>{pct(item.outcome?.plugin?.p ?? null)}</td>
      <td className='px-3 py-2 text-right tabular-nums text-muted-foreground'>{item.inputTokens === null ? '–' : formatNumber(item.inputTokens)}</td>
      <td className='px-3 py-2 text-right tabular-nums text-muted-foreground'>{item.durationMs === null ? '–' : `${(item.durationMs / 1000).toFixed(1)}s`}</td>
    </tr>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className='space-y-2'>
      <h3 className='text-sm font-semibold'>{title}</h3>
      {children}
    </section>
  )
}

function Rows({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className='grid grid-cols-[9rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm'>
      {rows.map(([k, v]) => (
        <div key={k} className='contents'>
          <dt className='text-muted-foreground'>{k}</dt>
          <dd className='min-w-0 break-words'>{v}</dd>
        </div>
      ))}
    </dl>
  )
}

function Bars({ probs, chosen, label }: { probs: Record<string, number>; chosen?: string; label: (id: string) => string }) {
  const sorted = Object.entries(probs).sort((a, b) => b[1] - a[1])
  return (
    <ul className='space-y-1'>
      {sorted.map(([id, p]) => (
        <li key={id} className='grid grid-cols-[8rem_minmax(0,1fr)_3rem] items-center gap-2 text-xs'>
          <span className={`truncate ${id === chosen ? 'font-semibold' : ''}`}>{label(id)}</span>
          <span className='h-1.5 overflow-hidden rounded-full bg-muted'>
            <span className='block h-full rounded-full bg-primary' style={{ width: `${Math.round(p * 100)}%` }} />
          </span>
          <span className='text-right tabular-nums text-muted-foreground'>{pct(p)}</span>
        </li>
      ))}
    </ul>
  )
}

function LogDetail({ id, onClose }: { id: number | null; onClose: () => void }) {
  const t = useTranslations('admin.jevLog.detail')
  const tk = useTranslations('admin.jevLog')
  const { dateTimeUtc, formatNumber } = useFormat()
  const cat = useCategoryName()
  const summary = useSummary()
  const { data, isPending, isError, error, refetch } = useQuery(jevLogEntryQueryOptions(id))

  return (
    <Sheet open={id !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className='flex w-full flex-col gap-0 sm:max-w-2xl'>
        <SheetHeader className='border-b text-start'>
          <SheetTitle className='font-mono text-base'>{data?.packageName ?? '…'}</SheetTitle>
          <SheetDescription>{data ? `${tk(`kind.${data.kind}`)} · ${dateTimeUtc(data.createdAt)}` : ''}</SheetDescription>
        </SheetHeader>
        <div className='flex-1 space-y-6 overflow-y-auto p-4'>
          {isError && <QueryError error={error} onRetry={() => refetch()} />}
          {isPending && id !== null && <Skeleton className='h-80 w-full' />}
          {data && <DetailBody data={data} cat={cat} summary={summary(data)} t={t} formatNumber={formatNumber} />}
        </div>
      </SheetContent>
    </Sheet>
  )
}

function DetailBody({
  data,
  cat,
  summary,
  t,
  formatNumber,
}: {
  data: JevLogDetail
  cat: (id: string | null | undefined) => string
  summary: string
  t: ReturnType<typeof useTranslations<'admin.jevLog.detail'>>
  formatNumber: (n: number) => string
}) {
  const o = data.outcome
  const tr = useTranslations('admin.jevLog.result')
  const verdict = (v?: string) => tr(`verdict.${v === 'yes' || v === 'review' || v === 'no' ? v : 'unknown'}`)
  const state = data.request.state as Record<string, unknown>
  const answers = data.answers ?? {}
  const text = (v: unknown) => (Array.isArray(v) ? v.join(', ') : typeof v === 'string' ? v : JSON.stringify(v))

  return (
    <>
      {data.error && (
        <p className='rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive'>{t('error', { message: data.error })}</p>
      )}

      <Section title={t('outcome')}>
        <p className='text-sm font-medium'>{summary}</p>
        {o && (
          <Rows
            rows={[
              ...(o.category
                ? ([
                    [t('categoryBefore'), cat(o.category.before)],
                    ...(o.category.requested ? ([[t('categoryRequested'), cat(o.category.requested)]] as [string, string][]) : []),
                    [t('categoryAfter'), `${cat(o.category.after)}${o.category.source ? ` (${o.category.source})` : ''}`],
                    [t('jevPick'), `${cat(o.category.jevPick ?? o.jevPick)} · ${pct(o.category.jevP ?? o.jevP)}`],
                  ] as [string, string][])
                : []),
              ...(o.plugin
                ? ([
                    [t('pluginP'), pct(o.plugin.p)],
                    [t('verdict'), o.plugin.before ? `${verdict(o.plugin.before)} → ${verdict(o.plugin.after)}` : verdict(o.plugin.verdict ?? o.plugin.after)],
                    [t('manifest'), o.plugin.manifestSignal ? t('yes') : t('no')],
                  ] as [string, string][])
                : []),
              ...(typeof o.requestedP === 'number' || typeof o.currentP === 'number'
                ? ([
                    [t('requestedFits'), pct(o.requestedP)],
                    [t('currentFits'), pct(o.currentP)],
                  ] as [string, string][])
                : []),
              ...(o.decision ? ([[t('decision'), o.decision]] as [string, string][]) : []),
              ...(o.thresholds
                ? ([[t('thresholds'), Object.entries(o.thresholds).map(([k, v]) => `${k} ${v}`).join(' · ')]] as [string, string][])
                : []),
            ]}
          />
        )}
      </Section>

      {Object.keys(answers).length > 0 && (
        <Section title={t('answers')}>
          <div className='space-y-4'>
            {Object.entries(answers).map(([qid, a]) => (
              <div key={qid} className='space-y-1.5'>
                <p className='font-mono text-xs text-muted-foreground'>
                  {qid} · {a.type}
                  {typeof a.confidence === 'number' && ` · ${t('confidence')} ${pct(a.confidence)}`}
                </p>
                {a.probabilities ? (
                  <Bars probs={a.probabilities} chosen={a.choice} label={qid === 'category' ? cat : (id) => id} />
                ) : (
                  <p className='text-sm'>
                    <span className='font-semibold tabular-nums'>{pct(a.noul)}</span> {t('yesProbability')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title={t('sent')}>
        <Rows
          rows={Object.entries(state)
            .filter(([k]) => k !== 'readme')
            .map(([k, v]) => [k, <span key={k} className={k === 'author_statement' ? 'whitespace-pre-line' : ''}>{text(v)}</span>])}
        />
        {typeof state.readme === 'string' && (
          <details className='rounded-md border'>
            <summary className='cursor-pointer px-3 py-2 text-sm'>{t('readme', { chars: formatNumber((state.readme as string).length) })}</summary>
            <pre className='max-h-80 overflow-auto border-t px-3 py-2 text-xs whitespace-pre-wrap'>{state.readme as string}</pre>
          </details>
        )}
        <details className='rounded-md border'>
          <summary className='cursor-pointer px-3 py-2 text-sm'>{t('questions')}</summary>
          <pre className='max-h-80 overflow-auto border-t px-3 py-2 text-xs whitespace-pre-wrap'>{JSON.stringify(data.request.questions, null, 2)}</pre>
        </details>
      </Section>

      <Section title={t('usage')}>
        <Rows
          rows={[
            [t('model'), `${data.model} · prompt v${data.promptVersion}`],
            [t('tokens'), `${data.inputTokens ?? '–'} in · ${data.outputTokens ?? '–'} out`],
            [t('cost'), data.cost === null ? '–' : `$${data.cost.toFixed(6)}`],
            [t('allowance'), data.allowance === null ? '–' : `$${data.allowance.toFixed(6)}`],
            [t('duration'), data.durationMs === null ? '–' : `${data.durationMs} ms`],
            [t('attempts'), String(data.request.attempts ?? 1)],
            ...(data.runId ? ([[t('run'), <a key='run' href={`/admin/jev/log?run=${data.runId}`} className='font-mono text-xs underline'>{data.runId}</a>]] as [string, React.ReactNode][]) : []),
            ...(data.refId ? ([[t('ref'), <span key='ref' className='font-mono text-xs'>{data.refId}</span>]] as [string, React.ReactNode][]) : []),
          ]}
        />
      </Section>
    </>
  )
}
