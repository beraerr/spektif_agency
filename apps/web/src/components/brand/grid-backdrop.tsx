'use client'

import { cn } from '@/lib/utils'
import { usePrefersReducedMotion } from '@/hooks/use-prefers-reduced-motion'

type GridBackdropProps = {
  className?: string
}

/**
 * Full-bleed field, fixed behind the whole page (so it never ends with the hero when the page scrolls), with a fine perspective grid, intersection markers and soft green glows on the left and the
 * right (large radius, no hard edge; a faint noise layer keeps the gradients free of banding). Pure CSS/SVG — no WebGL. Drift is disabled when the user prefers reduced motion.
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

      {/* Green light on both sides. Large radius, no hard edge; the colour comes from --grid-glow-green (stronger in dark). */}
      <div
        className="absolute -left-1/4 top-[-10%] h-[70%] w-[70%] rounded-full"
        style={{
          background: 'radial-gradient(circle at center, var(--grid-glow-green) 0%, transparent 68%)',
        }}
      />
      <div
        className="absolute -right-1/4 top-[-5%] h-[70%] w-[70%] rounded-full"
        style={{
          background: 'radial-gradient(circle at center, var(--grid-glow-green) 0%, transparent 68%)',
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

      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(to bottom, transparent 50%, hsl(var(--background) / 0.85) 100%)',
        }}
      />
    </div>
  )
}
