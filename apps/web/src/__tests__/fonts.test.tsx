import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ReactElement, ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { create as createFontkit, type Font } from 'fontkit'
import {
  DISPLAY_COVERAGE_SAMPLE,
  DISPLAY_FONT_FILES,
} from '@/fonts'

vi.mock('next/font/local', () => ({
  default: (options: { variable: string }) => ({
    variable: options.variable.replace(/^--/, 'fv-'),
    className: 'font-class',
  }),
}))
vi.mock('next-intl/server', () => ({
  getMessages: async () => ({}),
  getTranslations: async () => (key: string) => key,
}))
vi.mock('@/components/providers/session-provider', () => ({
  NextAuthProvider: ({ children }: { children: ReactNode }) => children,
}))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('notFound') } }))

const FAMILIES = ['body', 'ui', 'display'] as const
const FONTS_DIR = join(__dirname, '../fonts')

describe('self-hosted fonts', () => {
  it('the root layout puts every font variable on <body>', async () => {
    const { default: LocaleLayout } = await import('@/app/[locale]/layout')
    const html = (await LocaleLayout({
      children: null,
      params: { locale: 'tr' },
    })) as ReactElement<{ children: ReactElement<{ className: string }> }>
    const className = html.props.children.props.className
    for (const family of FAMILIES) {
      expect(className).toContain(`fv-font-${family}`)
    }
    expect(className).toContain('font-body')
    // One family per font — no separate latin / latin-ext variables.
    expect(className).not.toContain('fv-font-display-latin')
    expect(className).not.toContain('fv-font-body-latin-ext')
  })

  it('the display family files cover Turkish and Polish letters', () => {
    const missing: string[] = []
    const fonts = DISPLAY_FONT_FILES.map((file) => openSingleFont(file))

    for (const char of DISPLAY_COVERAGE_SAMPLE) {
      const code = char.codePointAt(0)
      if (code === undefined) continue
      const found = fonts.some((font) => font.glyphForCodePoint(code).id !== 0)
      if (!found) missing.push(char)
    }

    expect(missing).toEqual([])
  })
})

function openSingleFont(file: string): Font {
  const opened = createFontkit(readFileSync(join(FONTS_DIR, file)))
  if ('fonts' in opened) {
    throw new Error(`Expected a single font for ${file}, got a collection`)
  }
  return opened
}
