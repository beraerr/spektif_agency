'use client'

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { apiClient } from '@/lib/api'

interface BoardBackgroundContextType {
  backgroundUrl: string | null
  loading: boolean
  /** Writes through the API and updates local state. */
  updateBackground: (backgroundUrl: string | null) => Promise<void>
  /** Updates local state only (the dialog already persisted the value). */
  syncBackground: (backgroundUrl: string | null) => void
  refetch: () => Promise<void>
}

const BoardBackgroundContext = createContext<BoardBackgroundContextType | null>(null)

interface BoardBackgroundProviderProps {
  children: React.ReactNode
  boardId: string
}

export function BoardBackgroundProvider({ children, boardId }: BoardBackgroundProviderProps) {
  const [backgroundUrl, setBackgroundUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const fetchBackground = useCallback(async () => {
    if (!boardId) {
      setLoading(false)
      return
    }

    try {
      setLoading(true)
      const boardData = await apiClient.getBoard(boardId)
      setBackgroundUrl(boardData.backgroundUrl ?? null)
    } catch (error) {
      console.error(`[backgrounds] Could not load cover of board ${boardId}:`, error)
    } finally {
      setLoading(false)
    }
  }, [boardId])

  useEffect(() => {
    void fetchBackground()
  }, [fetchBackground])

  const updateBackground = useCallback(async (next: string | null) => {
    const previous = backgroundUrl
    setBackgroundUrl(next)
    try {
      await apiClient.updateBoardBackground(boardId, next)
    } catch (error) {
      setBackgroundUrl(previous)
      console.error(`[backgrounds] Could not update cover of board ${boardId}:`, error)
      throw error
    }
  }, [boardId, backgroundUrl])

  const syncBackground = useCallback((next: string | null) => {
    setBackgroundUrl(next)
  }, [])

  const value = useMemo(
    () => ({ backgroundUrl, loading, updateBackground, syncBackground, refetch: fetchBackground }),
    [backgroundUrl, loading, updateBackground, syncBackground, fetchBackground]
  )

  return (
    <BoardBackgroundContext.Provider value={value}>
      {children}
    </BoardBackgroundContext.Provider>
  )
}

export function useBoardBackgroundContext() {
  const context = useContext(BoardBackgroundContext)
  if (!context) {
    throw new Error('useBoardBackgroundContext must be used within BoardBackgroundProvider')
  }
  return context
}

export function useBoardBackgroundOptional() {
  return useContext(BoardBackgroundContext)
}
