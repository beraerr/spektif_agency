'use client'

import { useState } from 'react'
import Image from 'next/image'
import { Menu, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Link } from '@/lib/navigation'
import { cn } from '@/lib/utils'
import { config } from '@/lib/config'
import { LanguageSwitcher } from '@/components/language-switcher'
import { ThemeSwitcher } from '@/components/theme-switcher'
import { BRAND_ICON } from '@/lib/brand-assets'

export type GlassNavItem = {
  id: string
  label: string
  href: string
  primary?: boolean
}

type GlassNavProps = {
  items: GlassNavItem[]
  activeId?: string
  className?: string
}

function isHashHref(href: string): boolean {
  return href.startsWith('#')
}

/**
 * Floating glass pill navigation. Collapses into a menu on small screens.
 */
export function GlassNav({ items, activeId, className }: GlassNavProps) {
  const t = useTranslations('nav')
  const [open, setOpen] = useState(false)
  const primary = items.find((item) => item.primary)
  const links = items.filter((item) => !item.primary)

  return (
    <header className={cn('pointer-events-none fixed inset-x-0 top-0 z-40 px-4 pt-4', className)}>
      <div className="pointer-events-auto mx-auto flex max-w-5xl items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-full border border-glass-ring bg-glass-fill px-3 py-2 shadow-brand backdrop-blur-xl"
        >
          <Image
            src={BRAND_ICON}
            alt=""
            width={28}
            height={28}
            className="rounded-[22%]"
          />
          <span className="font-display text-sm font-semibold tracking-tight text-foreground">
            {config.productName}
          </span>
        </Link>

        <nav
          aria-label={t('primary')}
          className="hidden items-center gap-1 rounded-full border border-glass-ring bg-glass-fill p-1.5 shadow-brand backdrop-blur-xl md:flex"
        >
          {links.map((item) => {
            const active = item.id === activeId
            const className = cn(
              'rounded-full px-4 py-2 text-sm font-medium transition-colors',
              active
                ? 'bg-foreground text-background'
                : 'text-foreground-2 hover:bg-glass-hover hover:text-foreground'
            )
            return isHashHref(item.href) ? (
              <a key={item.id} href={item.href} className={className}>
                {item.label}
              </a>
            ) : (
              <Link key={item.id} href={item.href} className={className}>
                {item.label}
              </Link>
            )
          })}
          {primary ? (
            isHashHref(primary.href) ? (
              <a
                href={primary.href}
                className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
              >
                {primary.label}
              </a>
            ) : (
              <Link
                href={primary.href}
                className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
              >
                {primary.label}
              </Link>
            )
          ) : null}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <LanguageSwitcher />
          <ThemeSwitcher />
        </div>

        <button
          type="button"
          className="inline-flex size-11 items-center justify-center rounded-full border border-glass-ring bg-glass-fill text-foreground shadow-brand backdrop-blur-xl md:hidden"
          aria-expanded={open}
          aria-controls="mobile-nav"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
          <span className="sr-only">{t('menu')}</span>
        </button>
      </div>

      {open ? (
        <div
          id="mobile-nav"
          className="pointer-events-auto mx-auto mt-3 max-w-5xl rounded-card border border-glass-ring bg-glass-fill p-4 shadow-brand backdrop-blur-xl md:hidden"
        >
          <nav className="flex flex-col gap-1" aria-label={t('menu')}>
            {items.map((item) => {
              const className = cn(
                'rounded-full px-4 py-3 text-sm font-medium',
                item.primary
                  ? 'bg-primary text-center text-primary-foreground'
                  : item.id === activeId
                    ? 'bg-foreground text-background'
                    : 'text-foreground-2 hover:bg-glass-hover hover:text-foreground'
              )
              return isHashHref(item.href) ? (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={className}
                >
                  {item.label}
                </a>
              ) : (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={className}
                >
                  {item.label}
                </Link>
              )
            })}
          </nav>
          <div className="mt-4 flex items-center gap-2 border-t border-border pt-4">
            <LanguageSwitcher />
            <ThemeSwitcher />
          </div>
        </div>
      ) : null}
    </header>
  )
}
