import { describe, expect, it } from 'vitest'
import { activeNavId, navItemsFor } from '@/lib/nav'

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
