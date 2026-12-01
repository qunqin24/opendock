'use client'

import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ExternalLink, Loader2, Undo2, X } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import {
  type BulkAction,
  bulkOverride,
  categoriesQueryOptions,
  categoryRequestsQueryKey,
  categoryRequestsQueryOptions,
  decideCategoryRequest,
  decideSubmission,
  submissionsQueryKey,
  reportsQueryKey,
  reportsQueryOptions,
  decideReport,
  type DataReportItem,
  submissionsQueryOptions,
  type SubmissionItem,
  jevStatusQueryKey,
  jevStatusQueryOptions,
  pluginsQueryKey,
  publicPluginUrl,
  reviewQueryKey,
  reviewQueryOptions,
  saveOverride,
  type CategoryRequestItem,
  type OverrideInput,
  type ReviewCategory,
  type ReviewItem,
  type ReviewType,
} from '@/lib/admin/admin-api'
import { useDescribeError } from '@/lib/admin/api-errors'
import { categoryName } from '@/lib/admin/category'
import { useFormat } from '@/lib/admin/format'
import { useSearchNavigate } from '@/lib/admin/hooks/use-search-navigate'
import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import { Card, CardContent } from '@/components/admin/ui/card'
import { Checkbox } from '@/components/admin/ui/checkbox'
import { Input } from '@/components/admin/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/admin/ui/select'
import { Skeleton } from '@/components/admin/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/admin/ui/tabs'
import { CategoryIcon } from '@/components/category-icon'
import { Main } from '@/components/admin/layout/main'
import { PageHeader } from '@/components/admin/page-header'
import { QueryError } from '@/components/admin/query-state'

const COMMUNITY_TABS = ['submissions', 'requests', 'reports'] as const
const JEV_TABS = ['plugin', 'category', 'excluded'] as const
const TABS = [...JEV_TABS, ...COMMUNITY_TABS] as const
type Tab = (typeof TABS)[number]
const PAGE_SIZE = 20

export function Review() {
  const t = useTranslations('admin.review')
  const { formatNumber } = useFormat()
  const searchParams = useSearchParams()
  const tab: Tab = TABS.includes(searchParams.get('type') as Tab) ? (searchParams.get('type') as Tab) : 'plugin'
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const q = searchParams.get('q') ?? ''
  const current = useMemo(
    () => ({ type: tab === 'plugin' ? undefined : tab, page: page === 1 ? undefined : page, q: q || undefined }),
    [tab, page, q]
  )
  const navigate = useSearchNavigate(current)
  const [search, setSearch] = useState(q)
  useEffect(() => {
    setSearch(q)
  }, [q])
  // Tab counts come from the status endpoint, which every tab shares.
  const { data: status } = useQuery(jevStatusQueryOptions)

  const renderTab = (x: Tab, urgent = false) => {
    const count = status?.review[x] ?? 0
    return (
      <TabsTrigger key={x} value={x} className='gap-1.5'>
        {t(`tabs.${x}`)}
        {status && (
          <span
            className={
              urgent && count > 0
                ? 'rounded-full bg-primary px-1.5 text-xs tabular-nums text-primary-foreground'
                : 'rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground'
            }
          >
            {formatNumber(count)}
          </span>
        )}
      </TabsTrigger>
    )
  }

  return (
    <>
      <PageHeader />
      <Main className='space-y-4'>
        <div>
          <h1 className='text-2xl font-bold tracking-tight'>{t('title')}</h1>
          <p className='text-sm text-muted-foreground'>{t('description')}</p>
        </div>

        <div className='flex flex-wrap items-end justify-between gap-3'>
          <Tabs
            value={tab}
            onValueChange={(v) => navigate({ search: (prev) => ({ ...prev, type: v === 'plugin' ? undefined : v, page: undefined, q: undefined }) })}
            className='w-full lg:w-auto'
          >
            <div className='flex flex-wrap items-end gap-3'>
              <div className='space-y-1'>
                <span className='block text-[11px] font-medium tracking-wider text-muted-foreground uppercase'>
                  {t('groups.community')}
                </span>
                <TabsList>{COMMUNITY_TABS.map((x) => renderTab(x, true))}</TabsList>
              </div>
              <div className='space-y-1'>
                <span className='block text-[11px] font-medium tracking-wider text-muted-foreground uppercase'>
                  {t('groups.jev')}
                </span>
                <TabsList>{JEV_TABS.map((x) => renderTab(x))}</TabsList>
              </div>
            </div>
          </Tabs>
          <form
            className='w-full sm:w-72'
            onSubmit={(e) => {
              e.preventDefault()
              navigate({ search: (prev) => ({ ...prev, q: search.trim() || undefined, page: undefined }) })
            }}
          >
            <Input
              type='search'
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                if (!e.target.value && q) navigate({ search: (prev) => ({ ...prev, q: undefined, page: undefined }) })
              }}
              placeholder={t('search')}
              aria-label={t('search')}
            />
          </form>
        </div>
        <p className='text-sm text-muted-foreground'>{t(`hints.${tab}`)}</p>

        {tab === 'reports' ? (
          <ReportQueue q={q} page={page} onPage={(n) => navigate({ search: (prev) => ({ ...prev, page: n === 1 ? undefined : n }) })} />
        ) : tab === 'requests' ? (
          <RequestQueue q={q} page={page} onPage={(n) => navigate({ search: (prev) => ({ ...prev, page: n === 1 ? undefined : n }) })} />
        ) : tab === 'submissions' ? (
          <SubmissionQueue q={q} page={page} onPage={(n) => navigate({ search: (prev) => ({ ...prev, page: n === 1 ? undefined : n }) })} />
        ) : (
          <PluginQueue type={tab} q={q} page={page} onPage={(n) => navigate({ search: (prev) => ({ ...prev, page: n === 1 ? undefined : n }) })} />
        )}
      </Main>
    </>
  )
}

