import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen } from '@testing-library/react'
import { renderInLocale } from './test-utils'
import HomePage from '@/app/[locale]/page'
import { AuthPageShell } from '@/components/brand/auth-page-shell'
import LoginPage from '@/app/[locale]/auth/login/page'
import { BRAND_BADGE_LG, BRAND_MARK } from '@/lib/brand-assets'
import { NAV_PILL_HEIGHT } from '@/components/brand/nav-pill'

const sessionState = vi.hoisted(() => ({
  status: 'unauthenticated' as 'authenticated' | 'unauthenticated' | 'loading',
  data: null as null | { user: { id: string; role: string } },
}))

vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: sessionState.data, status: sessionState.status }),
  getSession: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
}))

vi.mock('next/image', () => ({
  default: (props: { alt: string; src: string; width?: number; height?: number; className?: string }) => (
    <span
      role="img"
      aria-label={props.alt}
      data-src={props.src}
      data-width={props.width}
      data-height={props.height}
      className={props.className}
    />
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

vi.mock('@/lib/auth-client', () => {
  class InvalidCredentialsError extends Error {}
  class RateLimitedError extends Error {
    retryAfterSeconds = 1
  }
  return { InvalidCredentialsError, RateLimitedError, signInWithCredentials: vi.fn() }
})

vi.mock('@/hooks/use-prefers-reduced-motion', () => ({
  usePrefersReducedMotion: () => true,
}))

vi.mock('@/lib/config', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/config')>()
  return { ...original, config: { ...original.config, demoMode: true } }
})

beforeEach(() => {
  sessionState.status = 'unauthenticated'
  sessionState.data = null
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false,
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

afterEach(cleanup)

function publicNavLabels() {
  const features = screen.getAllByRole('link', { name: 'Features' })
  const signIn = screen.getAllByRole('link', { name: /sign in/i })
  return { features, signIn }
}

describe('public nav (Features + Sign in)', () => {
  it('is the same for anonymous and signed-in visitors on the landing', () => {
    renderInLocale('en', <HomePage />)
    const anon = publicNavLabels()
    expect(anon.features.length).toBeGreaterThan(0)
    expect(anon.signIn.every(link => link.getAttribute('href') === '/auth/login')).toBe(true)
    expect(screen.queryByRole('link', { name: /go to dashboard/i })).toBeNull()
    cleanup()

    sessionState.status = 'authenticated'
    sessionState.data = { user: { id: 'u1', role: 'admin' } }
    renderInLocale('en', <HomePage />)
    const signedIn = publicNavLabels()
    expect(signedIn.features.length).toBeGreaterThan(0)
    expect(signedIn.signIn.every(link => link.getAttribute('href') === '/auth/login')).toBe(true)
    expect(screen.queryByRole('link', { name: /go to dashboard/i })).toBeNull()
  })

  it('keeps Features + Sign in on auth shells (no Demo nav item)', () => {
    renderInLocale(
      'en',
      <AuthPageShell activeId="login">
        <div>form</div>
      </AuthPageShell>
    )
    expect(screen.getAllByRole('link', { name: 'Features' }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('link', { name: /sign in/i }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: /^Demo$/i })).toBeNull()
  })

  it('uses the transparent S next to Spektif Studio in every public nav pill', () => {
    renderInLocale('en', <HomePage />)
    const home = screen.getByRole('link', { name: /home/i })
    const mark = home.querySelector('[data-brand-mark="s"], [data-src]')
    expect(mark?.getAttribute('data-src')).toBe(BRAND_MARK[64])
    expect(mark?.getAttribute('data-width')).toBe('40')
    expect(mark?.className).toMatch(/\bsize-5\b/)
    // Hero uses the round badge emblem, not the transparent S.
    const hero = screen.getByRole('img', { name: 'Spektif Studio' })
    expect(hero.getAttribute('data-src')).toBe(BRAND_BADGE_LG)
    cleanup()

    renderInLocale(
      'en',
      <AuthPageShell activeId="login">
        <div>form</div>
      </AuthPageShell>
    )
    const authHome = screen.getByRole('link', { name: /home/i })
    const authMark = authHome.querySelector('[data-brand-mark="s"], [data-src]')
    expect(authMark?.getAttribute('data-src')).toBe(BRAND_MARK[64])
    expect(authMark?.className).toMatch(/\bsize-5\b/)
    const emblem = screen.getByRole('img', { name: 'Spektif Studio' })
    expect(emblem.getAttribute('data-src')).toBe(BRAND_BADGE_LG)
  })

  it('keeps brand, primary, and tools nav pills on the same height token', () => {
    renderInLocale('en', <HomePage />)
    const brand = document.querySelector('[data-nav-pill="brand"]')
    const primary = document.querySelector('[data-nav-pill="primary"]')
    const tools = document.querySelector('[data-nav-pill="tools"]')
    expect(brand).toBeTruthy()
    expect(primary).toBeTruthy()
    expect(tools).toBeTruthy()
    for (const token of NAV_PILL_HEIGHT.split(/\s+/)) {
      expect(brand?.className).toContain(token)
      expect(primary?.className).toContain(token)
      expect(tools?.className).toContain(token)
    }
  })
})

describe('login page content', () => {
  it('shows only the credentials form (no demo copy or cards)', () => {
    renderInLocale('en', <LoginPage />)
    expect(screen.getByLabelText('Email or username')).toBeTruthy()
    expect(screen.getByLabelText('Password')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /demo/i })).toBeNull()
    expect(screen.queryByText(/try the demo/i)).toBeNull()
    expect(document.body.textContent ?? '').not.toMatch(/\bdemo\b/i)
  })
})
