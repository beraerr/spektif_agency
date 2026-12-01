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
