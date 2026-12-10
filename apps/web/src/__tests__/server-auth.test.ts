import { describe, expect, it, vi } from 'vitest'
import { createRateLimiter, clientIp } from '@/lib/server/rate-limit'
import { loginWithUsername, type LoginAccount, type UsernameLoginDeps } from '@/lib/server/username-login'
import { createDemoSession } from '@/lib/server/demo-session'
import { isDemoRole } from '@/lib/demo-accounts'
import { isValidUsername, normalizeUsername } from '@/lib/username'

describe('rate limiter', () => {
  it('allows `limit` attempts per key inside the window, then reports when to retry', () => {
    let now = 1_000
    const limiter = createRateLimiter({ limit: 2, windowMs: 10_000, now: () => now })
    expect(limiter.hit('a').allowed).toBe(true)
    expect(limiter.hit('a').allowed).toBe(true)
    const blocked = limiter.hit('a')
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterSeconds).toBe(10)
    expect(limiter.hit('b').allowed).toBe(true)
    now += 10_000
    expect(limiter.hit('a').allowed).toBe(true)
  })

  it('reads the client from X-Forwarded-For', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.5, 10.0.0.1' }))).toBe('203.0.113.5')
    expect(clientIp(new Headers())).toBe('unknown')
  })
})

describe('username helpers', () => {
  it('normalizes and validates', () => {
    expect(normalizeUsername('  Anna.K ')).toBe('anna.k')
    expect(isValidUsername('anna.k')).toBe(true)
    expect(isValidUsername('ab')).toBe(false)
    expect(isValidUsername('has space')).toBe(false)
  })
})

function makeDeps(account: LoginAccount | null, validPassword: string) {
  const verifyPassword = vi.fn(async (email: string, password: string) =>
    account !== null && email === account.email && password === validPassword
  )
  const deps: UsernameLoginDeps = {
    findAccountByUsername: vi.fn(async () => account),
    verifyPassword,
    createCustomToken: vi.fn(async (uid: string) => `token-for-${uid}`),
  }
  return { deps, verifyPassword }
}

const staff: LoginAccount = { uid: 'u1', email: 'staff@example.test', deleted: false, isDemo: false }

describe('loginWithUsername', () => {
  it('returns a custom token for the right password', async () => {
    const { deps } = makeDeps(staff, 'pw-ok')
    expect(await loginWithUsername(deps, 'Staff.One', 'pw-ok')).toEqual({ ok: true, customToken: 'token-for-u1' })
  })

  it('answers a wrong password and an unknown username identically, and checks a password both times', async () => {
    const wrong = makeDeps(staff, 'pw-ok')
    const unknown = makeDeps(null, 'pw-ok')
    const a = await loginWithUsername(wrong.deps, 'staff.one', 'nope')
    const b = await loginWithUsername(unknown.deps, 'ghost.user', 'nope')
    expect(a).toEqual({ ok: false })
    expect(b).toEqual(a)
    expect(wrong.verifyPassword).toHaveBeenCalledTimes(1)
    expect(unknown.verifyPassword).toHaveBeenCalledTimes(1)
    expect(unknown.verifyPassword.mock.calls[0][0]).toMatch(/@unknown\.invalid$/)
  })

  it('refuses demo and deleted accounts even with the right password', async () => {
    for (const account of [{ ...staff, isDemo: true }, { ...staff, deleted: true }]) {
      const { deps } = makeDeps(account, 'pw-ok')
      expect(await loginWithUsername(deps, 'staff.one', 'pw-ok')).toEqual({ ok: false })
      expect(deps.createCustomToken).not.toHaveBeenCalled()
    }
  })

  it('does not look up a malformed username', async () => {
    const { deps } = makeDeps(staff, 'pw-ok')
    expect(await loginWithUsername(deps, 'a b', 'pw-ok')).toEqual({ ok: false })
    expect(deps.findAccountByUsername).not.toHaveBeenCalled()
  })
})

describe('createDemoSession', () => {
  it('mints a token for the entry account of a role', async () => {
    const deps = { findDemoUid: vi.fn(async () => 'demo-uid'), createCustomToken: vi.fn(async (uid: string) => `t-${uid}`) }
    expect(await createDemoSession(deps, 'client')).toEqual({ ok: true, customToken: 't-demo-uid' })
    expect(deps.findDemoUid).toHaveBeenCalledWith('client')
  })

  it('reports an unseeded demo', async () => {
    const deps = { findDemoUid: vi.fn(async () => null), createCustomToken: vi.fn() }
    expect(await createDemoSession(deps, 'admin')).toEqual({ ok: false, reason: 'not-seeded' })
    expect(deps.createCustomToken).not.toHaveBeenCalled()
  })

  it('knows exactly the four demo roles', () => {
    expect(['admin', 'accountant', 'employee', 'client'].every(isDemoRole)).toBe(true)
    expect(isDemoRole('owner')).toBe(false)
    expect(isDemoRole(undefined)).toBe(false)
  })
})
