import { useQuery } from '@tanstack/react-query'
import { CircleArrowUp } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { updateStatusQueryOptions } from '@/lib/admin/admin-api'
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from '@/components/admin/ui/sidebar'

/** Sidebar entry shown only when a newer release than the running one exists. */
export function UpdateNotice() {
  const t = useTranslations('admin.nav')
  const { setOpenMobile } = useSidebar()
  const { data } = useQuery(updateStatusQueryOptions)
  if (!data?.updateAvailable || !data.latest) return null
  const label = t('updateAvailable', { version: data.latest.version })
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton asChild tooltip={label} className='text-primary'>
          <Link href='/admin/settings/about' onClick={() => setOpenMobile(false)}>
            <CircleArrowUp />
            <span>{label}</span>
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
