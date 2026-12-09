/**
 * Central runtime configuration. This is the only module that decides which
 * environment the web app is running in and where the backend lives.
 */

const DEFAULT_DEV_PROJECT_ID = 'demo-spektif'
const FUNCTIONS_REGION = 'europe-west4'
const EMULATOR_FUNCTIONS_HOST = 'http://localhost:5001'
const EMULATOR_AUTH_HOST = 'localhost:9099'
const EMULATOR_FIRESTORE_HOST = 'localhost:8080'
const DEFAULT_PRODUCT_NAME = 'Spektif'
const CLIENT_SITE_URL = 'https://spektifajans.com'

const isDevelopment = process.env.NODE_ENV === 'development'

// Next.js only inlines NEXT_PUBLIC_* variables when they are referenced literally.
const configuredProjectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
const configuredFunctionsUrl = process.env.NEXT_PUBLIC_FIREBASE_FUNCTIONS_URL
const configuredProductName = process.env.NEXT_PUBLIC_PRODUCT_NAME

const firebaseProjectId = configuredProjectId || (isDevelopment ? DEFAULT_DEV_PROJECT_ID : undefined)

function resolveFunctionsBaseUrl(): string {
  if (isDevelopment) {
    return `${EMULATOR_FUNCTIONS_HOST}/${firebaseProjectId}/${FUNCTIONS_REGION}`
  }
  if (!configuredFunctionsUrl) {
    throw new Error(
      'NEXT_PUBLIC_FIREBASE_FUNCTIONS_URL is not set. It is required outside of development.'
    )
  }
  return configuredFunctionsUrl.replace(/\/+$/, '')
}

if (!firebaseProjectId) {
  throw new Error(
    'NEXT_PUBLIC_FIREBASE_PROJECT_ID is not set. It is required outside of development.'
  )
}

const productName =
  configuredProductName && configuredProductName.trim().length > 0
    ? configuredProductName.trim()
    : DEFAULT_PRODUCT_NAME

/** Absent or any value other than the string "false" keeps the Spektif credit visible. */
const showClientCredit = process.env.NEXT_PUBLIC_SHOW_CLIENT_CREDIT !== 'false'

export const config = {
  firebaseProjectId,
  functionsBaseUrl: resolveFunctionsBaseUrl(),
  useEmulators: isDevelopment,
  emulatorAuthHost: EMULATOR_AUTH_HOST,
  emulatorFirestoreHost: EMULATOR_FIRESTORE_HOST,
  /** Shows the "Try the demo" buttons on the login page. */
  demoMode: process.env.NEXT_PUBLIC_DEMO_MODE === 'true',
  /** Display name for the product (nav, footer, login, document title). */
  productName,
  /** Shows the "Made for Spektif" credit on the landing page. */
  showClientCredit,
  /** Public website of the agency this product was built for. */
  clientSiteUrl: CLIENT_SITE_URL,
} as const
