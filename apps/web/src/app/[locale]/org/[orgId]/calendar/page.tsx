'use client'

import { useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { CalendarItemDialog } from '@/components/calendar/calendar-item-dialog'
import { MonthCalendar } from '@/components/calendar/month-calendar'
import { LanguageSwitcher } from '@/components/language-switcher'
import { ThemeSwitcher } from '@/components/theme-switcher'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { LiveBoardsProvider, useLiveBoards } from '@/contexts/live-boards-context'
import { useCalendarItems } from '@/hooks/use-calendar-items'
import { useNow } from '@/hooks/use-now'
import { cardEntries, itemEntries, type CalendarEntry } from '@/lib/calendar'
import { Link, useRouter } from '@/lib/navigation'
import { boardPath, homePath } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { NotificationBell } from '@/components/notifications/notification-bell'

/** What the item dialog shows: a new item on a day, or an existing item (looked up live, so it follows changes). */
type DialogState = { kind: 'new'; day: string } | { kind: 'item'; boardId: string; itemId: string }

export default function OrganizationCalendarPage() {
  return (
    <LiveBoardsProvider>
      <OrganizationCalendar />
    </LiveBoardsProvider>
  )
}

function OrganizationCalendar() {
  const params = useParams()
  const orgId = params.orgId as string
  const t = useTranslations('calendar')
  const tBoard = useTranslations('board')
  const router = useRouter()
  const { data: session, status: sessionStatus } = useSession()
  const { boards, status, retry } = useLiveBoards()
  const now = useNow()

  // Empty = every board.
  const [selectedBoardIds, setSelectedBoardIds] = useState<string[]>([])
  const [onlyMyCards, setOnlyMyCards] = useState(false)
  const [dialog, setDialog] = useState<DialogState | null>(null)

  const userId = session?.user?.id
  const role = (session?.user?.role ?? '').toLowerCase()
  // The backend and the rules refuse everyone else as well; this only avoids showing an empty page.
  const allowed = role !== 'client' && session?.user?.organizationId === orgId

  // Items of every board the user can read are listened to; the filter only hides them, so toggling it never reloads.
  const boardIds = useMemo(() => boards.map(board => board.id), [boards])
  const calendarItems = useCalendarItems(boardIds)

  const shownBoards = useMemo(
    () => (selectedBoardIds.length === 0 ? boards : boards.filter(board => selectedBoardIds.includes(board.id))),
    [boards, selectedBoardIds]
  )
  const shownBoardIds = useMemo(() => new Set(shownBoards.map(board => board.id)), [shownBoards])

  const entries = useMemo<CalendarEntry[]>(() => {
    const shownItems = calendarItems.items.filter(item => shownBoardIds.has(item.boardId))
    return [
      ...cardEntries(shownBoards, { now, onlyMemberId: onlyMyCards ? userId : undefined }),
      ...itemEntries(shownItems, boards)
    ]
  }, [shownBoards, shownBoardIds, boards, calendarItems.items, now, onlyMyCards, userId])

  const activeItem = dialog?.kind === 'item'
    ? calendarItems.items.find(item => item.boardId === dialog.boardId && item.id === dialog.itemId) ?? null
    : null
  // An item that was deleted while its dialog was open closes the dialog.
  const dialogOpen = dialog?.kind === 'new' || (dialog?.kind === 'item' && activeItem !== null)

  const unavailableBoards = boards.filter(board => board.contentStatus === 'unavailable')
  const failedItemBoards = boards.filter(board => calendarItems.failedBoardIds.includes(board.id))

  const toggleBoard = (boardId: string) => {
    setSelectedBoardIds(current => {
      const next = current.includes(boardId) ? current.filter(id => id !== boardId) : [...current, boardId]
      // Every board picked is the same as "all".
      return next.length === boards.length ? [] : next
    })
  }

  const selectEntry = (entry: CalendarEntry) => {
    if (entry.kind === 'card') {
      if (!entry.boardId) {
        console.error(`[calendar] The card entry ${entry.key} has no board, so it cannot be opened`)
        toast.error(t('openCardFailed'))
        return
      }
      router.push(`${boardPath(orgId, entry.boardId)}?card=${encodeURIComponent(entry.cardId)}`)
    } else {
      setDialog({ kind: 'item', boardId: entry.item.boardId, itemId: entry.item.id })
    }
  }

  const header = (
    <header className="border-b border-border bg-card">
      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-4">
          <Link
            href={homePath(role)}
            className="text-muted-foreground hover:text-foreground"
            aria-label={t('back')}
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold">{t('organizationTitle')}</h1>
            <p className="text-sm text-muted-foreground">{t('organizationDescription')}</p>
          </div>
        </div>
        <div className="flex items-center space-x-4">
          <NotificationBell />
          <LanguageSwitcher />
          <ThemeSwitcher />
        </div>
      </div>
    </header>
  )

  if (sessionStatus === 'loading' || status === 'loading') {
    return (
      <div className="min-h-screen bg-background">
        {header}
        <div className="flex items-center justify-center gap-3 py-24 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          {t('loading')}
        </div>
      </div>
    )
  }

  if (!allowed) {
    return (
      <div className="min-h-screen bg-background">
        {header}
        <p role="alert" className="py-16 text-center text-sm text-red-600">{t('forbidden')}</p>
      </div>
    )
  }

  if (status === 'error' || status === 'no-access') {
    return (
      <div className="min-h-screen bg-background">
        {header}
        <div className="py-16 text-center">
          <p role="alert" className="mb-4 text-sm text-red-600">{t('boardsLoadFailed')}</p>
          <Button onClick={retry}>{tBoard('retry')}</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      {header}

      <main className="space-y-4 p-6">
        {boards.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted-foreground">{t('noBoards')}</p>
        ) : (
          <>
            <section aria-label={t('boardFilter')} className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={selectedBoardIds.length === 0 ? 'default' : 'outline'}
                  aria-pressed={selectedBoardIds.length === 0}
                  onClick={() => setSelectedBoardIds([])}
                >
                  {t('allBoards')}
                </Button>
                {boards.map(board => {
                  const selected = selectedBoardIds.includes(board.id)
                  return (
                    <Button
                      key={board.id}
                      type="button"
                      size="sm"
                      variant={selected ? 'secondary' : 'outline'}
                      aria-pressed={selected}
                      className={cn('gap-2', selected && 'ring-2 ring-ring')}
                      onClick={() => toggleBoard(board.id)}
                    >
                      <span
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={board.color ? { backgroundColor: board.color } : undefined}
                        aria-hidden="true"
                      />
                      {board.title}
                    </Button>
                  )
                })}
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="only-my-cards"
                  checked={onlyMyCards}
                  onCheckedChange={checked => setOnlyMyCards(checked === true)}
                />
                <Label htmlFor="only-my-cards">{t('onlyMyCards')}</Label>
              </div>
            </section>

            {unavailableBoards.length > 0 && (
              <p role="alert" className="text-sm text-red-600">
                {t('boardsUnavailable', { boards: unavailableBoards.map(board => board.title).join(', ') })}
              </p>
            )}
            {failedItemBoards.length > 0 && (
              <div role="alert" className="flex items-center justify-between gap-3 text-sm">
                <span className="text-red-600">
                  {t('itemsUnavailable', { boards: failedItemBoards.map(board => board.title).join(', ') })}
                </span>
                <Button size="sm" variant="outline" onClick={calendarItems.retry}>{tBoard('retry')}</Button>
              </div>
            )}

            <MonthCalendar
              entries={entries}
              showBoardColor
              onSelectEntry={selectEntry}
              onAddToDay={day => setDialog({ kind: 'new', day })}
            />
          </>
        )}
      </main>

      <CalendarItemDialog
        open={dialogOpen}
        onClose={() => setDialog(null)}
        item={activeItem}
        day={dialog?.kind === 'new' ? dialog.day : undefined}
        boards={shownBoards.map(board => ({ id: board.id, title: board.title }))}
      />
    </div>
  )
}
