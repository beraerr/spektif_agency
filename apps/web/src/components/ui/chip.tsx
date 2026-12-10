import * as React from 'react'
import { cn } from '@/lib/utils'
import { INK, PALETTE, gradientOf, type PalettePair } from '@/lib/palette'

const pairById = (id: string): PalettePair => {
  const pair = PALETTE.find((candidate) => candidate.id === id)
  if (!pair) throw new Error(`Unknown palette pair "${id}"`)
  return pair
}

/** State chips: a gradient fill whose ink was checked against both stops (see design-contrast.ts). */
const TONES = {
  success: { background: gradientOf(pairById('mint')), color: INK.dark },
  info: { background: gradientOf(pairById('ice')), color: INK.dark },
  warning: { background: gradientOf(pairById('amber')), color: INK.dark },
  danger: { background: 'linear-gradient(135deg, #e11d48, #b91c1c)', color: INK.light },
  brand: { background: gradientOf(pairById('indigo')), color: INK.light },
} as const

export type ChipTone = keyof typeof TONES | 'neutral'

/** The gradient and ink of a state tone, for elements that are not a `Chip` but must look like one (calendar entries). */
export function chipToneStyle(tone: keyof typeof TONES): { background: string; color: string } {
  return TONES[tone]
}

export interface ChipProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: ChipTone
  /** A palette pair (e.g. from `paletteFor(id)`) overrides the tone. */
  pair?: PalettePair
}

const base =
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-ui text-xs font-semibold leading-5 transition-transform duration-150 motion-reduce:transition-none'

/** Small pill for states, scopes and categories. */
export function Chip({ tone = 'neutral', pair, className, style, ...props }: ChipProps) {
  if (pair) {
    return (
      <span
        className={cn(base, 'hover:-translate-y-px motion-reduce:hover:translate-y-0', className)}
        style={{ background: gradientOf(pair), color: INK[pair.ink], ...style }}
        {...props}
      />
    )
  }
  if (tone === 'neutral') {
    return (
      <span
        className={cn(base, 'border border-hairline bg-glass-hover text-foreground-2', className)}
        style={style}
        {...props}
      />
    )
  }
  const { background, color } = TONES[tone]
  return <span className={cn(base, className)} style={{ background, color, ...style }} {...props} />
}
