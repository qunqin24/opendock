'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Languages, Loader2, Play, Square } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { LOCALE_LABEL, type Locale } from '@/i18n/routing'
import { cancelTranslations, startTranslations, translationsQueryKey, translationsQueryOptions } from '@/lib/admin/admin-api'
import { useDescribeError } from '@/lib/admin/api-errors'
import { useFormat } from '@/lib/admin/format'
import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/admin/ui/card'
import { Skeleton } from '@/components/admin/ui/skeleton'

/** Plugin descriptions per language, and a button to translate what is missing now. */
export function TranslationsCard() {
  const t = useTranslations('admin.refresh.translations')
  const { formatNumber, timeAgo } = useFormat()
  const describeError = useDescribeError()
  const queryClient = useQueryClient()
  const { data } = useQuery(translationsQueryOptions)
  const refresh = () => queryClient.invalidateQueries({ queryKey: translationsQueryKey })
  const start = useMutation({ mutationFn: () => startTranslations(), onSuccess: () => (toast.success(t('started')), refresh()), onError: (e) => toast.error(describeError(e)) })
  const cancel = useMutation({ mutationFn: cancelTranslations, onSuccess: () => (toast.success(t('cancelled')), refresh()), onError: (e) => toast.error(describeError(e)) })

  const run = data?.run
  const running = run?.status === 'running'
  const missing = data ? data.coverage.reduce((n, c) => n + Math.max(0, c.total - c.translated), 0) : 0

  return (
    <Card>
      <CardHeader>
        <CardTitle className='flex items-center gap-2'>
          <Languages className='size-4' /> {t('title')}
        </CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className='space-y-4'>
        {!data ? (
          <Skeleton className='h-28 w-full' />
        ) : (
          <>
            <ul className='grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3'>
              {data.coverage.map((c) => {
                const pct = c.total ? Math.round((c.translated / c.total) * 100) : 0
                const active = running && run?.progress?.locale === c.locale
                return (
                  <li key={c.locale} className='space-y-1'>
                    <div className='flex items-baseline justify-between gap-2'>
                      <span className={active ? 'font-medium' : ''}>{LOCALE_LABEL[c.locale as Locale] ?? c.locale}</span>
                      <span className='font-mono text-xs text-muted-foreground tabular-nums'>
                        {formatNumber(c.translated)} / {formatNumber(c.total)}
                      </span>
                    </div>
                    <div className='h-1.5 overflow-hidden rounded-full bg-muted'>
                      <div className={`h-full rounded-full ${pct >= 99 ? 'bg-emerald-500' : 'bg-foreground/70'}`} style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                )
              })}
            </ul>
            {run && (
              <div className='space-y-2'>
                <p className='flex flex-wrap items-center gap-2 text-sm'>
                  <Badge variant={run.status === 'failed' ? 'destructive' : run.status === 'running' ? 'default' : 'secondary'}>{t(`status.${run.status}`)}</Badge>
                  <span className='text-muted-foreground'>
                    {running
                      ? run.progress
                        ? t('progress', { language: LOCALE_LABEL[run.progress.locale as Locale] ?? run.progress.locale, done: formatNumber(run.progress.done), total: formatNumber(run.progress.total) })
                        : t('startedAt', { when: timeAgo(run.startedAt) })
                      : t('finishedAt', { when: timeAgo(run.finishedAt ?? run.startedAt) })}
                  </span>
                </p>
                {run.error && <p className='text-sm text-destructive'>{run.error}</p>}
                {run.log && (
                  <pre className='max-h-48 overflow-auto rounded-md bg-muted px-3 py-2 font-mono text-xs whitespace-pre-wrap'>{run.log.split('\n').slice(-12).join('\n')}</pre>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
      <CardFooter className='flex-wrap gap-2'>
        {running ? (
          <Button variant='outline' disabled={cancel.isPending} onClick={() => cancel.mutate()}>
            {cancel.isPending ? <Loader2 className='animate-spin' /> : <Square />}
            {t('cancel')}
          </Button>
        ) : (
          <Button disabled={start.isPending || !data || data.refreshRunning} onClick={() => start.mutate()}>
            {start.isPending ? <Loader2 className='animate-spin' /> : <Play />}
            {t('start')}
          </Button>
        )}
        <span className='text-xs text-muted-foreground'>
          {data?.refreshRunning && !running ? t('waitRefresh') : t('missing', { count: formatNumber(missing) })}
        </span>
      </CardFooter>
    </Card>
  )
}
