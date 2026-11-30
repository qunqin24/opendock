'use client'

import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { auditLogQueryOptions, type AuditLogItem } from '@/lib/admin/admin-api'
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

const PAGE_SIZE = 30
const ALL = 'all'

export function AuditLog() {
  const t = useTranslations('admin.audit')
  const { formatNumber, timeAgo, dateTimeUtc } = useFormat()
  const sp = useSearchParams()
  const action = sp.get('action') || undefined
  const q = sp.get('q') ?? ''
  const page = Math.max(1, Number(sp.get('page')) || 1)
  const current = useMemo(
    () => ({ action, q: q || undefined, page: page === 1 ? undefined : page }),
    [action, q, page]
  )
  const navigate = useSearchNavigate(current)
  const [search, setSearch] = useState(q)
  const [selected, setSelected] = useState<AuditLogItem | null>(null)

  useEffect(() => {
    setSearch(q)
  }, [q])

  const { data, error, isError, isPending, refetch } = useQuery(
    auditLogQueryOptions({ action, q: q || undefined, page, pageSize: PAGE_SIZE })
  )
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1

  return (
    <>
      <PageHeader />
      <Main className='space-y-4'>
        <div>
          <h1 className='text-2xl font-bold tracking-tight'>{t('title')}</h1>
          <p className='text-sm text-muted-foreground'>{t('description')}</p>
        </div>

        <div className='flex flex-wrap items-center gap-2'>
          <Select
            value={action ?? ALL}
            onValueChange={(v) => navigate({ search: (prev) => ({ ...prev, action: v === ALL ? undefined : v, page: undefined }) })}
          >
            <SelectTrigger className='w-52' aria-label={t('filters.action')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t('filters.allActions')}</SelectItem>
              {data?.actions.map((a) => (
                <SelectItem key={a} value={a}>
                  {a}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
              placeholder={t('filters.search')}
              aria-label={t('filters.search')}
            />
          </form>
          {data && (
            <span className='ms-auto text-sm text-muted-foreground tabular-nums'>
              {t('total', { count: formatNumber(data.total) })}
            </span>
          )}
        </div>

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
                  <th className='px-3 py-2 font-medium'>{t('columns.actor')}</th>
                  <th className='px-3 py-2 font-medium'>{t('columns.action')}</th>
                  <th className='px-3 py-2 font-medium'>{t('columns.target')}</th>
                  <th className='px-3 py-2 font-medium'>{t('columns.detail')}</th>
                </tr>
              </thead>
              <tbody className='divide-y'>
                {data.items.map((item) => (
                  <tr
                    key={item.id}
                    className='cursor-pointer hover:bg-muted/40'
                    onClick={() => setSelected(item)}
                  >
                    <td className='px-3 py-2 whitespace-nowrap text-muted-foreground' title={dateTimeUtc(item.createdAt)}>
                      {timeAgo(item.createdAt)}
                    </td>
                    <td className='px-3 py-2 whitespace-nowrap'>
                      {item.username ?? <span className='text-muted-foreground'>{t('system')}</span>}
                    </td>
                    <td className='px-3 py-2'>
                      <Badge variant='outline' className='font-mono text-xs'>{item.action}</Badge>
                    </td>
                    <td className='max-w-60 truncate px-3 py-2 font-mono text-xs'>
                      {item.target ?? '–'}
                    </td>
                    <td className='max-w-80 truncate px-3 py-2 font-mono text-xs text-muted-foreground'>
                      {item.detail ? JSON.stringify(item.detail) : '–'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && pages > 1 && (
          <div className='flex items-center justify-end gap-3 text-sm'>
            <span className='whitespace-nowrap text-muted-foreground'>{t('page', { page, total: pages })}</span>
            <Button
              variant='outline'
              size='sm'
              disabled={page <= 1}
              onClick={() => navigate({ search: (prev) => ({ ...prev, page: page - 1 === 1 ? undefined : page - 1 }) })}
            >
              {t('prev')}
            </Button>
            <Button
              variant='outline'
              size='sm'
              disabled={page >= pages}
              onClick={() => navigate({ search: (prev) => ({ ...prev, page: page + 1 }) })}
            >
              {t('next')}
            </Button>
          </div>
        )}
      </Main>

      <Sheet open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className='flex flex-col gap-0 sm:max-w-lg'>
          <SheetHeader className='text-start'>
            <SheetTitle className='font-mono text-base'>{selected?.action}</SheetTitle>
            <SheetDescription>
              {selected ? `${dateTimeUtc(selected.createdAt)} · ${selected.username ?? t('system')}` : ''}
            </SheetDescription>
          </SheetHeader>
          {selected && (
            <div className='flex-1 space-y-4 overflow-y-auto px-4 pb-6 text-sm'>
              <div>
                <p className='text-xs text-muted-foreground'>{t('columns.target')}</p>
                <p className='mt-1 font-mono text-xs break-all'>{selected.target ?? '–'}</p>
              </div>
              <div>
                <p className='text-xs text-muted-foreground'>{t('columns.detail')}</p>
                <pre className='mt-1 overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap'>
                  {selected.detail ? JSON.stringify(selected.detail, null, 2) : '–'}
                </pre>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  )
}
