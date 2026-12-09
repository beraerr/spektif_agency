'use client'

import { useCountUp } from '@/hooks/use-count-up'
import { useFormat } from '@/hooks/use-format'

interface CountUpProps {
  value: number
  /** False while the data is still loading: nothing is shown as a number yet. */
  ready?: boolean
  className?: string
}

/** A number that counts up once, the first time it has a real value. */
export function CountUp({ value, ready = true, className }: CountUpProps) {
  const format = useFormat()
  const shown = useCountUp(value, ready)
  return (
    <span className={className} data-count-target={ready ? value : undefined}>
      {format.number(shown)}
    </span>
  )
}
