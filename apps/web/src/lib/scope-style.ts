import { PALETTE, type PalettePair } from '@/lib/palette'
import type { Scope } from '@/types/board'

const pair = (id: string): PalettePair => {
  const found = PALETTE.find(candidate => candidate.id === id)
  if (!found) throw new Error(`Unknown palette pair "${id}"`)
  return found
}

/** Scope chips use fixed palette pairs, so a scope looks the same on every card. */
export const SCOPE_PAIRS: Record<Scope, PalettePair> = {
  administrative: pair('plum'),
  accounting: pair('mint'),
}
