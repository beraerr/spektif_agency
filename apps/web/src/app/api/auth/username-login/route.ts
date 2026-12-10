import { NextResponse } from 'next/server'
import { adminAuth, adminFirestore } from '@/lib/firebase-admin'
import { verifyFirebasePassword } from '@/lib/server/firebase-password'
import { readField } from '@/lib/server/json'
import { clientIp, createRateLimiter } from '@/lib/server/rate-limit'
import { loginWithUsername, type UsernameLoginDeps } from '@/lib/server/username-login'

// Node runtime: the Admin SDK does not run on the edge.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Per IP: 10 attempts in 5 minutes (in memory, one container; see `lib/server/rate-limit.ts`). */
const limiter = createRateLimiter({ limit: 10, windowMs: 5 * 60 * 1000 })

const firebaseDeps: UsernameLoginDeps = {
  async findAccountByUsername(username) {
    const index = await adminFirestore().collection('usernames').doc(username).get()
    const uid = index.data()?.uid
    if (typeof uid !== 'string') return null
    const user = (await adminFirestore().collection('users').doc(uid).get()).data()
    if (!user || typeof user.email !== 'string') return null
    return { uid, email: user.email, deleted: user.deleted === true, isDemo: user.isDemo === true }
  },
  verifyPassword: verifyFirebasePassword,
  createCustomToken: (uid) => adminAuth().createCustomToken(uid),
}

function errorResponse(status: number, code: string, headers?: HeadersInit): NextResponse {
  return NextResponse.json({ error: { code } }, { status, headers })
}

interface Credentials {
  username: string
  password: string
}

function parseCredentials(body: unknown): Credentials | null {
  const username = readField(body, 'username')
  const password = readField(body, 'password')
  if (typeof username !== 'string' || typeof password !== 'string' || password === '') return null
  return { username, password }
}

/**
 * Sign-in with a username. Resolves the username to its account on the server, checks the password with Firebase
 * Auth and answers with a Firebase custom token; the browser exchanges it with `signInWithCustomToken` and
 * continues like any other sign-in. Unknown username and wrong password get the exact same answer (401).
 */
export async function POST(request: Request): Promise<NextResponse> {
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
  const credentials = parseCredentials(body)
  if (!credentials) return errorResponse(400, 'BAD_REQUEST')

  try {
    const result = await loginWithUsername(firebaseDeps, credentials.username, credentials.password)
    if (!result.ok) return errorResponse(401, 'INVALID_CREDENTIALS')
    return NextResponse.json({ customToken: result.customToken })
  } catch (error) {
    console.error('[auth] Username sign-in failed:', error)
    return errorResponse(500, 'INTERNAL_ERROR')
  }
}
