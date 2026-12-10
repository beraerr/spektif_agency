import { startOfDay } from '@/lib/dashboard-metrics'

/** Cards due within this many days after today (and not today) are "soon". */
export const DUE_SOON_DAYS = 2

export type DueState = 'done' | 'overdue' | 'today' | 'soon' | 'later'

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * How urgent a due date is, by local calendar day: a card due earlier today is "today", not "overdue".
 * A finished card is "done" whatever its date.
 */
export function dueStateOf(due: Date, now: Date, done: boolean): DueState {
  if (done) return 'done'
  // Both are midnights of local days; rounding absorbs the one-hour length difference of DST days.
  const days = Math.round((startOfDay(due).getTime() - startOfDay(now).getTime()) / DAY_MS)
  if (days < 0) return 'overdue'
  if (days === 0) return 'today'
  if (days <= DUE_SOON_DAYS) return 'soon'
  return 'later'
}
