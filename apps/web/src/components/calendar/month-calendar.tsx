'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import {
  AlertCircle, CalendarDays, CheckCircle2, CheckSquare, ChevronLeft, ChevronRight, Clock, Plus, StickyNote,
  type LucideIcon
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { chipToneStyle } from '@/components/ui/chip'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useFormat } from '@/hooks/use-format'
import {
  calendarDayToDate, entriesByDay, localCalendarDay, monthGrid, type CalendarEntry
} from '@/lib/calendar'
import { cn } from '@/lib/utils'

/** Entries shown in a day before "+N" takes over. */
const DEFAULT_MAX_VISIBLE = 3

interface MonthCalendarProps {
  entries: CalendarEntry[]
  /**
   * Called when a card or item is clicked. Without it the entries are plain text (a read-only calendar);
   * with it they are buttons, so they can be reached and activated with the keyboard.
   */
  onSelectEntry?: (entry: CalendarEntry) => void
  /** Called with the `YYYY-MM-DD` day when the empty part of a day (or its "+" button) is clicked. Without it days cannot be added to. */
  onAddToDay?: (day: string) => void
  /** Draw the colour of the board on every entry (for calendars that mix several boards). */
  showBoardColor?: boolean
  maxVisible?: number
  /**
   * `glass` is the look of the client portal: a glass surface and due dates drawn as palette chips (info / danger /
   * success gradients). `default` keeps the plain look of the staff calendars.
   */
  appearance?: 'default' | 'glass'
  /** Extra controls next to the month navigation. */
  toolbar?: ReactNode
  className?: string
}

const ITEM_ICONS: Record<'task' | 'note' | 'event', LucideIcon> = {
  task: CheckSquare,
  note: StickyNote,
  event: CalendarDays
}

const ITEM_STYLES: Record<'task' | 'note' | 'event', string> = {
  task: 'bg-slate-500/15 text-slate-800 dark:text-slate-100',
  note: 'bg-amber-500/20 text-amber-900 dark:text-amber-200',
  event: 'bg-violet-500/15 text-violet-800 dark:text-violet-200'
}

const CARD_STYLES = {
  upcoming: 'bg-blue-500/15 text-blue-800 dark:text-blue-200',
  overdue: 'bg-red-500/15 text-red-800 dark:text-red-200',
  done: 'bg-green-500/15 text-green-800 dark:text-green-200'
} as const

/** Palette chip tone of a due date in the `glass` appearance. */
const GLASS_CARD_TONES = { upcoming: 'info', overdue: 'danger', done: 'success' } as const

const CARD_ICONS = { upcoming: Clock, overdue: AlertCircle, done: CheckCircle2 } as const

/** One entry (card due date or calendar item), a button when it can be clicked. */
function EntryChip({
  entry, onSelect, showBoardColor, block = false, glass = false
}: {
  entry: CalendarEntry
  onSelect?: (entry: CalendarEntry) => void
  showBoardColor: boolean
  /** Larger and with the board name, as in the day panel. */
  block?: boolean
  glass?: boolean
}) {
  const t = useTranslations('calendar')

  const isCard = entry.kind === 'card'
  const Icon = isCard ? CARD_ICONS[entry.tone] : ITEM_ICONS[entry.item.type]
  const style = isCard ? CARD_STYLES[entry.tone] : ITEM_STYLES[entry.item.type]
  const struck = entry.kind === 'item' && entry.item.type === 'task' && entry.item.completed
  const kindLabel = isCard ? t(`cardTones.${entry.tone}`) : t(`itemTypes.${entry.item.type}`)
  const description = entry.boardTitle ? `${entry.title} · ${entry.boardTitle}` : entry.title

  const className = cn(
    'flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-xs font-medium',
    block && 'px-3 py-2 text-sm',
    showBoardColor && entry.color && 'border-l-4',
    glass && isCard ? 'font-semibold' : style,
    onSelect && 'transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:brightness-125'
  )
  const content = (
    <>
      <Icon className={cn('h-3 w-3 shrink-0', block && 'h-4 w-4')} aria-hidden="true" />
      <span className="sr-only">{kindLabel}: </span>
      <span className={cn('min-w-0 flex-1 truncate', struck && 'line-through opacity-70')}>{entry.title}</span>
      {block && entry.boardTitle && <span className="shrink-0 text-xs font-normal opacity-70">{entry.boardTitle}</span>}
    </>
  )
  const glassStyle = glass && isCard ? chipToneStyle(GLASS_CARD_TONES[entry.tone]) : undefined
  const colorStyle = showBoardColor && entry.color ? { ...glassStyle, borderLeftColor: entry.color } : glassStyle

  if (!onSelect) {
    return <div className={className} style={colorStyle} title={description}>{content}</div>
  }
  return (
    <button
      type="button"
      className={className}
      style={colorStyle}
      title={description}
      // The day itself opens "add item"; a click on an entry must not reach it.
      onClick={event => {
        event.stopPropagation()
        onSelect(entry)
      }}
    >
      {content}
    </button>
  )
}

