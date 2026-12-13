import fs from 'node:fs'
import path from 'node:path'
import { contrastRatio, hexToRgb, hslChannelsToRgb, over, type Rgb } from '@/lib/contrast'
import { INK, PALETTE } from '@/lib/palette'

/**
 * Reads the theme tokens out of globals.css and computes the contrast ratios of the text pairs the panels use.
 * Used by the design-system test and by `bun run report:contrast`; it is not part of the app bundle.
 */

export type Theme = 'light' | 'dark'

export interface ContrastRow {
  theme: Theme
  label: string
  ratio: number
  /** WCAG AA threshold for this kind of text. */
  minimum: number
}

const GLOBALS = path.resolve(__dirname, '../app/globals.css')

function blockOf(css: string, opener: RegExp): Map<string, string> {
  const start = css.search(opener)
  if (start < 0) throw new Error(`Selector ${String(opener)} not found in globals.css`)
  const end = css.indexOf('\n  }', start)
  const body = css.slice(start, end)
  const tokens = new Map<string, string>()
  for (const match of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) tokens.set(match[1], match[2].trim())
  return tokens
}

export function readTokens(): Record<Theme, Map<string, string>> {
  const css = fs.readFileSync(GLOBALS, 'utf8')
  return {
    light: blockOf(css, /:root,\s*\n\s*\.light\s*\{/),
    dark: blockOf(css, /\n\s*\.dark\s*\{/),
  }
}

function colour(tokens: Map<string, string>, name: string): Rgb {
  const value = tokens.get(name)
  if (value === undefined) throw new Error(`Token --${name} is not defined`)
  return value.startsWith('#') ? hexToRgb(value.slice(0, 7)) : hslChannelsToRgb(value)
}

export function contrastRows(): ContrastRow[] {
  const tokens = readTokens()
  const rows: ContrastRow[] = []
  for (const theme of ['light', 'dark'] as const) {
    const t = tokens[theme]
    const background = colour(t, 'background')
    const card = colour(t, 'card')
    const row = (label: string, ratio: number, minimum = 4.5) => rows.push({ theme, label, ratio, minimum })

    row('Body text on background', contrastRatio(colour(t, 'foreground'), background))
    row('Body text on card', contrastRatio(colour(t, 'foreground'), card))
    row('Secondary text on background', contrastRatio(colour(t, 'foreground-2'), background))
    row('Muted text on background', contrastRatio(colour(t, 'foreground-3'), background))
    row('Muted text on card', contrastRatio(colour(t, 'foreground-3'), card))
    row('Accent text (eyebrow) on background', contrastRatio(colour(t, 'accent-text'), background))

    // Sidebar glass + left scrim over each built-in board cover (WebP average colours).
    const shellFill = parseRgba(t.get('shell-glass-fill') ?? '')
    const scrimAlpha = Number(t.get('shell-scrim-alpha') ?? '0')
    for (const [presetId, approx] of BOARD_PRESET_AVERAGES) {
      const glassed = over(shellFill.rgb, shellFill.alpha, approx)
      const composite = scrimAlpha > 0 ? over(shellFill.rgb, scrimAlpha, glassed) : glassed
      row(`Body text on shell glass over ${presetId}`, contrastRatio(colour(t, 'foreground'), composite))
      row(`Secondary text on shell glass over ${presetId}`, contrastRatio(colour(t, 'foreground-2'), composite))
    }

    const primaryInk = colour(t, 'primary-foreground')
    row('Primary button text on gradient start', contrastRatio(primaryInk, colour(t, 'brand-from')))
    row('Primary button text on gradient end', contrastRatio(primaryInk, colour(t, 'brand-to')))
    row('Danger button text on gradient start', contrastRatio(hexToRgb('#ffffff'), colour(t, 'danger-from')))
    row('Danger button text on gradient end', contrastRatio(hexToRgb('#ffffff'), colour(t, 'danger-to')))
    row('Gradient text (greeting) start on background', contrastRatio(colour(t, 'text-grad-from'), background), 3)
    row('Gradient text (greeting) end on background', contrastRatio(colour(t, 'text-grad-to'), background), 3)

    for (const pair of PALETTE) {
      const ink = hexToRgb(INK[pair.ink])
      row(`Palette chip "${pair.id}" text on start`, contrastRatio(ink, hexToRgb(pair.from)))
      row(`Palette chip "${pair.id}" text on end`, contrastRatio(ink, hexToRgb(pair.to)))
    }
  }
  return rows
}

/** Convenience for callers that need the glass fill composited over the page background. */
export function glassOverBackground(theme: Theme): Rgb {
  const t = readTokens()[theme]
  const fill = t.get('glass-fill')
  if (fill === undefined) throw new Error('Token --glass-fill is not defined')
  const alpha = parseInt(fill.slice(7, 9), 16) / 255
  return over(hexToRgb(fill.slice(0, 7)), alpha, colour(t, 'background'))
}

function parseRgba(value: string): { rgb: Rgb; alpha: number } {
  const match = value.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i)
  if (!match) throw new Error(`Expected rgba() colour, got: ${value}`)
  return {
    rgb: [Number(match[1]), Number(match[2]), Number(match[3])],
    alpha: match[4] === undefined ? 1 : Number(match[4]),
  }
}

/**
 * Average RGB of each `/public/backgrounds/<id>.webp` (32×32 downsample). Keep in sync when
 * presets change; regenerate with a one-liner Pillow script if the assets are replaced.
 */
const BOARD_PRESET_AVERAGES: ReadonlyArray<readonly [string, Rgb]> = [
  ['aurora-green', [37, 74, 91]],
  ['indigo-night', [49, 68, 148]],
  ['ember-dusk', [113, 54, 87]],
  ['mint-morning', [201, 232, 236]],
  ['landscape', [122, 149, 156]],
  ['software', [4, 29, 10]],
]
