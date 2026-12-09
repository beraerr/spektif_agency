'use client'

import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { useMotionPreference } from '@/hooks/use-motion-preference'

/**
 * Pointer-following spotlight: writes the cursor position into `--spot-x` / `--spot-y` of the element
 * (the CSS draws the radial gradient), at most once per animation frame. Touch pointers and reduced motion
 * never write anything.
 */
export function useSpotlight<T extends HTMLElement>(enabled: boolean) {
  const { reduced } = useMotionPreference()
  const active = enabled && !reduced
  const frame = useRef<number | null>(null)
  const pending = useRef<{ target: T; x: number; y: number } | null>(null)

  useEffect(() => {
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current)
    }
  }, [])

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<T>) => {
      if (!active || event.pointerType === 'touch') return
      const target = event.currentTarget
      const rect = target.getBoundingClientRect()
      pending.current = { target, x: event.clientX - rect.left, y: event.clientY - rect.top }
      if (frame.current !== null) return
      frame.current = requestAnimationFrame(() => {
        frame.current = null
        const next = pending.current
        if (!next) return
        next.target.style.setProperty('--spot-x', `${next.x}px`)
        next.target.style.setProperty('--spot-y', `${next.y}px`)
      })
    },
    [active]
  )

  return { active, onPointerMove }
}
