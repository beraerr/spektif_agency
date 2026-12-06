'use client'

import type { ReactNode } from 'react'
import { LanguageSwitcher } from '@/components/language-switcher'
import { ThemeSwitcher } from '@/components/theme-switcher'
import { NotificationBell } from '@/components/notifications/notification-bell'
import { cn } from '@/lib/utils'

/** Bell, language and theme — the controls every staff page shares. */
export function StaffHeaderControls({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <NotificationBell />
      <LanguageSwitcher />
      <ThemeSwitcher />
    </div>
  )
}

interface StaffHeaderProps {
  /** Left side: back link, title, subtitle, badges. */
  children?: ReactNode
  /** Page-specific controls before the shared cluster (e.g. New Board, Archive). */
  actions?: ReactNode
  /** After the shared cluster (e.g. Sign out on the employee dashboard). */
  trailing?: ReactNode
  className?: string
  innerClassName?: string
}

/**
 * Staff page chrome: page-specific leading content + optional actions, then the
 * shared NotificationBell / LanguageSwitcher / ThemeSwitcher cluster.
 */
export function StaffHeader({ children, actions, trailing, className, innerClassName }: StaffHeaderProps) {
  return (
    <header className={className}>
      <div className={cn('flex items-center justify-between px-6 py-4', innerClassName)}>
        <div className="flex min-w-0 items-center gap-4">{children}</div>
        <div className="flex items-center space-x-4">
          {actions}
          <StaffHeaderControls />
          {trailing}
        </div>
      </div>
    </header>
  )
}
