'use client'

import Image from 'next/image'
import {
  CalendarDays,
  CreditCard,
  FolderKanban,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  type LucideIcon,
} from 'lucide-react'
import { LayoutGroup, motion } from 'motion/react'
import { useTranslations } from 'next-intl'
import { UserMenu } from '@/components/shell/user-menu'
import { BRAND_MARK } from '@/lib/brand-assets'
import { config } from '@/lib/config'
import { Link, usePathname } from '@/lib/navigation'
import { activeClientNavId, CLIENT_NAV_ITEMS, type ClientNavId } from '@/lib/nav'
import { cn } from '@/lib/utils'

const ICONS: Record<ClientNavId, LucideIcon> = {
  overview: LayoutDashboard,
  projects: FolderKanban,
  workLog: ListChecks,
  calendar: CalendarDays,
  payments: CreditCard,
  messages: MessageSquare,
}

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

interface ClientSidebarProps {
  userId: string
  userName: string
  roleLabel: string
  onNavigate?: () => void
}

/** Desktop sidebar for the client portal (same glass language as staff). */
export function ClientSidebar({ userId, userName, roleLabel, onNavigate }: ClientSidebarProps) {
  const t = useTranslations('clientPortal.nav')
  const tShell = useTranslations('shell')
  const pathname = usePathname()
  const activeId = activeClientNavId(pathname)

  return (
    <aside
      aria-label={tShell('primaryNav')}
      data-shell-sidebar
      className="shell-sidebar glass-blur relative hidden h-full w-[16.5rem] shrink-0 flex-col overflow-hidden rounded-none md:flex"
    >
      <div className="flex h-16 shrink-0 items-center gap-2.5 px-4">
        <Link href="/client/dashboard" onClick={onNavigate} className={cn('flex items-center gap-2.5 rounded-inner', focusRing)}>
          <Image
            src={BRAND_MARK[64]}
            alt=""
            width={48}
            height={48}
            className="size-6 shrink-0 object-contain"
            data-brand-mark="s"
          />
          <span className="font-display text-sm font-bold tracking-[-0.01em] text-foreground">{config.productName}</span>
        </Link>
      </div>
      <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        <LayoutGroup id="client-sidebar">
          <ul className="space-y-1">
            {CLIENT_NAV_ITEMS.map((item) => {
              const Icon = ICONS[item.id]
              const active = item.id === activeId
              return (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'relative flex items-center gap-3 rounded-inner px-3 py-2.5 font-ui text-sm font-medium transition-colors',
                      active ? 'text-foreground' : 'text-foreground-2 hover:bg-glass-hover hover:text-foreground',
                      focusRing
                    )}
                  >
                    {active ? (
                      <motion.span
                        layoutId="client-sidebar-active"
                        aria-hidden
                        className="absolute inset-0 rounded-inner border border-hairline bg-glass-hover"
                        transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                      >
                        <span className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-gradient-brand" />
                      </motion.span>
                    ) : null}
                    <Icon className={cn('relative size-[18px] shrink-0', active && 'text-accent-text')} aria-hidden />
                    <span className="relative truncate">{t(item.id)}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </LayoutGroup>
      </nav>
      <div className="shrink-0 border-t border-hairline p-3">
        <UserMenu userId={userId} name={userName} roleLabel={roleLabel} collapsed={false} />
      </div>
    </aside>
  )
}
