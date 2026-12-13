import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { BoardTile } from '@/components/dashboard/board-tile'
import { BoardTileMenu } from '@/components/boards/board-tile-menu'
import type { LiveBoard } from '@/hooks/use-live-boards'
import { renderInLocale } from './test-utils'

const sessionState = vi.hoisted(() => ({
  role: 'admin' as string,
}))

vi.mock('next-auth/react', () => ({
  useSession: () => ({
    data: { user: { id: 'user-1', role: sessionState.role, organizationId: 'org-1', name: 'User' } },
  }),
}))

vi.mock('@/lib/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={typeof href === 'string' ? href : '#'} {...rest}>{children}</a>
  ),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/org/org-1/boards',
  redirect: vi.fn(),
  getPathname: ({ href }: { href: string }) => href,
}))

vi.mock('@/lib/api', () => ({
  apiClient: {
    pinBoard: vi.fn(),
    updateBoard: vi.fn(),
    deleteBoard: vi.fn(),
    updateBoardBackground: vi.fn(),
  },
}))

vi.mock('@/lib/auth-client', () => ({
  getApiToken: vi.fn(),
  getCurrentUserId: vi.fn(),
  signOutEverywhere: vi.fn(),
}))

vi.mock('@/lib/firebase', () => ({
  auth: {},
  db: {},
  default: {},
  waitForFirebaseUser: vi.fn(),
}))

vi.mock('@/lib/firebase-storage', () => ({
  getFirebaseStorage: vi.fn(),
}))

vi.mock('next/image', () => ({
  default: (props: { alt: string; src: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={props.alt} src={typeof props.src === 'string' ? props.src : ''} />
  ),
}))

afterEach(cleanup)

beforeEach(() => {
  sessionState.role = 'admin'
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  })
  // Radix measures the trigger; jsdom returns zeros without this.
  Element.prototype.getBoundingClientRect = () =>
    ({ width: 32, height: 32, top: 0, left: 0, bottom: 32, right: 32, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
})

const board: LiveBoard = {
  id: 'board-1',
  title: 'Creative Studio',
  description: '',
  organizationId: 'org-1',
  members: [],
  lists: [],
  pinned: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  contentStatus: 'ready',
}

function openMenu() {
  const trigger = screen.getByRole('button', { name: 'Board menu' })
  fireEvent.pointerDown(trigger, { button: 0, ctrl: 0 })
  fireEvent.pointerUp(trigger, { button: 0, ctrl: 0 })
  fireEvent.click(trigger)
}

describe('BoardTileMenu', () => {
  it('opens a portalled menu that is not inside the tile, without growing the tile', async () => {
    renderInLocale(
      'en',
      <div data-testid="tile-wrap">
        <BoardTile
          board={board}
          organizationId="org-1"
          people={new Map()}
          peopleLoaded
          now={new Date('2026-12-11T12:00:00Z')}
          cornerAction={<BoardTileMenu board={board} organizationId="org-1" />}
        />
      </div>
    )

    const wrap = screen.getByTestId('tile-wrap')
    const heightBefore = wrap.getBoundingClientRect().height
    openMenu()

    const menu = await screen.findByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: /Open/i })).toBeTruthy()
    expect(within(menu).getByRole('menuitem', { name: /Rename/i })).toBeTruthy()
    expect(within(menu).getByRole('menuitem', { name: /Pin/i })).toBeTruthy()
    expect(within(menu).getByRole('menuitem', { name: /Change background/i })).toBeTruthy()
    expect(within(menu).getByRole('menuitem', { name: /Delete/i })).toBeTruthy()

    expect(menu.closest('[data-testid="tile-wrap"]')).toBeNull()
    expect(wrap.contains(menu)).toBe(false)
    expect(wrap.getBoundingClientRect().height).toBe(heightBefore)
  })

  it('hides Change background for an employee', async () => {
    sessionState.role = 'employee'
    renderInLocale('en', <BoardTileMenu board={board} organizationId="org-1" />)
    openMenu()
    const menu = await screen.findByRole('menu')
    expect(within(menu).queryByRole('menuitem', { name: /Change background/i })).toBeNull()
    expect(within(menu).getByRole('menuitem', { name: /Open/i })).toBeTruthy()
  })
})
