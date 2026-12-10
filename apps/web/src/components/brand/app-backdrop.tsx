'use client'

import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import { useMotionPreference } from '@/hooks/use-motion-preference'

/**
 * The panel background: never flat. One layer holding three very soft lights (indigo, teal, green) drifts slowly
 * (transform only, an 80 s loop) over the base colour, with an almost invisible noise layer against banding.
 * The drift is off when the user prefers reduced motion and paused while the tab is hidden.
 */
export function AppBackdrop({ className }: { className?: string }) {
  const { reduced } = useMotionPreference()
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    const update = () => setHidden(document.hidden)
    update()
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])

  return (
    <div
      aria-hidden
      data-motion={reduced ? 'off' : 'on'}
      data-paused={hidden ? 'true' : 'false'}
      className={cn('app-backdrop', className)}
    >
      <div className="app-backdrop__lights" />
      <div className="app-backdrop__noise" />
    </div>
  )
}
