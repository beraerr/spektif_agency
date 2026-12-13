'use client'

import type { ReactNode } from 'react'
import { useParams } from 'next/navigation'
import { BoardBackgroundCover } from '@/components/boards/board-background-cover'
import { resolveBoardBackground } from '@/lib/board-backgrounds'
import { BoardBackgroundProvider, useBoardBackgroundContext } from '@/contexts/board-background-context'

/**
 * The frame of a board page. It fills the content area of the shell (the page itself never scrolls; the lists
 * do). A photo background is edge-to-edge `object-cover` with no heavy full-page veil — only local scrims on
 * chrome that holds text. Without a photo, the board's palette gradient sits faintly on the panel.
 * Board calendar and chat live under the org calendar / chat routes (old board URLs redirect).
 */
function BoardLayoutContent({ children }: { children: ReactNode }) {
  const { boardId } = useParams<{ boardId: string }>()
  const { backgroundUrl } = useBoardBackgroundContext()
  const resolved = resolveBoardBackground(backgroundUrl, boardId)
  const isPhoto = resolved.kind === 'image'

  return (
    <div
      className="relative flex h-full min-h-0 flex-col overflow-hidden"
      data-board-frame
      data-board-photo={isPhoto ? 'true' : undefined}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0">
        <BoardBackgroundCover
          boardId={boardId}
          backgroundUrl={backgroundUrl}
          priority
          overlay={false}
          sizes="100vw"
          className="absolute inset-0"
          fillClassName={isPhoto ? undefined : 'opacity-[0.12]'}
        />
      </div>

      <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
    </div>
  )
}

export default function BoardLayout({ children }: { children: ReactNode }) {
  const { boardId } = useParams<{ boardId: string }>()

  return (
    <BoardBackgroundProvider boardId={boardId}>
      <BoardLayoutContent>{children}</BoardLayoutContent>
    </BoardBackgroundProvider>
  )
}
