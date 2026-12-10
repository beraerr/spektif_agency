'use client'

import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { useLiveBoardsSource, type LiveBoards, type LiveBoardsSource } from '@/hooks/use-live-boards'

const LiveBoardsContext = createContext<LiveBoardsSource | null>(null)

/**
 * Holds the live boards of a staff session once, so the sidebar, the board list, the statistics and the deadlines
 * widget read the same listeners instead of opening their own.
 */
export function LiveBoardsProvider({ children }: { children: ReactNode }) {
  const source = useLiveBoardsSource()
  return <LiveBoardsContext.Provider value={source}>{children}</LiveBoardsContext.Provider>
}

interface UseLiveBoardsOptions {
  /**
   * Also needs the lists and cards of the boards (statistics, deadlines, calendar, card search). Their listeners run
   * only while a component asks for them and `status` stays `loading` until they have delivered. Without it the
   * boards carry no lists or cards and only one listener is open.
   */
  withContent?: boolean
}

export function useLiveBoards({ withContent = false }: UseLiveBoardsOptions = {}): LiveBoards {
  const source = useContext(LiveBoardsContext)
  if (!source) throw new Error('useLiveBoards must be used inside a LiveBoardsProvider')
  const { retainContent } = source

  useEffect(() => (withContent ? retainContent() : undefined), [withContent, retainContent])

  const { boards, status, contentSettled, retry } = source
  const effectiveStatus = withContent && status === 'ready' && !contentSettled ? 'loading' : status
  return useMemo(() => ({ boards, status: effectiveStatus, retry }), [boards, effectiveStatus, retry])
}
