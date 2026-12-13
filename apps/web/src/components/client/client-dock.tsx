'use client'

import {
  CalendarDays,
  CreditCard,
  FolderKanban,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  type LucideIcon,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { MobileDock, type DockItem } from '@/components/shell/mobile-dock'
import { usePathname } from '@/lib/navigation'
import { activeClientNavId, CLIENT_NAV_ITEMS, dockModel, type ClientNavId } from '@/lib/nav'

const ICONS: Record<ClientNavId, LucideIcon> = {
  overview: LayoutDashboard,
  projects: FolderKanban,
  workLog: ListChecks,
  calendar: CalendarDays,
  payments: CreditCard,
  messages: MessageSquare,
}

/** The phone dock of the client portal (theme, language and sign out stay in the sidebar / top bar). */
export function ClientDock() {
  const t = useTranslations('clientPortal.nav')
  const tShell = useTranslations('shell')
  const pathname = usePathname()
  const activeId = activeClientNavId(pathname)

  const items: DockItem[] = CLIENT_NAV_ITEMS.map((item) => ({
    id: item.id,
    href: item.href,
    label: t(item.id),
    icon: ICONS[item.id],
  }))
  const { primary, more } = dockModel(items)
  const moreActive = more.some((item) => item.id === activeId)

  return (
    <MobileDock
      label={tShell('dock.label')}
      items={primary}
      activeId={activeId}
      more={
        more.length > 0
          ? {
              label: tShell('dock.more'),
              title: tShell('dock.moreTitle'),
              description: tShell('dock.moreDescription'),
              closeLabel: tShell('closeMenu'),
              items: more,
              active: moreActive,
            }
          : undefined
      }
    />
  )
}
