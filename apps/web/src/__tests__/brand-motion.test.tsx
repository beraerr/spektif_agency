import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { GridBackdrop } from '@/components/brand/grid-backdrop'
import { LogoMark } from '@/components/brand/logo-mark'

vi.mock('next/image', () => ({
  default: (props: { alt: string; src: string }) => (
    <span role="img" aria-label={props.alt} data-src={props.src} />
  ),
}))

function stubMatchMedia(reduced: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => {
      const matches =
        query.includes('prefers-reduced-motion')
          ? reduced
          : query.includes('hover: hover')
            ? !reduced
            : false
      return {
        matches,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }
    },
  })
}

afterEach(() => {
  cleanup()
})

describe('brand motion respects reduced motion', () => {
  beforeEach(() => {
    stubMatchMedia(true)
  })

  it('GridBackdrop does not animate when reduced motion is preferred', async () => {
    const { container } = render(<GridBackdrop />)
    const root = container.firstElementChild
    expect(root?.getAttribute('data-reduced-motion')).toBe('true')
    expect(container.querySelector('.animate-grid-drift')).toBeNull()
  })

  it('LogoMark disables tilt when reduced motion is preferred', async () => {
    render(<LogoMark />)
    const mark = screen.getByRole('img', { name: 'Spektif Studio' }).closest('[data-reduced-motion]')
    expect(mark?.getAttribute('data-reduced-motion')).toBe('true')
    expect(mark?.getAttribute('data-tilt')).toBe('false')
  })
})

describe('brand motion when motion is allowed', () => {
  beforeEach(() => {
    stubMatchMedia(false)
  })

  it('GridBackdrop enables drift animation', async () => {
    const { container } = render(<GridBackdrop />)
    await waitFor(() => {
      expect(container.firstElementChild?.getAttribute('data-reduced-motion')).toBe('false')
      expect(container.querySelector('.animate-grid-drift')).not.toBeNull()
    })
  })

  it('LogoMark enables tilt on fine pointers', async () => {
    render(<LogoMark />)
    await waitFor(() => {
      const mark = screen.getByRole('img', { name: 'Spektif Studio' }).closest('[data-tilt]')
      expect(mark?.getAttribute('data-tilt')).toBe('true')
    })
  })
})
