/** Locale-less application paths. Run them through the helpers of `lib/navigation` to get a localized URL. */

export function loginPath(): string {
  return '/auth/login'
}

/** The landing page of a role: clients and employees have their own dashboard, everyone else uses /dashboard. */
export function homePath(role: string): string {
  switch (role.toLowerCase().trim()) {
    case 'client':
      return '/client/dashboard'
    case 'employee':
      return '/employee/dashboard'
    default:
      return '/dashboard'
  }
}

export function boardPath(orgId: string, boardId: string): string {
  return `/org/${orgId}/board/${boardId}`
}
