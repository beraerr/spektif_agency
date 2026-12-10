'use client'

import { useTranslations } from 'next-intl'
import { ChatUnreadBadge } from '@/components/chat/chat-unread-badge'
import { MobileDock, type DockItem } from '@/components/shell/mobile-dock'
import { NAV_ICONS } from '@/components/shell/nav-icons'
import { SettingsPanel } from '@/components/shell/settings-panel'
import { usePathname } from '@/lib/navigation'
import { activeNavId, dockModel, navItemsFor, type NavId } from '@/lib/nav'

interface StaffDockProps {
  role: string
  organizationId: string
}

/** The phone dock of the staff panel: the role's pages, with "More" (rest of the pages and the settings) when they do not fit. */
export function StaffDock({ role, organizationId }: StaffDockProps) {
  const t = useTranslations('shell')
  const pathname = usePathname()
  const items = navItemsFor({ role, organizationId })
  const activeId = activeNavId(items, pathname)
  const labels: Record<NavId, string> = {
    dashboard: t('nav.dashboard'),
    boards: t('nav.boards'),
    calendar: t('nav.calendar'),
    chat: t('nav.chat'),
    accounting: t('nav.accounting'),
    employees: t('nav.employees'),
    clients: t('nav.clients'),
  }
  const toDockItem = (item: (typeof items)[number]): DockItem => ({
    id: item.id,
    href: item.href,
    label: labels[item.id],
    icon: NAV_ICONS[item.id],
    badge: item.id === 'chat' ? <ChatUnreadBadge /> : undefined,
  })
  const { primary, more } = dockModel(items)

  return (
    <MobileDock
      label={t('dock.label')}
      items={primary.map(toDockItem)}
      activeId={activeId}
      more={more.length > 0 ? {
        label: t('dock.more'),
        title: t('dock.moreTitle'),
        description: t('dock.moreDescription'),
        closeLabel: t('closeMenu'),
        items: more.map(toDockItem),
        active: more.some(item => item.id === activeId),
        children: <SettingsPanel />,
      } : undefined}
    />
  )
}