function Pager({ page, total, onPage }: { page: number; total: number; onPage: (page: number) => void }) {
  const t = useTranslations('admin.review')
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  if (pages <= 1) return null
  return (
    <div className='flex items-center justify-end gap-3 text-sm'>
      <span className='whitespace-nowrap text-muted-foreground'>{t('page', { page, total: pages })}</span>
      <Button variant='outline' size='sm' disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {t('prev')}
      </Button>
      <Button variant='outline' size='sm' disabled={page >= pages} onClick={() => onPage(page + 1)}>
        {t('next')}
      </Button>
    </div>
  )
}

function Empty({ text }: { text: string }) {
  return (
    <Card>
      <CardContent className='py-12 text-center text-sm text-muted-foreground'>{text}</CardContent>
    </Card>
  )
}

function PluginQueue({ type, q, page, onPage }: { type: ReviewType; q: string; page: number; onPage: (page: number) => void }) {
  const t = useTranslations('admin.review')
  const { formatNumber } = useFormat()
  const describeError = useDescribeError()
  const queryClient = useQueryClient()
  const { data, error, isError, isPending, refetch } = useQuery(reviewQueryOptions({ type, q, page, pageSize: PAGE_SIZE }))
  const supportsBulk = type === 'plugin' || type === 'excluded'
  const [selected, setSelected] = useState<string[]>([])

  useEffect(() => {
    setSelected([])
  }, [type, q, page])

  const bulk = useMutation({
    mutationFn: (action: Extract<BulkAction, 'confirm-plugin' | 'exclude-plugin'>) =>
      bulkOverride({ names: selected, action }),
    onSuccess: ({ updated }, action) => {
      toast.success(
        t(action === 'confirm-plugin' ? 'bulk.doneConfirm' : 'bulk.doneExclude', {
          count: formatNumber(updated),
        })
      )
      setSelected([])
      queryClient.invalidateQueries({ queryKey: reviewQueryKey })
      queryClient.invalidateQueries({ queryKey: jevStatusQueryKey })
      queryClient.invalidateQueries({ queryKey: pluginsQueryKey })
      queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] })
    },
    onError: (err) => toast.error(describeError(err)),
  })

  if (isError) return <QueryError error={error} onRetry={() => refetch()} />
  if (isPending) return <Skeleton className='h-96 w-full' />
  if (!data.items.length) return <Empty text={t(q ? 'noMatches' : 'empty')} />

  const pageNames = data.items.map((i) => i.name)
  const selectedSet = new Set(selected)
  const allChecked = pageNames.every((n) => selectedSet.has(n))
  const someChecked = !allChecked && pageNames.some((n) => selectedSet.has(n))

  const toggleAll = (checked: boolean) => {
    setSelected(checked ? pageNames : [])
  }
  const toggleOne = (name: string, checked: boolean) => {
    setSelected((prev) => (checked ? [...new Set([...prev, name])] : prev.filter((x) => x !== name)))
  }

  return (
    <>
      {supportsBulk && (
        <div className='flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2'>
          <label className='flex cursor-pointer items-center gap-2.5 text-sm'>
            <Checkbox
              checked={allChecked ? true : someChecked ? 'indeterminate' : false}
              onCheckedChange={(v) => toggleAll(!!v)}
              aria-label={t('bulk.selectAll')}
            />
            <span className='text-muted-foreground'>
              {selected.length > 0 ? t('bulk.selected', { count: formatNumber(selected.length) }) : t('bulk.selectPage')}
            </span>
          </label>
          {selected.length > 0 && (
            <div className='flex flex-wrap items-center gap-2'>
              <Button
                size='sm'
                disabled={bulk.isPending}
                onClick={() => bulk.mutate('confirm-plugin')}
              >
                {bulk.isPending ? <Loader2 className='animate-spin' /> : type === 'excluded' ? <Undo2 /> : <Check />}
                {type === 'excluded' ? t('bulk.restore') : t('bulk.isPlugin')}
              </Button>
              <Button
                size='sm'
                variant='outline'
                disabled={bulk.isPending}
                onClick={() => bulk.mutate('exclude-plugin')}
              >
                <X />
                {type === 'excluded' ? t('bulk.confirmExcluded') : t('bulk.notPlugin')}
              </Button>
              <Button size='sm' variant='ghost' disabled={bulk.isPending} onClick={() => setSelected([])}>
                {t('bulk.clear')}
              </Button>
            </div>
          )}
        </div>
      )}

      <ul className='divide-y rounded-xl border'>
        {data.items.map((item) => (
          <ReviewRow
            key={item.name}
            item={item}
            type={type}
            selectable={supportsBulk}
            selected={selectedSet.has(item.name)}
            onSelect={(checked) => toggleOne(item.name, checked)}
          />
        ))}
      </ul>
      <Pager page={page} total={data.total} onPage={onPage} />
    </>
  )
}

