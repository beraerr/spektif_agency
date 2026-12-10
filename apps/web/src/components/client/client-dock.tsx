'use client'

import { CalendarDays, CreditCard, LayoutDashboard, MessageSquare, type LucideIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { MobileDock, type DockItem } from '@/components/shell/mobile-dock'
import { useScrollSpy } from '@/hooks/use-scroll-spy'
import { usePathname } from '@/lib/navigation'
import { CLIENT_NAV_ITEMS, dockModel, type ClientNavId } from '@/lib/nav'

const ICONS: Record<ClientNavId, LucideIcon> = {
  overview: LayoutDashboard,
  payments: CreditCard,
  calendar: CalendarDays,
  messages: MessageSquare,
}

const SECTION_IDS = CLIENT_NAV_ITEMS.flatMap(item => (item.section ? [item.section] : []))

/** The phone dock of the client portal: the portal's sections (theme, language and sign out are in the top bar). */
export function ClientDock() {
  const t = useTranslations('clientPortal.nav')
  const tShell = useTranslations('shell')
  const pathname = usePathname()
  const spied = useScrollSpy(SECTION_IDS)

  const onInvoicePage = pathname.startsWith('/client/invoices')
  const activeId: ClientNavId | null = onInvoicePage
    ? 'payments'
    : CLIENT_NAV_ITEMS.find(item => item.section !== null && item.section === spied)?.id ?? 'overview'

  const items: DockItem[] = CLIENT_NAV_ITEMS.map(item => ({
    id: item.id,
    href: item.href,
    label: t(item.id),
    icon: ICONS[item.id],
  }))
  // Four items fit; the dock never needs "More" in the portal.
  const { primary } = dockModel(items)

  return <MobileDock label={tShell('dock.label')} items={primary} activeId={activeId} />
}
