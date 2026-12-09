import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

type EyebrowProps = {
  children: ReactNode
  className?: string
  as?: 'p' | 'span' | 'div'
}

/** Small uppercase label with tracking, matching the agency "eyebrow" style. */
export function Eyebrow({ children, className, as: Tag = 'p' }: EyebrowProps) {
  return (
    <Tag
      className={cn(
        'font-ui text-[0.7rem] font-medium uppercase tracking-[0.28em] text-accent-text',
        className
      )}
    >
      {children}
    </Tag>
  )
}
