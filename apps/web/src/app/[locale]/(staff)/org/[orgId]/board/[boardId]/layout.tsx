'use client'

import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useParams } from 'next/navigation'
import { BoardBackgroundCover } from '@/components/boards/board-background-cover'
import { useShellOptional } from '@/components/shell/shell-context'
import { resolveBoardBackground } from '@/lib/board-backgrounds'
import { BoardBackgroundProvider, useBoardBackgroundContext } from '@/contexts/board-background-context'

/**
 * Board page frame. The photo/gradient is portaled into the shell's full-viewport backdrop slot so it
 * continues behind the glass sidebar and top bar. The content area itself stays transparent.
 */
function BoardLayoutContent({ children }: { children: ReactNode }) {
  const { boardId } = useParams<{ boardId: string }>()
  const { backgroundUrl } = useBoardBackgroundContext()
  const shell = useShellOptional()
  const resolved = resolveBoardBackground(backgroundUrl, boardId)
  const isPhoto = resolved.kind === 'image'

  const cover = (
    <BoardBackgroundCover
      boardId={boardId}
      backgroundUrl={backgroundUrl}
      priority
      overlay={false}
      sizes="100vw"
      className="absolute inset-0"
      fillClassName={isPhoto ? undefined : 'opacity-[0.22]'}
    />
  )

  return (
    <>
      {shell?.backdropSlot ? createPortal(cover, shell.backdropSlot) : null}
      <div
        className="relative flex h-full min-h-0 flex-col overflow-hidden bg-transparent"
        data-board-frame
        data-board-photo={isPhoto ? 'true' : undefined}
      >
        {/* Fallback when the shell slot is not ready yet (first paint / tests). */}
        {!shell?.backdropSlot ? (
          <div aria-hidden className="pointer-events-none absolute inset-0 z-0">
            {cover}
          </div>
        ) : null}
        <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
      </div>
    </>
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