function RequestQueue({ q, page, onPage }: { q: string; page: number; onPage: (page: number) => void }) {
  const t = useTranslations('admin.review')
  const { data, error, isError, isPending, refetch } = useQuery(categoryRequestsQueryOptions(page, PAGE_SIZE, q || undefined))
  if (isError) return <QueryError error={error} onRetry={() => refetch()} />
  if (isPending) return <Skeleton className='h-96 w-full' />
  if (!data.items.length) return <Empty text={t(q ? 'noMatches' : 'empty')} />
  return (
    <>
      <ul className='divide-y rounded-xl border'>
        {data.items.map((item) => (
          <RequestRow key={item.id} item={item} />
        ))}
      </ul>
      <Pager page={page} total={data.total} onPage={onPage} />
    </>
  )
}

function SubmissionQueue({ q, page, onPage }: { q: string; page: number; onPage: (page: number) => void }) {
  const t = useTranslations('admin.review')
  const { data, error, isError, isPending, refetch } = useQuery(submissionsQueryOptions(page, PAGE_SIZE, q || undefined))
  if (isError) return <QueryError error={error} onRetry={() => refetch()} />
  if (isPending) return <Skeleton className='h-96 w-full' />
  if (!data.items.length) return <Empty text={t(q ? 'noMatches' : 'empty')} />
  return (
    <>
      <ul className='divide-y rounded-xl border'>
        {data.items.map((item) => (
          <SubmissionRow key={item.id} item={item} />
        ))}
      </ul>
      <Pager page={page} total={data.total} onPage={onPage} />
    </>
  )
}

