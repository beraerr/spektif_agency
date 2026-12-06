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

/**
 * Mirror of `assertCanAccessAccounting`: money (entries, amounts, salaries) is
 * only for administrators and accountants. The backend enforces it; this only
 * decides what the UI offers.
 */
export function canAccessAccounting(user: PermissionSubject | undefined): boolean {
  const role = (user?.role ?? '').toLowerCase().trim()
  return role === 'admin' || role === 'accountant'
}

/** Mirror of `assertCanEditCard`: an administrative card is read-only for everyone else. */
export function canEditCard(user: PermissionSubject | undefined, card: { scopes?: Scope[] }): boolean {
  const role = (user?.role ?? '').toLowerCase().trim()
  if (role === 'client') return false
  if (card.scopes?.includes('administrative')) return canManageAdministrative(user)
  return true
}

/**
 * Mirror of `assertCanEditCalendarItem`: the creator, administrators and staff with level 'director' may change
 * or remove a calendar item. The backend decides; this only chooses what the UI offers.
 */
export function canEditCalendarItem(user: (PermissionSubject & { id?: string }) | undefined, item: { createdBy: string }): boolean {
  const role = (user?.role ?? '').toLowerCase().trim()
  return role === 'admin' || user?.level === 'director' || (user?.id !== undefined && user.id === item.createdBy)
}

/**
 * Mirror of `deleteComment`: the author, administrators and directors may delete a comment.
 * Seeded comments have `authorId: null` — only admins/directors. The backend decides.
 */
export function canDeleteComment(
  user: (PermissionSubject & { id?: string }) | undefined,
  comment: { authorId: string | null }
): boolean {
  if (canManageAdministrative(user)) return true
  return user?.id !== undefined && comment.authorId !== null && user.id === comment.authorId
}
