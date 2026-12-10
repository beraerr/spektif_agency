'use client'

import type { ReactNode } from 'react'
import Image from 'next/image'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { AppBackdrop } from '@/components/brand/app-backdrop'
import { PersonAvatar } from '@/components/brand/person-avatar'
import { UserMenuItems } from '@/components/shell/user-menu'
import { DemoBanner } from '@/components/demo-banner'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { BRAND_ICON } from '@/lib/brand-assets'
import { config } from '@/lib/config'
import { Link } from '@/lib/navigation'

/**
 * The frame of the client portal: the same backdrop as the staff panel, a glass top bar with the logo, the
 * client's name and the user menu (theme, language, sign out). Phone first: the bar is one 56 px row.
 */
export function ClientShell({ children }: { children: ReactNode }) {
  const t = useTranslations('clientPortal')
  const tShell = useTranslations('shell')
  const { data: session } = useSession()
  const user = session?.user

  return (
    <>
      <AppBackdrop />
      <div className="relative z-10 flex min-h-screen flex-col">
        <DemoBanner />
        <header className="sticky top-0 z-30 px-3 pt-3 sm:px-6">
          <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 rounded-full border border-glass-ring bg-glass-fill px-3 shadow-brand backdrop-blur-xl sm:px-4">
            <Link
              href="/client/dashboard"
              className="inline-flex min-w-0 items-center gap-2.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Image src={BRAND_ICON} alt="" width={32} height={32} className="size-8 shrink-0 object-contain" />
              <span className="truncate font-display text-sm font-semibold leading-none tracking-tight text-foreground">
                {config.productName}
              </span>
            </Link>
            <span className="hidden font-ui text-xs font-medium uppercase tracking-[0.2em] text-foreground-3 sm:inline">
              {t('title')}
            </span>
            <div className="ml-auto flex min-w-0 items-center gap-2">
              {user ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label={tShell('userMenu')}
                    className="flex min-w-0 items-center gap-2.5 rounded-full border border-transparent py-1 pl-1 pr-2 transition-colors hover:border-hairline hover:bg-glass-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:pr-3"
                  >
                    <PersonAvatar id={user.id} name={user.name ?? ''} size="md" />
                    <span className="hidden min-w-0 max-w-[12rem] truncate font-ui text-sm font-semibold text-foreground sm:inline">
                      {user.name}
                    </span>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <UserMenuItems name={user.name ?? ''} />
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </div>
          </div>
        </header>
        <main id="main" className="flex-1">
          {children}
        </main>
      </div>
    </>
  )
}
