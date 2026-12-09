/**
 * Runs once when the Next.js server starts. In production it checks the runtime configuration, so a
 * missing secret stops the container with a clear message instead of failing on the first login.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  // `next build` must work with placeholders only; the checks belong to the running server.
  if (process.env.NEXT_PHASE === 'phase-production-build') return
  if (process.env.NODE_ENV !== 'production') return

  const { config } = await import('./lib/config')
  const { exitOnInvalidRuntimeConfig } = await import('./lib/startup-checks')
  exitOnInvalidRuntimeConfig(process.env, config.firebaseProjectId)
}
