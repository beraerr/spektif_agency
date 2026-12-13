import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const getToken = vi.fn()

vi.mock('next-auth/jwt', () => ({
  getToken: (...args: unknown[]) => getToken(...args),
}))

vi.mock('next-intl/middleware', () => ({
  default: () => () => new Response('intl-ok', { status: 200 }),
}))

vi.stubEnv('NEXTAUTH_SECRET', 'test-secret-for-middleware')

describe('middleware: signed-in visitor on /auth/login', () => {
  beforeEach(() => {
    getToken.mockReset()
    vi.resetModules()
  })

  it('redirects to the role home without rendering the form', async () => {
    getToken.mockResolvedValue({ role: 'admin' })
    const { default: middleware } = await import('../middleware')
    const request = new NextRequest('http://localhost:3000/en/auth/login')
    const response = await middleware(request)
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe('http://localhost:3000/en/dashboard')
  })

  it('sends clients to the client dashboard', async () => {
    getToken.mockResolvedValue({ role: 'client' })
    const { default: middleware } = await import('../middleware')
    const request = new NextRequest('http://localhost:3000/tr/auth/login')
    const response = await middleware(request)
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe('http://localhost:3000/tr/client/dashboard')
  })

  it('leaves anonymous visitors on the login page', async () => {
    getToken.mockResolvedValue(null)
    const { default: middleware } = await import('../middleware')
    const request = new NextRequest('http://localhost:3000/en/auth/login')
    const response = await middleware(request)
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('intl-ok')
  })
})
