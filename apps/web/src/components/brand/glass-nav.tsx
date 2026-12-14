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
import { NAV_PILL_HEIGHT, NavPill, navPillClassName } from '@/components/brand/nav-pill'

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

const embeddedTrigger =
  'h-8 rounded-full border-0 bg-transparent px-2.5 shadow-none hover:bg-glass-hover'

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
 * Floating glass pill navigation. Brand / Features+Sign in / language+theme share one `NavPill`
 * height token. Collapses into a menu on small screens.
 */
export function GlassNav({ items, activeId = null, className }: GlassNavProps) {
  const t = useTranslations('nav')
  const [open, setOpen] = useState(false)

  return (
    <header className={cn('pointer-events-none fixed inset-x-0 top-0 z-40 px-3 pt-3 sm:px-4 sm:pt-4', className)}>
      <div className={cn('pointer-events-auto mx-auto flex max-w-5xl items-center justify-between gap-2 sm:gap-3', NAV_PILL_HEIGHT)}>
        <Link
          href="/"
          aria-label={t('homeLink')}
          data-nav-pill="brand"
          className={cn(navPillClassName({ padding: 'narrow' }), focusRing)}
        >
          <Image
            src={BRAND_MARK[64]}
            alt=""
            width={40}
            height={40}
            className="size-5 shrink-0 object-contain"
            data-brand-mark="s"
          />
          <span className="whitespace-nowrap font-display text-xs font-bold leading-none tracking-[-0.01em] text-foreground sm:text-sm">
            {config.productName}
          </span>
        </Link>

        <NavPill data-nav-pill="primary" className="hidden md:inline-flex" padding="default">
          <nav aria-label={t('primary')} className="flex h-full items-center gap-1">
            {items.map((item) => (
              <NavLink key={item.id} item={item} active={item.id === activeId} />
            ))}
          </nav>
        </NavPill>

        <NavPill data-nav-pill="tools" className="hidden md:inline-flex" padding="default">
          <LanguageSwitcher triggerClassName={embeddedTrigger} />
          <ThemeSwitcher triggerClassName={embeddedTrigger} />
        </NavPill>

        <button
          type="button"
          data-nav-pill="menu"
          className={cn(
            navPillClassName({ padding: 'narrow', className: 'size-10 justify-center px-0 sm:size-12 sm:px-0' }),
            'md:hidden',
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
