'use client'

import { signIn as nextAuthSignIn, signOut as nextAuthSignOut } from 'next-auth/react'
import { signInWithCustomToken, signInWithEmailAndPassword, signOut as firebaseSignOut } from 'firebase/auth'
import { auth } from './firebase'
import type { DemoRole } from './demo-accounts'
import { isEmailIdentifier, normalizeUsername } from './username'
import { localeFromPathname } from './locales'
import { getPathname } from './navigation'
import { loginPath } from './routes'

/** True while `signInWithCredentials` runs, so the session guard does not mistake it for a broken session. */
let signInInProgress = false

export function isSignInInProgress(): boolean {
  return signInInProgress
}

export class InvalidCredentialsError extends Error {}

/** Too many attempts from this address; try again after `retryAfterSeconds`. */
export class RateLimitedError extends Error {
  constructor(public readonly retryAfterSeconds: number) {
    super(`Rate limited, retry in ${retryAfterSeconds}s`)
  }
}

/** The demo is not available: demo mode is off on the server (404) or the demo seed was not run (503). */
export class DemoUnavailableError extends Error {}

const INVALID_CREDENTIAL_CODES = [
  'auth/invalid-credential',
  'auth/invalid-email',
  'auth/user-not-found',
  'auth/wrong-password',
  'auth/user-disabled',
]

function firebaseErrorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined
}

/** Answer of the `/api/...` sign-in routes: `{ customToken }` on success, `{ error: { code } }` otherwise. */
async function readCustomToken(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null)
  if (response.ok && typeof body === 'object' && body !== null && 'customToken' in body && typeof body.customToken === 'string') {
    return body.customToken
  }
  throw new Error(`Sign-in route answered ${response.status}`)
}

function retryAfterSeconds(response: Response): number {
  const seconds = Number(response.headers.get('Retry-After'))
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 60
}

/** Username and password to the server, which answers with a Firebase custom token for the account. */
async function customTokenForUsername(username: string, password: string): Promise<string> {
  const response = await fetch('/api/auth/username-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: normalizeUsername(username), password }),
  })
  if (response.status === 401) throw new InvalidCredentialsError('username sign-in rejected')
  if (response.status === 429) throw new RateLimitedError(retryAfterSeconds(response))
  return readCustomToken(response)
}

/** Opens the NextAuth UI session with a Firebase ID token. If that fails the Firebase session is closed again. */
async function openUiSession(idToken: string): Promise<void> {
  const result = await nextAuthSignIn('credentials', { idToken, redirect: false })
  if (!result || result.error) {
    await firebaseSignOut(auth)
    throw new InvalidCredentialsError(result?.error ?? 'no result from NextAuth')
  }
}

/**
 * Signs in with an e-mail address or a username (anything containing "@" is an e-mail) and a password, through
 * Firebase Auth, then opens the NextAuth UI session with the ID token.
 */
export async function signInWithCredentials(identifier: string, password: string): Promise<void> {
  signInInProgress = true
  try {
    let idToken: string
    try {
      const trimmed = identifier.trim()
      const credential = isEmailIdentifier(trimmed)
        ? await signInWithEmailAndPassword(auth, trimmed, password)
        : await signInWithCustomToken(auth, await customTokenForUsername(trimmed, password))
      idToken = await credential.user.getIdToken()
    } catch (error) {
      const code = firebaseErrorCode(error)
      if (code && INVALID_CREDENTIAL_CODES.includes(code)) {
        throw new InvalidCredentialsError(code)
      }
      throw error
    }
    await openUiSession(idToken)
  } finally {
    signInInProgress = false
  }
}

/** Enters the public demo as `role`: the server hands out a custom token for the demo account, no password involved. */
export async function signInAsDemoRole(role: DemoRole): Promise<void> {
  signInInProgress = true
  try {
    const response = await fetch('/api/demo/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    })
    if (response.status === 404 || response.status === 503) throw new DemoUnavailableError(`Demo session answered ${response.status}`)
    if (response.status === 429) throw new RateLimitedError(retryAfterSeconds(response))
    const credential = await signInWithCustomToken(auth, await readCustomToken(response))
    await openUiSession(await credential.user.getIdToken())
  } finally {
    signInInProgress = false
  }
}

let signOutInProgress = false

/** Older versions cached boards in localStorage (`board_<id>`); remove what they left behind so it does not outlive the session. */
function clearBoardCaches(): void {
  Object.keys(localStorage)
    .filter(key => key.startsWith('board_'))
    .forEach(key => localStorage.removeItem(key))
}

export interface SignOutEverywhereOptions {
  /**
   * When true (default), navigate to the login page after clearing both sessions.
   * Pass false on public routes so a stale Firebase/NextAuth mismatch can be cleared
   * without kicking the visitor off the landing/demo/auth pages.
   */
  redirect?: boolean
}

/** Signs out of Firebase and NextAuth. Optionally navigates to the login page. */
export async function signOutEverywhere(options: SignOutEverywhereOptions = {}): Promise<void> {
  const redirect = options.redirect !== false
  if (signOutInProgress) return
  signOutInProgress = true
  try {
    clearBoardCaches()
    await Promise.all([firebaseSignOut(auth), nextAuthSignOut({ redirect: false })])
  } finally {
    signOutInProgress = false
  }
  if (!redirect) return
  const locale = localeFromPathname(window.location.pathname)
  window.location.assign(getPathname({ href: loginPath(), locale }))
}

/** Fresh Firebase ID token for the API (the SDK refreshes it when it is about to expire). */
export async function getApiToken(): Promise<string> {
  await auth.authStateReady()
  if (!auth.currentUser) {
    throw new NotSignedInError()
  }
  return auth.currentUser.getIdToken()
}

/** Uid of the signed-in Firebase user. */
export async function getCurrentUserId(): Promise<string> {
  await auth.authStateReady()
  if (!auth.currentUser) {
    throw new NotSignedInError()
  }
  return auth.currentUser.uid
}

export class NotSignedInError extends Error {
  constructor() {
    super('You must be signed in to do this')
  }
}
