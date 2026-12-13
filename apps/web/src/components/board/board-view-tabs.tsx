'use client'

import { useParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Link, usePathname } from '@/lib/navigation'
import { boardPath } from '@/lib/routes'
import { cn } from '@/lib/utils'

type BoardViewId = 'board' | 'calendar' | 'chat'

/**
 * Segmented control for the board's own views. Lives in the header next to the title
 * (every width). Chat stays on `/board/.../chat` so this chrome stays mounted.
 */
export function BoardViewTabs() {
  const t = useTranslations('board.nav')
  const pathname = usePathname()
  const { orgId, boardId } = useParams<{ orgId: string; boardId: string }>()
  const basePath = boardPath(orgId, boardId)

  const items: { id: BoardViewId; href: string; current: boolean }[] = [
    { id: 'board', href: basePath, current: pathname === basePath },
    { id: 'calendar', href: `${basePath}/calendar`, current: pathname === `${basePath}/calendar` },
    { id: 'chat', href: `${basePath}/chat`, current: pathname === `${basePath}/chat` || pathname.startsWith(`${basePath}/chat/`) },
  ]

  return (
    <nav
      aria-label={t('label')}
      data-board-view-tabs
      className="min-w-0 max-w-[11.5rem] overflow-x-auto sm:max-w-none"
    >
      <ul className="inline-flex min-w-max items-center gap-0.5 rounded-full border border-hairline bg-glass-fill p-0.5">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={item.href}
              aria-current={item.current ? 'page' : undefined}
              className={cn(
                'inline-flex h-8 items-center rounded-full px-2.5 font-ui text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3',
                item.current
                  ? 'btn-gradient'
                  : 'text-foreground-2 hover:bg-glass-hover hover:text-foreground'
              )}
            >
              {t(item.id)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
