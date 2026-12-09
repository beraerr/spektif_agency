'use client'

import { cn } from '@/lib/utils'
import { usePrefersReducedMotion } from '@/hooks/use-prefers-reduced-motion'

type GridBackdropProps = {
  className?: string
}

/**
 * Full-bleed dark field with a perspective grid, intersection markers and soft glows.
 * Pure CSS/SVG — no WebGL. Drift is disabled when the user prefers reduced motion.
 */
export function GridBackdrop({ className }: GridBackdropProps) {
  const reduceMotion = usePrefersReducedMotion()

  return (
    <div
      aria-hidden
      data-reduced-motion={reduceMotion ? 'true' : 'false'}
      className={cn(
        'pointer-events-none absolute inset-0 overflow-hidden bg-background',
        className
      )}
    >
      <div className="absolute inset-0 bg-surface-sunk" />

      <div
        className="absolute -left-1/4 top-[-10%] h-[70%] w-[70%] rounded-full opacity-70"
        style={{
          background:
            'radial-gradient(circle at center, var(--accent-glow) 0%, transparent 68%)',
        }}
      />
      <div
        className="absolute -right-1/5 bottom-[-15%] h-[65%] w-[65%] rounded-full opacity-50"
        style={{
          background:
            'radial-gradient(circle at center, color-mix(in srgb, hsl(var(--brand-indigo)) 28%, transparent) 0%, transparent 70%)',
        }}
      />

      <div
        className={cn(
          'absolute left-1/2 top-[42%] h-[160%] w-[180%] -translate-x-1/2 -translate-y-1/2',
          !reduceMotion && 'animate-grid-drift'
        )}
        style={{
          transformOrigin: '50% 40%',
          perspective: '900px',
        }}
      >
        <svg
          className="h-full w-full origin-center"
          style={{ transform: 'rotateX(62deg) scale(1.35)' }}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <defs>
            <pattern
              id="spektif-grid"
              width="4"
              height="4"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 4 0 L 0 0 0 4"
                fill="none"
                stroke="hsl(var(--foreground))"
                strokeOpacity="0.08"
                strokeWidth="0.08"
              />
              <circle cx="0" cy="0" r="0.18" fill="hsl(var(--foreground))" fillOpacity="0.22" />
            </pattern>
          </defs>
          <rect width="100" height="100" fill="url(#spektif-grid)" />
        </svg>
      </div>

      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(to bottom, transparent 45%, hsl(var(--background)) 92%)',
        }}
      />
    </div>
  )
}
