'use client'

import type { ReactNode } from 'react'
import { MotionConfig } from 'motion/react'
import { useMotionPreference } from '@/hooks/use-motion-preference'

/** Makes every `motion` component follow the same preference as the hand-written animations. */
export function MotionProvider({ children }: { children: ReactNode }) {
  const { reduced } = useMotionPreference()
  return <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>{children}</MotionConfig>
}
