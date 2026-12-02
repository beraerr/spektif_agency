import { WEEK_STARTS_ON } from './format'
import type { Board } from '@/types/board'
import type { CalendarItem } from '@/types/calendar'

/**
 * Calendar logic without any UI: which day a due timestamp falls on, the grid of a month, and the
 * entries (card due dates and calendar items) shown on it. A calendar day is always a `YYYY-MM-DD` string.
 */

const DAYS_PER_WEEK = 7

const pad = (value: number, length = 2) => String(value).padStart(length, '0')

/** `YYYY-MM-DD` of a year, month (0-11) and day of month. */
export function formatCalendarDay(year: number, month: number, day: number): string {
  const normalized = new Date(Date.UTC(year, month, day))
  return `${pad(normalized.getUTCFullYear(), 4)}-${pad(normalized.getUTCMonth() + 1)}-${pad(normalized.getUTCDate())}`
}

/** The calendar day of a `Date` as the wall clock of the viewer shows it. */
export function localCalendarDay(date: Date): string {
  return formatCalendarDay(date.getFullYear(), date.getMonth(), date.getDate())
}

/**
 * The calendar day a timestamp falls on in `timeZone` (default: the viewer's own time zone). A due date
 * is an instant, so the same card is due on different days for people in different time zones.
 */
