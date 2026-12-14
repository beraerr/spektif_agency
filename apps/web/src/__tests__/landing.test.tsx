import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen } from '@testing-library/react'
import { renderInLocale, TURKISH_ONLY_LETTERS, type TestLocale } from './test-utils'
import HomePage from '@/app/[locale]/page'
import { config } from '@/lib/config'

vi.mock('next/image', () => ({
  default: (props: { alt: string; src: string }) => (
    <span role="img" aria-label={props.alt} data-src={props.src} />
  ),
}))

vi.mock('next/navigation', () => ({
  useParams: () => ({ locale: 'en' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock('@/lib/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={typeof href === 'string' ? href : '#'} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
  redirect: vi.fn(),
  getPathname: ({ href }: { href: string }) => href,
}))

vi.mock('@/hooks/use-prefers-reduced-motion', () => ({
  usePrefersReducedMotion: () => true,
}))


afterEach(() => {
  cleanup()
})

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  })
})

const LOCALES: TestLocale[] = ['tr', 'en', 'pl']

describe.each(LOCALES)('landing page in %s', (locale) => {
  it('renders headline and feature titles without missing-key leftovers', () => {
    renderInLocale(locale, <HomePage />)

    const headlines = {
      tr: 'Ajansın tüm işi, tek panelde.',
      en: 'Your agency’s whole job, one panel.',
      pl: 'Cała praca agencji w jednym panelu.',
    } as const

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(headlines[locale])
    expect(screen.getByText(headlines[locale])).toBeTruthy()

    // Feature section title is present (translated).
    expect(screen.getByRole('heading', { level: 2 })).toBeTruthy()

    const body = document.body.textContent ?? ''
    expect(body).not.toMatch(/landing\./)
    expect(body).not.toMatch(/MISSING_MESSAGE/)

    if (locale !== 'tr') {
      expect(body).not.toMatch(TURKISH_ONLY_LETTERS)
    }
  })
})

describe('landing locale differences', () => {
  it('renders different headlines for en and pl', () => {
    const texts = (['en', 'pl'] as const).map((locale) => {
      const { unmount } = renderInLocale(locale, <HomePage />)
      const text = screen.getByRole('heading', { level: 1 }).textContent
      unmount()
      return text
    })
    expect(texts[0]).not.toEqual(texts[1])
  })
})

describe('landing headline (descender regression)', () => {
  // The "j" of "Spektif" / "panelde" once lost its tail: the headline needs a line height above 1 and no
  // ancestor may clip vertically. jsdom does no layout, so this guards the classes that prevent it.
  it('has room for descenders and is not inside a clipping container', () => {
    renderInLocale('en', <HomePage />)
    const heading = screen.getByRole('heading', { level: 1 })
    // 1.08–1.12 (and plain 1.1) — Archivo Expanded descender budget.
    expect(heading.className).toMatch(/leading-\[1\.(0[8-9]|1|1[0-2])\]/)
    for (let node: HTMLElement | null = heading; node; node = node.parentElement) {
      expect(node.className).not.toMatch(/\boverflow-(hidden|auto|scroll)\b|\boverflow-y-(hidden|auto|scroll)\b/)
    }
  })
})

describe('landing mobile chrome', () => {
  it('uses a fixed full-viewport backdrop (iOS-safe) with soft radial washes, not tiled side circles', () => {
    renderInLocale('en', <HomePage />)
    const backdrop = document.querySelector('[aria-hidden="true"].fixed.inset-0')
    expect(backdrop).toBeTruthy()
    expect(backdrop?.className).toMatch(/\bfixed\b/)
    expect(backdrop?.className).toMatch(/\binset-0\b/)
    // Lights live as background-image ellipses on one layer — no absolute left/right circle siblings.
    const lights = backdrop?.querySelector(':scope > .absolute.inset-\\[-20\\%\\], :scope > [class*="inset-[-20%]"]')
      ?? Array.from(backdrop?.children ?? []).find((node) =>
        (node as HTMLElement).style?.backgroundImage?.includes('radial-gradient')
      )
    expect(lights).toBeTruthy()
    expect((lights as HTMLElement).style.backgroundImage).toMatch(/radial-gradient/)
    expect((lights as HTMLElement).style.backgroundImage).toMatch(/ellipse/)
  })

  it('shrinks the logo pill and menu below sm so the hero can sit higher', () => {
    renderInLocale('en', <HomePage />)
    const header = screen.getByRole('banner')
    expect(header.className).toMatch(/\bpt-3\b/)
    expect(header.className).toMatch(/\bsm:pt-4\b/)
    const home = screen.getByRole('link', { name: 'Spektif Studio home' })
    // Brand pill matches Features/Sign-in height: h-10 on phones, h-12 from sm.
    expect(home.className).toMatch(/\bh-10\b/)
    expect(home.className).toMatch(/\bsm:h-12\b/)
    expect(home.className).toMatch(/\bpx-2\.5\b/)
    const menu = screen.getByRole('button', { name: 'Menu' })
    expect(menu.className).toMatch(/\bsize-10\b/)
    expect(menu.className).toMatch(/\bsm:size-12\b/)
    const nav = screen.getByRole('navigation', { name: 'Primary' })
    const primaryPill = nav.closest('[data-nav-pill="primary"]')
    expect(primaryPill?.className).toMatch(/\bh-10\b/)
    expect(primaryPill?.className).toMatch(/\bsm:h-12\b/)
    const hero = screen.getByRole('heading', { level: 1 }).closest('section')
    expect(hero?.className).toMatch(/\bpt-24\b/)
    expect(hero?.className).toMatch(/\bsm:pt-28\b/)
  })
})

describe('landing links', () => {
  it.each(LOCALES)('links "Spektif Group" to the agency site in a new tab, safely (%s)', (locale) => {
    renderInLocale(locale, <HomePage />)
    // The hero sub-line links to the agency site.
    const links = screen.getAllByRole('link', { name: 'Spektif Group' })
    expect(links.length).toBe(1)
    for (const link of links) {
      expect(link.getAttribute('href')).toBe(config.clientSiteUrl)
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    }
  })

  it('points the logo at our own home page, not at the agency site', () => {
    renderInLocale('en', <HomePage />)
    const home = screen.getByRole('link', { name: /home/i })
    expect(home.getAttribute('href')).toBe('/')
    expect(home.getAttribute('href')).not.toBe(config.clientSiteUrl)
  })

  it('has no Made-for-Spektif credit and no Privacy footer link', () => {
    renderInLocale('en', <HomePage />)
    expect(screen.queryByText(/Made for Spektif/i)).toBeNull()
    expect(screen.queryByRole('link', { name: /privacy/i })).toBeNull()
    expect(document.body.textContent).not.toMatch(/This system was built for/)
  })
})
