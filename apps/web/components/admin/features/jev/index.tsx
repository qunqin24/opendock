'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Play, RotateCcw, Square } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import {
  cancelJevRun,
  jevStatusQueryKey,
  jevStatusQueryOptions,
  pluginsQueryKey,
  reviewQueryKey,
  saveJevSettings,
  startJevRun,
  type JevRun,
  type JevSettings,
  type JevStatus,
} from '@/lib/admin/admin-api'
import { useFormat } from '@/lib/admin/format'
import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/admin/ui/card'
import { Input } from '@/components/admin/ui/input'
import { Label } from '@/components/admin/ui/label'
import { Skeleton } from '@/components/admin/ui/skeleton'
import { ConfirmDialog } from '@/components/admin/confirm-dialog'
import { Main } from '@/components/admin/layout/main'
import { PageHeader } from '@/components/admin/page-header'
import { PasswordInput } from '@/components/admin/password-input'
import { QueryError } from '@/components/admin/query-state'
import { JevNavTabs } from './nav-tabs'

export function JevPanel() {
  const t = useTranslations('admin.jev')
  const { data, error, isError, isPending, refetch } = useQuery(jevStatusQueryOptions)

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

        {isError && <QueryError error={error} onRetry={() => refetch()} />}
        {isPending && !isError && <Skeleton className='h-96 w-full' />}

        {data && (
          <div className='grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'>
            <RunCard status={data} />
            <SettingsCard settings={data.settings} running={data.run?.status === 'running'} />
          </div>
        )}
      </Main>
    </>
  )
}

function useRefreshAfterRun(run: JevRun | null) {
  const queryClient = useQueryClient()
  const [lastStatus, setLastStatus] = useState(run?.status)
  // When a run finishes, the site's categories and the review queues change.
  useEffect(() => {
    if (lastStatus === 'running' && run?.status !== 'running') {
      queryClient.invalidateQueries({ queryKey: reviewQueryKey })
      queryClient.invalidateQueries({ queryKey: pluginsQueryKey })
      queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] })
    }
    setLastStatus(run?.status)
  }, [run?.status, lastStatus, queryClient])
}

