'use client'

import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Play, Square } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import {
  cancelRefresh,
  refreshStatusQueryKey,
  refreshStatusQueryOptions,
  saveRefreshSettings,
  startRefresh,
  type RefreshRun,
  type RefreshSettings,
  type RefreshStatus,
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
import { Switch } from '@/components/admin/ui/switch'
import { Main } from '@/components/admin/layout/main'
import { PageHeader } from '@/components/admin/page-header'
import { PasswordInput } from '@/components/admin/password-input'
import { QueryError } from '@/components/admin/query-state'

export function DataRefresh() {
  const t = useTranslations('admin.refresh')
  const { data, error, isError, isPending, refetch } = useQuery(refreshStatusQueryOptions)

  return (
    <>
      <PageHeader />
      <Main className='space-y-4'>
        <div>
          <h1 className='text-2xl font-bold tracking-tight'>{t('title')}</h1>
          <p className='text-sm text-muted-foreground'>{t('description')}</p>
        </div>
        {isError && <QueryError error={error} onRetry={() => refetch()} />}
        {isPending && !isError && <Skeleton className='h-96 w-full' />}
        {data && (
          <>
            <div className='grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]'>
              <RunCard status={data} />
              <ScheduleCard settings={data.settings} nextRun={data.nextRun} />
            </div>
            <History runs={data.history} />
          </>
        )}
      </Main>
    </>
  )
}

function StatusBadge({ run }: { run: Pick<RefreshRun, 'status'> }) {
  const t = useTranslations('admin.refresh.status')
  const variant = run.status === 'failed' || run.status === 'interrupted' ? 'destructive' : run.status === 'running' ? 'default' : 'secondary'
  return (
    <Badge variant={variant}>
      {run.status === 'running' && <Loader2 className='animate-spin' />}
      {t(run.status)}
    </Badge>
  )
}

const duration = (ms: number | undefined) => (ms === undefined ? '–' : `${Math.floor(ms / 60_000)}:${String(Math.round((ms % 60_000) / 1000)).padStart(2, '0')}`)

function RunCard({ status }: { status: RefreshStatus }) {
  const t = useTranslations('admin.refresh.run')
  const ts = useTranslations('admin.refresh')
  const { timeAgo, formatNumber } = useFormat()
  const queryClient = useQueryClient()
  const run = status.latest
  const running = run?.status === 'running'
  const logRef = useRef<HTMLPreElement>(null)

  useEffect(() => {
    const el = logRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [run?.log])

  const refresh = () => queryClient.invalidateQueries({ queryKey: refreshStatusQueryKey })
  const start = useMutation({
    mutationFn: startRefresh,
    onSuccess: () => {
      toast.success(t('started'))
      refresh()
    },
  })
  const cancel = useMutation({
    mutationFn: cancelRefresh,
    onSuccess: () => {
      toast.success(t('cancelling'))
      refresh()
    },
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('dataFrom', { time: timeAgo(status.dataGeneratedAt) })}</CardDescription>
      </CardHeader>
      <CardContent className='space-y-4'>
        {run ? (
          <>
            <div className='flex flex-wrap items-center gap-2 text-sm'>
              <StatusBadge run={run} />
              <span className='text-muted-foreground'>
                {ts(`trigger.${run.trigger}`)} · {running ? t('runningFor', { time: timeAgo(run.startedAt) }) : t('finished', { time: timeAgo(run.finishedAt ?? run.heartbeatAt) })}
              </span>
              {running && run.step && <Badge variant='outline'>{ts(`step.${run.step}` as Parameters<typeof ts>[0])}</Badge>}
            </div>
            {run.summary && run.status === 'done' && (
              <p className='text-sm'>
                {t('summary', {
                  plugins: formatNumber(run.summary.plugins ?? 0),
                  added: run.summary.addedCount ?? 0,
                  removed: run.summary.removedCount ?? 0,
                  duration: duration(run.summary.durationMs),
                })}
              </p>
            )}
            {run.error && (
              <p className='rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive'>{t('error', { message: run.error })}</p>
            )}
            <pre
              ref={logRef}
              className='h-72 overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap'
              aria-label={t('log')}
            >
              {run.log || t('noOutput')}
            </pre>
          </>
        ) : (
          <p className='text-sm text-muted-foreground'>{t('never')}</p>
        )}
      </CardContent>
      <CardFooter className='gap-2'>
        {running ? (
          <Button variant='outline' disabled={cancel.isPending || !run?.active} onClick={() => cancel.mutate()}>
            {cancel.isPending ? <Loader2 className='animate-spin' /> : <Square />}
            {t('cancel')}
          </Button>
        ) : (
          <Button disabled={start.isPending} onClick={() => start.mutate()}>
            {start.isPending ? <Loader2 className='animate-spin' /> : <Play />}
            {t('start')}
          </Button>
        )}
        <span className='text-xs text-muted-foreground'>{t('duration')}</span>
      </CardFooter>
    </Card>
  )
}

const pad = (n: number) => String(n).padStart(2, '0')

function ScheduleCard({ settings, nextRun }: { settings: RefreshSettings; nextRun: string | null }) {
  const t = useTranslations('admin.refresh.schedule')
  const { dateTimeUtc } = useFormat()
  const queryClient = useQueryClient()
  const [enabled, setEnabled] = useState(settings.enabled)
  const [time, setTime] = useState(`${pad(settings.hourUtc)}:${pad(settings.minuteUtc)}`)
  const [translate, setTranslate] = useState(settings.translate)
  const [token, setToken] = useState('')

  // The same instant in the browser's time zone, so nobody has to convert UTC in their head.
  const [h, m] = time.split(':').map(Number)
  const local = Number.isFinite(h) && Number.isFinite(m)
    ? new Date(Date.UTC(2026, 0, 1, h, m)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '–'

  const done = (message: string) => {
    toast.success(message)
    setToken('')
    queryClient.invalidateQueries({ queryKey: refreshStatusQueryKey })
  }
  const save = useMutation({
    mutationFn: () =>
      saveRefreshSettings({ enabled, hourUtc: h, minuteUtc: m, translate, ...(token.trim() ? { githubToken: token.trim() } : {}) }),
    onSuccess: () => done(t('saved')),
  })
  const removeToken = useMutation({
    mutationFn: () => saveRefreshSettings({ githubToken: null }),
    onSuccess: () => done(t('tokenRemoved')),
  })

  const tokenStatus =
    settings.githubTokenSource === 'settings'
      ? t('tokenSaved', { hint: settings.githubTokenHint ?? '' })
      : settings.githubTokenSource === 'env'
        ? t('tokenEnv', { hint: settings.githubTokenHint ?? '' })
        : t('tokenNone')

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>
          {nextRun ? t('next', { time: dateTimeUtc(nextRun) }) : t('off')}
        </CardDescription>
      </CardHeader>
      <CardContent className='space-y-5'>
        <div className='flex items-center justify-between gap-4'>
          <Label htmlFor='refresh-enabled'>{t('enabled')}</Label>
          <Switch id='refresh-enabled' checked={enabled} onCheckedChange={setEnabled} />
        </div>
        <div className='space-y-2'>
          <Label htmlFor='refresh-time'>{t('time')}</Label>
          <div className='flex items-center gap-3'>
            <Input id='refresh-time' type='time' value={time} onChange={(e) => setTime(e.target.value)} className='w-32' />
            <span className='text-sm text-muted-foreground'>{t('local', { time: local })}</span>
          </div>
        </div>
        <div className='flex items-center justify-between gap-4'>
          <div>
            <Label htmlFor='refresh-translate'>{t('translate')}</Label>
            <p className='text-xs text-muted-foreground'>{t('translateHint')}</p>
          </div>
          <Switch id='refresh-translate' checked={translate} onCheckedChange={setTranslate} />
        </div>
        <div className='space-y-2'>
          <Label htmlFor='refresh-token'>{t('token')}</Label>
          <PasswordInput
            id='refresh-token'
            autoComplete='off'
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={settings.hasGithubToken ? t('tokenReplace') : t('tokenPlaceholder')}
          />
          <div className='flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground'>
            <span>{tokenStatus}</span>
            {settings.githubTokenSource === 'settings' && (
              <Button variant='link' size='sm' className='h-auto p-0 text-xs' disabled={removeToken.isPending} onClick={() => removeToken.mutate()}>
                {t('removeToken')}
              </Button>
            )}
          </div>
          <p className='text-xs text-muted-foreground'>{t('tokenHint')}</p>
        </div>
      </CardContent>
      <CardFooter className='justify-end'>
        <Button disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending && <Loader2 className='animate-spin' />}
          {t('save')}
        </Button>
      </CardFooter>
    </Card>
  )
}

function History({ runs }: { runs: RefreshRun[] }) {
  const t = useTranslations('admin.refresh.history')
  const ts = useTranslations('admin.refresh')
  const { dateTimeUtc, formatNumber } = useFormat()
  if (!runs.length) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className='overflow-x-auto'>
          <table className='w-full text-sm'>
            <thead className='text-left text-xs text-muted-foreground'>
              <tr className='border-b'>
                <th className='py-2 pe-3 font-medium'>{t('started')}</th>
                <th className='py-2 pe-3 font-medium'>{t('trigger')}</th>
                <th className='py-2 pe-3 font-medium'>{t('status')}</th>
                <th className='py-2 pe-3 text-right font-medium'>{t('plugins')}</th>
                <th className='py-2 pe-3 text-right font-medium'>{t('changes')}</th>
                <th className='py-2 pe-3 text-right font-medium'>{t('duration')}</th>
                <th className='py-2 font-medium'>{t('error')}</th>
              </tr>
            </thead>
            <tbody className='divide-y'>
              {runs.map((r) => (
                <tr key={r.id}>
                  <td className='py-2 pe-3 whitespace-nowrap'>{dateTimeUtc(r.startedAt)}</td>
                  <td className='py-2 pe-3'>{ts(`trigger.${r.trigger}`)}</td>
                  <td className='py-2 pe-3'><StatusBadge run={r} /></td>
                  <td className='py-2 pe-3 text-right tabular-nums'>{r.summary?.plugins === undefined ? '–' : formatNumber(r.summary.plugins)}</td>
                  <td className='py-2 pe-3 text-right tabular-nums'>
                    {r.summary?.addedCount === undefined ? '–' : `+${r.summary.addedCount} / −${r.summary.removedCount ?? 0}`}
                  </td>
                  <td className='py-2 pe-3 text-right tabular-nums'>{duration(r.summary?.durationMs)}</td>
                  <td className='max-w-80 truncate py-2 text-destructive' title={r.error ?? undefined}>{r.error ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  )
}
