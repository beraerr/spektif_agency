'use client'

import { useCallback, useEffect, useState } from 'react'

const keyFor = (userId: string): string => `spektif.sidebar.collapsed.${userId}`

/**
 * Whether the sidebar is collapsed to icons. New users start collapsed (an icon rail); the choice is remembered per user in localStorage. Storage can be unavailable
 * (private mode, blocked): that is logged, and the sidebar still works for the current page view.
 */
export function useSidebarCollapsed(userId: string | undefined): [boolean, (collapsed: boolean) => void] {
  const [collapsed, setCollapsedState] = useState(true)

  useEffect(() => {
    if (!userId) return
    try {
      const saved = window.localStorage.getItem(keyFor(userId))
      if (saved !== null) setCollapsedState(saved === 'true')
    } catch (error) {
      console.error('[sidebar] Could not read the saved sidebar state:', error)
    }
  }, [userId])

  const setCollapsed = useCallback(
    (next: boolean) => {
      setCollapsedState(next)
      if (!userId) return
      try {
        window.localStorage.setItem(keyFor(userId), String(next))
      } catch (error) {
        console.error('[sidebar] Could not save the sidebar state:', error)
      }
    },
    [userId]
  )

  return [collapsed, setCollapsed]
}
