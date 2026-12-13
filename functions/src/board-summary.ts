import type { Firestore, Timestamp } from 'firebase-admin/firestore'
import { isDoneList } from './deadlines'

/**
 * Denormalized progress on the board document so the dashboard and the Boards page can show
 * the same live numbers without each page subscribing to every card of every board.
 *
 * Written only by Cloud Functions (card/list triggers). Idempotent: recomputing from the
 * current cards and lists always yields the same fields.
 */
export interface BoardSummaryFields {
  cardCount: number
  doneCount: number
  /** Earliest future due date among open (non-done, non-archived) cards, or null. */
  nextDueAt: Timestamp | null
}

export interface SummaryListInput {
  id: string
  isDone: boolean
}

export interface SummaryCardInput {
  listId: string
  archived: boolean
  status?: string
  dueDate: Timestamp | null
}

function asTimestamp(value: unknown): Timestamp | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as Timestamp).toDate === 'function') {
    return value as Timestamp
  }
  return null
}

/**
 * Pure summary from already-loaded lists and cards. Matches the client-side
 * `boardProgress` / `nextDueDate` rules in `apps/web/src/lib/dashboard-metrics.ts`:
 * done = cards in a done list; next due skips done lists, archived cards, status `done`,
 * and past due dates.
 */
export function summarizeBoardCards(
  lists: readonly SummaryListInput[],
  cards: readonly SummaryCardInput[],
  now: Date = new Date()
): BoardSummaryFields {
  const doneListIds = new Set(lists.filter((list) => list.isDone).map((list) => list.id))
  let cardCount = 0
  let doneCount = 0
  let nextDueAt: Timestamp | null = null
  const nowMs = now.getTime()

  for (const card of cards) {
    if (card.archived) continue
    cardCount += 1
    const inDoneList = doneListIds.has(card.listId)
    if (inDoneList) {
      doneCount += 1
      continue
    }
    if (card.status === 'done') continue
    const due = card.dueDate
    if (!due) continue
    const dueMs = due.toDate().getTime()
    if (dueMs < nowMs) continue
    if (!nextDueAt || dueMs < nextDueAt.toDate().getTime()) nextDueAt = due
  }

  return { cardCount, doneCount, nextDueAt }
}

/** Loads lists and non-archived cards, then summarizes. */
export async function computeBoardSummary(
  db: Firestore,
  boardId: string,
  now: Date = new Date()
): Promise<BoardSummaryFields> {
  const listsSnap = await db.collection('boards').doc(boardId).collection('lists').get()
  const lists: SummaryListInput[] = listsSnap.docs.map((listDoc) => ({
    id: listDoc.id,
    isDone: isDoneList(listDoc.data()),
  }))

  const cardsSnap = await db
    .collection('boards')
    .doc(boardId)
    .collection('cards')
    .where('archived', '==', false)
    .get()

  const cards: SummaryCardInput[] = cardsSnap.docs.map((cardDoc) => {
    const data = cardDoc.data()
    return {
      listId: typeof data.listId === 'string' ? data.listId : '',
      archived: false,
      status: typeof data.status === 'string' ? data.status : undefined,
      dueDate: asTimestamp(data.dueDate),
    }
  })

  return summarizeBoardCards(lists, cards, now)
}

/** Writes summary fields onto the board document. No-op when the board no longer exists. */
export async function refreshBoardSummary(db: Firestore, boardId: string, now?: Date): Promise<BoardSummaryFields | null> {
  const boardRef = db.collection('boards').doc(boardId)
  const boardSnap = await boardRef.get()
  if (!boardSnap.exists || boardSnap.data()?.deleted === true) return null

  const summary = await computeBoardSummary(db, boardId, now)
  await boardRef.update({
    cardCount: summary.cardCount,
    doneCount: summary.doneCount,
    nextDueAt: summary.nextDueAt,
  })
  return summary
}

/** True when two summary payloads are equal (for tests). */
export function summariesEqual(a: BoardSummaryFields, b: BoardSummaryFields): boolean {
  if (a.cardCount !== b.cardCount || a.doneCount !== b.doneCount) return false
  if (a.nextDueAt === null && b.nextDueAt === null) return true
  if (a.nextDueAt === null || b.nextDueAt === null) return false
  return a.nextDueAt.isEqual(b.nextDueAt)
}
