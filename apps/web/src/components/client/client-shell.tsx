'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { AppBackdrop } from '@/components/brand/app-backdrop'
import { PersonAvatar } from '@/components/brand/person-avatar'
import { ClientDock } from '@/components/client/client-dock'
import { ClientSidebar } from '@/components/client/client-sidebar'
import { DemoBanner } from '@/components/demo-banner'
import { DOCK_CLEARANCE } from '@/components/shell/mobile-dock'
import { ShellContext } from '@/components/shell/shell-context'
import { UserMenuItems } from '@/components/shell/user-menu'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

/**
 * Client portal frame: same structure as the staff AppShell — backdrop, desktop sidebar,
 * top bar with PageHeader slots, phone dock. Pages provide title/actions via PageHeader.
 */
export function ClientShell({ children }: { children: ReactNode }) {
  const tShell = useTranslations('shell')
  const tRole = useTranslations('organization.roles')
  const { data: session } = useSession()
  const user = session?.user
  const [titleSlot, setTitleSlot] = useState<HTMLElement | null>(null)
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null)
  const context = useMemo(
    () => ({ titleSlot, actionsSlot, openPalette: () => undefined }),
    [titleSlot, actionsSlot]
  )

  if (!user) return null

  return (
    <ShellContext.Provider value={context}>
      <div className="print:hidden"><AppBackdrop /></div>
      <div className="relative z-10 flex h-screen flex-col">
        <div className="print:hidden"><DemoBanner /></div>
        <div className="flex min-h-0 flex-1">
          <ClientSidebar
            userId={user.id}
            userName={user.name ?? ''}
            roleLabel={tRole('client')}
          />
          <div className="flex min-w-0 flex-1 flex-col">
            <header className="flex h-16 shrink-0 items-center gap-3 px-4 sm:px-6 print:hidden">
              <div ref={setTitleSlot} className="min-w-0 flex-1" />
              <div ref={setActionsSlot} className="flex shrink-0 items-center gap-2" />
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={tShell('userMenu')}
                  className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
                >
                  <PersonAvatar id={user.id} name={user.name ?? ''} size="md" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <UserMenuItems name={user.name ?? ''} />
                </DropdownMenuContent>
              </DropdownMenu>
            </header>
            <main id="main" className={cn('min-h-0 flex-1 overflow-y-auto', DOCK_CLEARANCE)}>
              {children}
            </main>
          </div>
        </div>
      </div>
      <ClientDock />
    </ShellContext.Provider>
  )
}
