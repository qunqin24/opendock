import { useQuery } from '@tanstack/react-query'
import { DatabaseZap, Download, LayoutDashboard, ListChecks, Package, ScrollText, Settings, Sparkles } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { jevStatusQueryOptions } from '@/lib/admin/admin-api'
import { type SidebarData } from '../types'

/** Sidebar and command-menu entries, titled in the admin's language. */
export function useSidebarData(): SidebarData {
  const t = useTranslations('admin.nav')
  // The review entry shows how many plugins wait for a decision.
  const { data } = useQuery(jevStatusQueryOptions)
  const waiting = data ? data.review.plugin + data.review.category + data.review.requests + data.review.submissions : 0
  return {
    navGroups: [
      {
        title: t('group'),
        items: [
          { title: t('overview'), url: '/admin', icon: LayoutDashboard },
          { title: t('plugins'), url: '/admin/plugins', icon: Package },
          { title: t('review'), url: '/admin/review', icon: ListChecks, badge: waiting > 0 ? String(waiting) : undefined },
          { title: t('jev'), url: '/admin/jev', icon: Sparkles },
          { title: t('jevLog'), url: '/admin/jev/log', icon: ScrollText },
          { title: t('refresh'), url: '/admin/data', icon: DatabaseZap },
          { title: t('installs'), url: '/admin/installs', icon: Download },
          { title: t('settings'), url: '/admin/settings/account', icon: Settings },
        ],
      },
    ],
  }
}
