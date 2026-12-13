'use client'

import { useState, type ReactNode } from 'react'
import { MoreHorizontal, type LucideIcon } from 'lucide-react'
import { LayoutGroup, motion } from 'motion/react'
import { Link } from '@/lib/navigation'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

export interface DockItem {
  id: string
  href: string
  label: string
  icon: LucideIcon
  /** Small decoration on the icon (the unread count of the chat). */
  badge?: ReactNode
}

interface DockMore {
  label: string
  title: string
  description: string
  closeLabel: string
  /** The items that did not fit in the dock. */
  items: DockItem[]
  /** Settings below the items (theme, language, sign out). */
  children?: ReactNode
  /** True when the current page is one of the `items`. */
  active: boolean
}

interface MobileDockProps {
  label: string
  items: DockItem[]
  activeId: string | null
  more?: DockMore
}

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/** Where the shared motion indicator sits: under the active item (or "More"). */
function Indicator() {
  return (
    <motion.span
      layoutId="dock-active"
      aria-hidden
      className="absolute inset-0 rounded-full border border-hairline bg-glass-hover"
      transition={{ type: 'spring', stiffness: 420, damping: 36 }}
    >
      <span className="absolute inset-x-4 bottom-1 h-[3px] rounded-full bg-gradient-brand" />
    </motion.span>
  )
}

/**
 * The floating glass dock of phones (below 768 px): a pill at the bottom, safe-area aware, with at most
 * five entries. The last one can be "More", which opens a sheet with the remaining items and the settings.
 * Pages give their content bottom padding (`DOCK_CLEARANCE`) so nothing hides behind it.
 */
export function MobileDock({ label, items, activeId, more }: MobileDockProps) {
  const [moreOpen, setMoreOpen] = useState(false)

  return (
    <>
      <nav
        aria-label={label}
        data-mobile-dock
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] print:hidden md:hidden"
      >
        <LayoutGroup id="dock">
          <ul className="shell-dock glass-blur pointer-events-auto flex w-full max-w-md items-center justify-between gap-1 rounded-full border border-glass-ring p-1.5 shadow-brand">
            {items.map(item => {
              const active = item.id === activeId
              const Icon = item.icon
              return (
                <li key={item.id} className="min-w-0 flex-1">
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-full font-ui text-[0.625rem] font-medium leading-none transition-colors',
                      active ? 'text-foreground' : 'text-foreground-3 hover:text-foreground',
                      focusRing
                    )}
                  >
                    {active ? <Indicator /> : null}
                    <span className="relative">
                      <Icon className={cn('size-5', active && 'text-accent-text')} aria-hidden />
                      {item.badge ? <span className="absolute -right-3 -top-2">{item.badge}</span> : null}
                    </span>
                    <span className="relative max-w-full truncate px-1">{item.label}</span>
                  </Link>
                </li>
              )
            })}
            {more ? (
              <li className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setMoreOpen(true)}
                  aria-haspopup="dialog"
                  className={cn(
                    'relative flex h-12 w-full flex-col items-center justify-center gap-0.5 rounded-full font-ui text-[0.625rem] font-medium leading-none transition-colors',
                    more.active ? 'text-foreground' : 'text-foreground-3 hover:text-foreground',
                    focusRing
                  )}
                >
                  {more.active ? <Indicator /> : null}
                  <MoreHorizontal className={cn('relative size-5', more.active && 'text-accent-text')} aria-hidden />
                  <span className="relative max-w-full truncate px-1">{more.label}</span>
                </button>
              </li>
            ) : null}
          </ul>
        </LayoutGroup>
      </nav>

      {more ? (
        <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
          <SheetContent side="bottom" closeLabel={more.closeLabel} className="px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5">
            <SheetTitle className="type-title text-foreground">{more.title}</SheetTitle>
            <SheetDescription className="sr-only">{more.description}</SheetDescription>
            {more.items.length > 0 ? (
              <ul className="mt-4 grid gap-1">
                {more.items.map(item => {
                  const Icon = item.icon
                  const active = item.id === activeId
                  return (
                    <li key={item.id}>
                      <Link
                        href={item.href}
                        onClick={() => setMoreOpen(false)}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'flex items-center gap-3 rounded-inner px-3 py-3 font-ui text-sm font-medium transition-colors hover:bg-glass-hover',
                          active ? 'bg-glass-hover text-foreground' : 'text-foreground-2',
                          focusRing
                        )}
                      >
                        <Icon className={cn('size-5', active && 'text-accent-text')} aria-hidden />
                        {item.label}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            ) : null}
            {more.children}
          </SheetContent>
        </Sheet>
      ) : null}
    </>
  )
}

/** Bottom padding that keeps the last content row clear of the dock (phones and tablets only). */
export const DOCK_CLEARANCE = 'pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-0'
