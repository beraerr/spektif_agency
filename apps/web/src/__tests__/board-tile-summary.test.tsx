import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen } from '@testing-library/react'
import { BoardTile } from '@/components/dashboard/board-tile'
import type { LiveBoard } from '@/hooks/use-live-boards'
import { renderInLocale } from './test-utils'

vi.mock('next/image', () => ({
  default: (props: { alt: string; src: string }) => (
    <span role="img" aria-label={props.alt} data-src={props.src} />
  ),
}))

afterEach(() => {
  cleanup()
})

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  })
})

function liveBoard(overrides: Partial<LiveBoard> = {}): LiveBoard {
  return {
    id: 'board-1',
    title: 'Creative',
    organizationId: 'org-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    members: [],
    lists: [],
    contentStatus: 'ready',
    cardCount: 33,
    doneCount: 3,
    nextDueAt: '2026-12-20T10:00:00.000Z',
    ...overrides,
  }
}

describe('BoardTile summary (shared dashboard + Boards page)', () => {
  it('renders the same denormalized progress for the same board data', () => {
    const board = liveBoard()
    const now = new Date('2026-12-15T12:00:00.000Z')
    const people = new Map<string, { name: string }>()

    const first = renderInLocale(
      'en',
      <BoardTile board={board} organizationId="org-1" people={people} peopleLoaded now={now} />
    )
    expect(screen.getByText(/3 of 33/)).toBeTruthy()
    first.unmount()

    // Boards page path: same tile, same summary fields, no lists/cards loaded.
    renderInLocale(
      'en',
      <BoardTile
        board={{ ...board, lists: [], contentStatus: 'loading' }}
        organizationId="org-1"
        people={people}
        peopleLoaded
        now={now}
      />
    )
    expect(screen.getByText(/3 of 33/)).toBeTruthy()
  })
})
