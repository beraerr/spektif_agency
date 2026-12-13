'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { useSession } from 'next-auth/react'
import { Command as CommandIcon, Search } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { AppBackdrop } from '@/components/brand/app-backdrop'
import { DemoBanner } from '@/components/demo-banner'
import { NotificationBell } from '@/components/notifications/notification-bell'
import { ShellContext } from '@/components/shell/shell-context'

const CommandPalette = dynamic(
  () => import('@/components/shell/command-palette').then(mod => ({ default: mod.CommandPalette })),
  { ssr: false }
)
import { DOCK_CLEARANCE } from '@/components/shell/mobile-dock'
import { Sidebar, type SidebarUser } from '@/components/shell/sidebar'
import { StaffDock } from '@/components/shell/staff-dock'
import { UserMenuItems } from '@/components/shell/user-menu'
import { PersonAvatar } from '@/components/brand/person-avatar'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useSidebarCollapsed } from '@/hooks/use-sidebar-state'

function useIsApplePlatform(): boolean {
  const [apple, setApple] = useState(false)
  useEffect(() => {
    setApple(/mac|iphone|ipad|ipod/i.test(window.navigator.userAgent))
  }, [])
  return apple
}

/**
 * The frame of every signed-in staff page: one full-viewport backdrop, edge-to-edge glass sidebar,
 * matching glass top bar, phone dock, and the command palette (Ctrl/Cmd+K).
 */
const CONTROL_KEY_LABEL = 'Ctrl'
const PALETTE_KEY_LABEL = 'K'

export function AppShell({ children }: { children: ReactNode }) {
  const t = useTranslations('shell')
  const tRole = useTranslations('organization.roles')
  const { data: session } = useSession()
  const user = session?.user
  const [savedCollapsed, setSavedCollapsed] = useSidebarCollapsed(user?.id)
  const mdToLg = useMediaQuery('(min-width: 768px) and (max-width: 1023.98px)')
  const [mdExpanded, setMdExpanded] = useState(false)
  const collapsed = mdToLg ? !mdExpanded : savedCollapsed
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [titleSlot, setTitleSlot] = useState<HTMLElement | null>(null)
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null)
  const [backdropSlot, setBackdropSlot] = useState<HTMLElement | null>(null)
  const [boardBackdropActive, setBoardBackdropActive] = useState(false)
  const apple = useIsApplePlatform()

  const openPalette = useCallback(() => setPaletteOpen(true), [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setPaletteOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (!mdToLg) setMdExpanded(false)
  }, [mdToLg])

  // Board pages portal a cover into backdropSlot; hide the default AppBackdrop while that slot has content.
  useEffect(() => {
    if (!backdropSlot) {
      setBoardBackdropActive(false)
      return
    }
    const sync = () => setBoardBackdropActive(backdropSlot.childElementCount > 0)
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(backdropSlot, { childList: true })
    return () => observer.disconnect()
  }, [backdropSlot])

  const context = useMemo(
    () => ({ titleSlot, actionsSlot, backdropSlot, openPalette }),
    [titleSlot, actionsSlot, backdropSlot, openPalette]
  )

  if (!user?.organizationId) return null

  const roleLabels = {
    admin: tRole('admin'),
    employee: tRole('employee'),
    accountant: tRole('accountant'),
  } as const
  const roleKey = user.role.toLowerCase().trim()
  const sidebarUser: SidebarUser = {
    id: user.id,
    name: user.name ?? '',
    role: user.role,
    roleLabel: roleKey === 'admin' || roleKey === 'employee' || roleKey === 'accountant' ? roleLabels[roleKey] : user.role,
    organizationId: user.organizationId,
  }

  return (
    <ShellContext.Provider value={context}>
      <div className="relative h-screen overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-0 z-0">
          {!boardBackdropActive ? <AppBackdrop /> : null}
          <div ref={setBackdropSlot} data-shell-backdrop className="absolute inset-0" />
        </div>

        <div className="relative z-10 flex h-full flex-col">
          <DemoBanner />
          <div className="flex min-h-0 flex-1">
            <Sidebar
              user={sidebarUser}
              collapsed={collapsed}
              onToggleCollapsed={() => {
                if (mdToLg) setMdExpanded((open) => !open)
                else setSavedCollapsed(!savedCollapsed)
              }}
            />

            <div className="flex min-w-0 flex-1 flex-col">
              <header className="shell-topbar glass-blur flex h-16 shrink-0 items-center gap-3 px-4 sm:px-6">
                <div ref={setTitleSlot} className="min-w-0 flex-1" />
                <div ref={setActionsSlot} className="flex shrink-0 items-center gap-2" />
                <button
                  type="button"
                  onClick={openPalette}
                  aria-label={t('palette.open')}
                  className="inline-flex h-10 shrink-0 items-center gap-2 rounded-inner border border-hairline bg-glass-fill/60 px-3 font-ui text-sm text-foreground-3 transition-colors hover:bg-glass-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Search className="size-4" aria-hidden />
                  <span className="hidden md:inline">{t('palette.trigger')}</span>
                  <kbd className="hidden items-center gap-0.5 rounded-md border border-hairline px-1.5 py-0.5 font-ui text-[0.6875rem] text-foreground-3 md:inline-flex">
                    {apple ? <CommandIcon className="size-3" aria-hidden /> : <span>{CONTROL_KEY_LABEL}</span>}
                    <span>{PALETTE_KEY_LABEL}</span>
                  </kbd>
                </button>
                <NotificationBell />
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label={t('userMenu')}
                    className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
                  >
                    <PersonAvatar id={sidebarUser.id} name={sidebarUser.name} size="md" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <UserMenuItems name={sidebarUser.name} />
                  </DropdownMenuContent>
                </DropdownMenu>
              </header>
              <main id="main" className={cn('min-h-0 flex-1 overflow-y-auto bg-transparent', DOCK_CLEARANCE)}>
                {children}
              </main>
            </div>
          </div>
        </div>
      </div>
      <StaffDock role={user.role} organizationId={user.organizationId} />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} role={user.role} organizationId={user.organizationId} />
    </ShellContext.Provider>
  )
}
