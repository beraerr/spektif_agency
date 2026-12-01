'use client'

import { signIn as nextAuthSignIn, signOut as nextAuthSignOut } from 'next-auth/react'
import { signInWithEmailAndPassword, signOut as firebaseSignOut } from 'firebase/auth'
import { auth } from './firebase'
import { localeFromPathname } from './locales'
import { getPathname } from './navigation'
import { loginPath } from './routes'

/** True while `signInWithCredentials` runs, so the session guard does not mistake it for a broken session. */
let signInInProgress = false

export function isSignInInProgress(): boolean {
  return signInInProgress
}

export class InvalidCredentialsError extends Error {}

const INVALID_CREDENTIAL_CODES = [
  'auth/invalid-credential',
  'auth/invalid-email',
  'auth/user-not-found',
  'auth/wrong-password',
  'auth/user-disabled',
]

/**
 * Signs in with Firebase Auth, then opens the NextAuth UI session with the ID
 * token. If the second step fails, the Firebase session is closed again.
 */
export async function signInWithCredentials(email: string, password: string): Promise<void> {
  signInInProgress = true
  try {
    let idToken: string
    try {
      const credential = await signInWithEmailAndPassword(auth, email, password)
      idToken = await credential.user.getIdToken()
    } catch (error) {
      const code = (error as { code?: string }).code
      if (code && INVALID_CREDENTIAL_CODES.includes(code)) {
        throw new InvalidCredentialsError(code)
      }
      throw error
    }

    const result = await nextAuthSignIn('credentials', { idToken, redirect: false })
    if (!result || result.error) {
      await firebaseSignOut(auth)
      throw new InvalidCredentialsError(result?.error ?? 'no result from NextAuth')
    }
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

/** Signs out of Firebase and NextAuth and goes to the login page. */
export async function signOutEverywhere(): Promise<void> {
  if (signOutInProgress) return
  signOutInProgress = true
  try {
    clearBoardCaches()
    await Promise.all([firebaseSignOut(auth), nextAuthSignOut({ redirect: false })])
  } finally {
    signOutInProgress = false
  }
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
