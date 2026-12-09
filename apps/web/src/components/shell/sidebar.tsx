'use client'

import {
  Building2, CalendarDays, ChevronsLeft, ChevronsRight, LayoutDashboard, MessageSquare, Pin, Receipt, UserCheck,
  Kanban, type LucideIcon
} from 'lucide-react'
import Image from 'next/image'
import { LayoutGroup, motion } from 'motion/react'
import { useTranslations } from 'next-intl'
import { ChatUnreadBadge } from '@/components/chat/chat-unread-badge'
import { UserMenu } from '@/components/shell/user-menu'
import { useLiveBoards } from '@/contexts/live-boards-context'
import { BRAND_ICON } from '@/lib/brand-assets'
import { config } from '@/lib/config'
import { Link, usePathname } from '@/lib/navigation'
import { activeNavId, navItemsFor, type NavId, type NavItem } from '@/lib/nav'
import { gradientOf, paletteFor } from '@/lib/palette'
import { boardPath } from '@/lib/routes'
import { cn } from '@/lib/utils'

const ICONS: Record<NavId, LucideIcon> = {
  dashboard: LayoutDashboard,
  boards: Kanban,
  calendar: CalendarDays,
  chat: MessageSquare,
  accounting: Receipt,
  employees: UserCheck,
  clients: Building2,
}

const MAX_PINNED = 6

export interface SidebarUser {
  id: string
  name: string
  role: string
  roleLabel: string
  organizationId: string
}

interface SidebarContentProps {
  user: SidebarUser
  collapsed: boolean
  /** Not shown in the mobile sheet. */
  onToggleCollapsed?: () => void
  /** Called after a link was followed (closes the mobile sheet). */
  onNavigate?: () => void
}

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/** Logo, primary navigation, pinned boards and the user block. Used by the desktop sidebar and the mobile sheet. */
export function SidebarContent({ user, collapsed, onToggleCollapsed, onNavigate }: SidebarContentProps) {
  const t = useTranslations('shell')
  const pathname = usePathname()
  const { boards } = useLiveBoards()

  const items = navItemsFor({ role: user.role, organizationId: user.organizationId })
  const activeId = activeNavId(items, pathname)
  const pinned = boards.filter((board) => board.pinned === true).slice(0, MAX_PINNED)
  const labels: Record<NavId, string> = {
    dashboard: t('nav.dashboard'),
    boards: t('nav.boards'),
    calendar: t('nav.calendar'),
    chat: t('nav.chat'),
    accounting: t('nav.accounting'),
    employees: t('nav.employees'),
    clients: t('nav.clients'),
  }

  const renderItem = (item: NavItem) => {
    const Icon = ICONS[item.id]
    const active = item.id === activeId
    return (
      <li key={item.id}>
        <Link
          href={item.href}
          onClick={onNavigate}
          aria-current={active ? 'page' : undefined}
          title={collapsed ? labels[item.id] : undefined}
          className={cn(
            'relative flex items-center gap-3 rounded-inner px-3 py-2.5 font-ui text-sm font-medium transition-colors',
            collapsed && 'justify-center px-0',
            active ? 'text-foreground' : 'text-foreground-2 hover:bg-glass-hover hover:text-foreground',
            focusRing
          )}
        >
          {active ? (
            <motion.span
              layoutId="sidebar-active"
              aria-hidden
              className="absolute inset-0 rounded-inner border border-hairline bg-glass-hover"
              transition={{ type: 'spring', stiffness: 420, damping: 36 }}
            >
              <span className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-gradient-brand" />
            </motion.span>
          ) : null}
          <Icon className={cn('relative size-[18px] shrink-0', active && 'text-accent-text')} aria-hidden />
          {collapsed ? <span className="sr-only">{labels[item.id]}</span> : <span className="relative truncate">{labels[item.id]}</span>}
          {item.id === 'chat' ? <ChatUnreadBadge className={cn('relative', collapsed ? 'absolute right-1 top-1' : 'ml-auto')} /> : null}
        </Link>
      </li>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn('flex h-16 shrink-0 items-center gap-3 px-4', collapsed && 'justify-center px-2')}>
        <Link href={items[0]?.href ?? '/'} onClick={onNavigate} className={cn('flex items-center gap-2.5 rounded-inner', focusRing)}>
          <Image src={BRAND_ICON} alt="" width={32} height={32} className="size-8 shrink-0 rounded-[22%] object-contain" />
          {collapsed ? <span className="sr-only">{config.productName}</span> : (
            <span className="whitespace-nowrap font-display text-sm font-semibold tracking-tight text-foreground">{config.productName}</span>
          )}
        </Link>
      </div>

      <nav aria-label={t('primaryNav')} className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        <LayoutGroup id={collapsed ? 'sidebar-collapsed' : 'sidebar'}>
          <ul className="space-y-1">{items.map(renderItem)}</ul>
        </LayoutGroup>

        {pinned.length > 0 ? (
          <div className="mt-6">
            {collapsed ? <div className="mx-2 mb-2 h-px bg-hairline" /> : (
              <p className="type-eyebrow mb-2 flex items-center gap-2 px-3 text-foreground-3">
                <Pin className="size-3" aria-hidden />
                {t('pinnedBoards')}
              </p>
            )}
            <ul className="space-y-1">
              {pinned.map((board) => (
                <li key={board.id}>
                  <Link
                    href={boardPath(user.organizationId, board.id)}
                    onClick={onNavigate}
                    title={collapsed ? board.title : undefined}
                    className={cn(
                      'flex items-center gap-3 rounded-inner px-3 py-2 font-ui text-sm text-foreground-2 transition-colors hover:bg-glass-hover hover:text-foreground',
                      collapsed && 'justify-center px-0',
                      focusRing
                    )}
                  >
                    <span
                      aria-hidden
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ background: gradientOf(paletteFor(board.id)) }}
                    />
                    {collapsed ? <span className="sr-only">{board.title}</span> : <span className="truncate">{board.title}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </nav>

      <div className="shrink-0 space-y-1 border-t border-hairline p-3">
        {onToggleCollapsed ? (
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? t('expandSidebar') : t('collapseSidebar')}
            className={cn(
              'hidden w-full items-center gap-3 rounded-inner px-3 py-2 font-ui text-xs font-medium text-foreground-3 transition-colors hover:bg-glass-hover hover:text-foreground lg:flex',
              collapsed && 'justify-center px-0',
              focusRing
            )}
          >
            {collapsed ? <ChevronsRight className="size-4" aria-hidden /> : <ChevronsLeft className="size-4" aria-hidden />}
            {collapsed ? null : <span>{t('collapseSidebar')}</span>}
          </button>
        ) : null}
        <UserMenu userId={user.id} name={user.name} roleLabel={user.roleLabel} collapsed={collapsed} />
      </div>
    </div>
  )
}

interface SidebarProps extends SidebarContentProps {
  className?: string
}

/** The glass sidebar of the desktop layout; collapses to icons. */
export function Sidebar({ className, ...props }: SidebarProps) {
  return (
    <aside
      data-collapsed={props.collapsed ? 'true' : 'false'}
      className={cn(
        'glass-card my-3 ml-3 hidden shrink-0 transition-[width] duration-300 ease-out motion-reduce:transition-none lg:block',
        props.collapsed ? 'w-[4.5rem]' : 'w-64',
        className
      )}
    >
      <SidebarContent {...props} />
    </aside>
  )
}
