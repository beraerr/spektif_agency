import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LiveBoardsProvider, useLiveBoards } from '@/contexts/live-boards-context'

type Handler = (snapshot: { docs: unknown[] }) => void
const active = new Map<symbol, { target: string; next: Handler }>()

vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { id: 'u1', organizationId: 'org-1', role: 'ADMIN' } }, status: 'authenticated' }),
}))
vi.mock('@/lib/firebase', () => ({ db: {}, waitForFirebaseUser: async () => ({ uid: 'u1' }) }))
vi.mock('firebase/firestore', async importOriginal => ({
  ...(await importOriginal<typeof import('firebase/firestore')>()),
  onSnapshot: (target: string, next: Handler) => {
    const id = Symbol(target)
    active.set(id, { target, next })
    return () => active.delete(id)
  },
}))
vi.mock('@/lib/board-realtime', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/board-realtime')>()),
  visibleBoardsQuery: () => 'boards',
  listsQuery: (boardId: string) => `lists:${boardId}`,
  cardsQuery: (boardId: string) => `cards:${boardId}`,
  parseBoard: (snapshot: { id: string }) => ({
    id: snapshot.id, title: snapshot.id, organizationId: 'org-1', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', members: [],
  }),
}))

const BOARD_IDS = ['a', 'b', 'c', 'd']
const count = (prefix: string) => [...active.values()].filter(entry => entry.target === prefix || entry.target.startsWith(`${prefix}:`)).length
const totals = () => ({ boards: count('boards'), lists: count('lists'), cards: count('cards') })

function Titles() {
  useLiveBoards()
  return null
}
function Dashboard() {
  useLiveBoards({ withContent: true })
  return null
}

beforeEach(() => active.clear())
afterEach(cleanup)

async function deliverBoards() {
  await waitFor(() => expect(count('boards')).toBe(1))
  const entry = [...active.values()].find(candidate => candidate.target === 'boards')
  act(() => entry?.next({ docs: BOARD_IDS.map(id => ({ id })) }))
}

describe('live boards listeners', () => {
  it('opens only the board listener until a page asks for lists and cards, and releases them when it leaves', async () => {
    const view = render(<LiveBoardsProvider><Titles /></LiveBoardsProvider>)
    await deliverBoards()
    expect(totals()).toEqual({ boards: 1, lists: 0, cards: 0 })

    view.rerender(<LiveBoardsProvider><Titles /><Dashboard /></LiveBoardsProvider>)
    await waitFor(() => expect(totals()).toEqual({ boards: 1, lists: BOARD_IDS.length, cards: BOARD_IDS.length }))

    view.rerender(<LiveBoardsProvider><Titles /></LiveBoardsProvider>)
    await waitFor(() => expect(totals()).toEqual({ boards: 1, lists: 0, cards: 0 }))

    view.unmount()
    expect(totals()).toEqual({ boards: 0, lists: 0, cards: 0 })
  })

  it('shares one set of content listeners between several consumers', async () => {
    render(<LiveBoardsProvider><Dashboard /><Dashboard /></LiveBoardsProvider>)
    await deliverBoards()
    await waitFor(() => expect(totals()).toEqual({ boards: 1, lists: BOARD_IDS.length, cards: BOARD_IDS.length }))
  })
})
