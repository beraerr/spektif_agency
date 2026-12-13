import {
  BOARD_BACKGROUND_GRADIENT_IDS,
  BOARD_BACKGROUND_PRESET_IDS,
  gradientBackgroundValue,
  parseGradientBackground,
  parsePresetBackground,
  presetBackgroundValue,
  type BoardBackgroundGradientId,
  type BoardBackgroundPresetId,
} from '@spektif/shared/board-backgrounds'
import { gradientOf, paletteFor, PALETTE, type PalettePair } from '@/lib/palette'

/**
 * The one place that lists built-in board covers. Labels are translation keys under
 * `boards.background.presetLabels.<id>`. Prefer the WebP copy when both exist.
 */
export const BOARD_BACKGROUND_PRESETS: readonly {
  id: BoardBackgroundPresetId
  /** Public path under `/backgrounds/`. */
  src: string
  value: string
}[] = [
  { id: 'aurora-green', src: '/backgrounds/aurora-green.webp', value: presetBackgroundValue('aurora-green') },
  { id: 'indigo-night', src: '/backgrounds/indigo-night.webp', value: presetBackgroundValue('indigo-night') },
  { id: 'ember-dusk', src: '/backgrounds/ember-dusk.webp', value: presetBackgroundValue('ember-dusk') },
  { id: 'mint-morning', src: '/backgrounds/mint-morning.webp', value: presetBackgroundValue('mint-morning') },
  { id: 'landscape', src: '/backgrounds/landscape.webp', value: presetBackgroundValue('landscape') },
  { id: 'software', src: '/backgrounds/software.webp', value: presetBackgroundValue('software') },
]

export const BOARD_BACKGROUND_GRADIENTS: readonly {
  id: BoardBackgroundGradientId
  pair: PalettePair
  value: string
}[] = BOARD_BACKGROUND_GRADIENT_IDS.map((id) => {
  const pair = PALETTE.find((candidate) => candidate.id === id)
  if (!pair) throw new Error(`Palette pair "${id}" is missing`)
  return { id, pair, value: gradientBackgroundValue(id) }
})

/** What a board cover resolves to for rendering. */
export type ResolvedBoardBackground =
  | { kind: 'image'; src: string }
  | { kind: 'gradient'; css: string; pair: PalettePair }
  | { kind: 'none' }

const presetsById = new Map(BOARD_BACKGROUND_PRESETS.map((preset) => [preset.id, preset]))

/**
 * Turns the stored `backgroundUrl` into something the tile and the board page can paint.
 * Unknown values fall back to the board's palette gradient so a bad seed never blanks the UI.
 */
export function resolveBoardBackground(
  backgroundUrl: string | null | undefined,
  boardId: string
): ResolvedBoardBackground {
  if (!backgroundUrl) {
    const pair = paletteFor(boardId)
    return { kind: 'gradient', css: gradientOf(pair), pair }
  }
  const presetId = parsePresetBackground(backgroundUrl)
  if (presetId) {
    const preset = presetsById.get(presetId)
    return preset ? { kind: 'image', src: preset.src } : { kind: 'none' }
  }
  const gradientId = parseGradientBackground(backgroundUrl)
  if (gradientId) {
    const entry = BOARD_BACKGROUND_GRADIENTS.find((candidate) => candidate.id === gradientId)
    return entry
      ? { kind: 'gradient', css: gradientOf(entry.pair), pair: entry.pair }
      : { kind: 'none' }
  }
  if (/^https?:\/\//.test(backgroundUrl)) {
    return { kind: 'image', src: backgroundUrl }
  }
  return { kind: 'none' }
}

export { BOARD_BACKGROUND_PRESET_IDS }

/** Soft dark veil over a photo so title and controls keep AA contrast. */
export const BOARD_BACKGROUND_OVERLAY =
  'linear-gradient(to top, rgba(5,7,11,0.82) 0%, rgba(5,7,11,0.35) 55%, rgba(5,7,11,0.2) 100%)'