function SubmissionRow({ item }: { item: SubmissionItem }) {
  const t = useTranslations('admin.review')
  const { formatCompact, locale, timeAgo } = useFormat()
  const queryClient = useQueryClient()
  const { data: categories } = useQuery(categoriesQueryOptions)
  const [category, setCategory] = useState(item.category?.id ?? '')
  const decide = useMutation({
    mutationFn: (decision: 'accept' | 'reject') => decideSubmission(item.id, decision, decision === 'accept' ? category || undefined : undefined),
    onSuccess: (_d, decision) => {
      toast.success(t(decision === 'accept' ? 'done.submissionAccepted' : 'done.submissionRejected'))
      queryClient.invalidateQueries({ queryKey: submissionsQueryKey })
      queryClient.invalidateQueries({ queryKey: jevStatusQueryKey })
      queryClient.invalidateQueries({ queryKey: pluginsQueryKey })
      queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] })
    },
  })
  const busy = decide.isPending

  return (
    <li className='grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_16rem_auto] lg:items-center'>
      <div className='min-w-0 space-y-1'>
        <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
          <a href={item.npmUrl} target='_blank' rel='noreferrer' className='inline-flex min-w-0 items-center gap-1 font-medium hover:underline'>
            <span className='truncate'>{item.title}</span>
            <ExternalLink className='size-3 shrink-0 text-muted-foreground' />
          </a>
          <span className='truncate font-mono text-xs text-muted-foreground'>
            {item.packageName}
            {item.version && `@${item.version}`}
          </span>
          <span className='text-xs text-muted-foreground'>{timeAgo(item.createdAt)}</span>
        </div>
        <p className='line-clamp-2 text-sm text-muted-foreground'>{item.description ?? t('noDescription')}</p>
        <p className='flex flex-wrap gap-x-3 text-xs text-muted-foreground'>
          <span>{t('downloads', { count: formatCompact(item.downloadsMonth) })}</span>
          {!item.hasReadme && <span>{t('noReadme')}</span>}
          {item.repoUrl && (
            <a href={item.repoUrl} target='_blank' rel='noreferrer' className='hover:underline'>{t('repo')}</a>
          )}
          {item.keywords.length > 0 && <span className='truncate'>{item.keywords.join(', ')}</span>}
        </p>
        {item.error && <p className='text-xs text-destructive'>{t('requestError', { message: item.error })}</p>}
      </div>

      <dl className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm'>
        <dt className='text-muted-foreground'>{t('pluginP')}</dt>
        <dd className='font-medium tabular-nums'>{pct(item.pluginP)}</dd>
        <dt className='text-muted-foreground'>{t('manifest')}</dt>
        <dd>{item.manifestSignal ? t('manifestYes') : t('manifestNo')}</dd>
        <dt className='text-muted-foreground'>{t('jevCategory')}</dt>
        <dd className='min-w-0'>
          <CategoryChip category={item.jevCategory} />
          {item.jevCategoryP !== null && <span className='ms-1 text-xs text-muted-foreground tabular-nums'>{pct(item.jevCategoryP)}</span>}
        </dd>
      </dl>

      <div className='flex flex-wrap items-center gap-2 lg:justify-end'>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger size='sm' className='w-40' aria-label={t('actions.pickCategory')}>
            <SelectValue placeholder={t('actions.pickCategory')} />
          </SelectTrigger>
          <SelectContent>
            {categories?.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {categoryName(c, locale)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button size='sm' disabled={busy} onClick={() => decide.mutate('accept')}>
          {busy ? <Loader2 className='animate-spin' /> : <Check />}
          {t('actions.list')}
        </Button>
        <Button size='sm' variant='outline' disabled={busy} onClick={() => decide.mutate('reject')}>
          <X />
          {t('actions.rejectRequest')}
        </Button>
      </div>
    </li>
  )
}

function RequestRow({ item }: { item: CategoryRequestItem }) {
  const t = useTranslations('admin.review')
  const { timeAgo } = useFormat()
  const queryClient = useQueryClient()
  const decide = useMutation({
    mutationFn: (decision: 'accept' | 'reject') => decideCategoryRequest(item.id, decision),
    onSuccess: (_d, decision) => {
      toast.success(t(decision === 'accept' ? 'done.requestAccepted' : 'done.requestRejected'))
      queryClient.invalidateQueries({ queryKey: categoryRequestsQueryKey })
      queryClient.invalidateQueries({ queryKey: jevStatusQueryKey })
      queryClient.invalidateQueries({ queryKey: pluginsQueryKey })
      queryClient.invalidateQueries({ queryKey: reviewQueryKey })
      queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] })
    },
  })
  const busy = decide.isPending
  const moved = item.category && item.current && item.category.id !== item.current.id

  return (
    <li className='grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_16rem_auto] lg:items-start'>
      <div className='min-w-0 space-y-2'>
        <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
          {item.slug ? (
            <a href={publicPluginUrl(item.slug)} target='_blank' rel='noreferrer' className='inline-flex min-w-0 items-center gap-1 font-medium hover:underline'>
              <span className='truncate'>{item.title}</span>
              <ExternalLink className='size-3 shrink-0 text-muted-foreground' />
            </a>
          ) : (
            <span className='font-medium'>{item.title}</span>
          )}
          <span className='truncate font-mono text-xs text-muted-foreground'>{item.packageName}</span>
          <span className='text-xs text-muted-foreground'>{timeAgo(item.createdAt)}</span>
        </div>
        <p className='flex flex-wrap items-center gap-1.5 text-sm'>
          <CategoryChip category={item.current} />
          <span aria-hidden className='text-muted-foreground'>→</span>
          <span className='font-medium'>
            <CategoryChip category={item.requested} />
          </span>
          {moved && <Badge variant='outline' className='ms-1 text-[10px]'>{t('requestMoved')}</Badge>}
        </p>
        <blockquote className='border-s-2 ps-3 text-sm whitespace-pre-line text-muted-foreground'>{item.reason}</blockquote>
        {item.error && <p className='text-xs text-destructive'>{t('requestError', { message: item.error })}</p>}
      </div>

      <dl className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm'>
        <dt className='text-muted-foreground'>{t('requestedFits')}</dt>
        <dd className='font-medium tabular-nums'>{pct(item.requestedP)}</dd>
        <dt className='text-muted-foreground'>{t('currentFits')}</dt>
        <dd className='tabular-nums'>{pct(item.currentP)}</dd>
        <dt className='text-muted-foreground'>{t('jevCategory')}</dt>
        <dd className='min-w-0'>
          <CategoryChip category={item.jevCategory} />
          {item.jevCategoryP !== null && <span className='ms-1 text-xs text-muted-foreground tabular-nums'>{pct(item.jevCategoryP)}</span>}
        </dd>
      </dl>

      <div className='flex flex-wrap items-center gap-2 lg:justify-end'>
        <Button size='sm' disabled={busy} onClick={() => decide.mutate('accept')}>
          {busy ? <Loader2 className='animate-spin' /> : <Check />}
          {t('actions.acceptRequest')}
        </Button>
        <Button size='sm' variant='outline' disabled={busy} onClick={() => decide.mutate('reject')}>
          <X />
          {t('actions.rejectRequest')}
        </Button>
      </div>
    </li>
  )
}

