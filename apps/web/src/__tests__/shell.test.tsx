import type { ReactNode } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { renderInLocale } from './test-utils'
import { SidebarContent } from '@/components/shell/sidebar'
import { CommandPalette } from '@/components/shell/command-palette'
import { GlassNav } from '@/components/brand/glass-nav'
import { paletteBoards, paletteCards } from '@/lib/command-palette'
import type { LiveBoard } from '@/hooks/use-live-boards'

const navigation = vi.hoisted(() => ({ pathname: '/dashboard', push: vi.fn() }))

vi.mock('next/image', () => ({
  default: (props: { alt: string; src: string }) => <span role="img" aria-label={props.alt} data-src={props.src} />,
}))
vi.mock('@/lib/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: navigation.push, replace: vi.fn() }),
}))
vi.mock('@/components/chat/chat-unread-badge', () => ({ ChatUnreadBadge: () => null }))
vi.mock('@/components/shell/user-menu', () => ({ UserMenu: () => null }))
vi.mock('@/components/language-switcher', () => ({ LanguageSwitcher: () => null }))
vi.mock('@/components/theme-switcher', () => ({ ThemeSwitcher: () => null }))

const live = vi.hoisted(() => ({ boards: [] as unknown[] }))
vi.mock('@/contexts/live-boards-context', () => ({
  useLiveBoards: () => ({ boards: live.boards, status: 'ready', retry: vi.fn() }),
}))

function liveBoard(id: string, title: string, cardTitles: string[] = [], pinned = false): LiveBoard {
  return {
    id, title, organizationId: 'org-1', createdAt: '', updatedAt: '', members: [], pinned, contentStatus: 'ready',
    lists: [{
      id: `${id}-l`, boardId: id, title: 'To do', position: 0,
      cards: cardTitles.map((cardTitle, index) => ({
        id: `${id}-c${index}`, listId: `${id}-l`, title: cardTitle, position: index, archived: false,
        memberIds: [], attachments: [], scopes: [],
      })),
    }],
  }
}

beforeAll(() => {
  // cmdk measures and scrolls; jsdom has neither.
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  cleanup()
  live.boards = []
  navigation.pathname = '/dashboard'
})

const user = (role: string) => ({ id: 'u1', name: 'Test User', role, roleLabel: role, organizationId: 'org-1' })

describe('sidebar', () => {
  const linkNames = () => within(screen.getByRole('navigation', { name: 'Main navigation' })).getAllByRole('link').map((link) => link.textContent)

  it('shows every page to an administrator', () => {
    renderInLocale('en', <SidebarContent user={user('admin')} collapsed={false} />)
    expect(linkNames()).toEqual(expect.arrayContaining(['Dashboard', 'Boards', 'Calendar', 'Chat', 'Accounting', 'Employees', 'Clients']))
  })

  it('shows an employee boards, calendar and chat but not accounting or people', () => {
    renderInLocale('en', <SidebarContent user={user('employee')} collapsed={false} />)
    const names = linkNames()
    expect(names).toEqual(expect.arrayContaining(['Dashboard', 'Boards', 'Calendar', 'Chat']))
    expect(names).not.toContain('Accounting')
    expect(names).not.toContain('Employees')
    expect(names).not.toContain('Clients')
  })

  it('marks only the current page, and keeps Boards active on a board', () => {
    navigation.pathname = '/org/org-1/board/b1'
    renderInLocale('en', <SidebarContent user={user('admin')} collapsed={false} />)
    const current = screen.getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page')
    expect(current.map((link) => link.textContent)).toEqual(['Boards'])
  })

  it('lists pinned boards only', () => {
    live.boards = [liveBoard('b1', 'Pinned one', [], true), liveBoard('b2', 'Not pinned')]
    renderInLocale('en', <SidebarContent user={user('admin')} collapsed={false} />)
    expect(screen.getByRole('link', { name: 'Pinned one' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Not pinned' })).toBeNull()
  })

  it('keeps accessible names when collapsed', () => {
    renderInLocale('en', <SidebarContent user={user('employee')} collapsed />)
    expect(screen.getByRole('link', { name: 'Boards' })).toBeTruthy()
  })
})

describe('command palette', () => {
  it('lists exactly the boards the live listeners deliver and the pages of the role', () => {
    live.boards = [liveBoard('b1', 'Visible A'), liveBoard('b2', 'Visible B')]
    renderInLocale('en', <CommandPalette open onOpenChange={vi.fn()} role="employee" organizationId="org-1" />)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Visible A')).toBeTruthy()
    expect(within(dialog).getByText('Visible B')).toBeTruthy()
    expect(within(dialog).queryByText('Accounting')).toBeNull()
    expect(within(dialog).getByText('Calendar')).toBeTruthy()
  })

  it('finds cards by title among the visible boards only, and jumps to the card', () => {
    live.boards = [liveBoard('b1', 'Board A', ['Write invoice', 'Plan launch'])]
    renderInLocale('en', <CommandPalette open onOpenChange={vi.fn()} role="admin" organizationId="org-1" />)
    fireEvent.change(screen.getByPlaceholderText('Type a page, board or card…'), { target: { value: 'invoice' } })
    const result = screen.getByText('Write invoice')
    expect(screen.queryByText('Plan launch')).toBeNull()
    fireEvent.click(result)
    expect(navigation.push).toHaveBeenCalledWith('/org/org-1/board/b1?card=b1-c0')
  })

  it('does not search cards of a board that is not in the live data', () => {
    const boards = [liveBoard('b1', 'Mine', ['Secret plan'])]
    expect(paletteBoards(boards).map((board) => board.id)).toEqual(['b1'])
    expect(paletteCards(boards, 'secret', 5)).toHaveLength(1)
    expect(paletteCards([], 'secret', 5)).toEqual([])
    expect(paletteCards(boards, '  ', 5)).toEqual([])
  })
})

describe('GlassNav active state', () => {
  const items = [
    { id: 'features', label: 'Features', href: '#features' },
    { id: 'login', label: 'Sign in', href: '/auth/login' },
  ]

  it('marks only the active item, with the same state in the desktop and phone menus', () => {
    renderInLocale('en', <GlassNav items={items} activeId="features" />)
    const features = screen.getAllByRole('link', { name: 'Features' })
    expect(features.every((link) => link.getAttribute('aria-current') === 'location')).toBe(true)
    const login = screen.getAllByRole('link', { name: 'Sign in' })
    expect(login.every((link) => !link.hasAttribute('aria-current'))).toBe(true)
    expect(features[0].className).toContain('btn-gradient')
    expect(login[0].className).not.toContain('btn-gradient')
  })

  it('marks a route item as the current page', () => {
    renderInLocale('en', <GlassNav items={items} activeId="login" />)
    expect(screen.getAllByRole('link', { name: 'Sign in' })[0].getAttribute('aria-current')).toBe('page')
  })
})
