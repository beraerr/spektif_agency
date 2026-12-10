'use client'

import { useCountUp } from '@/hooks/use-count-up'
import { useFormat } from '@/hooks/use-format'

interface CountUpProps {
  value: number
  /** False while the data is still loading: nothing is shown as a number yet. */
  ready?: boolean
  /** Formats the animated number; defaults to a plain locale number. */
  render?: (value: number) => string
  className?: string
}

/** A number that counts up once, the first time it has a real value. */
export function CountUp({ value, ready = true, render, className }: CountUpProps) {
  const format = useFormat()
  const shown = useCountUp(value, ready)
  return (
    <span className={className} data-count-target={ready ? value : undefined}>
      {render ? render(shown) : format.number(shown)}
    </span>
  )
}