const pct = (p: number | null) => (p === null ? '–' : `${Math.round(p * 100)}%`)

function CategoryChip({ category }: { category: ReviewCategory | null }) {
  const { locale } = useFormat()
  if (!category) return <span className='text-muted-foreground'>–</span>
  return (
    <span className='inline-flex items-center gap-1.5'>
      <CategoryIcon name={category.icon} className='size-3.5 text-muted-foreground' strokeWidth={1.75} />
      {categoryName(category, locale)}
    </span>
  )
}

function ReviewRow({
  item,
  type,
  selectable,
  selected,
  onSelect,
}: {
  item: ReviewItem
  type: ReviewType
  selectable: boolean
  selected: boolean
  onSelect: (checked: boolean) => void
}) {
  const t = useTranslations('admin.review')
  const { formatCompact, locale } = useFormat()
  const queryClient = useQueryClient()
  const { data: categories } = useQuery(categoriesQueryOptions)
  const [category, setCategory] = useState(item.jevCategory?.id ?? item.category?.id ?? '')

  const decide = useMutation({
    mutationFn: (input: Omit<OverrideInput, 'name'> & { message: string }) => {
      const { message: _message, ...rest } = input
      return saveOverride({ name: item.name, ...rest })
    },
    onSuccess: (_data, input) => {
      toast.success(input.message)
      queryClient.invalidateQueries({ queryKey: reviewQueryKey })
      queryClient.invalidateQueries({ queryKey: jevStatusQueryKey })
      queryClient.invalidateQueries({ queryKey: pluginsQueryKey })
      queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] })
    },
  })
  const busy = decide.isPending

  return (
    <li className='grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_16rem_auto] lg:items-center'>
      <div className='flex min-w-0 items-start gap-3'>
        {selectable && (
          <Checkbox
            checked={selected}
            onCheckedChange={(v) => onSelect(!!v)}
            aria-label={t('bulk.selectOne', { name: item.name })}
            className='mt-1 shrink-0'
          />
        )}
        <div className='min-w-0 flex-1 space-y-1'>
          <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
            <a href={publicPluginUrl(item.slug)} target='_blank' rel='noreferrer' className='inline-flex min-w-0 items-center gap-1 font-medium hover:underline'>
              <span className='truncate'>{item.title}</span>
              <ExternalLink className='size-3 shrink-0 text-muted-foreground' />
            </a>
            <span className='truncate font-mono text-xs text-muted-foreground'>{item.name}</span>
          </div>
          <p className='line-clamp-2 text-sm text-muted-foreground'>{item.description ?? t('noDescription')}</p>
          <p className='flex flex-wrap gap-x-3 text-xs text-muted-foreground'>
            <span>{t('downloads', { count: formatCompact(item.downloadsMonth) })}</span>
            {!item.hasReadme && <span>{t('noReadme')}</span>}
            <a href={item.npmUrl} target='_blank' rel='noreferrer' className='hover:underline'>npm</a>
            {item.repoUrl && (
              <a href={item.repoUrl} target='_blank' rel='noreferrer' className='hover:underline'>{t('repo')}</a>
            )}
          </p>
        </div>
      </div>

      <dl className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm'>
        <dt className='text-muted-foreground'>{t('pluginP')}</dt>
        <dd className='font-medium tabular-nums'>{pct(item.pluginP)}</dd>
        {item.jevError && (
          <>
            <dt className='text-muted-foreground'>{t('jevFailed')}</dt>
            <dd className='min-w-0 truncate text-destructive' title={item.jevError}>{item.jevError}</dd>
          </>
        )}
        <dt className='text-muted-foreground'>{t('jevCategory')}</dt>
        <dd className='min-w-0'>
          <CategoryChip category={item.jevCategory} />
          {item.jevCategoryP !== null && <span className='ms-1 text-xs text-muted-foreground tabular-nums'>{pct(item.jevCategoryP)}</span>}
        </dd>
        <dt className='text-muted-foreground'>{t('currentCategory')}</dt>
        <dd className='min-w-0'>
          <CategoryChip category={item.category} />
          <Badge variant='outline' className='ms-1.5 px-1 py-0 text-[10px]'>{t(`source.${item.categorySource}`)}</Badge>
        </dd>
      </dl>

      <div className='flex flex-wrap items-center gap-2 lg:justify-end'>
        {type === 'plugin' && (
          <>
            <Button size='sm' disabled={busy} onClick={() => decide.mutate({ isPlugin: true, message: t('done.plugin') })}>
              {busy ? <Loader2 className='animate-spin' /> : <Check />}
              {t('actions.isPlugin')}
            </Button>
            <Button size='sm' variant='outline' disabled={busy} onClick={() => decide.mutate({ isPlugin: false, message: t('done.notPlugin') })}>
              <X />
              {t('actions.notPlugin')}
            </Button>
          </>
        )}
        {type === 'category' && (
          <>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger size='sm' className='w-44' aria-label={t('actions.pickCategory')}>
                <SelectValue placeholder={t('actions.pickCategory')} />
              </SelectTrigger>
              <SelectContent>
                {categories?.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {categoryName(c, locale)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size='sm' disabled={busy || !category} onClick={() => decide.mutate({ category, message: t('done.category') })}>
              {busy ? <Loader2 className='animate-spin' /> : <Check />}
              {t('actions.setCategory')}
            </Button>
          </>
        )}
        {type === 'excluded' && (
          <>
            <Button size='sm' disabled={busy} onClick={() => decide.mutate({ isPlugin: true, message: t('done.restored') })}>
              {busy ? <Loader2 className='animate-spin' /> : <Undo2 />}
              {t('actions.restore')}
            </Button>
            <Button size='sm' variant='outline' disabled={busy} onClick={() => decide.mutate({ isPlugin: false, message: t('done.notPlugin') })}>
              <Check />
              {t('actions.confirmExcluded')}
            </Button>
          </>
        )}
      </div>
    </li>
  )
}

function ReportQueue({ q, page, onPage }: { q: string; page: number; onPage: (page: number) => void }) {
  const t = useTranslations('admin.review')
  const { data, error, isError, isPending, refetch } = useQuery(reportsQueryOptions(page, PAGE_SIZE, q || undefined))
  if (isError) return <QueryError error={error} onRetry={() => refetch()} />
  if (isPending) return <Skeleton className='h-96 w-full' />
  if (!data.items.length) return <Empty text={t(q ? 'noMatches' : 'empty')} />
  return (
    <>
      <ul className='divide-y rounded-xl border'>
        {data.items.map((item) => (
          <ReportRow key={item.id} item={item} />
        ))}
      </ul>
      <Pager page={page} total={data.total} onPage={onPage} />
    </>
  )
}

/** One data error report: what the reader says, what the site shows, and the two outcomes. */
function ReportRow({ item }: { item: DataReportItem }) {
  const t = useTranslations('admin.review')
  const { formatCompact, timeAgo } = useFormat()
  const queryClient = useQueryClient()
  const describeError = useDescribeError()
  const [note, setNote] = useState('')
  const decide = useMutation({
    mutationFn: (decision: 'resolved' | 'dismissed') => decideReport(item.id, decision, note.trim() || undefined),
    onSuccess: (_d, decision) => {
      toast.success(t(decision === 'resolved' ? 'done.reportResolved' : 'done.reportDismissed'))
      queryClient.invalidateQueries({ queryKey: reportsQueryKey })
      queryClient.invalidateQueries({ queryKey: jevStatusQueryKey })
    },
    onError: (err) => toast.error(describeError(err)),
  })
  const c = item.current
  return (
    <li className='grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_16rem_auto] lg:items-start'>
      <div className='min-w-0 space-y-1.5'>
        <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
          {item.slug ? (
            <a href={publicPluginUrl(item.slug)} target='_blank' rel='noreferrer' className='inline-flex min-w-0 items-center gap-1 font-medium hover:underline'>
              <span className='truncate'>{item.title}</span>
              <ExternalLink className='size-3 shrink-0 text-muted-foreground' />
            </a>
          ) : (
            <span className='font-medium'>{item.title}</span>
          )}
          <span className='truncate font-mono text-xs text-muted-foreground'>{item.packageName}</span>
          <Badge variant='outline'>{t(`reportField.${item.field}`)}</Badge>
          <span className='text-xs text-muted-foreground'>{timeAgo(item.createdAt)}</span>
        </div>
        <p className='text-sm whitespace-pre-wrap break-words'>{item.details}</p>
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('reportNote')} className='h-8 max-w-md text-xs' />
      </div>
      <dl className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs'>
        {c && (
          <>
            <dt className='text-muted-foreground'>{t('reportNow.version')}</dt>
            <dd className='font-mono'>{c.version ?? '–'}</dd>
            <dt className='text-muted-foreground'>{t('reportNow.downloads')}</dt>
            <dd className='tabular-nums'>{formatCompact(c.downloadsMonth)}</dd>
            <dt className='text-muted-foreground'>{t('reportNow.stars')}</dt>
            <dd className='tabular-nums'>{formatCompact(c.stars)}</dd>
            <dt className='text-muted-foreground'>{t('reportNow.owner')}</dt>
            <dd className='truncate'>{c.owner ?? '–'}</dd>
            <dt className='text-muted-foreground'>{t('reportNow.links')}</dt>
            <dd className='flex gap-2'>
              <a href={c.npmUrl} target='_blank' rel='noreferrer' className='hover:underline'>npm</a>
              {c.repoUrl && <a href={c.repoUrl} target='_blank' rel='noreferrer' className='hover:underline'>{t('repo')}</a>}
              <a href={`/admin/plugins?q=${encodeURIComponent(item.packageName)}`} className='hover:underline'>{t('reportEdit')}</a>
            </dd>
          </>
        )}
      </dl>
      <div className='flex gap-2 lg:flex-col'>
        <Button size='sm' disabled={decide.isPending} onClick={() => decide.mutate('resolved')}>
          <Check /> {t('actions.resolveReport')}
        </Button>
        <Button size='sm' variant='outline' disabled={decide.isPending} onClick={() => decide.mutate('dismissed')}>
          <X /> {t('actions.dismissReport')}
        </Button>
      </div>
    </li>
  )
}
