import { describe, expect, it } from 'vitest'
import { isCalendarDay } from '@spektif/shared/calendar'
import {
  calendarDayOfInstant, calendarDayToDate, cardEntries, cardTone, entriesByDay, formatCalendarDay, itemEntries, localCalendarDay,
  monthGrid
} from '@/lib/calendar'
import type { Board, Card, List } from '@/types/board'
import type { CalendarItem } from '@/types/calendar'

describe('monthGrid', () => {
  it('starts every week on Monday, with seven days per week', () => {
    for (const month of [0, 1, 5, 10]) {
      const weeks = monthGrid(2026, month)
      for (const week of weeks) {
        expect(week).toHaveLength(7)
        expect(new Date(`${week[0].day}T00:00:00Z`).getUTCDay()).toBe(1)
      }
    }
  })

  it('fills the first week with the last days of the previous month (December 2026 starts on a Tuesday)', () => {
    const [first] = monthGrid(2026, 11)
    expect(first.map(cell => cell.day)).toEqual([
      '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'
    ])
    expect(first.map(cell => cell.inMonth)).toEqual([false, true, true, true, true, true, true])
  })

  it('fills the last week with the first days of the next month', () => {
    const weeks = monthGrid(2026, 11)
    const last = weeks[weeks.length - 1]
    expect(last.map(cell => cell.day)).toEqual([
      '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'
    ])
    expect(last.map(cell => cell.inMonth)).toEqual([true, true, true, true, false, false, false])
  })

  it('puts a month that starts on a Sunday at the end of its first week (February 2026)', () => {
    const [first] = monthGrid(2026, 1)
    expect(first.map(cell => cell.day)).toEqual([
      '2026-01-26', '2026-01-27', '2026-01-28', '2026-01-29', '2026-01-30', '2026-01-31', '2026-02-01'
    ])
    expect(first.filter(cell => cell.inMonth)).toHaveLength(1)
  })

  it('needs no leading days for a month that starts on a Monday (June 2026) and no trailing days when it ends on a Sunday', () => {
    const weeks = monthGrid(2026, 5)
    expect(weeks[0][0]).toMatchObject({ day: '2026-06-01', inMonth: true })
    // February 2027 starts on a Monday and has 28 days: exactly four full weeks.
    const february = monthGrid(2027, 1)
    expect(february).toHaveLength(4)
    expect(february.flat().every(cell => cell.inMonth)).toBe(true)
  })

  it('includes every day of the month exactly once, also in a leap year', () => {
    const days = monthGrid(2028, 1).flat().filter(cell => cell.inMonth).map(cell => cell.day)
    expect(days).toHaveLength(29)
    expect(new Set(days).size).toBe(29)
    expect(days[28]).toBe('2028-02-29')
  })

  it('spans six weeks when the month needs them (August 2026 starts on a Saturday)', () => {
    expect(monthGrid(2026, 7)).toHaveLength(6)
  })

  it('can start the week on Sunday', () => {
    const [first] = monthGrid(2026, 1, 0)
    expect(first[0]).toMatchObject({ day: '2026-02-01', inMonth: true })
  })

  it('only produces days the backend accepts', () => {
    expect(monthGrid(2026, 1).flat().every(cell => isCalendarDay(cell.day))).toBe(true)
  })
})

describe('calendarDayOfInstant', () => {
  // 2026-12-01 23:30 UTC is already December 2 in Warsaw (UTC+1) and still December 1 in New York (UTC-5).
  const instant = '2026-12-01T23:30:00.000Z'

  it('gives the day of the wall clock in each time zone', () => {
    expect(calendarDayOfInstant(instant, 'UTC')).toBe('2026-12-01')
    expect(calendarDayOfInstant(instant, 'Europe/Warsaw')).toBe('2026-12-02')
    expect(calendarDayOfInstant(instant, 'America/New_York')).toBe('2026-12-01')
  })

  it('moves a due date backwards in time zones behind UTC', () => {
    const early = '2026-12-02T02:00:00.000Z'
    expect(calendarDayOfInstant(early, 'UTC')).toBe('2026-12-02')
    expect(calendarDayOfInstant(early, 'America/New_York')).toBe('2026-12-01')
    expect(calendarDayOfInstant(early, 'Asia/Tokyo')).toBe('2026-12-02')
  })

  it('handles a month and year boundary', () => {
    expect(calendarDayOfInstant('2026-12-31T23:30:00.000Z', 'Europe/Warsaw')).toBe('2027-01-01')
    expect(calendarDayOfInstant('2027-01-01T00:30:00.000Z', 'America/Los_Angeles')).toBe('2026-12-31')
  })

  it('follows daylight saving time', () => {
    // Warsaw is UTC+2 in summer: 22:30 UTC is already the next day.
    expect(calendarDayOfInstant('2026-07-01T22:30:00.000Z', 'Europe/Warsaw')).toBe('2026-07-02')
    expect(calendarDayOfInstant('2026-07-01T21:30:00.000Z', 'Europe/Warsaw')).toBe('2026-07-01')
  })

  it('uses the local time zone by default', () => {
    const date = new Date(2026, 11, 5, 10, 0)
    expect(calendarDayOfInstant(date)).toBe('2026-12-05')
    expect(localCalendarDay(date)).toBe('2026-12-05')
  })

  it('rejects an invalid timestamp', () => {
    expect(() => calendarDayOfInstant('not a date', 'UTC')).toThrow(RangeError)
  })
})

