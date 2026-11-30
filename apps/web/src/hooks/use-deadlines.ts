'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { apiClient } from '@/lib/api'
import type { UpcomingDeadline } from '@/types/api'

export interface Deadline extends Omit<UpcomingDeadline, 'dueDate'> {
  dueDate: Date
}

const DEADLINES_INVALIDATED_EVENT = 'spektif:deadlines-invalidated'

/** Tells every mounted useDeadlines hook to refetch (call after changing a due date or membership). */
export function invalidateDeadlines() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(DEADLINES_INVALIDATED_EVENT))
  }
}

/** Upcoming (and overdue) deadlines for the logged-in user's organization. */
export function useDeadlines(days?: number) {
  const { data: session } = useSession()
  const userId = session?.user?.id
  const organizationId = session?.user?.organizationId

  const [deadlines, setDeadlines] = useState<Deadline[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  const fetchDeadlines = useCallback(async () => {
    if (!userId || !organizationId) return

    try {
      const items = await apiClient.getUpcomingDeadlines(organizationId, userId, days)
      setDeadlines(items.map(item => ({ ...item, dueDate: new Date(item.dueDate) })))
      setError(null)
    } catch (err) {
      console.error('Error fetching deadlines:', err)
      setError(err instanceof Error ? err : new Error('Failed to fetch deadlines'))
    } finally {
      setLoading(false)
    }
  }, [userId, organizationId, days])

  useEffect(() => {
    fetchDeadlines()
    window.addEventListener(DEADLINES_INVALIDATED_EVENT, fetchDeadlines)
    return () => window.removeEventListener(DEADLINES_INVALIDATED_EVENT, fetchDeadlines)
  }, [fetchDeadlines])

  return { deadlines, loading, error, refetch: fetchDeadlines }
}

// Format deadline to Turkish relative time
export function formatDeadline(date: Date): string {
  const now = new Date()
  const diffMs = date.getTime() - now.getTime()
  const diffHours = Math.floor(diffMs / 3600000)
  const diffDays = Math.floor(diffMs / 86400000)

  if (diffMs < 0) return 'Gecikmiş'
  if (diffHours < 24) return 'Bugün'
  if (diffDays === 1) return 'Yarın'
  if (diffDays < 7) return `${diffDays} gün`
  if (diffDays < 30) return `${Math.floor(diffDays / 7)} hafta`
  return date.toLocaleDateString('tr-TR')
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
