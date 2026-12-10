// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

const createCustomToken = vi.fn(async (uid: string) => `token-${uid}`)
const get = vi.fn()
const where2 = { limit: () => ({ get }) }
const where1 = { where: vi.fn(() => where2) }
const firestore = { collection: () => ({ where: vi.fn(() => where1) }) }

vi.mock('@/lib/firebase-admin', () => ({
  adminAuth: () => ({ createCustomToken }),
  adminFirestore: () => firestore,
}))

import { POST } from '@/app/api/demo/session/route'

function request(body: unknown): Request {
  return new Request('http://localhost/api/demo/session', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.7' },
    body: JSON.stringify(body),
  })
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

describe('POST /api/demo/session', () => {
  it('answers 404 unless DEMO_MODE is true', async () => {
    vi.stubEnv('DEMO_MODE', 'false')
    expect((await POST(request({ role: 'admin' }))).status).toBe(404)
    expect(createCustomToken).not.toHaveBeenCalled()
  })

  it('rejects an unknown role', async () => {
    vi.stubEnv('DEMO_MODE', 'true')
    const response = await POST(request({ role: 'superuser' }))
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: { code: 'UNKNOWN_ROLE' } })
  })

  it('returns a custom token for each role', async () => {
    vi.stubEnv('DEMO_MODE', 'true')
    for (const role of ['admin', 'accountant', 'employee', 'client']) {
      get.mockResolvedValueOnce({ docs: [{ id: `uid-${role}` }] })
      const response = await POST(request({ role }))
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ customToken: `token-uid-${role}` })
    }
  })

  it('answers 503 when the demo was not seeded', async () => {
    vi.stubEnv('DEMO_MODE', 'true')
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    get.mockResolvedValueOnce({ docs: [] })
    expect((await POST(request({ role: 'admin' }))).status).toBe(503)
  })
})
