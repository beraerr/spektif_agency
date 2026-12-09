import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { AppBackdrop } from '@/components/brand/app-backdrop'
import { CountUp } from '@/components/ui/count-up'
import { GlassCard } from '@/components/ui/glass-card'
import { contrastRows } from '@/lib/design-contrast'
import { contrastRatio, hexToRgb } from '@/lib/contrast'
import { INK, PALETTE, hashId, paletteFor } from '@/lib/palette'
import en from '../../messages/en.json'

function stubMatchMedia(reduced: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? reduced : query.includes('hover: hover') ? !reduced : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  })
}

const renderIntl = (ui: React.ReactElement) =>
  render(<NextIntlClientProvider locale="en" messages={en} timeZone="UTC">{ui}</NextIntlClientProvider>)

afterEach(() => cleanup())

describe('palette', () => {
  it('has eight pairs, and the ink reads on both stops of every pair (AA, 4.5)', () => {
    expect(PALETTE).toHaveLength(8)
    for (const pair of PALETTE) {
      for (const stop of [pair.from, pair.to]) {
        expect(contrastRatio(hexToRgb(INK[pair.ink]), hexToRgb(stop)), `${pair.id} ${stop}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('assigns the same pair to the same id, and spreads different ids', () => {
    expect(paletteFor('board-1')).toBe(paletteFor('board-1'))
    expect(hashId('a')).not.toBe(hashId('b'))
    const used = new Set(Array.from({ length: 64 }, (_, index) => paletteFor(`id-${index}`).id))
    expect(used.size).toBeGreaterThan(4)
  })
})

describe('theme contrast', () => {
  it('meets the WCAG minimum for every text pair in both themes', () => {
    const rows = contrastRows()
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      expect(row.ratio, `${row.theme}: ${row.label}`).toBeGreaterThanOrEqual(row.minimum)
    }
  })
})

describe('reduced motion', () => {
  beforeEach(() => stubMatchMedia(true))

  it('turns the backdrop drift off', () => {
    const { container } = render(<AppBackdrop />)
    expect(container.firstElementChild?.getAttribute('data-motion')).toBe('off')
  })

  it('turns the pointer spotlight off', () => {
    const { container } = render(<GlassCard variant="interactive" />)
    expect(container.firstElementChild?.getAttribute('data-spotlight')).toBe('off')
  })

  it('shows the final number at once instead of counting up', async () => {
    const { container } = renderIntl(<CountUp value={1280} />)
    await waitFor(() => expect(container.textContent).toBe('1,280'))
  })
})

describe('motion allowed', () => {
  beforeEach(() => stubMatchMedia(false))

  it('turns the backdrop drift on', async () => {
    const { container } = render(<AppBackdrop />)
    await waitFor(() => expect(container.firstElementChild?.getAttribute('data-motion')).toBe('on'))
  })

  it('turns the pointer spotlight on for the interactive card only', async () => {
    const { container } = render(
      <>
        <GlassCard variant="interactive" data-testid="interactive" />
        <GlassCard data-testid="plain" />
      </>
    )
    await waitFor(() => expect(screen.getByTestId('interactive').getAttribute('data-spotlight')).toBe('on'))
    expect(screen.getByTestId('plain').hasAttribute('data-spotlight')).toBe(false)
    expect(container).toBeTruthy()
  })

  it('counts up from below the final value', async () => {
    const { container } = renderIntl(<CountUp value={1280} />)
    await waitFor(() => expect(container.textContent).not.toBe('1,280'))
    expect(container.querySelector('[data-count-target="1280"]')).not.toBeNull()
    expect(Number((container.textContent ?? '').replace(/,/g, ''))).toBeLessThan(1280)
  })
})
