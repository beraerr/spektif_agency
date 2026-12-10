'use client'

import { useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { deriveDeadlines, type Deadline } from '@/lib/deadlines'
import { useLiveBoards } from '@/contexts/live-boards-context'
import type { LiveBoardsFailure } from '@/hooks/use-live-boards'

export type { Deadline }

/** How often "overdue" is recomputed while a dashboard stays open. */
const CLOCK_INTERVAL_MS = 60_000

/**
 * Upcoming (and overdue) deadlines, derived from the live boards of the dashboard (inside a
 * `LiveBoardsProvider`) with the rules of the backend endpoint. They change as cards change, and
 * a card turns overdue by itself when its time passes.
 */
export function useDeadlines(days?: number): {
  deadlines: Deadline[]
  loading: boolean
  error: LiveBoardsFailure | null
  retry: () => void
} {
  const { data: session } = useSession()
  const userId = session?.user?.id
  const isAdmin = session?.user?.role?.toLowerCase() === 'admin'
  const { boards, status, retry } = useLiveBoards({ withContent: true })

  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), CLOCK_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [])

  const deadlines = useMemo(
    () => (userId ? deriveDeadlines(boards, { userId, isAdmin, days, now }) : []),
    [boards, userId, isAdmin, days, now]
  )

  return {
    deadlines,
    loading: status === 'loading',
    error: status === 'no-access' || status === 'error' ? status : null,
    retry
  }
}

/** How far away a deadline is, as data: the view turns it into text (translated, pluralized) or a date. */
export type DeadlineDistance =
  | { kind: 'overdue' }
  | { kind: 'today' }
  | { kind: 'tomorrow' }
  | { kind: 'days'; count: number }
  | { kind: 'weeks'; count: number }
  | { kind: 'date' }

export function deadlineDistance(date: Date, now: Date = new Date()): DeadlineDistance {
  const diffMs = date.getTime() - now.getTime()
  const diffHours = Math.floor(diffMs / 3600000)
  const diffDays = Math.floor(diffMs / 86400000)

  if (diffMs < 0) return { kind: 'overdue' }
  if (diffHours < 24) return { kind: 'today' }
  if (diffDays === 1) return { kind: 'tomorrow' }
  if (diffDays < 7) return { kind: 'days', count: diffDays }
  if (diffDays < 30) return { kind: 'weeks', count: Math.floor(diffDays / 7) }
  return { kind: 'date' }
}

// Get urgency color based on deadline
export function getDeadlineUrgency(date: Date): 'red' | 'orange' | 'yellow' | 'green' {
  const now = new Date()
  const diffMs = date.getTime() - now.getTime()
  const diffDays = Math.floor(diffMs / 86400000)

  if (diffMs < 0 || diffDays === 0) return 'red' // Overdue or today
  if (diffDays <= 3) return 'orange' // Within 3 days
  if (diffDays <= 7) return 'yellow' // Within a week
  return 'green' // More than a week
}
