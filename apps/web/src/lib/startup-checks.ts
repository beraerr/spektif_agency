import {
  assertServiceAccountProject,
  parseServiceAccount,
  SERVICE_ACCOUNT_ENV,
} from './firebase-admin-credentials'

/** Runtime variables the production server cannot work without. */
const REQUIRED_RUNTIME_ENV = ['NEXTAUTH_SECRET', 'NEXTAUTH_URL'] as const

/**
 * Describes what is wrong with the runtime configuration, or returns null when it is complete.
 * The message never contains a secret value.
 */
export function runtimeConfigProblem(env: Record<string, string | undefined>, firebaseProjectId: string): string | null {
  const missing = REQUIRED_RUNTIME_ENV.filter(name => !env[name])
  if (missing.length > 0) {
    return `Missing runtime environment variable(s): ${missing.join(', ')}. See deploy/.env.runtime.example.`
  }
  try {
    assertServiceAccountProject(parseServiceAccount(env[SERVICE_ACCOUNT_ENV]), firebaseProjectId)
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
  return null
}

/**
 * Stops the server at startup when the production configuration is incomplete: Next.js would otherwise
 * keep answering every request with a 500. The container then exits and the log says why.
 */
export function exitOnInvalidRuntimeConfig(env: Record<string, string | undefined>, firebaseProjectId: string): void {
  const problem = runtimeConfigProblem(env, firebaseProjectId)
  if (problem) {
    console.error(`[startup] Invalid configuration, shutting down: ${problem}`)
    process.exit(1)
  }
}