export function calendarDayOfInstant(instant: string | Date, timeZone?: string): string {
  const date = instant instanceof Date ? instant : new Date(instant)
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Not a valid timestamp: ${String(instant)}`)
  }
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(date)
  const value = (type: Intl.DateTimeFormatPartTypes) => {
    const part = parts.find(candidate => candidate.type === type)
    if (!part) throw new Error(`Could not read the ${type} of ${date.toISOString()} in ${timeZone ?? 'the local time zone'}`)
    return Number(part.value)
  }
  return formatCalendarDay(value('year'), value('month') - 1, value('day'))
}

/** A `YYYY-MM-DD` day as a `Date` at local midnight (what the formatters of `lib/format` expect). */
export function calendarDayToDate(day: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match) throw new RangeError(`Not a calendar day: ${day}`)
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
}

export interface MonthCell {
  /** `YYYY-MM-DD` */
  day: string
  dayOfMonth: number
  /** False for the leading and trailing days of the neighbouring months. */
  inMonth: boolean
}

/**
 * The weeks of a month, each with seven days, starting on `weekStartsOn` (0 = Sunday, 1 = Monday).
 * Leading and trailing days of the neighbouring months fill the first and the last week.
 */
export function monthGrid(year: number, month: number, weekStartsOn: number = WEEK_STARTS_ON): MonthCell[][] {
  const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay()
  const leading = (firstWeekday - weekStartsOn + DAYS_PER_WEEK) % DAYS_PER_WEEK
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const weekCount = Math.ceil((leading + daysInMonth) / DAYS_PER_WEEK)

  return Array.from({ length: weekCount }, (_, week) =>
    Array.from({ length: DAYS_PER_WEEK }, (_, weekday) => {
      const date = new Date(Date.UTC(year, month, 1 - leading + week * DAYS_PER_WEEK + weekday))
      return {
        day: formatCalendarDay(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
        dayOfMonth: date.getUTCDate(),
        inMonth: date.getUTCMonth() === ((month % 12) + 12) % 12
      }
    }))
}

// ---------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------

export type CardTone = 'upcoming' | 'overdue' | 'done'

interface EntryBase {
  /** Unique across the entries of a calendar. */
  key: string
  /** `YYYY-MM-DD` in the viewer's time zone. */
  day: string
  title: string
  boardId?: string
  boardTitle?: string
  /** Colour of the board, shown on the entry when several boards share one calendar. */
  color?: string
}

export interface CardEntry extends EntryBase {
  kind: 'card'
  cardId: string
  tone: CardTone
  /** The due instant (ISO), used to order the cards of a day. */
  dueDate: string
}

export interface ItemEntry extends EntryBase {
  kind: 'item'
  item: CalendarItem
}

export type CalendarEntry = CardEntry | ItemEntry

/** A card is done when it sits in a done list or says so; otherwise it is overdue once its time has passed. */
export function cardTone(dueDate: string, done: boolean, now: Date): CardTone {
  if (done) return 'done'
  return new Date(dueDate).getTime() < now.getTime() ? 'overdue' : 'upcoming'
}

export interface CardEntryOptions {
  now: Date
  /** Only cards this user is a member of. */
  onlyMemberId?: string
  /** Time zone of the viewer; defaults to the local one. */
  timeZone?: string
}

/** Calendar entries for the due dates of the (non-archived) cards of `boards`. */
export function cardEntries(
  boards: Pick<Board, 'id' | 'title' | 'color' | 'lists'>[],
  { now, onlyMemberId, timeZone }: CardEntryOptions
): CardEntry[] {
  const entries: CardEntry[] = []
  for (const board of boards) {
    for (const list of board.lists) {
      for (const card of list.cards) {
        if (!card.dueDate || card.archived) continue
        if (onlyMemberId !== undefined && !card.memberIds.includes(onlyMemberId)) continue
        entries.push({
          kind: 'card',
          key: `card:${board.id}:${card.id}`,
          day: calendarDayOfInstant(card.dueDate, timeZone),
          title: card.title,
          cardId: card.id,
          dueDate: card.dueDate,
          tone: cardTone(card.dueDate, list.isDone === true || card.status === 'done', now),
          boardId: board.id,
          boardTitle: board.title,
          color: board.color
        })
      }
    }
  }
  return entries
}

/** The due date of a card as the client portal knows it (no board id: clients never open a board). */
export interface ClientDueCard {
  cardId: string
  title: string
  dueDate: string | null
  status: string | null
  listIsDone: boolean
  boardTitle: string
}

/** Entries for the due dates a client already receives; a card that appears twice (project and work log) counts once. */
export function clientCardEntries(cards: ClientDueCard[], { now, timeZone }: Pick<CardEntryOptions, 'now' | 'timeZone'>): CardEntry[] {
  const seen = new Set<string>()
  const entries: CardEntry[] = []
  for (const card of cards) {
    if (!card.dueDate || seen.has(card.cardId)) continue
    seen.add(card.cardId)
    entries.push({
      kind: 'card',
      key: `card:${card.cardId}`,
      day: calendarDayOfInstant(card.dueDate, timeZone),
      title: card.title,
      cardId: card.cardId,
      dueDate: card.dueDate,
      tone: cardTone(card.dueDate, card.listIsDone || card.status === 'done', now),
      boardTitle: card.boardTitle
    })
  }
  return entries
}

/** Calendar entries for calendar items; `boards` supplies the board title and colour. */
export function itemEntries(items: CalendarItem[], boards: Pick<Board, 'id' | 'title' | 'color'>[] = []): ItemEntry[] {
  const boardsById = new Map(boards.map(board => [board.id, board]))
  return items.map(item => {
    const board = boardsById.get(item.boardId)
    return {
      kind: 'item',
      key: `item:${item.boardId}:${item.id}`,
      day: item.date,
      title: item.title,
      item,
      boardId: item.boardId,
      boardTitle: board?.title,
      color: board?.color
    }
  })
}

/** Entries grouped by day. Within a day cards come first (earliest due time first), then items by title. */
export function entriesByDay(entries: CalendarEntry[]): Map<string, CalendarEntry[]> {
  const byDay = new Map<string, CalendarEntry[]>()
  for (const entry of entries) {
    const dayEntries = byDay.get(entry.day)
    if (dayEntries) dayEntries.push(entry)
    else byDay.set(entry.day, [entry])
  }
  const order = (entry: CalendarEntry) => (entry.kind === 'card' ? 0 : 1)
  for (const dayEntries of byDay.values()) {
    dayEntries.sort((a, b) => {
      if (order(a) !== order(b)) return order(a) - order(b)
      if (a.kind === 'card' && b.kind === 'card') return a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title)
      return a.title.localeCompare(b.title) || a.key.localeCompare(b.key)
    })
  }
  return byDay
}
