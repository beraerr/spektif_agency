'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import {
  AlertCircle, CalendarDays, CheckCircle2, CheckSquare, ChevronLeft, ChevronRight, Clock, Plus, StickyNote,
  type LucideIcon
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { chipToneStyle } from '@/components/ui/chip'
import { GlassCard } from '@/components/ui/glass-card'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { useFormat } from '@/hooks/use-format'
import {
  calendarDayToDate, entriesByDay, localCalendarDay, monthGrid, type CalendarEntry
} from '@/lib/calendar'
import { INK, gradientOf, paletteFor } from '@/lib/palette'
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
  maxVisible?: number
  /** Extra controls next to the month navigation. */
  toolbar?: ReactNode
  className?: string
}

const ITEM_ICONS: Record<'task' | 'note' | 'event', LucideIcon> = {
  task: CheckSquare,
  note: StickyNote,
  event: CalendarDays
}

/** Chip tone of a due date that belongs to no board (the client portal knows none). */
const CARD_TONES = { upcoming: 'info', overdue: 'danger', done: 'success' } as const

const CARD_ICONS = { upcoming: Clock, overdue: AlertCircle, done: CheckCircle2 } as const

/**
 * One entry (card due date or calendar item), a button when it can be clicked. A card is drawn in the palette
 * gradient of its board (its state is the icon, an outline when overdue and a faded look when done); an item is
 * a glass chip with the icon of its type.
 */
