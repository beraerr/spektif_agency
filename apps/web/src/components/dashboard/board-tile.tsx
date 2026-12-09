'use client'

import { Calendar, Loader2, Pin } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useTranslations } from 'next-intl'
import { BoardMemberAvatars } from '@/components/board/board-member-avatars'
import { Chip } from '@/components/ui/chip'
import { GlassCard } from '@/components/ui/glass-card'
import type { PeopleById } from '@/hooks/use-staff-names'
import { useFormat } from '@/hooks/use-format'
import type { LiveBoard } from '@/hooks/use-live-boards'
import { boardProgress, nextDueDate } from '@/lib/dashboard-metrics'
import { Link } from '@/lib/navigation'
import { gradientOf, paletteFor } from '@/lib/palette'
import { boardPath } from '@/lib/routes'
import { cn } from '@/lib/utils'

interface BoardTileProps {
  board: LiveBoard
  organizationId: string
  people: PeopleById
  peopleLoaded: boolean
  now: Date
  /** Present for people who may pin boards; others only see the pin when the board is pinned. */
  onTogglePin?: (board: LiveBoard) => void
  pinBusy?: boolean
  /** Extra control in the top-right corner of the cover (the board settings menu of the boards page). */
  cornerAction?: React.ReactNode
  className?: string
}

/**
 * A board as a glass tile: its cover image under a gradient overlay (or the board's palette gradient), title,
 * member avatars, progress through the done lists and the next due date.
 */
export function BoardTile({
  board, organizationId, people, peopleLoaded, now, onTogglePin, pinBusy = false, cornerAction, className,
}: BoardTileProps) {
  const t = useTranslations('dashboard.board')
  const tBoards = useTranslations('boards')
  const format = useFormat()
  const pair = paletteFor(board.id)
  const progress = boardProgress(board)
  const percent = progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100)
  const next = nextDueDate(board, now)
  const pinned = board.pinned === true

  const cover = board.backgroundUrl
    ? `linear-gradient(to top, rgba(5,7,11,0.82) 0%, rgba(5,7,11,0.25) 60%, rgba(5,7,11,0.1) 100%), url(${JSON.stringify(board.backgroundUrl)})`
    : `radial-gradient(120% 90% at 85% 0%, rgba(255,255,255,0.28), transparent 55%), ${gradientOf(pair)}`

  return (
    <GlassCard variant="interactive" className={cn('group flex h-full flex-col overflow-hidden', className)}>
      <div
        className="relative h-28 shrink-0 bg-cover bg-center"
        style={{ backgroundImage: cover }}
        aria-hidden
      />

      <div className="absolute right-3 top-3 z-20 flex items-center gap-2">
        {board.contentStatus === 'unavailable' ? <Chip tone="danger">{tBoards('unavailable')}</Chip> : null}
        {cornerAction}
        {onTogglePin ? (
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            disabled={pinBusy}
            onClick={() => onTogglePin(board)}
            aria-pressed={pinned}
            aria-label={pinned ? tBoards('settings.unpin') : tBoards('settings.pin')}
            className="inline-flex size-8 items-center justify-center rounded-full border border-white/20 bg-black/35 text-white backdrop-blur-md transition-colors hover:bg-black/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          >
            {pinBusy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={pinned ? 'pinned' : 'unpinned'}
                  initial={{ scale: 0.4, rotate: -35, opacity: 0 }}
                  animate={{ scale: 1, rotate: 0, opacity: 1 }}
                  exit={{ scale: 0.4, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 520, damping: 22 }}
                  className="inline-flex"
                >
                  <Pin className={cn('size-4', pinned && 'fill-current text-[#f5b83d]')} aria-hidden />
                </motion.span>
              </AnimatePresence>
            )}
          </motion.button>
        ) : pinned ? (
          <span className="inline-flex size-8 items-center justify-center rounded-full border border-white/20 bg-black/35 text-[#f5b83d] backdrop-blur-md">
            <Pin className="size-4 fill-current" aria-label={tBoards('settings.unpin')} />
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="min-w-0">
          <h3 className="type-h3 truncate text-foreground">
            <Link
              href={boardPath(organizationId, board.id)}
              className="rounded after:absolute after:inset-0 after:z-10 after:rounded-card focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
            >
              {board.title}
            </Link>
          </h3>
          {board.description ? (
            <p className="type-small mt-0.5 line-clamp-1 text-foreground-3">{board.description}</p>
          ) : null}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between type-small text-foreground-3">
            <span>{progress.total === 0 ? t('noCards') : t('progress', { done: progress.done, total: progress.total })}</span>
            <span className="tabular-nums">{percent}%</span>
          </div>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-label={t('progressLabel', { title: board.title })}
            className="h-1.5 overflow-hidden rounded-full bg-glass-hover"
          >
            <motion.div
              className="h-full rounded-full"
              style={{ background: gradientOf(pair, 90) }}
              initial={{ width: 0 }}
              animate={{ width: `${percent}%` }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
        </div>

        <div className="mt-auto flex items-center justify-between gap-3 pt-1">
          <BoardMemberAvatars memberIds={board.members} people={people} loaded={peopleLoaded} />
          <span className="inline-flex items-center gap-1.5 type-small text-foreground-3">
            <Calendar className="size-3.5" aria-hidden />
            {next ? t('nextDue', { date: format.dayMonth(next) }) : t('noDue')}
          </span>
        </div>
      </div>
    </GlassCard>
  )
}