/** A month of days with the cards due and the items planned on them. Weeks start on Monday. */
export function MonthCalendar({
  entries, onSelectEntry, onAddToDay, showBoardColor = false, maxVisible = DEFAULT_MAX_VISIBLE, appearance = 'default', toolbar, className
}: MonthCalendarProps) {
  const glass = appearance === 'glass'
  const t = useTranslations('calendar')
  const format = useFormat()

  const [today] = useState(() => new Date())
  const todayDay = localCalendarDay(today)
  const [visible, setVisible] = useState({ year: today.getFullYear(), month: today.getMonth() })
  const [panelDay, setPanelDay] = useState<string | null>(null)

  const weeks = useMemo(() => monthGrid(visible.year, visible.month), [visible])
  const byDay = useMemo(() => entriesByDay(entries), [entries])
  const weekdays = useMemo(() => format.weekdayNames(), [format])
  const shortWeekdays = useMemo(() => format.shortWeekdayNames(), [format])

  const showMonth = (offset: number) => {
    const shifted = new Date(visible.year, visible.month + offset, 1)
    setVisible({ year: shifted.getFullYear(), month: shifted.getMonth() })
  }
  const showToday = () => setVisible({ year: today.getFullYear(), month: today.getMonth() })

  const panelEntries = panelDay ? byDay.get(panelDay) ?? [] : []

  const selectFromPanel = (entry: CalendarEntry) => {
    if (!onSelectEntry) return
    setPanelDay(null)
    onSelectEntry(entry)
  }
  const addFromPanel = () => {
    if (!onAddToDay || !panelDay) return
    const day = panelDay
    setPanelDay(null)
    onAddToDay(day)
  }

  return (
    <div
      className={cn(
        'overflow-hidden rounded-lg border border-border text-foreground',
        glass ? 'border-glass-ring bg-glass-fill shadow-brand backdrop-blur-xl' : 'bg-background',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex items-center gap-1">
          <Button type="button" variant="ghost" size="sm" onClick={() => showMonth(-1)} aria-label={t('previousMonth')}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <h2 className="min-w-[10rem] text-center text-sm font-semibold" aria-live="polite">
            {format.monthYear(new Date(visible.year, visible.month, 1))}
          </h2>
          <Button type="button" variant="ghost" size="sm" onClick={() => showMonth(1)} aria-label={t('nextMonth')}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button type="button" variant="outline" size="sm" className="ml-2" onClick={showToday}>
            {t('today')}
          </Button>
        </div>
        {toolbar}
      </div>

      <div className="grid grid-cols-7 border-b border-border bg-muted/40">
        {weekdays.map((name, index) => (
          <div key={name} className="px-2 py-2 text-center text-xs font-semibold text-muted-foreground">
            <span className="hidden md:inline">{name}</span>
            <span className="md:hidden" title={name}>{shortWeekdays[index]}</span>
          </div>
        ))}
      </div>

      <div>
        {weeks.map(week => (
          <div key={week[0].day} className="grid grid-cols-7">
            {week.map(cell => {
              const dayEntries = byDay.get(cell.day) ?? []
              const shown = dayEntries.slice(0, maxVisible)
              const hidden = dayEntries.length - shown.length
              const isToday = cell.day === todayDay
              const dayLabel = format.longDay(calendarDayToDate(cell.day))

              return (
                <div
                  key={cell.day}
                  // The empty part of the day adds an item; entries stop their clicks (see EntryChip).
                  onClick={onAddToDay ? () => onAddToDay(cell.day) : undefined}
                  className={cn(
                    'group min-h-[7.5rem] border-b border-r border-border p-1.5 last:border-r-0 [&:nth-child(7n)]:border-r-0',
                    !cell.inMonth && 'bg-muted/30 text-muted-foreground',
                    onAddToDay && 'cursor-pointer hover:bg-accent/40'
                  )}
                >
                  <div className="mb-1 flex items-center justify-between">
                    <span
                      className={cn(
                        'flex h-6 min-w-[1.5rem] items-center justify-center rounded-full px-1 text-xs font-medium',
                        isToday && 'bg-primary text-primary-foreground'
                      )}
                      aria-label={isToday ? `${dayLabel} (${t('today')})` : dayLabel}
                      aria-current={isToday ? 'date' : undefined}
                    >
                      {cell.dayOfMonth}
                    </span>
                    {onAddToDay && (
                      <button
                        type="button"
                        className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-accent focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100"
                        aria-label={t('addItemOn', { date: dayLabel })}
                        onClick={event => {
                          event.stopPropagation()
                          onAddToDay(cell.day)
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="space-y-1">
                    {shown.map(entry => (
                      <EntryChip key={entry.key} entry={entry} onSelect={onSelectEntry} showBoardColor={showBoardColor} glass={glass} />
                    ))}
                    {hidden > 0 && (
                      <button
                        type="button"
                        className="w-full rounded px-1.5 py-0.5 text-left text-xs font-medium text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={t('showDay', { count: dayEntries.length, date: dayLabel })}
                        onClick={event => {
                          event.stopPropagation()
                          setPanelDay(cell.day)
                        }}
                      >
                        {t('more', { count: hidden })}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        ))}
      </div>

      <Dialog open={panelDay !== null} onOpenChange={open => { if (!open) setPanelDay(null) }}>
        <DialogContent aria-describedby={undefined} className="max-h-[80vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{panelDay ? format.longDay(calendarDayToDate(panelDay)) : ''}</DialogTitle>
          </DialogHeader>
          <ul className="space-y-2">
            {panelEntries.map(entry => (
              <li key={entry.key}>
                <EntryChip entry={entry} onSelect={onSelectEntry ? selectFromPanel : undefined} showBoardColor={showBoardColor} block glass={glass} />
              </li>
            ))}
          </ul>
          {onAddToDay && (
            <Button type="button" variant="outline" onClick={addFromPanel}>
              <Plus className="mr-2 h-4 w-4" />
              {t('addItem')}
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
