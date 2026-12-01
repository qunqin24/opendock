import { useQuery } from '@tanstack/react-query'
import {
  DatabaseZap,
  Download,
  History,
  LayoutDashboard,
  ListChecks,
  Package,
  Settings,
  Sparkles,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { jevStatusQueryOptions } from '@/lib/admin/admin-api'
import { type SidebarData } from '../types'

/** Sidebar and command-menu entries, grouped by workflow and titled in the admin's language. */
export function useSidebarData(): SidebarData {
  const t = useTranslations('admin.nav')
  // The review entry shows how many plugins and requests wait for a decision.
  const { data } = useQuery(jevStatusQueryOptions)
  const waiting = data ? data.review.plugin + data.review.category + data.review.requests + data.review.submissions + data.review.reports : 0
  return {
    navGroups: [
      {
        title: t('groups.operations'),
        items: [
          { title: t('overview'), url: '/admin', icon: LayoutDashboard },
          { title: t('plugins'), url: '/admin/plugins', icon: Package },
          { title: t('review'), url: '/admin/review', icon: ListChecks, badge: waiting > 0 ? String(waiting) : undefined },
        ],
      },
      {
        title: t('groups.automation'),
        items: [
          { title: t('refresh'), url: '/admin/data', icon: DatabaseZap },
          { title: t('jev'), url: '/admin/jev', icon: Sparkles },
          { title: t('installs'), url: '/admin/installs', icon: Download },
        ],
      },
      {
        title: t('groups.system'),
        items: [
          { title: t('audit'), url: '/admin/audit', icon: History },
          { title: t('settings'), url: '/admin/settings/account', icon: Settings },
        ],
      },
    ],
  }
}
