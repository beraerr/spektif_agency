'use client'

import type { ReactNode } from 'react'
import { motion, type Variants } from 'motion/react'
import { useMotionPreference } from '@/hooks/use-motion-preference'

const STAGGER_S = 0.05
const DURATION_S = 0.32
const EASE = [0.22, 1, 0.36, 1] as const

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: STAGGER_S } },
}

const item: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: DURATION_S, ease: EASE } },
}

interface StaggerProps {
  children: ReactNode
  className?: string
}

/** Entrance of a section: its `StaggerItem` children fade in and rise 8px, 50 ms apart (about 0.4 s in total). */
export function Stagger({ children, className }: StaggerProps) {
  const { reduced } = useMotionPreference()
  return (
    <motion.div className={className} variants={container} initial={reduced ? false : 'hidden'} animate="show">
      {children}
    </motion.div>
  )
}

export function StaggerItem({ children, className, as = 'div' }: StaggerProps & { as?: 'div' | 'li' }) {
  const Component = as === 'li' ? motion.li : motion.div
  return (
    <Component className={className} variants={item}>
      {children}
    </Component>
  )
}
