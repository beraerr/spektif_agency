import { useId, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { PALETTE } from '@/lib/palette'

type Illustration = 'boards' | 'deadlines' | 'activity' | 'tasks'

const PAIR_OF: Record<Illustration, string> = { boards: 'mint', deadlines: 'ice', activity: 'indigo', tasks: 'amber' }

/** Abstract shapes drawn from the palette gradients; no stock images. */
function Artwork({ kind }: { kind: Illustration }) {
  const id = useId().replace(/:/g, '')
  const main = PALETTE.find((pair) => pair.id === PAIR_OF[kind])
  const accent = PALETTE.find((pair) => pair.id === 'plum')
  if (!main || !accent) throw new Error('Palette is missing the pairs the empty state uses')
  return (
    <svg viewBox="0 0 160 112" className="h-28 w-40" aria-hidden>
      <defs>
        <linearGradient id={`${id}-a`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={main.from} />
          <stop offset="100%" stopColor={main.to} />
        </linearGradient>
        <linearGradient id={`${id}-b`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor={accent.from} />
          <stop offset="100%" stopColor={accent.to} />
        </linearGradient>
        <radialGradient id={`${id}-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={main.to} stopOpacity="0.35" />
          <stop offset="100%" stopColor={main.to} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="80" cy="60" rx="78" ry="48" fill={`url(#${id}-glow)`} />
      {kind === 'boards' ? (
        <>
          <rect x="22" y="24" width="30" height="64" rx="9" fill={`url(#${id}-a)`} opacity="0.9" />
          <rect x="62" y="18" width="30" height="76" rx="9" fill={`url(#${id}-b)`} opacity="0.85" />
          <rect x="102" y="30" width="30" height="52" rx="9" fill={`url(#${id}-a)`} opacity="0.6" />
        </>
      ) : null}
      {kind === 'deadlines' ? (
        <>
          <circle cx="80" cy="56" r="36" fill="none" stroke={`url(#${id}-a)`} strokeWidth="8" opacity="0.9" />
          <path d="M80 36 V58 L96 68" fill="none" stroke={`url(#${id}-b)`} strokeWidth="7" strokeLinecap="round" />
        </>
      ) : null}
      {kind === 'activity' ? (
        <>
          <path d="M34 30 V84" stroke={`url(#${id}-a)`} strokeWidth="4" strokeLinecap="round" opacity="0.7" />
          <circle cx="34" cy="30" r="9" fill={`url(#${id}-a)`} />
          <circle cx="34" cy="58" r="9" fill={`url(#${id}-b)`} />
          <circle cx="34" cy="84" r="9" fill={`url(#${id}-a)`} opacity="0.7" />
          <rect x="54" y="24" width="78" height="12" rx="6" fill={`url(#${id}-a)`} opacity="0.55" />
          <rect x="54" y="52" width="56" height="12" rx="6" fill={`url(#${id}-b)`} opacity="0.55" />
          <rect x="54" y="78" width="68" height="12" rx="6" fill={`url(#${id}-a)`} opacity="0.35" />
        </>
      ) : null}
      {kind === 'tasks' ? (
        <>
          <rect x="30" y="22" width="100" height="22" rx="11" fill={`url(#${id}-a)`} opacity="0.85" />
          <rect x="30" y="50" width="100" height="22" rx="11" fill={`url(#${id}-b)`} opacity="0.7" />
          <rect x="30" y="78" width="64" height="22" rx="11" fill={`url(#${id}-a)`} opacity="0.45" />
        </>
      ) : null}
    </svg>
  )
}

interface EmptyStateProps {
  illustration: Illustration
  title: string
  description?: string
  action?: ReactNode
  className?: string
}

/** The empty state of a list or section: a small gradient illustration, a title, a hint and an optional action. */
export function EmptyState({ illustration, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center px-4 py-8 text-center', className)}>
      <Artwork kind={illustration} />
      <p className="type-h3 mt-4 text-foreground">{title}</p>
      {description ? <p className="type-small mt-1 max-w-xs text-foreground-3">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}
