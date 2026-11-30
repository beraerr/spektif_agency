import type { Scope } from '@/types/board'
import type { EmployeeLevel } from '@/types/user'

interface PermissionSubject {
  role?: string
  level?: EmployeeLevel
}

/**
 * Mirror of `canManageAdministrative` in the Firebase Functions: administrative
 * work may be managed by admins and by anyone with level 'director'.
 * The backend is the source of truth; this only decides what the UI offers.
 */
export function canManageAdministrative(user: PermissionSubject | undefined): boolean {
  const role = (user?.role ?? '').toLowerCase().trim()
  return role === 'admin' || user?.level === 'director'
}

/** Mirror of `assertCanEditCard`: an administrative card is read-only for everyone else. */
export function canEditCard(user: PermissionSubject | undefined, card: { scopes?: Scope[] }): boolean {
  const role = (user?.role ?? '').toLowerCase().trim()
  if (role === 'client') return false
  if (card.scopes?.includes('administrative')) return canManageAdministrative(user)
  return true
}
