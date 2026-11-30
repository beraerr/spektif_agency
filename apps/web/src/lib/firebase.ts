import { initializeApp, getApps, FirebaseApp, FirebaseOptions } from 'firebase/app'
import { getAuth, connectAuthEmulator, Auth, User } from 'firebase/auth'
import { getFirestore, connectFirestoreEmulator, Firestore } from 'firebase/firestore'
import { config } from './config'

// Local development talks to the emulators and needs no real project values.
const emulatorOptions: FirebaseOptions = {
  apiKey: 'demo-api-key',
  authDomain: 'localhost',
  projectId: config.firebaseProjectId,
  appId: 'demo-app-id',
}

function productionOptions(): FirebaseOptions {
  const options: FirebaseOptions = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
  }
  if (!options.apiKey || !options.authDomain || !options.projectId || !options.appId) {
    throw new Error(
      'NEXT_PUBLIC_FIREBASE_API_KEY, _AUTH_DOMAIN, _PROJECT_ID and _APP_ID are required outside of development.'
    )
  }
  return options
}

const app: FirebaseApp = getApps()[0] ?? initializeApp(config.useEmulators ? emulatorOptions : productionOptions())
const auth: Auth = getAuth(app)
const db: Firestore = getFirestore(app)

if (config.useEmulators && typeof window !== 'undefined' && !auth.emulatorConfig) {
  connectAuthEmulator(auth, `http://${config.emulatorAuthHost}`, { disableWarnings: true })
}

if (config.useEmulators && typeof window !== 'undefined') {
  const [host, port] = config.emulatorFirestoreHost.split(':')
  connectFirestoreEmulator(db, host, Number(port))
}

/**
 * Resolves with the signed-in Firebase user (or null) once the SDK has restored
 * its session. Always wait for this before the first API request.
 */
export async function waitForFirebaseUser(): Promise<User | null> {
  await auth.authStateReady()
  return auth.currentUser
}

export { auth, db }
export default app
