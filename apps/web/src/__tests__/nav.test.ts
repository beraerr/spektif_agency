import { describe, expect, it } from 'vitest'
import {
  activeClientNavId,
  activeNavId,
  CLIENT_NAV_ITEMS,
  DOCK_MAX,
  dockModel,
  navItemsFor,
} from '@/lib/nav'

const ORG = 'org-1'

describe('navItemsFor', () => {
  it('gives administrators every item', () => {
    const ids = navItemsFor({ role: 'admin', organizationId: ORG }).map((item) => item.id)
    expect(ids).toEqual(['dashboard', 'boards', 'calendar', 'chat', 'accounting', 'employees', 'clients'])
  })

  it('gives accountants accounting but no people management', () => {
    const ids = navItemsFor({ role: 'accountant', organizationId: ORG }).map((item) => item.id)
    expect(ids).toContain('accounting')
    expect(ids).not.toContain('employees')
    expect(ids).not.toContain('clients')
  })

  it('gives employees boards, calendar and chat only', () => {
    const ids = navItemsFor({ role: 'employee', organizationId: ORG }).map((item) => item.id)
    expect(ids).toEqual(['dashboard', 'boards', 'calendar', 'chat'])
  })

  it('gives clients and users without an organization nothing', () => {
    expect(navItemsFor({ role: 'client', organizationId: ORG })).toEqual([])
    expect(navItemsFor({ role: 'admin' })).toEqual([])
    expect(navItemsFor({ organizationId: ORG })).toEqual([])
  })

  it('treats the role case-insensitively', () => {
    expect(navItemsFor({ role: ' ADMIN ', organizationId: ORG })).toHaveLength(7)
  })
})

describe('activeNavId', () => {
  const items = navItemsFor({ role: 'admin', organizationId: ORG })

  it('matches the item for the current page', () => {
    expect(activeNavId(items, `/org/${ORG}/calendar`)).toBe('calendar')
    expect(activeNavId(items, `/org/${ORG}/chat/`)).toBe('chat')
    expect(activeNavId(items, '/dashboard')).toBe('dashboard')
  })

  it('keeps Boards active on a board and on its sub-pages', () => {
    expect(activeNavId(items, `/org/${ORG}/boards`)).toBe('boards')
    expect(activeNavId(items, `/org/${ORG}/board/b1`)).toBe('boards')
    expect(activeNavId(items, `/org/${ORG}/board/b1/calendar`)).toBe('boards')
  })

  it('does not match a path that only shares a prefix of letters', () => {
    expect(activeNavId(items, `/org/${ORG}/boards-archive`)).toBeNull()
  })

  it('returns null outside the navigation', () => {
    expect(activeNavId(items, '/auth/login')).toBeNull()
  })
})

describe('dockModel', () => {
  const items = (count: number) => Array.from({ length: count }, (_, index) => `item-${index}`)

  it('shows up to five items and no More', () => {
    for (const count of [0, 1, 4, DOCK_MAX]) {
      expect(dockModel(items(count))).toEqual({ primary: items(count), more: [] })
    }
  })

  it('keeps four items and moves the rest to More when there are more than five', () => {
    expect(dockModel(items(6))).toEqual({ primary: items(4), more: ['item-4', 'item-5'] })
    const admin = dockModel(navItemsFor({ role: 'admin', organizationId: ORG }))
    expect(admin.primary.map((item) => item.id)).toEqual(['dashboard', 'boards', 'calendar', 'chat'])
    expect(admin.more.map((item) => item.id)).toEqual(['accounting', 'employees', 'clients'])
  })

  it('shows every item of a role with five or fewer', () => {
    const employee = dockModel(navItemsFor({ role: 'employee', organizationId: ORG }))
    expect(employee.more).toEqual([])
    expect(employee.primary).toHaveLength(4)
  })
})

describe('client portal nav', () => {
  it('lists the separate portal pages', () => {
    expect(CLIENT_NAV_ITEMS.map((item) => item.id)).toEqual([
      'overview',
      'projects',
      'workLog',
      'calendar',
      'payments',
      'messages',
    ])
  })

  it('marks the active page and invoice sub-routes', () => {
    expect(activeClientNavId('/client/dashboard')).toBe('overview')
    expect(activeClientNavId('/client/projects')).toBe('projects')
    expect(activeClientNavId('/client/work-log')).toBe('workLog')
    expect(activeClientNavId('/client/calendar')).toBe('calendar')
    expect(activeClientNavId('/client/payments')).toBe('payments')
    expect(activeClientNavId('/client/invoices/inv-1/pay')).toBe('payments')
    expect(activeClientNavId('/client/chat')).toBe('messages')
    expect(activeClientNavId('/client')).toBeNull()
  })

  it('puts overview through payments in the dock and messages under More', () => {
    const dock = dockModel(CLIENT_NAV_ITEMS)
    expect(dock.primary.map((item) => item.id)).toEqual([
      'overview',
      'projects',
      'workLog',
      'calendar',
    ])
    expect(dock.more.map((item) => item.id)).toEqual(['payments', 'messages'])
  })
})
