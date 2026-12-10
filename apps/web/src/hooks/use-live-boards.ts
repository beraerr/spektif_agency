'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { useSession } from 'next-auth/react'
import { onSnapshot, type FirestoreError, type QuerySnapshot } from 'firebase/firestore'
import { waitForFirebaseUser } from '@/lib/firebase'
import { trackFirestoreListener } from '@/lib/chat'
import {
  assembleBoard, cardsQuery, listsQuery, parseBoard, parseCard, parseDocuments, parseList, selectVisibleBoards,
  visibleBoardsQuery, type BoardDetails, type ListDetails
} from '@/lib/board-realtime'
import type { Board, Card } from '@/types/board'

/** `no-access`: the rules denied the read; `error`: anything else (offline, malformed data, ...). */
export type LiveBoardsFailure = 'no-access' | 'error'
export type LiveBoardsStatus = 'loading' | 'ready' | LiveBoardsFailure

/**
 * A board of the dashboard. `contentStatus` tells whether its lists and cards are in:
 * `unavailable` means this board's own listener failed (the other boards are not affected).
 */
export interface LiveBoard extends Board {
  contentStatus: 'loading' | 'ready' | 'unavailable'
}

export interface LiveBoards {
  boards: LiveBoard[]
  status: LiveBoardsStatus
  retry: () => void
}

/** What the provider holds: the boards plus the ref-counted switch for the (expensive) lists and cards listeners. */
export interface LiveBoardsSource {
  boards: LiveBoard[]
  /** Failure of the boards listener, or `loading` until the board documents are in. Says nothing about lists and cards. */
  status: LiveBoardsStatus
  /** True once every board's lists and cards have arrived; only meaningful while some consumer retains the content. */
  contentSettled: boolean
  retry: () => void
  /** Starts the lists and cards listeners (if they are not running) and returns the function that releases this claim. */
  retainContent: () => () => void
}

/** What the listeners of one board have delivered so far. */
interface BoardContent {
  lists?: ListDetails[]
  cards?: Card[]
  unavailable?: boolean
}

const failureOf = (error: FirestoreError): LiveBoardsFailure => (error.code === 'permission-denied' ? 'no-access' : 'error')

/**
 * The boards the signed-in staff user may see, live: one listener for the list of boards. While at least one
 * consumer retains the content (`retainContent`: the dashboards, the organization calendar, the open command
 * palette) there is also, per visible board, one listener for its lists and one for its non-archived cards.
 * Those are stopped as soon as the last consumer leaves, so pages that only need board titles (sidebar, boards
 * page) cost one listener. A failing board listener only marks that board `unavailable`. Writes stay on the API.
 *
 * Use it through `LiveBoardsProvider`, so a session holds one set of listeners however many widgets read it.
 */
