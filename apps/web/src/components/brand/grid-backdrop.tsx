'use client'

import { cn } from '@/lib/utils'
import { usePrefersReducedMotion } from '@/hooks/use-prefers-reduced-motion'

type GridBackdropProps = {
  className?: string
}

/**
 * Full-bleed field fixed behind the whole page (so the green continues while scrolling). Soft elliptical
 * radial glows — no hard edges, no tiling seams. Uses a fixed-position layer (not `background-attachment:
 * fixed`) so iOS Safari keeps the wash in place. Drift is off when the user prefers reduced motion.
 */
export function GridBackdrop({ className }: GridBackdropProps) {
  const reduceMotion = usePrefersReducedMotion()

  return (
    <div
      aria-hidden
      data-reduced-motion={reduceMotion ? 'true' : 'false'}
      className={cn(
        'pointer-events-none fixed inset-0 z-0 overflow-hidden bg-background',
        className
      )}
    >
      <div className="absolute inset-0 bg-surface-sunk" />

      {/*
        One oversized lights layer (like AppBackdrop): multiple soft ellipses that blend in the centre.
        Separate circular divs used to leave a hard vertical seam on narrow phones.
      */}
      <div
        className={cn(
          'absolute inset-[-20%]',
          !reduceMotion && 'animate-grid-drift'
        )}
        style={{
          backgroundImage: [
            'radial-gradient(ellipse 70% 55% at 12% 18%, var(--grid-glow-green) 0%, transparent 72%)',
            'radial-gradient(ellipse 68% 58% at 88% 22%, var(--grid-glow-green) 0%, transparent 72%)',
            'radial-gradient(ellipse 90% 50% at 50% 42%, color-mix(in srgb, var(--grid-glow-green) 55%, transparent) 0%, transparent 70%)',
            'radial-gradient(ellipse 75% 55% at 70% 88%, color-mix(in srgb, hsl(var(--brand-indigo)) 22%, transparent) 0%, transparent 72%)',
            'radial-gradient(ellipse 80% 50% at 20% 92%, color-mix(in srgb, var(--grid-glow-green) 40%, transparent) 0%, transparent 75%)',
          ].join(', '),
        }}
      />

      <div
        className="absolute inset-0"
        style={{
          backgroundImage: 'var(--noise)',
          backgroundSize: '160px 160px',
          opacity: 'calc(var(--noise-opacity) * 0.6)',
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
                strokeWidth="0.06"
                style={{ strokeOpacity: 'var(--grid-line-opacity)' }}
              />
              <circle
                cx="0"
                cy="0"
                r="0.16"
                fill="hsl(var(--foreground))"
                style={{ fillOpacity: 'var(--grid-dot-opacity)' }}
              />
            </pattern>
          </defs>
          <rect width="100" height="100" fill="url(#spektif-grid)" />
        </svg>
      </div>

      {/* Soften toward the page bottom without cutting the green wash short. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(to bottom, transparent 58%, hsl(var(--background) / 0.45) 100%)',
        }}
      />
    </div>
  )
}
