'use client'

import type { ReactNode } from 'react'
import dynamic from 'next/dynamic'
import type { LucideIcon } from 'lucide-react'
import { CountUp } from '@/components/ui/count-up'
import { GlassCard } from '@/components/ui/glass-card'
import type { SparkPoint } from '@/components/ui/sparkline'
import { cn } from '@/lib/utils'

const Sparkline = dynamic(
  () => import('@/components/ui/sparkline').then(mod => ({ default: mod.Sparkline })),
  { ssr: false }
)

export type KpiTone = 'brand' | 'cool' | 'warm'

const TONE_VARS: Record<KpiTone, { from: string; to: string; gradient: string }> = {
  brand: { from: 'var(--brand-from)', to: 'var(--brand-to)', gradient: 'var(--gradient-brand)' },
  cool: { from: 'var(--cool-from)', to: 'var(--cool-to)', gradient: 'var(--gradient-cool)' },
  warm: { from: 'var(--warm-from)', to: 'var(--warm-to)', gradient: 'var(--gradient-warm)' },
}

interface KpiTileProps {
  label: string
  value: number
  /** False while the live data is loading. */
  ready: boolean
  hint: string
  icon: LucideIcon
  tone?: KpiTone
  spark?: SparkPoint[]
  /** Shown instead of the number when the data could not be loaded. */
  error?: ReactNode
  className?: string
}

/** A headline number that counts up once, with an optional gradient sparkline of real data underneath. */
export function KpiTile({ label, value, ready, hint, icon: Icon, tone = 'brand', spark, error, className }: KpiTileProps) {
  const vars = TONE_VARS[tone]
  return (
    <GlassCard variant="raised" className={cn('flex min-h-[10.5rem] flex-col overflow-hidden', className)}>
      <div className="flex items-start justify-between gap-3 p-5 pb-0">
        <p className="type-eyebrow text-foreground-3">{label}</p>
        <span
          aria-hidden
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-inner text-primary-foreground shadow-layered"
          style={{ background: vars.gradient }}
        >
          <Icon className="size-4" />
        </span>
      </div>
      <div className="px-5 pt-3">
        {error ? (
          <p className="type-small text-foreground-2">{error}</p>
        ) : (
          <CountUp value={value} ready={ready} className="type-stat text-foreground" />
        )}
        <p className="type-small mt-1.5 text-foreground-3">{hint}</p>
      </div>
      {spark && !error ? (
        <Sparkline data={spark} from={vars.from} to={vars.to} height={52} className="mt-auto" />
      ) : (
        <div className="mt-auto h-5" />
      )}
    </GlassCard>
  )
}
