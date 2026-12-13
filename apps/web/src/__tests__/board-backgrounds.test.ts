import { describe, expect, it } from 'vitest'
import {
  BOARD_BACKGROUND_PRESETS,
  resolveBoardBackground,
} from '@/lib/board-backgrounds'

describe('BOARD_BACKGROUND_PRESETS', () => {
  it('lists every built-in cover from one config array', () => {
    expect(BOARD_BACKGROUND_PRESETS.map((preset) => preset.id)).toEqual([
      'aurora-green',
      'indigo-night',
      'ember-dusk',
      'mint-morning',
      'landscape',
      'software',
    ])
    for (const preset of BOARD_BACKGROUND_PRESETS) {
      expect(preset.src).toMatch(/^\/backgrounds\/.+\.webp$/)
      expect(preset.value).toBe(`preset:${preset.id}`)
    }
  })
})

describe('resolveBoardBackground', () => {
  it('resolves presets, gradients, uploaded URLs and a cleared cover', () => {
    expect(resolveBoardBackground('preset:landscape', 'board-1')).toEqual({
      kind: 'image',
      src: '/backgrounds/landscape.webp',
    })
    expect(resolveBoardBackground('gradient:mint', 'board-1').kind).toBe('gradient')
    expect(resolveBoardBackground('https://example.test/a.webp', 'board-1')).toEqual({
      kind: 'image',
      src: 'https://example.test/a.webp',
    })
    expect(resolveBoardBackground(null, 'board-1').kind).toBe('gradient')
    expect(resolveBoardBackground('preset:nope', 'board-1')).toEqual({ kind: 'none' })
  })
})
