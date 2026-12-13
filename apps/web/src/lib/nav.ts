import { canAccessAccounting } from '@/lib/permissions'
import { homePath } from '@/lib/routes'

/** Icons are chosen by the sidebar; this module only decides WHICH items a user gets and which one is active. */
export type NavId = 'dashboard' | 'boards' | 'calendar' | 'chat' | 'accounting' | 'employees' | 'clients'

export interface NavItem {
  id: NavId
  /** Locale-less path (the navigation helpers add the locale). */
  href: string
  /** The item is active on these path prefixes (the href itself always counts). */
  activePrefixes: string[]
}

export interface NavUser {
  role?: string
  organizationId?: string
}

const normalize = (role: string | undefined): string => (role ?? '').toLowerCase().trim()

/**
 * The primary navigation of a signed-in staff user, with the same role rules the old per-page links had:
 * administrators also manage employees and clients, accounting is for administrators and accountants,
 * everyone on staff has boards, calendar and chat. Clients have their own portal and get no items.
 */
export function navItemsFor(user: NavUser): NavItem[] {
  const role = normalize(user.role)
  const org = user.organizationId
  if (role === 'client' || role === '' || !org) return []

  const home = homePath(role)
  const items: NavItem[] = [
    { id: 'dashboard', href: home, activePrefixes: [home] },
    { id: 'boards', href: `/org/${org}/boards`, activePrefixes: [`/org/${org}/boards`, `/org/${org}/board/`] },
    { id: 'calendar', href: `/org/${org}/calendar`, activePrefixes: [`/org/${org}/calendar`] },
    { id: 'chat', href: `/org/${org}/chat`, activePrefixes: [`/org/${org}/chat`] },
  ]
  if (canAccessAccounting(user)) {
    items.push({ id: 'accounting', href: `/org/${org}/accounting`, activePrefixes: [`/org/${org}/accounting`] })
  }
  if (role === 'admin') {
    items.push({ id: 'employees', href: `/org/${org}/employees`, activePrefixes: [`/org/${org}/employees`] })
    items.push({ id: 'clients', href: `/org/${org}/clients`, activePrefixes: [`/org/${org}/clients`] })
  }
  return items
}

const trimmed = (pathname: string): string => (pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname)

/** Length of the longest prefix of the item that `pathname` is on or below (0 = no match). `/org/x/boards` does not match `/org/x/boards-archive`. */
function matchLength(item: { activePrefixes: string[] }, pathname: string): number {
  const path = trimmed(pathname)
  let best = 0
  for (const prefix of item.activePrefixes) {
    const matches = prefix.endsWith('/') ? path.startsWith(prefix) : path === prefix || path.startsWith(`${prefix}/`)
    if (matches) best = Math.max(best, prefix.length)
  }
  return best
}

export function isNavActive(item: NavItem, pathname: string): boolean {
  return matchLength(item, pathname) > 0
}

/** The id of the active item. A path can match more than one item, so the longest match wins. */
export function activeNavId(items: readonly NavItem[], pathname: string): NavId | null {
  let best: { id: NavId; length: number } | null = null
  for (const item of items) {
    const length = matchLength(item, pathname)
    if (length > 0 && (!best || length > best.length)) best = { id: item.id, length }
  }
  return best?.id ?? null
}

/** The floating dock holds at most this many entries, "More" included. */
export const DOCK_MAX = 5

/**
 * Splits the items between the phone dock and its "More" sheet: up to `DOCK_MAX` items are all shown and there is
 * no "More"; with more items the dock keeps the first `DOCK_MAX - 1` and "More" takes the rest, in order.
 */
export function dockModel<T>(items: readonly T[]): { primary: T[]; more: T[] } {
  if (items.length <= DOCK_MAX) return { primary: [...items], more: [] }
  return { primary: items.slice(0, DOCK_MAX - 1), more: items.slice(DOCK_MAX - 1) }
}

/** Client portal navigation: separate pages under `/client/...`. */
export type ClientNavId = 'overview' | 'projects' | 'workLog' | 'calendar' | 'payments' | 'messages'

export interface ClientNavItem {
  id: ClientNavId
  href: string
  activePrefixes: string[]
}

export const CLIENT_NAV_ITEMS: readonly ClientNavItem[] = [
  { id: 'overview', href: '/client/dashboard', activePrefixes: ['/client/dashboard'] },
  { id: 'projects', href: '/client/projects', activePrefixes: ['/client/projects'] },
  { id: 'workLog', href: '/client/work-log', activePrefixes: ['/client/work-log'] },
  { id: 'calendar', href: '/client/calendar', activePrefixes: ['/client/calendar'] },
  { id: 'payments', href: '/client/payments', activePrefixes: ['/client/payments', '/client/invoices'] },
  { id: 'messages', href: '/client/chat', activePrefixes: ['/client/chat'] },
]

export function activeClientNavId(pathname: string): ClientNavId | null {
  let best: { id: ClientNavId; length: number } | null = null
  for (const item of CLIENT_NAV_ITEMS) {
    const length = matchLength(item, pathname)
    if (length > 0 && (!best || length > best.length)) best = { id: item.id, length }
  }
  return best?.id ?? null
}
