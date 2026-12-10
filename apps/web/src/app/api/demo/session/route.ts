import { NextResponse } from 'next/server'
import { isDemoSessionEnabled } from '@/lib/config'
import { isDemoRole, type DemoRole } from '@/lib/demo-accounts'
import { adminAuth, adminFirestore } from '@/lib/firebase-admin'
import { createDemoSession, type DemoSessionDeps } from '@/lib/server/demo-session'
import { readField } from '@/lib/server/json'
import { clientIp, createRateLimiter } from '@/lib/server/rate-limit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Per IP: 20 demo sign-ins per minute (in memory, one container; see `lib/server/rate-limit.ts`). */
const limiter = createRateLimiter({ limit: 20, windowMs: 60 * 1000 })

const firebaseDeps: DemoSessionDeps = {
  async findDemoUid(role: DemoRole) {
    // The seed marks one account per role with `demoEntry`; both markers must match.
    const snapshot = await adminFirestore()
      .collection('users')
      .where('isDemo', '==', true)
      .where('demoEntry', '==', role)
      .limit(1)
      .get()
    return snapshot.docs[0]?.id ?? null
  },
  createCustomToken: (uid) => adminAuth().createCustomToken(uid),
}

function errorResponse(status: number, code: string, headers?: HeadersInit): NextResponse {
  return NextResponse.json({ error: { code } }, { status, headers })
}

/**
 * Signs a visitor into the public demo without a password: answers with a Firebase custom token for the seeded
 * demo account of the requested role. Exists only while the server runs with `DEMO_MODE=true`; otherwise 404.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!isDemoSessionEnabled()) {
    return errorResponse(404, 'NOT_FOUND')
  }

  const attempt = limiter.hit(clientIp(request.headers))
  if (!attempt.allowed) {
    return errorResponse(429, 'RATE_LIMITED', { 'Retry-After': String(attempt.retryAfterSeconds) })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errorResponse(400, 'BAD_REQUEST')
  }
  const role = readField(body, 'role')
  if (!isDemoRole(role)) {
    return errorResponse(400, 'UNKNOWN_ROLE')
  }

  try {
    const result = await createDemoSession(firebaseDeps, role)
    if (!result.ok) {
      console.error(`[demo] No seeded demo account for role "${role}". Run the demo seed.`)
      return errorResponse(503, 'DEMO_NOT_SEEDED')
    }
    return NextResponse.json({ customToken: result.customToken })
  } catch (error) {
    console.error('[demo] Could not create a demo session:', error)
    return errorResponse(500, 'INTERNAL_ERROR')
  }
}
