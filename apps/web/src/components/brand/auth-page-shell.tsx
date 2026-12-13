'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { GlassNav, type GlassNavItem } from '@/components/brand/glass-nav'
import { GridBackdrop } from '@/components/brand/grid-backdrop'
import { LogoMark } from '@/components/brand/logo-mark'
import { cn } from '@/lib/utils'

type AuthPageShellProps = {
  /** The nav item of the current page (`login`), or none on `/demo`. */
  activeId: 'login' | null
  children: ReactNode
  /** Width of the content column. */
  size?: 'narrow' | 'wide'
}

/** The page frame of the sign-in page and the demo page: same backdrop, same nav (Features + Sign in), same centred logo. */
export function AuthPageShell({ activeId, children, size = 'narrow' }: AuthPageShellProps) {
  const t = useTranslations()

  const items: GlassNavItem[] = [
    { id: 'features', label: t('nav.features'), href: '/#features' },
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
