import type { DemoRole } from '@/lib/demo-accounts'

export interface DemoSessionDeps {
  /** The uid of the seeded demo account that is the entry point of `role`, or null when the seed was not run. */
  findDemoUid(role: DemoRole): Promise<string | null>
  createCustomToken(uid: string): Promise<string>
}

export type DemoSessionResult = { ok: true; customToken: string } | { ok: false; reason: 'not-seeded' }

/** Mints a custom token for the demo account of a role. */
export async function createDemoSession(deps: DemoSessionDeps, role: DemoRole): Promise<DemoSessionResult> {
  const uid = await deps.findDemoUid(role)
  if (!uid) return { ok: false, reason: 'not-seeded' }
  return { ok: true, customToken: await deps.createCustomToken(uid) }
}