export function useLiveBoardsSource(): LiveBoardsSource {
  const { data: session } = useSession()
  const userId = session?.user?.id
  const organizationId = session?.user?.organizationId
  const role = session?.user?.role?.toLowerCase()

  const [attempt, setAttempt] = useState(0)
  const [details, setDetails] = useState<BoardDetails[] | null>(null)
  const [failure, setFailure] = useState<LiveBoardsFailure | null>(null)
  const [contents, setContents] = useState<Record<string, BoardContent>>({})
  const [contentClaims, setContentClaims] = useState(0)
  const wantsContent = contentClaims > 0
  // True once every board has settled for the first time while content is wanted; a board added later does not bring back the spinner.
  const [contentLoaded, setContentLoaded] = useState(false)
  const subscriptions = useRef(new Map<string, () => void>())

  // Listener 1: the boards the user may read.
  useEffect(() => {
    if (!userId || !organizationId || !role) return
    let cancelled = false
    let unsubscribe: (() => void) | null = null

    setDetails(null)
    setFailure(null)

    waitForFirebaseUser()
      .then(user => {
        if (cancelled) return
        if (!user) throw new Error('There is no signed-in Firebase user')
        unsubscribe = trackFirestoreListener('live-boards', onSnapshot(
          visibleBoardsQuery({ id: userId, role, organizationId }),
          (snapshot: QuerySnapshot) => {
            if (cancelled) return
            try {
              setDetails(parseDocuments(snapshot.docs, parseBoard))
              setFailure(null)
            } catch (error) {
              console.error('[live-boards] Could not read the list of boards:', error)
              setFailure('error')
            }
          },
          (error: FirestoreError) => {
            if (cancelled) return
            console.error(`[live-boards] The list of boards failed (${error.code}):`, error)
            setFailure(failureOf(error))
          }
        ))
      })
      .catch(error => {
        if (cancelled) return
        console.error('[live-boards] Could not start listening to the boards:', error)
        setFailure('error')
      })

    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [userId, organizationId, role, attempt])

  const visible = useMemo(() => (details ? selectVisibleBoards(details) : []), [details])
  const visibleIdsKey = visible.map(board => board.id).join(',')

  // Listeners 2 and 3: lists and cards of every visible board, started and stopped as the set changes.
  useEffect(() => {
    if (!userId) return
    const wanted = new Set(wantsContent && visibleIdsKey ? visibleIdsKey.split(',') : [])

    for (const [boardId, stop] of subscriptions.current) {
      if (wanted.has(boardId)) continue
      stop()
      subscriptions.current.delete(boardId)
      setContents(current => {
        const rest = { ...current }
        delete rest[boardId]
        return rest
      })
    }
    for (const boardId of wanted) {
      if (!subscriptions.current.has(boardId)) subscriptions.current.set(boardId, subscribeToBoard(boardId, setContents))
    }
  }, [userId, visibleIdsKey, attempt, wantsContent])

  // Declared after the effect above on purpose: on a retry or a user change its cleanup runs first and stops everything.
  useEffect(() => () => {
    subscriptions.current.forEach(stop => stop())
    subscriptions.current.clear()
  }, [userId, attempt])

  const boards = useMemo<LiveBoard[]>(() => visible.map(details => {
    const content = contents[details.id]
    if (content?.unavailable) return { ...assembleBoard(details, [], []), contentStatus: 'unavailable' }
    if (content?.lists && content.cards) return { ...assembleBoard(details, content.lists, content.cards), contentStatus: 'ready' }
    return { ...assembleBoard(details, [], []), contentStatus: 'loading' }
  }), [visible, contents])

  const settled = details !== null && boards.every(board => board.contentStatus !== 'loading')
  useEffect(() => {
    if (!wantsContent) setContentLoaded(false)
    else if (settled) setContentLoaded(true)
  }, [wantsContent, settled])
  const contentSettled = wantsContent && contentLoaded

  const retry = useCallback(() => setAttempt(current => current + 1), [])
  const retainContent = useCallback(() => {
    setContentClaims(current => current + 1)
    let released = false
    return () => {
      if (released) return
      released = true
      setContentClaims(current => current - 1)
    }
  }, [])

  const status: LiveBoardsStatus = failure ?? (details === null ? 'loading' : 'ready')
  return useMemo(
    () => ({ boards, status, contentSettled, retry, retainContent }),
    [boards, status, contentSettled, retry, retainContent]
  )
}

/**
 * Starts the lists and cards listeners of one board and returns the function that stops both.
 * When either fails the board is reported unavailable (with its id in the log) and both stop.
 */
function subscribeToBoard(
  boardId: string,
  setContents: Dispatch<SetStateAction<Record<string, BoardContent>>>
): () => void {
  let closed = false
  const unsubscribers: Array<() => void> = []
  const stop = () => {
    closed = true
    unsubscribers.splice(0).forEach(unsubscribe => unsubscribe())
  }
  const update = (change: BoardContent) =>
    setContents(current => ({ ...current, [boardId]: { ...current[boardId], ...change } }))
  const markUnavailable = (reason: string, error: unknown) => {
    console.error(`[live-boards] Board ${boardId} is unavailable (${reason}):`, error)
    stop()
    update({ unavailable: true })
  }
  /** Runs a snapshot handler; anything it throws makes the board unavailable instead of escaping into the SDK. */
  const handle = (kind: string, handler: (snapshot: QuerySnapshot) => void) => (snapshot: QuerySnapshot) => {
    if (closed) return
    try {
      handler(snapshot)
    } catch (error) {
      markUnavailable(`could not read the ${kind}`, error)
    }
  }
  const onError = (kind: string) => (error: FirestoreError) => {
    if (!closed) markUnavailable(`the ${kind} listener failed: ${error.code}`, error)
  }

  update({ lists: undefined, cards: undefined, unavailable: false })
  unsubscribers.push(
    trackFirestoreListener('live-board-lists', onSnapshot(listsQuery(boardId), handle('lists', snapshot => {
      update({ lists: parseDocuments(snapshot.docs, parseList) })
    }), onError('lists'))),
    trackFirestoreListener('live-board-cards', onSnapshot(cardsQuery(boardId), handle('cards', snapshot => {
      update({ cards: parseDocuments(snapshot.docs, parseCard) })
    }), onError('cards')))
  )
  return stop
}