function EntryChip({
  entry, onSelect, block = false
}: {
  entry: CalendarEntry
  onSelect?: (entry: CalendarEntry) => void
  /** Larger and with the board name, as in the day panel. */
  block?: boolean
}) {
  const t = useTranslations('calendar')

  const isCard = entry.kind === 'card'
  const Icon = isCard ? CARD_ICONS[entry.tone] : ITEM_ICONS[entry.item.type]
  const struck = entry.kind === 'item' && entry.item.type === 'task' && entry.item.completed
  const kindLabel = isCard ? t(`cardTones.${entry.tone}`) : t(`itemTypes.${entry.item.type}`)
  const description = entry.boardTitle ? `${entry.title} · ${entry.boardTitle}` : entry.title

  let style: { background?: string; color?: string } | undefined
  if (isCard) {
    if (entry.boardId) {
      const pair = paletteFor(entry.boardId)
      style = { background: gradientOf(pair), color: INK[pair.ink] }
    } else {
      style = chipToneStyle(CARD_TONES[entry.tone])
    }
  }

  const className = cn(
    'flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left font-ui text-[0.6875rem] font-semibold leading-4 md:text-xs',
    block && 'rounded-inner px-3 py-2 text-sm',
    isCard ? 'shadow-sm' : 'border border-hairline bg-glass-hover text-foreground',
    isCard && entry.tone === 'overdue' && 'outline outline-2 -outline-offset-1 outline-brand-error',
    isCard && entry.tone === 'done' && 'opacity-70',
    onSelect && 'transition-[transform,filter] hover:-translate-y-px hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:hover:translate-y-0 dark:hover:brightness-125'
  )
  const content = (
    <>
      <Icon className={cn('size-3 shrink-0 max-md:hidden', block && 'size-4 max-md:block')} aria-hidden="true" />
      <span className="sr-only">{kindLabel}: </span>
      <span className={cn('min-w-0 flex-1 truncate', struck && 'line-through opacity-70')}>{entry.title}</span>
      {block && entry.boardTitle && <span className="shrink-0 text-xs font-normal opacity-80">{entry.boardTitle}</span>}
    </>
  )

  if (!onSelect) {
    return <div className={className} style={style} title={description}>{content}</div>
  }
  return (
    <button
      type="button"
      className={className}
      style={style}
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
  entries, onSelectEntry, onAddToDay, maxVisible = DEFAULT_MAX_VISIBLE, toolbar, className
}: MonthCalendarProps) {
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
    <GlassCard variant="raised" className={cn('overflow-hidden text-foreground', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-4 py-3">
        <div className="flex items-center gap-1">
          <Button type="button" variant="ghost" size="icon" onClick={() => showMonth(-1)} aria-label={t('previousMonth')}>
            <ChevronLeft />
          </Button>
          <h2 className="type-title min-w-[10rem] text-center" aria-live="polite">
            {format.monthYear(new Date(visible.year, visible.month, 1))}
          </h2>
          <Button type="button" variant="ghost" size="icon" onClick={() => showMonth(1)} aria-label={t('nextMonth')}>
            <ChevronRight />
          </Button>
          <Button type="button" variant="outline" size="sm" className="ml-2" onClick={showToday}>
            {t('today')}
          </Button>
        </div>
        {toolbar}
      </div>

      <div className="grid grid-cols-7 border-b border-hairline">
        {weekdays.map((name, index) => (
          <div key={name} className="type-eyebrow px-2 py-2 text-center text-foreground-3">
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
                    'group min-h-[5.5rem] border-b border-r border-hairline p-1 transition-colors last:border-r-0 md:min-h-[7.5rem] md:p-1.5 [&:nth-child(7n)]:border-r-0',
                    !cell.inMonth && 'bg-glass-hover/40 text-foreground-3',
                    isToday && 'bg-primary/[0.06]',
                    onAddToDay && 'cursor-pointer hover:bg-glass-hover'
                  )}
                >
                  <div className="mb-1 flex items-center justify-between">
                    {/* Today: the number sits in a gradient ring. */}
                    <span
                      className={cn('inline-flex rounded-full', isToday && 'avatar-ring')}
                      aria-label={isToday ? `${dayLabel} (${t('today')})` : dayLabel}
                      aria-current={isToday ? 'date' : undefined}
                    >
                      <span
                        className={cn(
                          'flex h-6 min-w-[1.5rem] items-center justify-center rounded-full px-1 font-ui text-xs font-semibold',
                          isToday && 'bg-background text-foreground'
                        )}
                      >
                        {cell.dayOfMonth}
                      </span>
                    </span>
                    {onAddToDay && (
                      <button
                        type="button"
                        className="rounded p-0.5 text-foreground-3 opacity-0 transition-opacity hover:bg-glass-hover focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100"
                        aria-label={t('addItemOn', { date: dayLabel })}
                        onClick={event => {
                          event.stopPropagation()
                          onAddToDay(cell.day)
                        }}
                      >
                        <Plus className="size-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="space-y-1">
                    {shown.map(entry => (
                      <EntryChip key={entry.key} entry={entry} onSelect={onSelectEntry} />
                    ))}
                    {hidden > 0 && (
                      <button
                        type="button"
                        className="inline-flex rounded-full border border-hairline bg-glass-hover px-2 py-0.5 font-ui text-[0.6875rem] font-semibold text-foreground-2 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

      {/* The day panel: a glass sheet from the right edge (full width on phones). */}
      <Sheet open={panelDay !== null} onOpenChange={open => { if (!open) setPanelDay(null) }}>
        <SheetContent side="right" closeLabel={t('closeDay')} className="w-[24rem] max-w-full max-sm:w-full">
          <div className="border-b border-hairline px-5 pb-4 pt-5 pr-12">
            <SheetTitle className="type-title">{panelDay ? format.longDay(calendarDayToDate(panelDay)) : ''}</SheetTitle>
            <SheetDescription className="type-small mt-1 text-foreground-3">
              {t('entriesCount', { count: panelEntries.length })}
            </SheetDescription>
          </div>
          <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
            {panelEntries.map(entry => (
              <li key={entry.key}>
                <EntryChip entry={entry} onSelect={onSelectEntry ? selectFromPanel : undefined} block />
              </li>
            ))}
          </ul>
          {onAddToDay && (
            <div className="border-t border-hairline p-4">
              <Button type="button" className="w-full" onClick={addFromPanel}>
                <Plus />
                {t('addItem')}
              </Button>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </GlassCard>
  )
}
