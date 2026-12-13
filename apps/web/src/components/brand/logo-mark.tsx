'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { BRAND_ICON, BRAND_LOGO_BADGE } from '@/lib/brand-assets'
import { usePrefersReducedMotion } from '@/hooks/use-prefers-reduced-motion'
import { config } from '@/lib/config'

type LogoMarkProps = {
  className?: string
  size?: number
  alt?: string
  /** When false, only the mark is shown (no product name). */
  showWordmark?: boolean
  /** `icon` is the transparent S mark; `badge` is the full circular brand badge. */
  variant?: 'icon' | 'badge'
}

const MAX_TILT_DEG = 10

/**
 * Brand mark with a gentle pointer-following 3D tilt and soft glow.
 * Tilt is skipped on touch devices and when reduced motion is preferred.
 */
export function LogoMark({
  className,
  size = 88,
  alt,
  showWordmark = false,
  variant = 'icon',
}: LogoMarkProps) {
  const reduceMotion = usePrefersReducedMotion()
  const [canTilt, setCanTilt] = useState(false)
  const [tilt, setTilt] = useState({ x: 0, y: 0 })
  const frame = useRef<number | null>(null)
  const resolvedAlt = alt ?? config.productName
  const src = variant === 'badge' ? BRAND_LOGO_BADGE : BRAND_ICON
  const rounded = variant === 'badge' ? 'rounded-full' : 'rounded-[22%]'

  useEffect(() => {
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)')
    const sync = () => setCanTilt(finePointer.matches && !reduceMotion)
    sync()
    finePointer.addEventListener('change', sync)
    return () => finePointer.removeEventListener('change', sync)
  }, [reduceMotion])

  useEffect(() => {
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current)
    }
  }, [])

  const onMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!canTilt) return
    const rect = event.currentTarget.getBoundingClientRect()
    const px = (event.clientX - rect.left) / rect.width
    const py = (event.clientY - rect.top) / rect.height
    const next = {
      x: (0.5 - py) * MAX_TILT_DEG * 2,
      y: (px - 0.5) * MAX_TILT_DEG * 2,
    }
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => setTilt(next))
  }

  const onLeave = () => {
    if (!canTilt) return
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => setTilt({ x: 0, y: 0 }))
  }

  return (
    <div
      className={cn('inline-flex flex-col items-center gap-3', className)}
      data-reduced-motion={reduceMotion ? 'true' : 'false'}
      data-tilt={canTilt ? 'true' : 'false'}
    >
      <div
        className="relative"
        style={{ width: size, height: size, perspective: 600 }}
        onMouseMove={onMove}
        onMouseLeave={onLeave}
      >
        <div
          className={`h-full w-full ${rounded} transition-transform duration-150 ease-out`}
          style={{
            transform: canTilt
              ? `rotateX(${tilt.x.toFixed(2)}deg) rotateY(${tilt.y.toFixed(2)}deg)`
              : undefined,
            boxShadow: `0 0 0 1px var(--glass-edge), 0 0 36px var(--accent-glow)`,
          }}
        >
          <Image
            src={src}
            alt={resolvedAlt}
            width={size}
            height={size}
            priority
            className={`h-full w-full ${rounded} object-contain`}
          />
        </div>
      </div>
      {showWordmark ? (
        <span className="font-display text-2xl font-bold tracking-[-0.01em] text-foreground">
          {config.productName}
        </span>
      ) : null}
    </div>
  )
}
