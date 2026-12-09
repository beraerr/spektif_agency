/**
 * The board / category palette: eight harmonious gradient pairs for board covers, scope chips, calendar
 * events and chart series. Each pair carries the ink (text colour) that reads on BOTH of its stops;
 * `__tests__/palette.test.ts` enforces a contrast ratio of at least 4.5 for every pair.
 */

export interface PalettePair {
  id: string
  from: string
  to: string
  /** `dark` ink for light stops, `light` ink for dark stops. */
  ink: 'dark' | 'light'
}

export const PALETTE: readonly PalettePair[] = [
  { id: 'mint', from: '#51b030', to: '#3fc8c0', ink: 'dark' },
  { id: 'ice', from: '#7fb2ff', to: '#b2edff', ink: 'dark' },
  { id: 'amber', from: '#f5b83d', to: '#fd5f0c', ink: 'dark' },
  { id: 'rose', from: '#ff8fb1', to: '#ffb4a2', ink: 'dark' },
  { id: 'indigo', from: '#350ffd', to: '#7c3aed', ink: 'light' },
  { id: 'plum', from: '#a21caf', to: '#6d28d9', ink: 'light' },
  { id: 'ocean', from: '#0f766e', to: '#1d4ed8', ink: 'light' },
  { id: 'ember', from: '#c2410c', to: '#be123c', ink: 'light' },
]

export const INK = { dark: '#05070b', light: '#ffffff' } as const

/** FNV-1a, 32 bit: stable across sessions and platforms, unlike anything based on array position. */
export function hashId(id: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** The same id always gets the same pair. */
export function paletteFor(id: string): PalettePair {
  return PALETTE[hashId(id) % PALETTE.length]
}

export function gradientOf(pair: PalettePair, angle = 135): string {
  return `linear-gradient(${angle}deg, ${pair.from}, ${pair.to})`
}