function RunCard({ status }: { status: JevStatus }) {
  const t = useTranslations('admin.jev.run')
  const { formatNumber, timeAgo } = useFormat()
  const queryClient = useQueryClient()
  const [confirmAll, setConfirmAll] = useState(false)
  const { run, coverage, review, settings } = status
  const running = run?.status === 'running'
  useRefreshAfterRun(run)

  const refresh = () => queryClient.invalidateQueries({ queryKey: jevStatusQueryKey })
  const start = useMutation({
    mutationFn: startJevRun,
    onSuccess: () => {
      toast.success(t('started'))
      setConfirmAll(false)
      refresh()
    },
  })
  const cancel = useMutation({
    mutationFn: cancelJevRun,
    onSuccess: () => {
      toast.success(t('cancelling'))
      refresh()
    },
  })

  const pct = run && run.total > 0 ? Math.round((run.processed / run.total) * 100) : 0

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className='space-y-6'>
        {run ? (
          <div className='space-y-3'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <div className='flex items-center gap-2'>
                <Badge variant={run.status === 'failed' || run.status === 'interrupted' ? 'destructive' : run.status === 'running' ? 'default' : 'secondary'}>
                  {running && <Loader2 className='animate-spin' />}
                  {t(`status.${run.status}`)}
                </Badge>
                <span className='text-sm text-muted-foreground'>
                  {t(`scope.${run.scope}`)} · {run.model}
                </span>
              </div>
              <span className='text-sm text-muted-foreground'>
                {running ? t('startedAt', { time: timeAgo(run.startedAt) }) : t('finishedAt', { time: timeAgo(run.finishedAt ?? run.heartbeatAt) })}
              </span>
            </div>
            <div
              className='h-2 overflow-hidden rounded-full bg-muted'
              role='progressbar'
              aria-valuemin={0}
              aria-valuemax={run.total}
              aria-valuenow={run.processed}
              aria-label={t('progressLabel')}
            >
              <div className='h-full rounded-full bg-primary transition-[width] duration-500' style={{ width: `${pct}%` }} />
            </div>
            <div className='flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm tabular-nums'>
              <span className='font-medium'>
                {t('progress', { processed: formatNumber(run.processed), total: formatNumber(run.total), pct })}
              </span>
              <span className='text-muted-foreground'>
                {t('counts', { asked: formatNumber(run.asked), cached: formatNumber(run.cached), failed: formatNumber(run.failed) })}
              </span>
            </div>
            <Link href={`/admin/jev/log?run=${run.id}`} className='inline-block text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline'>
              {t('viewLog')}
            </Link>
            {run.error && (
              <p className='rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive'>
                {t('error', { message: run.error })}
              </p>
            )}
          </div>
        ) : (
          <p className='text-sm text-muted-foreground'>{t('never')}</p>
        )}

        <dl className='grid grid-cols-3 gap-3 text-sm'>
          {(['current', 'outdated', 'missing'] as const).map((k) => (
            <div key={k} className='rounded-lg border px-3 py-2'>
              <dt className='text-muted-foreground'>{t(`coverage.${k}`)}</dt>
              <dd className='text-lg font-semibold tabular-nums'>{formatNumber(coverage[k])}</dd>
            </div>
          ))}
        </dl>

        <div className='flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm'>
          <span>{t('reviewSummary', { plugin: review.plugin, category: review.category, excluded: review.excluded })}</span>
          <Button asChild size='sm' variant='outline'>
            <Link href='/admin/review'>{t('openReview')}</Link>
          </Button>
        </div>
        {!settings.hasApiKey && <p className='text-sm text-muted-foreground'>{t('noKey')}</p>}
      </CardContent>
      <CardFooter className='flex flex-wrap gap-2'>
        {running ? (
          <Button variant='outline' disabled={cancel.isPending || !run?.active} onClick={() => cancel.mutate()}>
            {cancel.isPending ? <Loader2 className='animate-spin' /> : <Square />}
            {t('cancel')}
          </Button>
        ) : (
          <>
            <Button disabled={!settings.hasApiKey || start.isPending} onClick={() => start.mutate('missing')}>
              {start.isPending ? <Loader2 className='animate-spin' /> : <Play />}
              {t('runMissing', { count: formatNumber(coverage.missing + coverage.outdated) })}
            </Button>
            <Button variant='outline' disabled={!settings.hasApiKey || start.isPending} onClick={() => setConfirmAll(true)}>
              <RotateCcw />
              {t('runAll')}
            </Button>
          </>
        )}
      </CardFooter>
      <ConfirmDialog
        open={confirmAll}
        onOpenChange={setConfirmAll}
        title={t('runAll')}
        desc={t('confirmAll', { count: formatNumber(coverage.total) })}
        confirmText={t('runAll')}
        isLoading={start.isPending}
        handleConfirm={() => start.mutate('all')}
      />
    </Card>
  )
}

