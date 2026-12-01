'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { onSnapshot, type DocumentSnapshot, type FirestoreError, type QuerySnapshot } from 'firebase/firestore'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { waitForFirebaseUser } from '@/lib/firebase'
import { trackListener } from '@/lib/chat'
import {
  assembleBoard, boardRef, cardsQuery, listsQuery, parseBoard, parseCard, parseDocuments, parseList,
  type BoardDetails, type ListDetails
} from '@/lib/board-realtime'
import type { Board, List, Card } from '@/types'
import type { UpdateCardDto, UpdateListDto } from '@/types/api'
import { useErrorMessage } from './use-error-message'
import { invalidateDeadlines } from './use-deadlines'

export type BoardStatus = 'loading' | 'ready' | 'no-access' | 'not-found' | 'error'
type BoardFailure = Exclude<BoardStatus, 'loading' | 'ready'>

/**
 * A drag-and-drop result that is shown before the backend has confirmed it. It is dropped when the
 * request fails (rollback) or as soon as the snapshot that carries the change has arrived.
 */
interface OptimisticLists {
  lists: List[]
  token: number
  /** The request succeeded; the next snapshot replaces the optimistic lists. */
  settled: boolean
}

/** The position that puts a card at `index` between its new neighbours (the backend stores only the moved card). */
function positionAt(cards: Card[], index: number): number {
  const before = cards[index - 1]?.position
  const after = cards[index]?.position
  if (before !== undefined && after !== undefined) return (before + after) / 2
  if (before !== undefined) return before + 1
  if (after !== undefined) return after - 1
  return 0
}

function nextPosition(items: { position: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.position), -1) + 1
}

/**
 * A board that stays live: the board, its lists and its cards are read from Firestore with
 * listeners (released on unmount and when `boardId` changes). All changes still go through the
 * Cloud Functions; the snapshot that follows delivers the result to every open window.
 */
