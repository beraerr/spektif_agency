'use client'

import { useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { BoardTileMenu } from '@/components/boards/board-tile-menu'
import { EmptyState } from '@/components/brand/empty-state'
import { BoardTile } from '@/components/dashboard/board-tile'
import { Button } from '@/components/ui/button'
import { useLiveBoards } from '@/contexts/live-boards-context'
import { useNow } from '@/hooks/use-now'
import { useStaffNames } from '@/hooks/use-staff-names'
import type { LiveBoard } from '@/hooks/use-live-boards'
import { apiClient } from '@/lib/api'
import { Link } from '@/lib/navigation'

/** Pinned boards first; the rest keep the order the listeners delivered. */
export function pinnedFirst<T extends { pinned?: boolean }>(boards: readonly T[]): T[] {
  return [...boards.filter((board) => board.pinned === true), ...boards.filter((board) => board.pinned !== true)]
}

interface BoardsGridProps {
  title: string
  /** Shows at most this many boards and a link to the full list. */
  limit?: number
  canPin: boolean
  emptyDescription: string
}

/** The boards of the dashboards as tiles. Reordering (pinning) is animated; failures are shown, never hidden. */
export function BoardsGrid({ title, limit, canPin, emptyDescription }: BoardsGridProps) {
  const t = useTranslations('dashboard')
  const tBoards = useTranslations('boards')
  const { data: session } = useSession()
  const organizationId = session?.user.organizationId
  const { boards, status, retry } = useLiveBoards()
  const { people, loaded } = useStaffNames()
  const now = useNow()
  const [pinning, setPinning] = useState<string | null>(null)

  const ordered = pinnedFirst(boards)
  const shown = limit === undefined ? ordered : ordered.slice(0, limit)

  const togglePin = async (board: LiveBoard) => {
    setPinning(board.id)
    try {
      await apiClient.pinBoard(board.id, board.pinned !== true)
      toast.success(board.pinned === true ? tBoards('messages.unpinned') : tBoards('messages.pinned'))
    } catch (error) {
      console.error(`Error pinning board ${board.id}:`, error)
      toast.error(tBoards('messages.pinFailed'))
    } finally {
      setPinning(null)
    }
  }

  let body
  if (status === 'loading') {
    body = <p role="status" className="type-small py-10 text-center text-foreground-3">{tBoards('loading')}</p>
  } else if (status === 'no-access') {
    body = <p className="type-small py-10 text-center text-foreground-3">{tBoards('noAccess')}</p>
  } else if (status === 'error') {
    body = (
      <div className="py-10 text-center">
        <p role="alert" className="type-small mb-3 text-foreground-2">{tBoards('messages.loadFailed')}</p>
        <Button variant="outline" size="sm" onClick={retry}>{tBoards('retry')}</Button>
      </div>
    )
  } else if (boards.length === 0 || !organizationId) {
    body = <EmptyState illustration="boards" title={tBoards('empty.title')} description={emptyDescription} />
  } else {
    body = (
      <LayoutGroup>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <AnimatePresence initial={false}>
            {shown.map((board) => (
              <motion.li
                key={board.id}
                layout
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              >
                <BoardTile
                  board={board}
                  organizationId={organizationId}
                  people={people}
                  peopleLoaded={loaded}
                  now={now}
                  onTogglePin={canPin ? togglePin : undefined}
                  pinBusy={pinning === board.id}
                  cornerAction={
                    session?.user.role === 'admin' || session?.user.role === 'employee' || session?.user.role === 'accountant'
                      ? <BoardTileMenu board={board} organizationId={organizationId} />
                      : null
                  }
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      </LayoutGroup>
    )
  }

  return (
    <section aria-label={title}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="type-h2 text-foreground">{title}</h2>
        {limit !== undefined && organizationId && boards.length > limit ? (
          <Link
            href={`/org/${organizationId}/boards`}
            className="inline-flex items-center gap-1 rounded font-ui text-sm font-medium text-accent-text transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t('allBoards')}
            <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        ) : null}
      </div>
      {body}
    </section>
  )
}
