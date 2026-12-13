'use client'

import { Fragment, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Link } from '@/lib/navigation'
import { useShell } from '@/components/shell/shell-context'

export interface Crumb {
  label: string
  href?: string
}

interface PageHeaderProps {
  title: string
  /** Parents of this page, outermost first; the page itself is the title. */
  breadcrumbs?: Crumb[]
  /** Sits in the title row (board view tabs). */
  titleAddon?: ReactNode
  /** Page-specific controls, shown in the top bar before the palette trigger and the bell. */
  actions?: ReactNode
}

/**
 * What a page puts into the top bar of the `AppShell`: its title, breadcrumbs and actions.
 * Renders nothing in place; the content appears in the shell's slots.
 */
export function PageHeader({ title, breadcrumbs = [], titleAddon, actions }: PageHeaderProps) {
  const t = useTranslations('shell')
  const { titleSlot, actionsSlot } = useShell()

  return (
    <>
      {titleSlot
        ? createPortal(
            <div className="min-w-0">
              {breadcrumbs.length > 0 ? (
                <nav aria-label={t('breadcrumbs')} className="hidden items-center gap-1 sm:flex">
                  {breadcrumbs.map((crumb) => (
                    <Fragment key={`${crumb.label}-${crumb.href ?? ''}`}>
                      {crumb.href ? (
                        <Link href={crumb.href} className="type-small rounded text-foreground-3 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          {crumb.label}
                        </Link>
                      ) : (
                        <span className="type-small text-foreground-3">{crumb.label}</span>
                      )}
                      <ChevronRight className="size-3 text-foreground-3" aria-hidden />
                    </Fragment>
                  ))}
                </nav>
              ) : null}
              <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <h1 className="type-title min-w-0 truncate text-foreground">{title}</h1>
                {titleAddon}
              </div>
            </div>,
            titleSlot
          )
        : null}
      {actions && actionsSlot ? createPortal(actions, actionsSlot) : null}
    </>
  )
}
