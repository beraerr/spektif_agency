'use client'

import { cn } from '@/lib/utils'
import { useMotionPreference } from '@/hooks/use-motion-preference'

/**
 * The panel background: never flat. Three very soft radial lights (indigo, teal, green) drift slowly
 * (transform only, 60-90 s loops) over the base colour, with an almost invisible noise layer against banding.
 * The drift is off when the user prefers reduced motion.
 */
export function AppBackdrop({ className }: { className?: string }) {
  const { reduced } = useMotionPreference()
  return (
    <div
      aria-hidden
      data-motion={reduced ? 'off' : 'on'}
      className={cn('app-backdrop', className)}
    >
      <div className="app-backdrop__blob app-backdrop__blob--indigo" />
      <div className="app-backdrop__blob app-backdrop__blob--teal" />
      <div className="app-backdrop__blob app-backdrop__blob--green" />
      <div className="app-backdrop__noise" />
    </div>
  )
}