describe('calendar days', () => {
  it('formats and parses days', () => {
    expect(formatCalendarDay(2026, 0, 5)).toBe('2026-01-05')
    expect(formatCalendarDay(2026, 12, 1)).toBe('2027-01-01')
    const date = calendarDayToDate('2026-03-14')
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([2026, 2, 14])
    expect(() => calendarDayToDate('2026-3-14')).toThrow(RangeError)
  })
})

describe('entries', () => {
  const NOW = new Date('2026-12-02T12:00:00.000Z')

  function card(id: string, overrides: Partial<Card> = {}): Card {
    return {
      id, listId: 'list', title: `Card ${id}`, position: 0, archived: false, memberIds: [], attachments: [], scopes: [],
      dueDate: '2026-12-05T16:00:00.000Z', ...overrides
    }
  }
  const list = (id: string, cards: Card[], isDone = false): List => ({ id, boardId: 'board', title: id, position: 0, isDone, cards })
  const board = (id: string, lists: List[]): Pick<Board, 'id' | 'title' | 'color' | 'lists'> => ({ id, title: `Board ${id}`, color: '#112233', lists })

  it('tones a card as done, overdue or upcoming', () => {
    expect(cardTone('2026-12-01T00:00:00.000Z', true, NOW)).toBe('done')
    expect(cardTone('2026-12-01T00:00:00.000Z', false, NOW)).toBe('overdue')
    expect(cardTone('2026-12-03T00:00:00.000Z', false, NOW)).toBe('upcoming')
  })

  it('creates entries for cards with a due date, skipping archived ones and cards without a date', () => {
    const entries = cardEntries([board('a', [list('todo', [
      card('1'), card('2', { dueDate: undefined }), card('3', { archived: true })
    ])])], { now: NOW, timeZone: 'UTC' })
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ kind: 'card', cardId: '1', day: '2026-12-05', boardId: 'a', boardTitle: 'Board a', color: '#112233', tone: 'upcoming' })
  })

  it('treats cards in a done list or with status done as done, and past ones as overdue', () => {
    const entries = cardEntries([board('a', [
      list('doing', [card('past', { dueDate: '2026-12-01T10:00:00.000Z' }), card('marked', { status: 'done' })]),
      list('done', [card('finished', { dueDate: '2026-12-01T10:00:00.000Z' })], true)
    ])], { now: NOW, timeZone: 'UTC' })
    const toneOf = (id: string) => entries.find(entry => entry.cardId === id)?.tone
    expect(toneOf('past')).toBe('overdue')
    expect(toneOf('marked')).toBe('done')
    expect(toneOf('finished')).toBe('done')
  })

  it('puts a card on the day of the viewer', () => {
    const boards = [board('a', [list('todo', [card('late', { dueDate: '2026-12-05T23:30:00.000Z' })])])]
    expect(cardEntries(boards, { now: NOW, timeZone: 'UTC' })[0].day).toBe('2026-12-05')
    expect(cardEntries(boards, { now: NOW, timeZone: 'Europe/Warsaw' })[0].day).toBe('2026-12-06')
  })

  it('can be limited to the cards of one member', () => {
    const boards = [board('a', [list('todo', [card('mine', { memberIds: ['me'] }), card('theirs', { memberIds: ['you'] })])])]
    const entries = cardEntries(boards, { now: NOW, timeZone: 'UTC', onlyMemberId: 'me' })
    expect(entries.map(entry => entry.cardId)).toEqual(['mine'])
  })

  it('creates entries for items on their own day, with the board colour', () => {
    const item: CalendarItem = {
      id: 'i1', boardId: 'a', title: 'Shoot', description: '', date: '2026-12-05', type: 'event', completed: false,
      organizationId: 'org', createdBy: 'me'
    }
    const [entry] = itemEntries([item], [board('a', [])])
    expect(entry).toMatchObject({ kind: 'item', day: '2026-12-05', boardTitle: 'Board a', color: '#112233' })
  })

  it('groups entries by day: cards first by due time, then items by title', () => {
    const boards = [board('a', [list('todo', [
      card('late', { dueDate: '2026-12-05T18:00:00.000Z' }), card('early', { dueDate: '2026-12-05T08:00:00.000Z' })
    ])])]
    const items = ['Zebra', 'Alpha'].map((title, index): CalendarItem => ({
      id: `i${index}`, boardId: 'a', title, description: '', date: '2026-12-05', type: 'note', completed: false, organizationId: 'org', createdBy: 'me'
    }))
    const byDay = entriesByDay([...itemEntries(items), ...cardEntries(boards, { now: NOW, timeZone: 'UTC' })])
    expect(byDay.get('2026-12-05')?.map(entry => entry.title)).toEqual(['Card early', 'Card late', 'Alpha', 'Zebra'])
  })
})
