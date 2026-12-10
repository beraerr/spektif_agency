import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen } from '@testing-library/react'
import { renderInLocale, type TestLocale } from './test-utils'

vi.mock('next-auth/react', () => ({ getSession: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }))
vi.mock('next/navigation', () => ({
  useParams: () => ({ locale: 'en' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={typeof href === 'string' ? href : '#'} {...rest}>{children}</a>
  ),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
  redirect: vi.fn(),
  getPathname: ({ href }: { href: string }) => href,
}))
vi.mock('@/lib/auth-client', () => {
  class InvalidCredentialsError extends Error {}
  class RateLimitedError extends Error { retryAfterSeconds = 1 }
  class DemoUnavailableError extends Error {}
  return { InvalidCredentialsError, RateLimitedError, DemoUnavailableError, signInWithCredentials: vi.fn(), signInAsDemoRole: vi.fn() }
})
vi.mock('@/hooks/use-prefers-reduced-motion', () => ({ usePrefersReducedMotion: () => true }))
vi.mock('@/lib/config', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/config')>()
  return { ...original, config: { ...original.config, demoMode: true } }
})

import LoginPage from '@/app/[locale]/auth/login/page'
import { DemoEntry } from '@/components/demo/demo-entry'
import { config } from '@/lib/config'

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
    }),
  })
})
afterEach(cleanup)

const LABELS: Record<TestLocale, string> = {
  en: 'Email or username',
  tr: 'E-posta veya kullanıcı adı',
  pl: 'E-mail lub nazwa użytkownika',
}

describe.each(['tr', 'en', 'pl'] as const)('sign-in page in %s', (locale) => {
  it('is only the form: "Email or username" and a password, no demo cards', () => {
    renderInLocale(locale, <LoginPage />)
    const identifier = screen.getByLabelText(LABELS[locale])
    expect(identifier.getAttribute('type')).toBe('text')
    expect(screen.getByLabelText(/^(Password|Şifre|Hasło)/)).toBeTruthy()
    expect(screen.queryByText(/demo/i, { selector: 'h3,button' })).toBeNull()
    expect(document.body.textContent ?? '').not.toMatch(/MISSING_MESSAGE|auth\./)
  })
})

describe('demo entry page', () => {
  it('has one named button per role', () => {
    renderInLocale('en', <DemoEntry />)
    for (const role of ['Admin', 'Accountant', 'Employee', 'Client']) {
      expect(screen.getByRole('button', { name: `Enter the demo as ${role}` })).toBeTruthy()
    }
  })
})

describe('brand configuration', () => {
  it('defaults to Spektif Studio and links the logo to the agency site', () => {
    expect(config.productName).toBe('Spektif Studio')
    expect(config.clientSiteUrl).toBe('https://spektifajans.com/')
  })
})
