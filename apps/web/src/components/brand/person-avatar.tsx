import { cn } from '@/lib/utils'
import { initialsOf } from '@/lib/people'
import { INK, gradientOf, paletteFor } from '@/lib/palette'

const SIZES = {
  sm: 'size-7 text-[0.6875rem]',
  md: 'size-9 text-xs',
  lg: 'size-11 text-sm',
} as const

interface PersonAvatarProps {
  /** Stable user id: picks the gradient, so a person keeps their colour everywhere. */
  id: string
  name: string
  size?: keyof typeof SIZES
  className?: string
  title?: string
}

/** Initials on the person's palette gradient, inside a gradient ring that lifts slightly on hover. */
export function PersonAvatar({ id, name, size = 'md', className, title }: PersonAvatarProps) {
  const pair = paletteFor(id)
  return (
    <span
      title={title ?? name}
      className={cn(
        'avatar-ring inline-flex shrink-0 transition-transform duration-200 hover:-translate-y-0.5 hover:scale-105 motion-reduce:transition-none motion-reduce:hover:transform-none',
        className
      )}
    >
      <span
        className={cn(
          'inline-flex items-center justify-center rounded-full border-2 border-background font-ui font-semibold',
          SIZES[size]
        )}
        style={{ background: gradientOf(pair), color: INK[pair.ink] }}
      >
        {initialsOf(name)}
      </span>
    </span>
  )
}
