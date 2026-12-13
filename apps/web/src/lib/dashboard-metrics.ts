import type { Board, Card } from '@/types/board'
import type { Deadline } from '@/lib/deadlines'

/**
 * Numbers for the dashboards, derived from the live boards only. Nothing here invents data: when a metric would
 * need history the app does not keep (for example "cards completed per week"), it is not offered.
 */

export interface MetricScope {
  userId: string
  /** Administrators see every card; other staff only the cards they are a member of. */
  isAdmin: boolean
}

export const startOfDay = (date: Date): Date => new Date(date.getFullYear(), date.getMonth(), date.getDate())

export const addDays = (date: Date, days: number): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)

/** Open cards the scope can see: not archived, not in a done list, not marked done. */
export function openCards(boards: readonly Board[], scope: MetricScope): Card[] {
  const cards: Card[] = []
  for (const board of boards) {
    for (const list of board.lists) {
      if (list.isDone === true) continue
      for (const card of list.cards) {
        if (card.archived || card.status === 'done') continue
        if (!scope.isAdmin && !card.memberIds.includes(scope.userId)) continue
        cards.push(card)
      }
    }
  }
  return cards
}

export interface Bucket {
  /** First day of the bucket (local time). */
  start: Date
  count: number
}

function bucketize(cards: readonly Card[], starts: readonly Date[], lengthDays: number): Bucket[] {
  const buckets = starts.map((start) => ({ start, count: 0 }))
  for (const card of cards) {
    if (!card.dueDate) continue
    const due = new Date(card.dueDate).getTime()
    const bucket = buckets.find((candidate) => due >= candidate.start.getTime() && due < addDays(candidate.start, lengthDays).getTime())
    if (bucket) bucket.count += 1
  }
  return buckets
}

/** Open cards due on each of the next `days` days, starting today (local calendar days). */
export function dueCountsPerDay(boards: readonly Board[], scope: MetricScope, now: Date, days: number): Bucket[] {
  const today = startOfDay(now)
  const starts = Array.from({ length: days }, (_, index) => addDays(today, index))
  return bucketize(openCards(boards, scope), starts, 1)
}

/** Open cards due in each of the next `weeks` weeks of seven days, starting today. */
export function dueCountsPerWeek(boards: readonly Board[], scope: MetricScope, now: Date, weeks: number): Bucket[] {
  const today = startOfDay(now)
  const starts = Array.from({ length: weeks }, (_, index) => addDays(today, index * 7))
  return bucketize(openCards(boards, scope), starts, 7)
}

export function overdueCount(boards: readonly Board[], scope: MetricScope, now: Date): number {
  return openCards(boards, scope).filter((card) => card.dueDate !== undefined && new Date(card.dueDate).getTime() < now.getTime()).length
}

export interface BoardProgress {
  done: number
  total: number
}

/**
 * Cards in done lists against all non-archived cards of the board.
 * Prefers denormalized `cardCount` / `doneCount` on the board document (kept by Cloud Functions)
 * so tiles stay correct without list/card listeners.
 */
export function boardProgress(board: Board): BoardProgress {
  if (typeof board.cardCount === 'number' && typeof board.doneCount === 'number') {
    return { done: board.doneCount, total: board.cardCount }
  }
  let done = 0
  let total = 0
  for (const list of board.lists) {
    const cards = list.cards.filter((card) => !card.archived)
    total += cards.length
    if (list.isDone === true) done += cards.length
  }
  return { done, total }
}

/**
 * The earliest due date of an open card that is not in the past, or null.
 * Prefers denormalized `nextDueAt` when present (including explicit null).
 */
export function nextDueDate(board: Board, now: Date): Date | null {
  if (board.nextDueAt !== undefined) {
    if (board.nextDueAt === null) return null
    const due = new Date(board.nextDueAt)
    if (Number.isNaN(due.getTime()) || due.getTime() < now.getTime()) return null
    return due
  }
  let next: Date | null = null
  for (const list of board.lists) {
    if (list.isDone === true) continue
    for (const card of list.cards) {
      if (!card.dueDate || card.archived || card.status === 'done') continue
      const due = new Date(card.dueDate)
      if (due.getTime() < now.getTime()) continue
      if (!next || due.getTime() < next.getTime()) next = due
    }
  }
  return next
}

export type DeadlineGroupId = 'overdue' | 'today' | 'tomorrow' | 'week'

export interface DeadlineGroup {
  id: DeadlineGroupId
  deadlines: Deadline[]
}

const GROUP_ORDER: readonly DeadlineGroupId[] = ['overdue', 'today', 'tomorrow', 'week']

/**
 * Overdue, due today, due tomorrow, and the rest of the next seven days. Deadlines further away are not part of
 * the panel. Days are local calendar days; a card due earlier today but already past its time is overdue.
 */
export function groupDeadlines(deadlines: readonly Deadline[], now: Date): DeadlineGroup[] {
  const today = startOfDay(now).getTime()
  const tomorrow = addDays(startOfDay(now), 1).getTime()
  const dayAfter = addDays(startOfDay(now), 2).getTime()
  const weekEnd = addDays(startOfDay(now), 7).getTime()
  const groups = new Map<DeadlineGroupId, Deadline[]>(GROUP_ORDER.map((id) => [id, []]))

  for (const deadline of deadlines) {
    const due = deadline.dueDate.getTime()
    const id: DeadlineGroupId | null =
      due < now.getTime() ? 'overdue'
        : due >= today && due < tomorrow ? 'today'
          : due >= tomorrow && due < dayAfter ? 'tomorrow'
            : due >= dayAfter && due < weekEnd ? 'week'
              : null
    if (id) groups.get(id)?.push(deadline)
  }
  return GROUP_ORDER.map((id) => ({ id, deadlines: groups.get(id) ?? [] })).filter((group) => group.deadlines.length > 0)
}

export type DayPeriod = 'morning' | 'afternoon' | 'evening' | 'night'

export function dayPeriod(now: Date): DayPeriod {
  const hour = now.getHours()
  if (hour >= 5 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 18) return 'afternoon'
  if (hour >= 18 && hour < 23) return 'evening'
  return 'night'
}
