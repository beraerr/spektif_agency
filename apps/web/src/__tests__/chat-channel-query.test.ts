import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/firebase', () => ({ db: {} }))

import { channelFilters } from '@/lib/chat'

describe('channelFilters', () => {
  it('asks staff for their memberships only', () => {
    expect(channelFilters('staff-1', 'employee')).toEqual([['memberIds', 'array-contains', 'staff-1']])
  })

  it('also asks a client for type "client", the only type firestore.rules lets a client list', () => {
    expect(channelFilters('client-1', 'client')).toEqual([
      ['memberIds', 'array-contains', 'client-1'],
      ['type', '==', 'client'],
    ])
  })
})
