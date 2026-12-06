'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { onSnapshot, type FirestoreError, type QuerySnapshot } from 'firebase/firestore'
import { waitForFirebaseUser } from '@/lib/firebase'
import { trackFirestoreListener } from '@/lib/chat'
import { calendarItemsQuery, parseCalendarItem, parseDocuments } from '@/lib/board-realtime'
import type { CalendarItem } from '@/types/calendar'

export interface LiveCalendarItems {
  items: CalendarItem[]
  /** True until every board has delivered its items (or failed). */
  loading: boolean
  /** Boards whose listener failed. The items of the other boards are still live. */
  failedBoardIds: string[]
  retry: () => void
}

/** `undefined` while the first snapshot is outstanding, `'failed'` after the board's listener failed. */
type BoardItems = CalendarItem[] | 'failed'

/**
 * Calendar items of the given boards, live: one listener per board, started and stopped as `boardIds`
 * changes and released on unmount. A failing listener is logged with its board and reported in
 * `failedBoardIds`; it never takes the other boards down. Writes go through the API (see `apiClient`).
 */
export function useCalendarItems(boardIds: string[]): LiveCalendarItems {
  const { data: session } = useSession()
  const userId = session?.user?.id

  const [attempt, setAttempt] = useState(0)
  const [byBoard, setByBoard] = useState<Record<string, BoardItems>>({})
  const subscriptions = useRef(new Map<string, () => void>())

  const idsKey = [...new Set(boardIds)].sort().join(',')

  useEffect(() => {
    if (!userId) return
    const wanted = new Set(idsKey ? idsKey.split(',') : [])

    for (const [boardId, stop] of subscriptions.current) {
      if (wanted.has(boardId)) continue
      stop()
      subscriptions.current.delete(boardId)
      setByBoard(current => {
        const rest = { ...current }
        delete rest[boardId]
        return rest
      })
    }
    for (const boardId of wanted) {
      if (subscriptions.current.has(boardId)) continue
      subscriptions.current.set(boardId, subscribeToItems(boardId, (items) => {
        setByBoard(current => ({ ...current, [boardId]: items }))
      }))
    }
  }, [userId, idsKey, attempt])

  // Declared after the effect above on purpose: on a retry or a user change its cleanup runs first and stops everything.
  useEffect(() => () => {
    subscriptions.current.forEach(stop => stop())
    subscriptions.current.clear()
    setByBoard({})
  }, [userId, attempt])

  const wantedIds = useMemo(() => (idsKey ? idsKey.split(',') : []), [idsKey])

  const items = useMemo(
    () => wantedIds.flatMap(boardId => {
      const delivered = byBoard[boardId]
      return Array.isArray(delivered) ? delivered : []
    }),
    [wantedIds, byBoard]
  )
  const failedBoardIds = useMemo(() => wantedIds.filter(boardId => byBoard[boardId] === 'failed'), [wantedIds, byBoard])
  const loading = wantedIds.some(boardId => byBoard[boardId] === undefined)

  const retry = useCallback(() => setAttempt(current => current + 1), [])

  return { items, loading, failedBoardIds, retry }
}

/** Starts the listener of one board's items and returns the function that stops it. */
function subscribeToItems(boardId: string, deliver: (items: BoardItems) => void): () => void {
  let closed = false
  let unsubscribe: (() => void) | null = null
  const fail = (reason: string, error: unknown) => {
    console.error(`[calendar] The calendar items of board ${boardId} are unavailable (${reason}):`, error)
    unsubscribe?.()
    unsubscribe = null
    deliver('failed')
  }

  waitForFirebaseUser()
    .then(user => {
      if (closed) return
      if (!user) throw new Error('There is no signed-in Firebase user')
      unsubscribe = trackFirestoreListener('calendar-items', onSnapshot(
        calendarItemsQuery(boardId),
        (snapshot: QuerySnapshot) => {
          if (closed) return
          try {
            deliver(parseDocuments(snapshot.docs, parseCalendarItem))
          } catch (error) {
            fail('could not read the items', error)
          }
        },
        (error: FirestoreError) => {
          if (!closed) fail(`the listener failed: ${error.code}`, error)
        }
      ))
    })
    .catch(error => {
      if (!closed) fail('could not start listening', error)
    })

  return () => {
    closed = true
    unsubscribe?.()
    unsubscribe = null
  }
}
