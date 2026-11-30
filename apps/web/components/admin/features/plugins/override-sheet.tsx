import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslations } from 'next-intl'
import {
  type AdminPlugin,
  categoriesQueryOptions,
  deleteOverride,
  jevStatusQueryKey,
  pluginsQueryKey,
  publicPluginUrl,
  reviewQueryKey,
  saveOverride,
} from '@/lib/admin/admin-api'
import { categoryName } from '@/lib/admin/category'
import { useFormat } from '@/lib/admin/format'
import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import { Label } from '@/components/admin/ui/label'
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
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/admin/ui/sheet'
import { Textarea } from '@/components/admin/ui/textarea'

const USE_DATA = '__data__'

type Tri = 'data' | 'on' | 'off'

const toTri = (v: boolean | null | undefined): Tri =>
  v === true ? 'on' : v === false ? 'off' : 'data'
const fromTri = (v: Tri): boolean | null =>
  v === 'on' ? true : v === 'off' ? false : null

function TriSelect({
  id,
  label,
  value,
  onChange,
  dataLabel,
  onLabel,
  offLabel,
}: {
  id: string
  label: string
  value: Tri
  onChange: (v: Tri) => void
  dataLabel?: string
  onLabel?: string
  offLabel?: string
}) {
  const t = useTranslations('admin.override')
  return (
    <div className='space-y-2'>
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={(v) => onChange(v as Tri)}>
        <SelectTrigger id={id} className='w-full'>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value='data'>{dataLabel ?? t('useData')}</SelectItem>
          <SelectItem value='on'>{onLabel ?? t('forceOn')}</SelectItem>
          <SelectItem value='off'>{offLabel ?? t('forceOff')}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  )
}

type Props = {
  plugin: AdminPlugin | null
  onOpenChange: (open: boolean) => void
}

