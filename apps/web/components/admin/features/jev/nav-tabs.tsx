'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/admin/utils'

/** Shared navigation pills between Jev runner/settings and the Jev call log. */
export function JevNavTabs() {
  const pathname = usePathname()
  const t = useTranslations('admin.jev.tabs')
  const tabs = [
    { href: '/admin/jev', label: t('overview'), active: pathname === '/admin/jev' },
    { href: '/admin/jev/log', label: t('log'), active: pathname.startsWith('/admin/jev/log') },
  ]
  return (
    <div className='inline-flex rounded-lg bg-muted p-1 text-sm'>
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={cn(
            'rounded-md px-3 py-1.5 font-medium transition-colors',
            tab.active ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {tab.label}
        </Link>
      ))}
    </div>
  )
}
