'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { GlassNav, type GlassNavItem } from '@/components/brand/glass-nav'
import { GridBackdrop } from '@/components/brand/grid-backdrop'
import { LogoMark } from '@/components/brand/logo-mark'
import { config } from '@/lib/config'
import { cn } from '@/lib/utils'

type AuthPageShellProps = {
  /** The nav item of the current page. */
  activeId: 'login' | 'demo'
  children: ReactNode
  /** Width of the content column. */
  size?: 'narrow' | 'wide'
}

/** The page frame of the sign-in page and the demo page: same backdrop, same nav, same centred logo. */
export function AuthPageShell({ activeId, children, size = 'narrow' }: AuthPageShellProps) {
  const t = useTranslations()

  const items: GlassNavItem[] = [
    { id: 'features', label: t('nav.features'), href: '/#features' },
    ...(config.demoMode ? [{ id: 'demo', label: t('nav.demo'), href: '/demo' }] : []),
    { id: 'login', label: t('auth.login'), href: '/auth/login' },
  ]

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden p-4 pb-16 pt-28">
      <GridBackdrop />
      <GlassNav items={items} activeId={activeId} />
      <div className={cn('relative z-10 w-full', size === 'wide' ? 'max-w-3xl' : 'max-w-md')}>
        <div className="mb-8 flex flex-col items-center text-center">
          <LogoMark size={80} variant="badge" showWordmark />
        </div>
        {children}
      </div>
    </div>
  )
}