function SettingsCard({ settings, running }: { settings: JevSettings; running: boolean }) {
  const t = useTranslations('admin.jev.settings')
  const queryClient = useQueryClient()
  const [apiKey, setApiKey] = useState('')
  const [endpoint, setEndpoint] = useState(settings.endpoint)
  const [model, setModel] = useState(settings.model)
  const [concurrency, setConcurrency] = useState(String(settings.concurrency))
  const [category, setCategory] = useState(String(settings.thresholds.category))
  const [pluginNo, setPluginNo] = useState(String(settings.thresholds.pluginNo))
  const [pluginYes, setPluginYes] = useState(String(settings.thresholds.pluginYes))

  const done = (message: string) => {
    toast.success(message)
    setApiKey('')
    queryClient.invalidateQueries({ queryKey: jevStatusQueryKey })
    queryClient.invalidateQueries({ queryKey: reviewQueryKey })
    queryClient.invalidateQueries({ queryKey: pluginsQueryKey })
  }

  const save = useMutation({
    mutationFn: () =>
      saveJevSettings({
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        endpoint: endpoint.trim(),
        model: model.trim(),
        concurrency: Number(concurrency),
        thresholds: { category: Number(category), pluginNo: Number(pluginNo), pluginYes: Number(pluginYes) },
      }),
    onSuccess: () => done(t('saved')),
  })
  const removeKey = useMutation({
    mutationFn: () => saveJevSettings({ apiKey: null }),
    onSuccess: () => done(t('keyRemoved')),
  })

  const resetDefaults = () => {
    const d = settings.defaults
    setEndpoint(d.endpoint)
    setModel(d.model)
    setConcurrency(String(d.concurrency))
    setCategory(String(d.thresholds.category))
    setPluginNo(String(d.thresholds.pluginNo))
    setPluginYes(String(d.thresholds.pluginYes))
  }

  const keyStatus =
    settings.apiKeySource === 'settings'
      ? t('apiKeySaved', { hint: settings.apiKeyHint ?? '' })
      : settings.apiKeySource === 'env'
        ? t('apiKeyEnv', { hint: settings.apiKeyHint ?? '' })
        : t('apiKeyNone')

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className='space-y-5'>
        <div className='space-y-2'>
          <Label htmlFor='jev-key'>{t('apiKey')}</Label>
          <PasswordInput
            id='jev-key'
            autoComplete='off'
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={settings.hasApiKey ? t('apiKeyReplace') : t('apiKeyPlaceholder')}
          />
          <div className='flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground'>
            <span>{keyStatus}</span>
            {settings.apiKeySource === 'settings' && (
              <Button variant='link' size='sm' className='h-auto p-0 text-xs' disabled={removeKey.isPending} onClick={() => removeKey.mutate()}>
                {t('removeKey')}
              </Button>
            )}
          </div>
        </div>

        <Field id='jev-endpoint' label={t('endpoint')} value={endpoint} onChange={setEndpoint} />
        <div className='grid gap-4 sm:grid-cols-[minmax(0,1fr)_6rem]'>
          <Field id='jev-model' label={t('model')} value={model} onChange={setModel} />
          <Field id='jev-concurrency' label={t('concurrency')} value={concurrency} onChange={setConcurrency} type='number' min={1} max={32} step={1} />
        </div>

        <fieldset className='space-y-3'>
          <legend className='text-sm font-medium'>{t('thresholds')}</legend>
          <Threshold id='jev-category' label={t('categoryThreshold')} value={category} onChange={setCategory} />
          <Threshold id='jev-plugin-no' label={t('pluginNo')} value={pluginNo} onChange={setPluginNo} />
          <Threshold id='jev-plugin-yes' label={t('pluginYes')} value={pluginYes} onChange={setPluginYes} />
          <p className='text-xs text-muted-foreground'>{t('thresholdHint')}</p>
        </fieldset>
      </CardContent>
      <CardFooter className='flex flex-wrap justify-between gap-2'>
        <Button variant='ghost' onClick={resetDefaults}>
          {t('reset')}
        </Button>
        <Button disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending && <Loader2 className='animate-spin' />}
          {t('save')}
        </Button>
      </CardFooter>
      {running && <p className='px-6 pb-4 text-xs text-muted-foreground'>{t('appliesNextRun')}</p>}
    </Card>
  )
}

function Field({
  id,
  label,
  value,
  onChange,
  ...rest
}: { id: string; label: string; value: string; onChange: (v: string) => void } & Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange' | 'id'>) {
  return (
    <div className='min-w-0 space-y-2'>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
    </div>
  )
}

function Threshold({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className='grid grid-cols-[minmax(0,1fr)_6rem] items-center gap-3'>
      <Label htmlFor={id} className='font-normal text-muted-foreground'>
        {label}
      </Label>
      <Input id={id} type='number' min={0} max={1} step={0.05} value={value} onChange={(e) => onChange(e.target.value)} className='tabular-nums' />
    </div>
  )
}
