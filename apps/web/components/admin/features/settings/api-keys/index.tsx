'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, KeyRound, Loader2, Plus } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { apiKeysQueryKey, apiKeysQueryOptions, createApiKey, revokeApiKey, type ApiKeyItem } from '@/lib/admin/admin-api'
import { useDescribeError } from '@/lib/admin/api-errors'
import { useFormat } from '@/lib/admin/format'
import { Alert, AlertDescription, AlertTitle } from '@/components/admin/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/admin/ui/alert-dialog'
import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import { Separator } from '@/components/admin/ui/separator'
import { Skeleton } from '@/components/admin/ui/skeleton'
import { ContentSection } from '../components/content-section'

export function SettingsApiKeys() {
  const t = useTranslations('admin.settings.apiKeys')
  const describeError = useDescribeError()
  const queryClient = useQueryClient()
  const { data, isPending } = useQuery(apiKeysQueryOptions)
  const [name, setName] = useState('')
  const [created, setCreated] = useState<{ key: string; name: string } | null>(null)

  const create = useMutation({
    mutationFn: () => createApiKey(name.trim()),
    onSuccess: ({ key, item }) => {
      setCreated({ key, name: item.name })
      setName('')
      queryClient.invalidateQueries({ queryKey: apiKeysQueryKey })
    },
    onError: (err) => toast.error(describeError(err)),
  })

  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const active = data?.items.filter((k) => !k.revokedAt) ?? []
  const revoked = data?.items.filter((k) => k.revokedAt) ?? []

  return (
    <ContentSection title={t('title')} desc={t('description')}>
      <div className='space-y-6'>
        <p className='text-sm text-muted-foreground'>
          {t.rich('docs', {
            link: (chunks) => (
              <a
                href='https://github.com/qunqin24/opendock/blob/main/packages/cli/docs/cli.md'
                target='_blank'
                rel='noreferrer'
                className='font-medium text-foreground underline underline-offset-4'
              >
                {chunks}
              </a>
            ),
          })}
        </p>

        <form
          className='flex gap-2'
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) create.mutate()
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('namePlaceholder')} maxLength={80} aria-label={t('name')} />
          <Button type='submit' disabled={!name.trim() || create.isPending}>
            {create.isPending ? <Loader2 className='animate-spin' /> : <Plus />}
            {t('create')}
          </Button>
        </form>

        {created && <NewKey created={created} origin={origin} onDone={() => setCreated(null)} />}

        <Separator />

        {isPending ? (
          <Skeleton className='h-16 w-full' />
        ) : active.length === 0 ? (
          <p className='text-sm text-muted-foreground'>{t('empty')}</p>
        ) : (
          <ul className='divide-y rounded-lg border'>
            {active.map((k) => (
              <KeyRow key={k.id} item={k} />
            ))}
          </ul>
        )}

        {revoked.length > 0 && (
          <details className='text-sm'>
            <summary className='cursor-pointer text-muted-foreground'>{t('revokedCount', { count: revoked.length })}</summary>
            <ul className='mt-2 divide-y rounded-lg border'>
              {revoked.map((k) => (
                <KeyRow key={k.id} item={k} />
              ))}
            </ul>
          </details>
        )}
      </div>
    </ContentSection>
  )
}

function NewKey({ created, origin, onDone }: { created: { key: string; name: string }; origin: string; onDone: () => void }) {
  const t = useTranslations('admin.settings.apiKeys')
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(created.key)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <Alert>
      <KeyRound />
      <AlertTitle>{t('createdTitle', { name: created.name })}</AlertTitle>
      {/* min-w-0 / w-full: the grid would otherwise size these to the long key and curl line and overflow the card. */}
      <AlertDescription className='min-w-0 space-y-3'>
        <p>{t('createdHint')}</p>
        <div className='flex w-full items-center gap-2'>
          <code className='min-w-0 flex-1 truncate rounded-md bg-muted px-2 py-1.5 font-mono text-xs text-foreground'>{created.key}</code>
          <Button type='button' variant='outline' size='sm' onClick={copy}>
            {copied ? <Check /> : <Copy />}
            {copied ? t('copied') : t('copy')}
          </Button>
        </div>
        <p>{t('example')}</p>
        <pre className='w-full rounded-md bg-muted px-3 py-2 font-mono text-xs whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]'>
          {`npx opendock-cli login --url ${origin} --key ${created.key}\nnpx opendock-cli overview`}
        </pre>
        <Button type='button' variant='secondary' size='sm' onClick={onDone}>
          {t('done')}
        </Button>
      </AlertDescription>
    </Alert>
  )
}

function KeyRow({ item }: { item: ApiKeyItem }) {
  const t = useTranslations('admin.settings.apiKeys')
  const { timeAgo } = useFormat()
  const describeError = useDescribeError()
  const queryClient = useQueryClient()
  const revoke = useMutation({
    mutationFn: () => revokeApiKey(item.id),
    onSuccess: () => {
      toast.success(t('revoked', { name: item.name }))
      queryClient.invalidateQueries({ queryKey: apiKeysQueryKey })
    },
    onError: (err) => toast.error(describeError(err)),
  })
  return (
    <li className='flex flex-wrap items-center gap-3 p-3'>
      <div className='min-w-0 flex-1'>
        <p className='flex items-center gap-2 font-medium'>
          <span className='truncate'>{item.name}</span>
          {item.revokedAt && <Badge variant='secondary'>{t('revokedBadge')}</Badge>}
        </p>
        <p className='text-xs text-muted-foreground'>
          <span className='font-mono'>{item.prefix}…</span> · {t('createdAt', { when: timeAgo(item.createdAt) })} ·{' '}
          {item.lastUsedAt ? t('lastUsed', { when: timeAgo(item.lastUsedAt) }) : t('neverUsed')}
        </p>
      </div>
      {!item.revokedAt && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant='outline' size='sm' disabled={revoke.isPending}>
              {revoke.isPending && <Loader2 className='animate-spin' />}
              {t('revoke')}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('revokeTitle', { name: item.name })}</AlertDialogTitle>
              <AlertDialogDescription>{t('revokeBody')}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('cancel')}</AlertDialogCancel>
              <AlertDialogAction onClick={() => revoke.mutate()}>{t('revoke')}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </li>
  )
}
