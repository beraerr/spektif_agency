'use client'

import { ArrowUpRight } from 'lucide-react'
import { Link } from '@/lib/navigation'
import { cn } from '@/lib/utils'
import { Eyebrow } from '@/components/brand/eyebrow'

type ActionCardProps = {
  eyebrow: string
  title: string
  description: string
  href?: string
  onClick?: () => void
  className?: string
  disabled?: boolean
  /** Accessible name. Defaults to the visible text (eyebrow, title and description) when omitted. */
  ariaLabel?: string
}

/**
 * Dark glass card with eyebrow, title, short copy and a hover-moving arrow.
 */
export function ActionCard({
  eyebrow,
  title,
  description,
  href,
  onClick,
  className,
  disabled = false,
  ariaLabel,
}: ActionCardProps) {
  // A heading inside a <button> is not valid content; buttons get a plain span with the same look.
  const Title = href ? 'h3' : 'span'
  const body = (
    <>
      <div className="flex items-start justify-between gap-4">
        <Eyebrow>{eyebrow}</Eyebrow>
        <ArrowUpRight
          className="size-5 shrink-0 text-foreground-2 transition-transform duration-300 group-hover:translate-x-1 group-hover:-translate-y-1 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0"
          aria-hidden
        />
      </div>
      <Title className="mt-5 block font-display text-xl font-semibold tracking-tight text-foreground md:text-2xl">
        {title}
      </Title>
      <span className="mt-2 line-clamp-2 block text-sm leading-relaxed text-foreground-2 md:text-[0.95rem]">
        {description}
      </span>
    </>
  )

  const classes = cn(
    'group relative block rounded-card border border-glass-ring bg-glass-fill p-5 text-left shadow-brand backdrop-blur-xl transition-[background-color,border-color,transform] duration-300',
    'hover:bg-glass-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    'motion-reduce:transition-none',
    disabled && 'pointer-events-none opacity-60',
    className
  )

  if (href) {
    return (
      <Link href={href} className={classes} aria-label={ariaLabel} aria-disabled={disabled || undefined}>
        {body}
      </Link>
    )
  }

  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={ariaLabel} className={classes}>
      {body}
    </button>
  )
}
