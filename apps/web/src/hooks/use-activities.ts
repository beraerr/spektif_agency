'use client'

import { useCallback, useEffect, useState } from 'react'
import { apiClient } from '@/lib/api'
import type { Activity } from '@/types/api'

/** Recent activity of the signed-in user's organization (loaded once; call `reload` to refresh). */
export function useActivities(maxItems: number = 10) {
  const [activities, setActivities] = useState<Activity[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      setActivities(await apiClient.getActivities(maxItems))
      setError(null)
    } catch (err) {
      console.error('Error fetching activities:', err)
      setError(err instanceof Error ? err : new Error(String(err)))
    } finally {
      setLoading(false)
    }
  }, [maxItems])

  useEffect(() => {
    reload()
  }, [reload])

  return { activities, loading, error, reload }
}

// Format timestamp to Turkish relative time
export function formatActivityTime(timestamp: string | null): string {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMins = Math.floor(diffMs / 60000)
  const diffHours = Math.floor(diffMs / 3600000)
  const diffDays = Math.floor(diffMs / 86400000)

  if (diffMins < 1) return 'Az önce'
  if (diffMins < 60) return `${diffMins} dakika önce`
  if (diffHours < 24) return `${diffHours} saat önce`
  if (diffDays < 7) return `${diffDays} gün önce`
  return date.toLocaleDateString('tr-TR')
}
