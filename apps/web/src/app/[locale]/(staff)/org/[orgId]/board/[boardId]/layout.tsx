'use client'

import type { ReactNode } from 'react'
import { useParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Calendar, Home, Kanban, MessageSquare, type LucideIcon } from 'lucide-react'
import { BoardBackgroundCover } from '@/components/boards/board-background-cover'
import { Link, usePathname } from '@/lib/navigation'
import { resolveBoardBackground } from '@/lib/board-backgrounds'
import { boardPath } from '@/lib/routes'
import { boardChannelId } from '@/lib/chat'
import { cn } from '@/lib/utils'
import { BoardBackgroundProvider, useBoardBackgroundContext } from '@/contexts/board-background-context'

interface NavItem {
  key: string
  name: string
  href: string
  icon: LucideIcon
  current: boolean
}

/**
 * The frame of a board page. It fills the content area of the shell (the page itself never scrolls; the lists
 * do). A photo background is edge-to-edge `object-cover` with no heavy full-page veil — only local scrims on
 * chrome that holds text. Without a photo, the board's palette gradient sits faintly on the panel.
 */
function BoardLayoutContent({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const { orgId, boardId } = useParams<{ orgId: string; boardId: string }>()
  const t = useTranslations('board.nav')
  const { backgroundUrl } = useBoardBackgroundContext()
  const resolved = resolveBoardBackground(backgroundUrl, boardId)
  const isPhoto = resolved.kind === 'image'

  const basePath = boardPath(orgId, boardId)
  const navItems: NavItem[] = [
    { key: 'home', name: t('home'), href: '/dashboard', icon: Home, current: false },
    { key: 'board', name: t('board'), href: basePath, icon: Kanban, current: pathname === basePath },
    { key: 'calendar', name: t('calendar'), href: `${basePath}/calendar`, icon: Calendar, current: pathname === `${basePath}/calendar` },
    {
      key: 'chat',
      name: t('chat'),
      href: `/org/${orgId}/chat?channel=${encodeURIComponent(boardChannelId(boardId))}`,
      icon: MessageSquare,
      current: false,
    },
  ]

  return (
    <div
      className="relative flex h-full min-h-0 flex-col overflow-hidden"
      data-board-frame
      data-board-photo={isPhoto ? 'true' : undefined}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0">
        <BoardBackgroundCover
          boardId={boardId}
          backgroundUrl={backgroundUrl}
          priority
          overlay={false}
          sizes="100vw"
          className="absolute inset-0"
          fillClassName={isPhoto ? undefined : 'opacity-[0.12]'}
        />
      </div>

      <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>

      <nav
        aria-label={t('label')}
        className="relative z-10 flex shrink-0 justify-center px-4 pb-3 pt-1"
      >
        <ul className="glass-card glass-card--compact flex items-center gap-1 bg-background/70 p-1.5 backdrop-blur-md">
          {navItems.map(item => {
            const Icon = item.icon
            return (
              <li key={item.key}>
                <Link
                  href={item.href}
                  aria-current={item.current ? 'page' : undefined}
                  className={cn(
                    'flex min-w-14 flex-col items-center gap-0.5 rounded-inner px-3 py-1.5 font-ui text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    item.current
                      ? 'btn-gradient'
                      : 'text-foreground-2 hover:bg-glass-hover hover:text-foreground'
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                  <span>{item.name}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}

export default function BoardLayout({ children }: { children: ReactNode }) {
  const { boardId } = useParams<{ boardId: string }>()

  return (
    <BoardBackgroundProvider boardId={boardId}>
      <BoardLayoutContent>{children}</BoardLayoutContent>
    </BoardBackgroundProvider>
  )
}
