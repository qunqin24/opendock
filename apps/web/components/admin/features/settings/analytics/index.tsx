'use client'

import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { analyticsQueryKey, analyticsQueryOptions, saveAnalytics, type AnalyticsSettings } from '@/lib/admin/admin-api'
import { useDescribeError } from '@/lib/admin/api-errors'
import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import { Label } from '@/components/admin/ui/label'
import { Skeleton } from '@/components/admin/ui/skeleton'
import { Textarea } from '@/components/admin/ui/textarea'
import { ContentSection } from '../components/content-section'

export function SettingsAnalytics() {
  const t = useTranslations('admin.settings.analytics')
  const describeError = useDescribeError()
  const queryClient = useQueryClient()
  const { data, isPending } = useQuery(analyticsQueryOptions)
  const [snippet, setSnippet] = useState('')
  const [src, setSrc] = useState('')
  const [id, setId] = useState('')
  const [domains, setDomains] = useState('')

  useEffect(() => {
    if (!data) return
    setSrc(data.umamiScriptUrl ?? '')
    setId(data.umamiWebsiteId ?? '')
    setDomains(data.umamiDomains ?? '')
  }, [data])

  const save = useMutation({
    mutationFn: (input: Parameters<typeof saveAnalytics>[0]) => saveAnalytics(input),
    onSuccess: (saved: AnalyticsSettings) => {
      queryClient.setQueryData(analyticsQueryKey, saved)
      setSnippet('')
      toast.success(saved.umamiWebsiteId ? t('saved') : t('turnedOff'))
    },
    onError: (err) => toast.error(describeError(err)),
  })

  const on = Boolean(data?.umamiScriptUrl && data?.umamiWebsiteId)

  return (
    <ContentSection title={t('title')} desc={t('description')}>
      {isPending ? (
        <Skeleton className='h-40 w-full' />
      ) : (
        <form
          className='space-y-5'
          onSubmit={(e) => {
            e.preventDefault()
            save.mutate(snippet.trim() ? { snippet, umamiDomains: domains } : { umamiScriptUrl: src, umamiWebsiteId: id, umamiDomains: domains })
          }}
        >
          <p className='flex items-center gap-2 text-sm'>
            {t('status')} <Badge variant={on ? 'default' : 'secondary'}>{on ? t('on') : t('off')}</Badge>
          </p>

          <div className='space-y-2'>
            <Label htmlFor='umami-snippet'>{t('snippet')}</Label>
            <Textarea
              id='umami-snippet'
              value={snippet}
              onChange={(e) => setSnippet(e.target.value)}
              placeholder='<script defer src="https://umami.example.com/script.js" data-website-id="…"></script>'
              className='font-mono text-xs'
              rows={3}
            />
            <p className='text-xs text-muted-foreground'>{t('snippetHint')}</p>
          </div>

          <div className='space-y-2'>
            <Label htmlFor='umami-src'>{t('scriptUrl')}</Label>
            <Input id='umami-src' value={src} onChange={(e) => setSrc(e.target.value)} placeholder='https://umami.example.com/script.js' disabled={!!snippet.trim()} />
          </div>
          <div className='space-y-2'>
            <Label htmlFor='umami-id'>{t('websiteId')}</Label>
            <Input id='umami-id' value={id} onChange={(e) => setId(e.target.value)} placeholder='a6924da9-…' className='font-mono' disabled={!!snippet.trim()} />
          </div>
          <div className='space-y-2'>
            <Label htmlFor='umami-domains'>{t('domains')}</Label>
            <Input id='umami-domains' value={domains} onChange={(e) => setDomains(e.target.value)} placeholder='www.opendock.net' />
            <p className='text-xs text-muted-foreground'>{t('domainsHint')}</p>
          </div>

          <p className='text-xs text-muted-foreground'>{t('events')}</p>

          <div className='flex flex-wrap gap-2'>
            <Button type='submit' disabled={save.isPending}>
              {save.isPending && <Loader2 className='animate-spin' />}
              {t('save')}
            </Button>
            {on && (
              <Button type='button' variant='outline' disabled={save.isPending} onClick={() => save.mutate({ umamiScriptUrl: '', umamiWebsiteId: '', umamiDomains: '' })}>
                {t('turnOff')}
              </Button>
            )}
          </div>
        </form>
      )}
    </ContentSection>
  )
}
