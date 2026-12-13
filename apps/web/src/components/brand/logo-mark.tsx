'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { BRAND_MARK } from '@/lib/brand-assets'
import { usePrefersReducedMotion } from '@/hooks/use-prefers-reduced-motion'
import { config } from '@/lib/config'

type LogoMarkProps = {
  className?: string
  size?: number
  alt?: string
  /** When false, only the mark is shown (no product name). */
  showWordmark?: boolean
}

const MAX_TILT_DEG = 10

/**
 * Transparent Spektif S with a gentle pointer-following 3D tilt and soft glow.
 * Tilt is skipped on touch devices and when reduced motion is preferred.
 */
export function LogoMark({
  className,
  size = 88,
  alt,
  showWordmark = false,
}: LogoMarkProps) {
  const reduceMotion = usePrefersReducedMotion()
  const [canTilt, setCanTilt] = useState(false)
  const [tilt, setTilt] = useState({ x: 0, y: 0 })
  const frame = useRef<number | null>(null)
  const resolvedAlt = alt ?? config.productName
  // Pick a source at least 2× the display size when available.
  const src =
    size <= 32 ? BRAND_MARK[64] : size <= 64 ? BRAND_MARK[128] : size <= 128 ? BRAND_MARK[256] : BRAND_MARK[512]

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
          className="h-full w-full transition-transform duration-150 ease-out"
          style={{
            transform: canTilt
              ? `rotateX(${tilt.x.toFixed(2)}deg) rotateY(${tilt.y.toFixed(2)}deg)`
              : undefined,
            filter: 'drop-shadow(0 0 28px var(--accent-glow))',
          }}
        >
          <Image
            src={src}
            alt={resolvedAlt}
            width={size * 2}
            height={size * 2}
            priority
            className="h-full w-full object-contain"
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
