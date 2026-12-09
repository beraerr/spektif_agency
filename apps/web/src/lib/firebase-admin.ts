import { cert, getApps, initializeApp, App } from 'firebase-admin/app'
import { getAuth, Auth } from 'firebase-admin/auth'
import { getFirestore, Firestore } from 'firebase-admin/firestore'
import { config } from './config'
import { assertServiceAccountProject, parseServiceAccount, SERVICE_ACCOUNT_ENV } from './firebase-admin-credentials'

/**
 * Firebase Admin for the Next.js server (NextAuth only). In development the
 * Admin SDK talks to the emulators; elsewhere it uses the service account from
 * FIREBASE_SERVICE_ACCOUNT_BASE64 (runtime environment, never written to disk).
 */
function adminApp(): App {
  const existing = getApps()[0]
  if (existing) return existing
  if (config.useEmulators) {
    process.env.FIREBASE_AUTH_EMULATOR_HOST ??= config.emulatorAuthHost
    process.env.FIRESTORE_EMULATOR_HOST ??= config.emulatorFirestoreHost
    return initializeApp({ projectId: config.firebaseProjectId })
  }
  const serviceAccount = parseServiceAccount(process.env[SERVICE_ACCOUNT_ENV])
  assertServiceAccountProject(serviceAccount, config.firebaseProjectId)
  return initializeApp({ credential: cert(serviceAccount), projectId: config.firebaseProjectId })
}

export function adminAuth(): Auth {
  return getAuth(adminApp())
}

export function adminFirestore(): Firestore {
  return getFirestore(adminApp())
}
