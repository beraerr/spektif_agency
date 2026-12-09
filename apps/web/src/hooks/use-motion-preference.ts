'use client'

import { usePrefersReducedMotion } from '@/hooks/use-prefers-reduced-motion'

export interface MotionPreference {
  /** True when the user asked for less motion (OS setting); also true until the preference is known. */
  reduced: boolean
}

/**
 * The one place components ask "may I animate?": backdrop drift, pointer spotlight, count-up, entrance and
 * layout animations all read this. It builds on the OS preference; `MotionProvider` hands the same value to `motion`.
 */
export function useMotionPreference(): MotionPreference {
  return { reduced: usePrefersReducedMotion() }
}
