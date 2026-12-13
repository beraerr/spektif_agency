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
import { BRAND_MARK } from '@/lib/brand-assets'

export type GlassNavItem = {
  id: string
  label: string
  href: string
}

type GlassNavProps = {
  items: GlassNavItem[]
  /** The item for where the user is (route or in-view section); the others stay plain. */
  activeId?: string | null
  className?: string
}

function isHashHref(href: string): boolean {
  return href.startsWith('#')
}

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background'

function NavLink({
  item,
  active,
  onNavigate,
  className,
}: {
  item: GlassNavItem
  active: boolean
  onNavigate?: () => void
  className?: string
}) {
  const classes = cn(
    'rounded-full px-4 py-2 font-ui text-sm font-semibold transition-colors duration-200',
    focusRing,
    active
      ? 'btn-gradient'
      : 'text-foreground-2 hover:bg-glass-hover hover:text-foreground',
    className
  )
  const current = active ? (isHashHref(item.href) ? 'location' : 'page') : undefined
  return isHashHref(item.href) ? (
    <a href={item.href} onClick={onNavigate} aria-current={current} className={classes}>
      {item.label}
    </a>
  ) : (
    <Link href={item.href} onClick={onNavigate} aria-current={current} className={classes}>
      {item.label}
    </Link>
  )
}

/**
 * Floating glass pill navigation. Collapses into a menu on small screens. The same `NavLink` renders the
 * desktop and the phone menu, so the active state is always identical.
 */
export function GlassNav({ items, activeId = null, className }: GlassNavProps) {
  const t = useTranslations('nav')
  const [open, setOpen] = useState(false)

  return (
    <header className={cn('pointer-events-none fixed inset-x-0 top-0 z-40 px-3 pt-3 sm:px-4 sm:pt-4', className)}>
      {/* Row height: 40px below sm, 48px from sm up — pills and the menu button share that height. */}
      {/* Brand pill and Features/Sign-in pill share the same height (h-10 / sm:h-12). */}
      <div className="pointer-events-auto mx-auto flex h-10 max-w-5xl items-center justify-between gap-2 sm:h-12 sm:gap-3">
        <Link
          href="/"
          aria-label={t('homeLink')}
          className={cn(
            'inline-flex h-10 shrink-0 items-center gap-1.5 self-center rounded-full border border-glass-ring bg-glass-fill px-2.5 shadow-brand glass-blur sm:h-12 sm:gap-2 sm:px-3',
            focusRing
          )}
        >
          <Image
            src={BRAND_MARK[64]}
            alt=""
            width={48}
            height={48}
            className="size-6 shrink-0 object-contain sm:size-6"
          />
          <span className="whitespace-nowrap font-display text-xs font-bold leading-none tracking-[-0.01em] text-foreground sm:text-sm">
            {config.productName}
          </span>
        </Link>

        <nav
          aria-label={t('primary')}
          className="hidden h-10 items-center gap-1 rounded-full border border-glass-ring bg-glass-fill px-1.5 shadow-brand glass-blur sm:h-12 md:flex"
        >
          {items.map((item) => (
            <NavLink key={item.id} item={item} active={item.id === activeId} />
          ))}
        </nav>

        <div className="hidden h-10 items-center gap-2 sm:h-12 md:flex">
          <LanguageSwitcher />
          <ThemeSwitcher />
        </div>

        <button
          type="button"
          className={cn(
            'inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-glass-ring bg-glass-fill text-foreground shadow-brand glass-blur sm:size-12 md:hidden',
            focusRing
          )}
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
          className="pointer-events-auto mx-auto mt-3 max-w-5xl rounded-card border border-glass-ring bg-glass-fill p-4 shadow-brand glass-blur md:hidden"
        >
          <nav className="flex flex-col gap-1" aria-label={t('menu')}>
            {items.map((item) => (
              <NavLink
                key={item.id}
                item={item}
                active={item.id === activeId}
                onNavigate={() => setOpen(false)}
                className="py-3"
              />
            ))}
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
