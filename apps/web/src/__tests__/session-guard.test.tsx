import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, waitFor } from '@testing-library/react'
import type { User } from 'firebase/auth'

const signOutEverywhere = vi.fn(() => Promise.resolve())
let currentPath = '/'

vi.mock('next-auth/react', () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({ data: null, status: 'unauthenticated' as const }),
}))

vi.mock('@/lib/navigation', () => ({
  usePathname: () => currentPath,
}))

vi.mock('@/lib/auth-client', () => ({
  isSignInInProgress: () => false,
  signOutEverywhere,
}))

vi.mock('@/lib/firebase', () => ({
  auth: {},
}))

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, callback: (user: User | null) => void) => {
    // Firebase user present, NextAuth absent — the stale IndexedDB case after an emulator reset.
    callback({ uid: 'stale-firebase-user' } as User)
    return () => undefined
  },
}))

describe('SessionGuard session mismatch', () => {
  beforeEach(() => {
    signOutEverywhere.mockClear()
    currentPath = '/'
  })

  afterEach(cleanup)

  it('on the landing page, clears the mismatch silently (no login redirect)', async () => {
    currentPath = '/'
    const { NextAuthProvider } = await import('@/components/providers/session-provider')
    render(
      <NextAuthProvider>
        <div>landing</div>
      </NextAuthProvider>
    )

    await waitFor(() => {
      expect(signOutEverywhere).toHaveBeenCalledWith({ redirect: false })
    })
  })

  it('on /demo, clears the mismatch silently', async () => {
    currentPath = '/demo'
    const { NextAuthProvider } = await import('@/components/providers/session-provider')
    render(
      <NextAuthProvider>
        <div>demo</div>
      </NextAuthProvider>
    )

    await waitFor(() => {
      expect(signOutEverywhere).toHaveBeenCalledWith({ redirect: false })
    })
  })

  it('on a protected route, signs out with redirect to login', async () => {
    currentPath = '/dashboard'
    const { NextAuthProvider } = await import('@/components/providers/session-provider')
    render(
      <NextAuthProvider>
        <div>dashboard</div>
      </NextAuthProvider>
    )

    await waitFor(() => {
      expect(signOutEverywhere).toHaveBeenCalledWith({ redirect: true })
    })
  })
})
