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
    <header className={cn('pointer-events-none fixed inset-x-0 top-0 z-40 px-4 pt-4', className)}>
      {/* Every item of this row is exactly h-12 and centred on the row, so the pills line up at every breakpoint. */}
      <div className="pointer-events-auto mx-auto flex h-12 max-w-5xl items-center justify-between gap-3">
        <a
          href={config.clientSiteUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('agencySite')}
          className={cn(
            'inline-flex h-12 shrink-0 items-center gap-2.5 self-center rounded-full border border-glass-ring bg-glass-fill px-4 shadow-brand backdrop-blur-xl',
            focusRing
          )}
        >
          <Image
            src={BRAND_ICON}
            alt=""
            width={32}
            height={32}
            className="size-8 shrink-0 object-contain"
          />
          <span className="whitespace-nowrap font-display text-sm font-semibold leading-none tracking-tight text-foreground">
            {config.productName}
          </span>
        </a>

        <nav
          aria-label={t('primary')}
          className="hidden h-12 items-center gap-1 rounded-full border border-glass-ring bg-glass-fill px-1.5 shadow-brand backdrop-blur-xl md:flex"
        >
          {items.map((item) => (
            <NavLink key={item.id} item={item} active={item.id === activeId} />
          ))}
        </nav>

        <div className="hidden h-12 items-center gap-2 md:flex">
          <LanguageSwitcher />
          <ThemeSwitcher />
        </div>

        <button
          type="button"
          className={cn(
            'inline-flex size-12 shrink-0 items-center justify-center rounded-full border border-glass-ring bg-glass-fill text-foreground shadow-brand backdrop-blur-xl md:hidden',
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
          className="pointer-events-auto mx-auto mt-3 max-w-5xl rounded-card border border-glass-ring bg-glass-fill p-4 shadow-brand backdrop-blur-xl md:hidden"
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
