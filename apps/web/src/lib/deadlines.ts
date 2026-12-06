import { DAY_MS, DEFAULT_DEADLINE_DAYS, MAX_DEADLINE_DAYS } from '@spektif/shared/limits'
import type { Board } from '@/types/board'
import type { UpcomingDeadline } from '@/types/api'

export interface Deadline extends Omit<UpcomingDeadline, 'dueDate'> {
  dueDate: Date
}

export interface DeadlineOptions {
  userId: string
  isAdmin: boolean
  /** Window in days; defaults to the backend default and may not exceed the backend maximum. */
  days?: number
  now: Date
}

/**
 * The deadlines of `boards`, by the rules of the `getUpcomingDeadlines` endpoint: cards due within the
 * window (overdue ones included) that are not archived, not in a done list and not marked done; staff
 * who are not administrators only see cards they are a member of. Earliest first.
 */
export function deriveDeadlines(boards: Board[], { userId, isAdmin, days = DEFAULT_DEADLINE_DAYS, now }: DeadlineOptions): Deadline[] {
  if (!Number.isInteger(days) || days < 1 || days > MAX_DEADLINE_DAYS) {
    throw new RangeError(`days must be an integer between 1 and ${MAX_DEADLINE_DAYS}`)
  }
  const nowMs = now.getTime()
  const windowEnd = nowMs + days * DAY_MS

  const deadlines: Deadline[] = []
  for (const board of boards) {
    for (const list of board.lists) {
      if (list.isDone === true) continue
      for (const card of list.cards) {
        if (!card.dueDate || card.archived || card.status === 'done') continue
        if (!isAdmin && !card.memberIds.includes(userId)) continue
        const dueDate = new Date(card.dueDate)
        if (dueDate.getTime() > windowEnd) continue
        deadlines.push({
          cardId: card.id,
          title: card.title,
          boardId: board.id,
          boardTitle: board.title,
          listTitle: list.title,
          dueDate,
          memberIds: card.memberIds,
          overdue: dueDate.getTime() < nowMs
        })
      }
    }
  }
  return deadlines.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())
}