export function useBoard(boardId: string) {
  const { data: session } = useSession()
  const userId = session?.user?.id
  const tBoard = useTranslations('board')
  const errorMessage = useErrorMessage()

  const [details, setDetails] = useState<BoardDetails | null>(null)
  const [lists, setLists] = useState<ListDetails[] | null>(null)
  const [cards, setCards] = useState<Card[] | null>(null)
  const [failure, setFailure] = useState<BoardFailure | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [optimistic, setOptimistic] = useState<OptimisticLists | null>(null)
  // Counts the snapshots received; compared with the value at the start of a drag-and-drop request.
  const [snapshotCount, setSnapshotCount] = useState(0)
  const snapshotCountRef = useRef(0)
  const optimisticToken = useRef(0)

  useEffect(() => {
    if (!userId || !boardId) return
    let cancelled = false
    const unsubscribers: Array<() => void> = []
    const stopListening = () => unsubscribers.splice(0).forEach(unsubscribe => unsubscribe())

    setDetails(null)
    setLists(null)
    setCards(null)
    setFailure(null)
    setOptimistic(null)

    const received = () => {
      snapshotCountRef.current += 1
      setSnapshotCount(snapshotCountRef.current)
    }
    const fail = (reason: BoardFailure) => {
      stopListening()
      setFailure(reason)
    }
    const onListenError = (source: string) => (error: FirestoreError) => {
      if (cancelled) return
      console.error(`[board] The ${source} listener of board ${boardId} failed (${error.code}):`, error)
      fail(error.code === 'permission-denied' ? 'no-access' : 'error')
    }
    /** Runs a snapshot handler; anything it throws is a reported failure, not an uncaught error in the SDK. */
    const handle = <S>(source: string, handler: (snapshot: S) => void) => (snapshot: S) => {
      if (cancelled) return
      try {
        handler(snapshot)
        received()
      } catch (error) {
        console.error(`[board] Could not read the ${source} of board ${boardId}:`, error)
        fail('error')
      }
    }

    waitForFirebaseUser()
      .then(user => {
        if (cancelled) return
        if (!user) throw new Error('There is no signed-in Firebase user')
        unsubscribers.push(
          trackListener('board', onSnapshot(boardRef(boardId), handle<DocumentSnapshot>('board', snapshot => {
            if (!snapshot.exists()) {
              console.error(`[board] Board ${boardId} does not exist`)
              fail('not-found')
              return
            }
            setDetails(parseBoard(snapshot))
          }), onListenError('board'))),
          trackListener('lists', onSnapshot(listsQuery(boardId), handle<QuerySnapshot>('lists', snapshot => {
            setLists(parseDocuments(snapshot.docs, parseList))
          }), onListenError('lists'))),
          trackListener('cards', onSnapshot(cardsQuery(boardId), handle<QuerySnapshot>('cards', snapshot => {
            setCards(parseDocuments(snapshot.docs, parseCard))
          }), onListenError('cards')))
        )
      })
      .catch(error => {
        if (cancelled) return
        console.error(`[board] Could not start listening to board ${boardId}:`, error)
        fail('error')
      })

    return () => {
      cancelled = true
      stopListening()
    }
  }, [boardId, userId, attempt])

  // A confirmed drag-and-drop result gives way to the next snapshot.
  useEffect(() => {
    setOptimistic(current => (current?.settled ? null : current))
  }, [snapshotCount])

  const serverBoard = useMemo<Board | null>(
    () => (details && lists && cards ? assembleBoard(details, lists, cards) : null),
    [details, lists, cards]
  )
  const board = useMemo<Board | null>(
    () => (serverBoard && optimistic ? { ...serverBoard, lists: optimistic.lists } : serverBoard),
    [serverBoard, optimistic]
  )

  const status: BoardStatus = failure ?? (board ? 'ready' : 'loading')

  const retry = useCallback(() => setAttempt(current => current + 1), [])

  function requireBoard(): Board {
    if (!board) throw new Error('The board is not loaded')
    return board
  }

  /** Shows `lists` at once, sends the request, and rolls back with an error message when it fails. */
  const applyOptimistic = async (newLists: List[], request: () => Promise<unknown>, failureText: string) => {
    optimisticToken.current += 1
    const token = optimisticToken.current
    const startCount = snapshotCountRef.current
    setOptimistic({ lists: newLists, token, settled: false })
    try {
      await request()
      setOptimistic(current => {
        if (current?.token !== token) return current
        // The snapshot with the change may already be here.
        return snapshotCountRef.current > startCount ? null : { ...current, settled: true }
      })
    } catch (error) {
      console.error(`[board] ${failureText} (board ${boardId}):`, error)
      setOptimistic(current => (current?.token === token ? null : current))
      toast.error(failureText, { description: errorMessage(error) })
    }
  }

  const createList = async (title: string) => {
    const current = requireBoard()
    await apiClient.createList({ boardId: current.id, title, position: nextPosition(current.lists) })
  }

  const updateList = async (listId: string, data: Omit<UpdateListDto, 'boardId'>) => {
    const current = requireBoard()
    await apiClient.updateList(listId, { ...data, boardId: current.id })
  }

  const deleteList = async (listId: string) => {
    const current = requireBoard()
    await apiClient.deleteList(listId, current.id)
  }

  const createCard = async (listId: string, data: {
    title: string
    description?: string
    dueDate?: string
  }) => {
    const current = requireBoard()
    const list = current.lists.find(candidate => candidate.id === listId)
    await apiClient.createCard({
      boardId: current.id,
      listId,
      ...data,
      position: list ? nextPosition(list.cards) : 0
    })
  }

  const updateCard = async (cardId: string, data: UpdateCardDto): Promise<Card> => {
    const current = requireBoard()
    return apiClient.updateCard(cardId, current.id, data)
  }

  /** Moves a card to `targetIndex` of a list (it may be the list it is in). */
  const moveCard = async (cardId: string, targetListId: string, targetIndex: number) => {
    const current = requireBoard()
    const source = current.lists.find(list => list.cards.some(card => card.id === cardId))
    const card = source?.cards.find(candidate => candidate.id === cardId)
    const target = current.lists.find(list => list.id === targetListId)
    if (!source || !card || !target) {
      throw new Error(`Cannot move card ${cardId} to list ${targetListId}: card or list is not on board ${current.id}`)
    }

    const remaining = target.cards.filter(candidate => candidate.id !== cardId)
    const index = Math.min(Math.max(targetIndex, 0), remaining.length)
    const position = positionAt(remaining, index)
    const moved: Card = { ...card, listId: targetListId, position }
    const newLists = current.lists.map(list => {
      if (list.id === targetListId) {
        return { ...list, cards: [...remaining.slice(0, index), moved, ...remaining.slice(index)] }
      }
      if (list.id === source.id) {
        return { ...list, cards: list.cards.filter(candidate => candidate.id !== cardId) }
      }
      return list
    })

    await applyOptimistic(
      newLists,
      () => apiClient.moveCard(cardId, { listId: targetListId, position, boardId: current.id }),
      tBoard('moveFailed')
    )
  }

  /** Saves a new order of the lists (all list ids of the board, in the new order). */
  const reorderLists = async (listIds: string[]) => {
    const current = requireBoard()
    const byId = new Map(current.lists.map(list => [list.id, list]))
    const newLists = listIds.map((id, position) => {
      const list = byId.get(id)
      if (!list) throw new Error(`List ${id} is not on board ${current.id}`)
      return { ...list, position }
    })

    await applyOptimistic(
      newLists,
      () => apiClient.reorderLists(current.id, newLists.map(list => ({ id: list.id, position: list.position }))),
      tBoard('messages.positionsSaveFailed')
    )
  }

  const deleteCard = async (cardId: string) => {
    const current = requireBoard()
    await apiClient.deleteCard(cardId, current.id)
    invalidateDeadlines()
  }

  const archiveCard = async (cardId: string) => {
    const current = requireBoard()
    await apiClient.archiveCard(cardId, current.id)
    invalidateDeadlines()
  }

  /** Brings an archived card back; the card listener delivers it to the board. */
  const restoreCard = async (cardId: string) => {
    const current = requireBoard()
    await apiClient.restoreCard(cardId, current.id)
    invalidateDeadlines()
  }

  const updateBoard = async (data: Partial<{
    title: string
    description: string
    color: string
    members: string[]
    pinned: boolean
    deleted: boolean
  }>) => {
    const current = requireBoard()
    await apiClient.updateBoard(current.id, data)
  }

  return {
    board,
    status,
    retry,
    createList,
    updateList,
    deleteList,
    createCard,
    updateCard,
    moveCard,
    deleteCard,
    archiveCard,
    restoreCard,
    reorderLists,
    updateBoard
  }
}
