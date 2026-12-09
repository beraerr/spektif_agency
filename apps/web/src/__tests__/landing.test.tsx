import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen } from '@testing-library/react'
import { renderInLocale, TURKISH_ONLY_LETTERS, type TestLocale } from './test-utils'
import HomePage from '@/app/[locale]/page'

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
