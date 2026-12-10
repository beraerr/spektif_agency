'use client'

import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'
import { useSpotlight } from '@/hooks/use-spotlight'

const glassCardVariants = cva('glass-card', {
  variants: {
    variant: {
      default: '',
      raised: 'glass-card--raised',
      interactive: 'glass-card--interactive',
    },
  },
  defaultVariants: { variant: 'default' },
})

export interface GlassCardProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof glassCardVariants> {}

/**
 * Translucent surface with backdrop blur, a 1px gradient border and layered shadow.
 * `interactive` lifts on hover and, on fine pointers without reduced motion, lights up around the cursor.
 */
const GlassCard = React.forwardRef<HTMLDivElement, GlassCardProps>(
  ({ className, variant, onPointerEnter, onPointerLeave, onPointerMove, ...props }, ref) => {
    const interactive = variant === 'interactive'
    const spotlight = useSpotlight<HTMLDivElement>(interactive)
    // The move handler (and its work) exists only while the pointer is over the card.
    const [hovering, setHovering] = React.useState(false)
    const tracking = spotlight.active && hovering

    return (
      <div
        ref={ref}
        data-variant={variant ?? 'default'}
        data-spotlight={interactive ? (spotlight.active ? 'on' : 'off') : undefined}
        className={cn(glassCardVariants({ variant }), className)}
        onPointerEnter={spotlight.active ? (event) => {
          onPointerEnter?.(event)
          if (event.pointerType !== 'touch') setHovering(true)
        } : onPointerEnter}
        onPointerLeave={spotlight.active ? (event) => {
          onPointerLeave?.(event)
          setHovering(false)
        } : onPointerLeave}
        onPointerMove={tracking ? (event) => {
          onPointerMove?.(event)
          spotlight.onPointerMove(event)
        } : onPointerMove}
        {...props}
      />
    )
  }
)
GlassCard.displayName = 'GlassCard'

export { GlassCard, glassCardVariants }
