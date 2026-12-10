/**
 * The four roles of the public demo (`/demo`). Which seeded account a role signs in as is decided by the
 * server (`demoEntry` marker on the user documents), not here: the web app knows no demo credentials at all.
 */
export const DEMO_ROLES = ['admin', 'accountant', 'employee', 'client'] as const

export type DemoRole = (typeof DEMO_ROLES)[number]

export function isDemoRole(value: unknown): value is DemoRole {
  return typeof value === 'string' && (DEMO_ROLES as readonly string[]).includes(value)
}
