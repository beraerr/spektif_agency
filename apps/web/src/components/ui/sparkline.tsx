'use client'

import { useId } from 'react'
import { Area, AreaChart, ResponsiveContainer, YAxis } from 'recharts'
import { useMotionPreference } from '@/hooks/use-motion-preference'

export interface SparkPoint {
  label: string
  value: number
}

interface SparklineProps {
  data: SparkPoint[]
  /** Stroke and gradient stops; CSS colours, usually `var(--brand-from)` / `var(--brand-to)`. */
  from?: string
  to?: string
  height?: number
  className?: string
}

/** A small area chart with a gradient fill. Animation is off when the user prefers reduced motion. */
export function Sparkline({
  data,
  from = 'var(--brand-from)',
  to = 'var(--brand-to)',
  height = 48,
  className,
}: SparklineProps) {
  const { reduced } = useMotionPreference()
  const id = useId().replace(/:/g, '')
  const fill = `spark-fill-${id}`
  const stroke = `spark-stroke-${id}`

  return (
    <div className={className} style={{ height }} aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={from} stopOpacity={0.45} />
              <stop offset="100%" stopColor={to} stopOpacity={0} />
            </linearGradient>
            <linearGradient id={stroke} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={from} />
              <stop offset="100%" stopColor={to} />
            </linearGradient>
          </defs>
          <YAxis hide domain={[0, 'auto']} />
          <Area
            type="monotone"
            dataKey="value"
            stroke={`url(#${stroke})`}
            strokeWidth={2}
            fill={`url(#${fill})`}
            isAnimationActive={!reduced}
            animationDuration={900}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
