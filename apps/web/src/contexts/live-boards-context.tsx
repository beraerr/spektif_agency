'use client'

import { createContext, useContext, type ReactNode } from 'react'
import { useLiveBoardsSource, type LiveBoards } from '@/hooks/use-live-boards'

const LiveBoardsContext = createContext<LiveBoards | null>(null)

/**
 * Holds the live boards of a dashboard once, so the board list, the statistics and the deadlines
 * widget read the same listeners instead of opening their own.
 */
export function LiveBoardsProvider({ children }: { children: ReactNode }) {
  const liveBoards = useLiveBoardsSource()
  return <LiveBoardsContext.Provider value={liveBoards}>{children}</LiveBoardsContext.Provider>
}

export function useLiveBoards(): LiveBoards {
  const liveBoards = useContext(LiveBoardsContext)
  if (!liveBoards) throw new Error('useLiveBoards must be used inside a LiveBoardsProvider')
  return liveBoards
}
