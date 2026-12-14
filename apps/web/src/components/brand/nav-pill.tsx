import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * Shared height for every public-nav glass pill (brand, Features/Sign in, language/theme).
 * One token so the three groups cannot drift apart.
 */
export const NAV_PILL_HEIGHT = 'h-10 sm:h-12'

const NAV_PILL_SURFACE =
  'rounded-full border border-glass-ring bg-glass-fill shadow-brand glass-blur'

type NavPillPadding = 'narrow' | 'default'

export function navPillClassName(options?: {
  padding?: NavPillPadding
  className?: string
}): string {
  const padding = options?.padding ?? 'default'
  return cn(
    'inline-flex shrink-0 items-center',
    NAV_PILL_HEIGHT,
    NAV_PILL_SURFACE,
    padding === 'narrow' ? 'gap-1.5 px-2.5 sm:gap-2 sm:px-3' : 'gap-1 px-1.5',
    options?.className
  )
}

type NavPillProps = {
  children: ReactNode
  /** Logo pill uses narrower horizontal padding. */
  padding?: NavPillPadding
  className?: string
  /** For tests / a11y hooks. */
  'data-nav-pill'?: string
}

/** Glass pill chrome shared by the public nav groups. */
export function NavPill({ children, padding = 'default', className, ...rest }: NavPillProps) {
  return (
    <div data-nav-pill={rest['data-nav-pill'] ?? 'true'} className={navPillClassName({ padding, className })}>
      {children}
    </div>
  )
}
