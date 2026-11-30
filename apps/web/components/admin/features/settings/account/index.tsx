'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, LogOut, TriangleAlert } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { revokeOtherSessions, sessionsQueryKey, sessionsQueryOptions } from '@/lib/admin/admin-api'
import { useDescribeError } from '@/lib/admin/api-errors'
import { meQueryOptions } from '@/lib/admin/auth'
import { useFormat } from '@/lib/admin/format'
import { Alert, AlertDescription, AlertTitle } from '@/components/admin/ui/alert'
import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import { Separator } from '@/components/admin/ui/separator'
import { ContentSection } from '../components/content-section'
import { AccountForm } from './account-form'

export function SettingsAccount() {
  const t = useTranslations('admin.settings.account')
  const role = useTranslations('admin.common.role')
  const common = useTranslations('admin.common')
  // Fixed zone (UTC) so server and client render the same text.
  const { dateTimeUtc, timeAgo, formatNumber } = useFormat()
  const describeError = useDescribeError()
  const queryClient = useQueryClient()
  const { data: user } = useQuery(meQueryOptions)
  const { data: sessions } = useQuery({
    ...sessionsQueryOptions,
    enabled: !!user && !user.mustChangePassword,
  })

  const revokeOthers = useMutation({
    mutationFn: revokeOtherSessions,
    onSuccess: ({ revoked }) => {
      toast.success(t('sessions.revoked', { count: formatNumber(revoked) }))
      queryClient.invalidateQueries({ queryKey: sessionsQueryKey })
    },
    onError: (err) => toast.error(describeError(err)),
  })

  const otherCount = sessions?.items.filter((s) => !s.current).length ?? 0

  return (
    <ContentSection
      title={t('title')}
      desc={t('description')}
    >
      <div className='space-y-6'>
        {user?.mustChangePassword && (
          <Alert variant='destructive'>
            <TriangleAlert />
            <AlertTitle>{t('mustChangeTitle')}</AlertTitle>
            <AlertDescription>
              {t('mustChangeDescription')}
            </AlertDescription>
          </Alert>
        )}
        {user && (
          <dl className='grid grid-cols-[8rem_1fr] gap-y-1 text-sm'>
            <dt className='text-muted-foreground'>{t('username')}</dt>
            <dd className='font-medium'>{user.username}</dd>
            <dt className='text-muted-foreground'>{t('role')}</dt>
            <dd>{role(user.role)}</dd>
            <dt className='text-muted-foreground'>{t('lastSignIn')}</dt>
            <dd>
              {user.lastLoginAt
                ? dateTimeUtc(user.lastLoginAt)
                : common('never')}
            </dd>
          </dl>
        )}
        <AccountForm />

        {sessions && (
          <>
            <Separator />
            <div className='space-y-3'>
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <div>
                  <h4 className='text-sm font-medium'>{t('sessions.title')}</h4>
                  <p className='text-xs text-muted-foreground'>{t('sessions.description')}</p>
                </div>
                {otherCount > 0 && (
                  <Button
                    variant='outline'
                    size='sm'
                    disabled={revokeOthers.isPending}
                    onClick={() => revokeOthers.mutate()}
                  >
                    {revokeOthers.isPending ? <Loader2 className='animate-spin' /> : <LogOut />}
                    {t('sessions.revokeOthers')}
                  </Button>
                )}
              </div>
              <ul className='divide-y rounded-lg border text-sm'>
                {sessions.items.map((s) => (
                  <li key={s.idPrefix} className='flex flex-wrap items-center justify-between gap-2 px-3 py-2.5'>
                    <div className='flex items-center gap-2'>
                      <span className='font-mono text-xs'>{s.idPrefix}</span>
                      {s.current && <Badge variant='secondary'>{t('sessions.current')}</Badge>}
                    </div>
                    <span className='text-xs text-muted-foreground'>
                      {t('sessions.meta', {
                        created: timeAgo(s.createdAt),
                        expires: dateTimeUtc(s.expiresAt),
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </div>
    </ContentSection>
  )
}
