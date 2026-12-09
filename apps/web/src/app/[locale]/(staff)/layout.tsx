'use client'

import { useEffect, type ReactNode } from 'react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { AppBackdrop } from '@/components/brand/app-backdrop'
import { DemoBanner } from '@/components/demo-banner'
import { AppShell } from '@/components/shell/app-shell'
import { LiveBoardsProvider } from '@/contexts/live-boards-context'
import { useRouter } from '@/lib/navigation'
import { loginPath } from '@/lib/routes'

/**
 * Every signed-in staff page lives under this layout: one `AppShell` and one set of live board listeners for
 * the whole session in the panel (the sidebar, the command palette and the pages read the same data).
 * Clients are not staff: `/dashboard` shows them their portal, which brings its own page.
 */
export default function StaffLayout({ children }: { children: ReactNode }) {
  const { data: session, status } = useSession()
  const router = useRouter()
  const t = useTranslations('common')

  useEffect(() => {
    if (status === 'unauthenticated') router.replace(loginPath())
  }, [status, router])

  if (status === 'loading' || status === 'unauthenticated') {
    return (
      <div className="relative flex min-h-screen items-center justify-center">
        <AppBackdrop />
        <p role="status" className="type-body relative z-10 text-foreground-2">{t('loading')}</p>
      </div>
    )
  }

  if (session?.user.role.toLowerCase().trim() === 'client') {
    return (
      <>
        <DemoBanner />
        {children}
      </>
    )
  }

  return (
    <LiveBoardsProvider>
      <AppShell>{children}</AppShell>
    </LiveBoardsProvider>
  )
}
