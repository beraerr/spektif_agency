'use client'

import { useEffect, useRef, useState } from 'react'
import { useMotionPreference } from '@/hooks/use-motion-preference'

const DURATION_MS = 900

const easeOutCubic = (progress: number): number => 1 - (1 - progress) ** 3

/**
 * Counts from 0 up to `target` once, the first time a real value is available (`ready`). Later changes of the
 * live data update the number directly instead of replaying the animation. Reduced motion shows the value at once.
 */
export function useCountUp(target: number, ready: boolean): number {
  const { reduced } = useMotionPreference()
  const [value, setValue] = useState(0)
  const finished = useRef(false)

  useEffect(() => {
    if (!ready) return
    if (reduced || finished.current) {
      setValue(target)
      return
    }
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / DURATION_MS)
      setValue(Math.round(target * easeOutCubic(progress)))
      if (progress < 1) frame = requestAnimationFrame(tick)
      else finished.current = true
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, ready, reduced])

  return value
}
