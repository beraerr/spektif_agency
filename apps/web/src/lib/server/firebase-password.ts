import { config } from '@/lib/config'

/** Firebase Auth answers a failed password check with one of these messages (HTTP 400). */
const REJECTED_CREDENTIAL_MESSAGES = [
  'INVALID_LOGIN_CREDENTIALS',
  'INVALID_PASSWORD',
  'EMAIL_NOT_FOUND',
  'INVALID_EMAIL',
  'USER_DISABLED',
]

function signInEndpoint(): string {
  const apiKey = config.firebaseApiKey
  if (!apiKey) {
    throw new Error('NEXT_PUBLIC_FIREBASE_API_KEY is not set; it is required to check passwords outside of development.')
  }
  const host = config.useEmulators
    ? `http://${config.emulatorAuthHost}/identitytoolkit.googleapis.com`
    : 'https://identitytoolkit.googleapis.com'
  return `${host}/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`
}

/**
 * Checks an e-mail and password with Firebase Auth (the same REST call the Firebase SDK makes).
 * Resolves false when the credentials are rejected and throws for every other failure (network, quota, ...).
 */
export async function verifyFirebasePassword(email: string, password: string): Promise<boolean> {
  const response = await fetch(signInEndpoint(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: false }),
  })
  if (response.ok) return true

  const body: unknown = await response.json().catch(() => null)
  const message =
    typeof body === 'object' && body !== null && 'error' in body &&
    typeof body.error === 'object' && body.error !== null && 'message' in body.error &&
    typeof body.error.message === 'string'
      ? body.error.message
      : ''
  if (response.status === 400 && REJECTED_CREDENTIAL_MESSAGES.some((known) => message.startsWith(known))) {
    return false
  }
  throw new Error(`Firebase Auth password check failed: ${response.status} ${message}`)
}
