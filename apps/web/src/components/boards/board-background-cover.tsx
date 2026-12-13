'use client'

import Image from 'next/image'
import { BOARD_BACKGROUND_OVERLAY, resolveBoardBackground } from '@/lib/board-backgrounds'
import { cn } from '@/lib/utils'

interface BoardBackgroundCoverProps {
  boardId: string
  backgroundUrl: string | null | undefined
  /** Lazy for tiles; priority only on the board page hero. */
  priority?: boolean
  className?: string
  /** Extra classes for the image/gradient fill. */
  fillClassName?: string
}

/**
 * The cover of a board: a photo with a dark overlay for AA text contrast, a palette gradient,
 * or nothing. Uses next/image for photos (responsive sizes, object-cover).
 */
export function BoardBackgroundCover({
  boardId,
  backgroundUrl,
  priority = false,
  className,
  fillClassName,
}: BoardBackgroundCoverProps) {
  const resolved = resolveBoardBackground(backgroundUrl, boardId)

  return (
    <div className={cn('relative overflow-hidden', className)} aria-hidden>
      {resolved.kind === 'image' ? (
        <>
          <Image
            src={resolved.src}
            alt=""
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw"
            className={cn('object-cover', fillClassName)}
            priority={priority}
          />
          <div className="absolute inset-0" style={{ backgroundImage: BOARD_BACKGROUND_OVERLAY }} />
        </>
      ) : resolved.kind === 'gradient' ? (
        <div className={cn('absolute inset-0', fillClassName)} style={{ background: resolved.css }} />
      ) : null}
    </div>
  )
}