export function OverrideSheet({ plugin, onOpenChange }: Props) {
  const queryClient = useQueryClient()
  const t = useTranslations('admin.override')
  const compatT = useTranslations('admin.compat')
  const sourceT = useTranslations('admin.review.source')
  const { locale, dateTime, formatCompact } = useFormat()
  const { data: categories } = useQuery(categoriesQueryOptions)

  const [category, setCategory] = useState(USE_DATA)
  const [featured, setFeatured] = useState<Tri>('data')
  const [blocked, setBlocked] = useState<Tri>('data')
  const [isPlugin, setIsPlugin] = useState<Tri>('data')
  const [title, setTitle] = useState('')
  const [descriptionZh, setDescriptionZh] = useState('')
  const [note, setNote] = useState('')

  // Reset the form whenever a different plugin is opened.
  useEffect(() => {
    if (!plugin) return
    setCategory(plugin.override?.category ?? USE_DATA)
    setFeatured(toTri(plugin.override?.featured))
    setBlocked(toTri(plugin.override?.blocked))
    setIsPlugin(toTri(plugin.override?.isPlugin))
    setTitle(plugin.override?.title ?? '')
    setDescriptionZh(plugin.override?.descriptionZh ?? '')
    setNote(plugin.override?.note ?? '')
  }, [plugin])

  const done = (message: string) => {
    toast.success(message)
    queryClient.invalidateQueries({ queryKey: pluginsQueryKey })
    queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] })
    queryClient.invalidateQueries({ queryKey: jevStatusQueryKey })
    queryClient.invalidateQueries({ queryKey: reviewQueryKey })
    onOpenChange(false)
  }

  const save = useMutation({
    mutationFn: () =>
      saveOverride({
        name: plugin!.name,
        category: category === USE_DATA ? null : category,
        featured: fromTri(featured),
        blocked: fromTri(blocked),
        isPlugin: fromTri(isPlugin),
        title: title.trim() || null,
        descriptionZh: descriptionZh.trim() || null,
        note,
      }),
    onSuccess: () => done(t('saved')),
  })

  const remove = useMutation({
    mutationFn: () => deleteOverride(plugin!.name),
    onSuccess: () => done(t('removed')),
  })

  const busy = save.isPending || remove.isPending
  const jevCat = plugin?.jevCategory ? categories?.find((c) => c.id === plugin.jevCategory) : undefined

  return (
    <Sheet open={!!plugin} onOpenChange={onOpenChange}>
      <SheetContent className='flex flex-col gap-0 sm:max-w-lg'>
        <SheetHeader className='text-start'>
          <SheetTitle>{plugin?.title}</SheetTitle>
          <SheetDescription className='font-mono text-xs'>
            {plugin?.name}
          </SheetDescription>
        </SheetHeader>

        <div className='flex-1 space-y-5 overflow-y-auto px-4 pb-6'>
          {plugin && (
            <div className='space-y-3 rounded-lg border bg-muted/30 p-3 text-xs'>
              <div className='grid grid-cols-3 gap-2 tabular-nums'>
                <div>
                  <span className='block text-muted-foreground'>{t('snapshot.downloads')}</span>
                  <span className='font-medium'>{formatCompact(plugin.downloadsMonth)}</span>
                </div>
                <div>
                  <span className='block text-muted-foreground'>{t('snapshot.stars')}</span>
                  <span className='font-medium'>{formatCompact(plugin.stars)}</span>
                </div>
                <div>
                  <span className='block text-muted-foreground'>{t('snapshot.compat')}</span>
                  <span className='font-medium'>{compatT(plugin.opencode ?? 'unknown')}</span>
                </div>
              </div>
              <div className='flex flex-wrap items-center gap-1.5'>
                <Badge variant='outline'>
                  {t('snapshot.source', { source: sourceT(plugin.categorySource ?? 'rules') })}
                </Badge>
                {plugin.pluginP != null && (
                  <Badge variant='secondary' className='tabular-nums'>
                    {t('snapshot.pluginP', { pct: Math.round(plugin.pluginP * 100) })}
                  </Badge>
                )}
                {plugin.jevCategory && (
                  <Badge variant='secondary'>
                    {t('snapshot.jevCategory', {
                      category: jevCat ? categoryName(jevCat, locale) : plugin.jevCategory,
                      pct: Math.round((plugin.jevCategoryP ?? 0) * 100),
                    })}
                  </Badge>
                )}
              </div>
              <div className='flex flex-wrap gap-3 pt-0.5 text-xs'>
                <a href={publicPluginUrl(plugin.slug)} target='_blank' rel='noreferrer' className='inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline'>
                  {t('snapshot.publicPage')} <ExternalLink className='size-3' />
                </a>
                <a href={plugin.npmUrl} target='_blank' rel='noreferrer' className='inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline'>
                  npm <ExternalLink className='size-3' />
                </a>
                {plugin.repoUrl && (
                  <a href={plugin.repoUrl} target='_blank' rel='noreferrer' className='inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline'>
                    GitHub <ExternalLink className='size-3' />
                  </a>
                )}
              </div>
            </div>
          )}

          <div className='space-y-2'>
            <Label htmlFor='override-category'>{t('category')}</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger id='override-category' className='w-full'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={USE_DATA}>{t('useData')}</SelectItem>
                {categories?.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {categoryName(c, locale)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className='grid gap-4 sm:grid-cols-2'>
            <TriSelect
              id='override-featured'
              label={t('featured')}
              value={featured}
              onChange={setFeatured}
            />
            <TriSelect
              id='override-blocked'
              label={t('blocked')}
              value={blocked}
              onChange={setBlocked}
            />
          </div>

          <TriSelect
            id='override-is-plugin'
            label={t('isPlugin')}
            value={isPlugin}
            onChange={setIsPlugin}
            dataLabel={t('isPluginData')}
            onLabel={t('isPluginYes')}
            offLabel={t('isPluginNo')}
          />

          <div className='space-y-2'>
            <Label htmlFor='override-title'>{t('titleOverride')}</Label>
            <Input
              id='override-title'
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={plugin?.baseTitle ?? ''}
            />
          </div>

          <div className='space-y-2'>
            <Label htmlFor='override-desc-zh'>{t('descriptionZh')}</Label>
            <Textarea
              id='override-desc-zh'
              value={descriptionZh}
              onChange={(e) => setDescriptionZh(e.target.value)}
              placeholder={plugin?.baseDescriptionZh ?? plugin?.description ?? ''}
              rows={3}
            />
            {plugin?.description && (
              <p className='text-xs text-muted-foreground'>
                {t('originalEn', { text: plugin.description })}
              </p>
            )}
          </div>

          <div className='space-y-2'>
            <Label htmlFor='override-note'>{t('note')}</Label>
            <Textarea
              id='override-note'
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('notePlaceholder')}
              rows={2}
            />
          </div>

          {plugin?.override && (
            <p className='text-xs text-muted-foreground'>
              {t('lastUpdated', {
                when: dateTime(plugin.override.updatedAt),
                by: plugin.override.updatedBy,
              })}
            </p>
          )}
        </div>

        <SheetFooter className='flex-row justify-between gap-2 border-t'>
          {plugin?.override ? (
            <Button
              variant='outline'
              disabled={busy}
              onClick={() => remove.mutate()}
            >
              {remove.isPending && <Loader2 className='animate-spin' />}
              {t('remove')}
            </Button>
          ) : (
            <span />
          )}
          <Button disabled={busy} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className='animate-spin' />}
            {t('save')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
