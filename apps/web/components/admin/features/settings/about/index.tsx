'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, CircleCheck, CircleArrowUp, Loader2, RefreshCw, TriangleAlert } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { checkForUpdates, updateStatusQueryKey, updateStatusQueryOptions, type UpdateStatus } from '@/lib/admin/admin-api'
import { useDescribeError } from '@/lib/admin/api-errors'
import { useFormat } from '@/lib/admin/format'
import { Alert, AlertDescription, AlertTitle } from '@/components/admin/ui/alert'
import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import { Separator } from '@/components/admin/ui/separator'
import { Skeleton } from '@/components/admin/ui/skeleton'
import { ContentSection } from '../components/content-section'

const UPGRADE_DOCKER = 'docker compose pull web && docker compose up -d'
const UPGRADE_SOURCE = 'git pull && pnpm install && pnpm build && pnpm start'

export function SettingsAbout() {
  const t = useTranslations('admin.settings.about')
  const { dateTimeUtc, timeAgo } = useFormat()
  const describeError = useDescribeError()
  const queryClient = useQueryClient()
  const { data, isPending } = useQuery(updateStatusQueryOptions)

  const check = useMutation({
    mutationFn: checkForUpdates,
    onSuccess: (status) => {
      queryClient.setQueryData<UpdateStatus>(updateStatusQueryKey, status)
      if (status.error) toast.error(t('checkFailed', { error: status.error }))
      else if (status.updateAvailable && status.latest) toast.info(t('available', { version: status.latest.version }))
      else toast.success(t('upToDate'))
    },
    onError: (err) => toast.error(describeError(err)),
  })

  const commit = data?.current.commit
  return (
    <ContentSection title={t('title')} desc={t('description')}>
      <div className='space-y-6'>
        {isPending || !data ? (
          <Skeleton className='h-24 w-full' />
        ) : (
          <>
            <dl className='grid grid-cols-[8rem_1fr] gap-y-1.5 text-sm'>
              <dt className='text-muted-foreground'>{t('version')}</dt>
              <dd className='font-medium tabular-nums'>v{data.current.version}</dd>
              <dt className='text-muted-foreground'>{t('commit')}</dt>
              <dd className='font-mono text-xs leading-5'>
                {commit ? (
                  <a
                    href={`https://github.com/${data.repo}/commit/${commit}`}
                    target='_blank'
                    rel='noreferrer'
                    className='underline-offset-4 hover:underline'
                  >
                    {commit.slice(0, 7)}
                  </a>
                ) : (
                  '—'
                )}
              </dd>
              <dt className='text-muted-foreground'>{t('builtAt')}</dt>
              <dd>{data.current.builtAt ? dateTimeUtc(data.current.builtAt) : '—'}</dd>
            </dl>

            <Separator />

            {!data.enabled ? (
              <Alert>
                <TriangleAlert />
                <AlertTitle>{t('disabledTitle')}</AlertTitle>
                <AlertDescription>{t('disabledDescription')}</AlertDescription>
              </Alert>
            ) : (
              <div className='space-y-4'>
                <div className='flex flex-wrap items-center justify-between gap-3'>
                  <UpdateBadge status={data} />
                  <Button variant='outline' size='sm' onClick={() => check.mutate()} disabled={check.isPending}>
                    {check.isPending ? <Loader2 className='animate-spin' /> : <RefreshCw />}
                    {t('checkNow')}
                  </Button>
                </div>
                <p className='text-xs text-muted-foreground'>
                  {t('checkedAt', { when: timeAgo(data.checkedAt) })}
                  {data.error && <> · {t('checkFailed', { error: data.error })}</>}
                </p>

                {data.latest && (
                  <div className='rounded-lg border p-4'>
                    <div className='mb-3 flex flex-wrap items-baseline justify-between gap-2'>
                      <h4 className='font-medium'>
                        {t('latestTitle', { version: data.latest.version })}
                        {data.latest.publishedAt && (
                          <span className='ms-2 text-xs font-normal text-muted-foreground'>
                            {timeAgo(data.latest.publishedAt)}
                          </span>
                        )}
                      </h4>
                      <a
                        href={data.latest.url}
                        target='_blank'
                        rel='noreferrer'
                        className='inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline'
                      >
                        {t('viewOnGithub')}
                        <ArrowUpRight className='size-3.5' />
                      </a>
                    </div>
                    {data.latest.notesHtml ? (
                      <div className='release-notes' dangerouslySetInnerHTML={{ __html: data.latest.notesHtml }} />
                    ) : (
                      <p className='text-sm text-muted-foreground'>{t('noNotes')}</p>
                    )}
                  </div>
                )}

                {data.updateAvailable && (
                  <div className='space-y-2 text-sm'>
                    <h4 className='font-medium'>{t('howTitle')}</h4>
                    <p className='text-muted-foreground'>{t('howDocker')}</p>
                    <pre className='overflow-x-auto rounded-md bg-muted px-3 py-2 font-mono text-xs'>{UPGRADE_DOCKER}</pre>
                    <p className='text-muted-foreground'>{t('howSource')}</p>
                    <pre className='overflow-x-auto rounded-md bg-muted px-3 py-2 font-mono text-xs'>{UPGRADE_SOURCE}</pre>
                    <p className='text-xs text-muted-foreground'>{t('howNote')}</p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </ContentSection>
  )
}

function UpdateBadge({ status }: { status: UpdateStatus }) {
  const t = useTranslations('admin.settings.about')
  if (status.updateAvailable && status.latest)
    return (
      <Badge className='gap-1'>
        <CircleArrowUp className='size-3.5' />
        {t('available', { version: status.latest.version })}
      </Badge>
    )
  if (status.latest)
    return (
      <Badge variant='secondary' className='gap-1'>
        <CircleCheck className='size-3.5' />
        {t('upToDate')}
      </Badge>
    )
  if (status.error)
    return (
      <Badge variant='destructive' className='gap-1'>
        <TriangleAlert className='size-3.5' />
        {t('unknown')}
      </Badge>
    )
  return <Badge variant='secondary'>{t('noReleases')}</Badge>
}
