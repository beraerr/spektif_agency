import { beforeEach, describe, expect, it, vi } from 'vitest'

const firestore = vi.hoisted(() => ({
  pages: [] as number[],
  limits: [] as number[],
  wheres: [] as unknown[][],
  batches: [] as { updates: number; committed: boolean }[],
}))

vi.mock('@/lib/firebase', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  Timestamp: class {},
  collection: () => ({}),
  doc: () => ({}),
  limit: (count: number) => {
    firestore.limits.push(count)
    return { count }
  },
  orderBy: () => ({}),
  query: (...parts: unknown[]) => parts,
  serverTimestamp: () => 'server-time',
  updateDoc: vi.fn(),
  where: (...condition: unknown[]) => {
    firestore.wheres.push(condition)
    return condition
  },
  // Each call answers with the next page of unread notifications, then with none.
  getDocs: async () => {
    const size = firestore.pages.shift() ?? 0
    const docs = Array.from({ length: size }, (_, index) => ({ ref: { id: `n-${index}` } }))
    return { empty: size === 0, docs }
  },
  writeBatch: () => {
    const batch = { updates: 0, committed: false }
    firestore.batches.push(batch)
    return {
      update: () => {
        batch.updates++
      },
      commit: async () => {
        batch.committed = true
      },
    }
  },
}))

import { MAX_BADGE_COUNT, markAllNotificationsRead, unreadNotificationsQuery, UNREAD_QUERY_LIMIT } from '@/lib/notifications'

beforeEach(() => {
  firestore.pages = []
  firestore.limits = []
  firestore.wheres = []
  firestore.batches = []
})

describe('unread notifications', () => {
  it('are queried by readAt == null with a limit just above what the badge shows', () => {
    unreadNotificationsQuery('user-1')
    expect(firestore.wheres).toEqual([['readAt', '==', null]])
    expect(firestore.limits).toEqual([UNREAD_QUERY_LIMIT])
    expect(UNREAD_QUERY_LIMIT).toBe(MAX_BADGE_COUNT + 1)
  })

  it('are all marked as read, in batches of at most 500', async () => {
    firestore.pages = [500, 500, 37]
    await markAllNotificationsRead('user-1')
    expect(firestore.batches.map(batch => batch.updates)).toEqual([500, 500, 37])
    expect(firestore.batches.every(batch => batch.committed)).toBe(true)
    expect(firestore.limits.every(count => count === 500)).toBe(true)
  })

  it('writes nothing when there is nothing unread', async () => {
    await markAllNotificationsRead('user-1')
    expect(firestore.batches).toEqual([])
  })
})
