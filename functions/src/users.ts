import { normalizeRole } from './access';

export const EMPLOYEE_LEVELS = ['director', 'manager', 'staff'] as const;
export type EmployeeLevel = typeof EMPLOYEE_LEVELS[number];
export const DEFAULT_EMPLOYEE_LEVEL: EmployeeLevel = 'staff';

export function isOneOf<T extends string>(allowed: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value);
}

/**
 * Custom claims of a Firebase Auth user, derived from its `users/{uid}` document: role, level and
 * organization, plus the `isDemo` marker of the public demo accounts. The Firestore rules and the browser read them from the ID token.
 */
export function claimsFor(user: FirebaseFirestore.DocumentData) {
  return {
    role: normalizeRole(user.role),
    organizationId: user.organizationId,
    level: isOneOf(EMPLOYEE_LEVELS, user.level) ? user.level : DEFAULT_EMPLOYEE_LEVEL,
    isDemo: user.isDemo === true
  };
}
