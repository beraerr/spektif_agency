'use client'

import { useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Calendar as CalendarIcon, Loader2, Lock } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CardModal } from '@/components/board/card-modal'
import { CalendarItemDialog } from '@/components/calendar/calendar-item-dialog'
import { MonthCalendar } from '@/components/calendar/month-calendar'
import { useBoard } from '@/hooks/use-board'
import { useCalendarItems } from '@/hooks/use-calendar-items'
import { useCardModal } from '@/hooks/use-card-modal'
import { useNow } from '@/hooks/use-now'
import { toCardData } from '@/lib/board-cards'
import { cardEntries, itemEntries, type CalendarEntry } from '@/lib/calendar'
import { NotificationBell } from '@/components/notifications/notification-bell'

/** What the item dialog shows: a new item on a day, or an existing item (looked up live, so it follows changes). */
type DialogState = { kind: 'new'; day: string } | { kind: 'item'; itemId: string }

export default function BoardCalendarPage() {
  const params = useParams()
  const boardId = params.boardId as string
  const t = useTranslations('calendar')
  const tBoard = useTranslations('board')
  const now = useNow()

  // The board (and so its cards) and its calendar items are live: changes of other people arrive by themselves.
  const { board, status, retry, updateCard, archiveCard, deleteCard } = useBoard(boardId)
  const calendarItems = useCalendarItems(useMemo(() => [boardId], [boardId]))
  const [dialog, setDialog] = useState<DialogState | null>(null)

  const allCards = useMemo(
    () => (board?.lists ?? []).flatMap(list => list.cards).map(toCardData),
    [board]
  )
  // The same modal and data flow as on the board, so a card opens in place.
  const cardModal = useCardModal({ cards: allCards, status, updateCard, archiveCard, deleteCard })

  const entries = useMemo<CalendarEntry[]>(
    () => (board ? [...cardEntries([board], { now }), ...itemEntries(calendarItems.items, [board])] : []),
    [board, calendarItems.items, now]
  )
  const cardCount = entries.filter(entry => entry.kind === 'card').length

  const activeItem = dialog?.kind === 'item'
    ? calendarItems.items.find(candidate => candidate.id === dialog.itemId) ?? null
    : null
  // An item that was deleted while its dialog was open closes the dialog.
  const dialogOpen = dialog?.kind === 'new' || (dialog?.kind === 'item' && activeItem !== null)

  const selectEntry = (entry: CalendarEntry) => {
    if (entry.kind === 'card') cardModal.openCard(entry.cardId)
    else setDialog({ kind: 'item', itemId: entry.item.id })
  }

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center text-white">
          <Loader2 className="mx-auto mb-4 h-8 w-8 animate-spin" />
          <p>{t('loading')}</p>
        </div>
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="rounded-lg bg-background p-6 text-center text-foreground">
          <p role="alert" className="mb-4 text-red-600">{tBoard('loadFailed')}</p>
          <Button onClick={retry}>{tBoard('retry')}</Button>
        </div>
      </div>
    )
  }

  if (status === 'no-access') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="rounded-lg bg-background p-6 text-center text-foreground">
          <Lock className="mx-auto mb-4 h-8 w-8 text-muted-foreground" />
          <p>{tBoard('noAccess')}</p>
        </div>
      </div>
    )
  }

  if (status === 'not-found' || !board) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="rounded-lg bg-background p-6 text-foreground">{tBoard('notFound')}</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-white/10 bg-black/20 px-6 py-4 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded bg-white/20">
            <CalendarIcon className="h-5 w-5 text-white" />
          </div>
          <h1 className="text-xl font-semibold text-white">{board.title || tBoard('untitled')}</h1>
          <Badge variant="outline" className="border-white/30 bg-white/10 text-xs text-white">
            {t('cardsPlanned', { count: cardCount })}
          </Badge>
          <div className="ml-auto">
            <NotificationBell />
          </div>
        </div>
      </header>

      <main className="space-y-3 p-4">
        {calendarItems.failedBoardIds.length > 0 && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-lg bg-background px-4 py-3 text-sm">
            <span className="text-red-600">{t('itemsLoadFailed')}</span>
            <Button size="sm" variant="outline" onClick={calendarItems.retry}>{tBoard('retry')}</Button>
          </div>
        )}
        <MonthCalendar
          entries={entries}
          onSelectEntry={selectEntry}
          onAddToDay={day => setDialog({ kind: 'new', day })}
        />
      </main>

      <CardModal
        card={cardModal.selectedCard}
        isOpen={cardModal.isOpen}
        onClose={cardModal.closeCard}
        onUpdate={cardModal.updateCardData}
        onArchive={cardModal.archiveSelected}
        onDelete={cardModal.deleteSelected}
        boardId={boardId}
        boardMemberIds={board?.members}
      />

      <CalendarItemDialog
        open={dialogOpen}
        onClose={() => setDialog(null)}
        item={activeItem}
        day={dialog?.kind === 'new' ? dialog.day : undefined}
        boards={[{ id: board.id, title: board.title }]}
      />
    </div>
  )
}
