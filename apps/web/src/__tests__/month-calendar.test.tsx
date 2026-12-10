import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { MonthCalendar } from '@/components/calendar/month-calendar'
import { localCalendarDay, type CalendarEntry } from '@/lib/calendar'
import { renderInLocale } from './test-utils'

// The calendar opens on the current month; every entry sits on the 15th of it.
const now = new Date()
const DAY = localCalendarDay(new Date(now.getFullYear(), now.getMonth(), 15))
const DUE = new Date(now.getFullYear(), now.getMonth(), 15, 10, 0).toISOString()

const cardEntry = (id: string): CalendarEntry => ({
  kind: 'card', key: `card:${id}`, day: DAY, title: `Card ${id}`, cardId: id, dueDate: DUE, tone: 'upcoming', boardId: 'board-1'
})
const itemEntry = (id: string, overrides: Partial<Extract<CalendarEntry, { kind: 'item' }>['item']> = {}): CalendarEntry => ({
  kind: 'item', key: `item:${id}`, day: DAY, title: `Item ${id}`,
  item: {
    id, boardId: 'board-1', title: `Item ${id}`, description: '', date: DAY, type: 'event', completed: false,
    organizationId: 'org-1', createdBy: 'user-1', ...overrides
  }
})

beforeEach(() => {
  // GlassCard asks for the motion preference.
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  })
})

afterEach(cleanup)

describe('MonthCalendar clicks', () => {
  it('opens the card, not the add dialog, when a card is clicked', () => {
    const onSelectEntry = vi.fn()
    const onAddToDay = vi.fn()
    renderInLocale('en', <MonthCalendar entries={[cardEntry('1')]} onSelectEntry={onSelectEntry} onAddToDay={onAddToDay} />)

    fireEvent.click(screen.getByRole('button', { name: /Card 1/ }))
    expect(onSelectEntry).toHaveBeenCalledTimes(1)
    expect(onSelectEntry.mock.calls[0][0]).toMatchObject({ kind: 'card', cardId: '1' })
    expect(onAddToDay).not.toHaveBeenCalled()
  })

  it('opens the item, not the add dialog, when an item is clicked', () => {
    const onSelectEntry = vi.fn()
    const onAddToDay = vi.fn()
    renderInLocale('en', <MonthCalendar entries={[itemEntry('1')]} onSelectEntry={onSelectEntry} onAddToDay={onAddToDay} />)

    fireEvent.click(screen.getByRole('button', { name: /Item 1/ }))
    expect(onSelectEntry).toHaveBeenCalledTimes(1)
    expect(onAddToDay).not.toHaveBeenCalled()
  })

  it('adds an item with the clicked day when the empty part of a day is clicked', () => {
    const onSelectEntry = vi.fn()
    const onAddToDay = vi.fn()
    const { container } = renderInLocale('en', <MonthCalendar entries={[cardEntry('1')]} onSelectEntry={onSelectEntry} onAddToDay={onAddToDay} />)

    // The cell of the 15th: the parent of the day number.
    const fifteenth = screen.getAllByText('15').find(element => element.closest('.group'))
    fireEvent.click(fifteenth!.closest('.group')!)
    expect(onAddToDay).toHaveBeenCalledWith(DAY)
    expect(onSelectEntry).not.toHaveBeenCalled()
    expect(container.querySelectorAll('.group').length).toBeGreaterThanOrEqual(28)
  })

  it('adds an item with the keyboard through the "+" button of a day', () => {
    const onAddToDay = vi.fn()
    renderInLocale('en', <MonthCalendar entries={[]} onAddToDay={onAddToDay} />)
    const buttons = screen.getAllByRole('button', { name: /^Add an item on/ })
    fireEvent.click(buttons[0])
    expect(onAddToDay).toHaveBeenCalledTimes(1)
    expect(onAddToDay.mock.calls[0][0]).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('is read-only without handlers: no buttons for entries, nothing happens on a click', () => {
    renderInLocale('en', <MonthCalendar entries={[cardEntry('1')]} />)
    expect(screen.queryByRole('button', { name: /Card 1/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Add an item on/ })).toBeNull()
    expect(screen.getByText('Card 1')).toBeTruthy()
  })
})

describe('MonthCalendar overflow', () => {
  const crowded = ['1', '2', '3', '4', '5'].map(id => itemEntry(id))

  it('shows +N for the entries that do not fit and lists them all in the day panel', () => {
    const onSelectEntry = vi.fn()
    renderInLocale('en', <MonthCalendar entries={crowded} onSelectEntry={onSelectEntry} />)

    expect(screen.queryByText('Item 4')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Show all 5 entries/ }))
    const panel = screen.getByRole('dialog')
    for (const id of ['1', '2', '3', '4', '5']) {
      expect(within(panel).getByText(`Item ${id}`)).toBeTruthy()
    }
    expect(screen.getByText('+2')).toBeTruthy()

    // An entry of the panel opens like one of the grid.
    fireEvent.click(within(panel).getByRole('button', { name: /Item 4/ }))
    expect(onSelectEntry).toHaveBeenCalledTimes(1)
    expect(onSelectEntry.mock.calls[0][0]).toMatchObject({ kind: 'item', title: 'Item 4' })
  })

  it('does not show +N when everything fits', () => {
    renderInLocale('en', <MonthCalendar entries={crowded.slice(0, 3)} />)
    expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull()
  })
})

describe('MonthCalendar entries', () => {
  it('strikes through a completed task', () => {
    renderInLocale('en', <MonthCalendar entries={[itemEntry('1', { type: 'task', completed: true }), itemEntry('2', { type: 'task' })]} />)
    expect(screen.getByText('Item 1').className).toContain('line-through')
    expect(screen.getByText('Item 2').className).not.toContain('line-through')
  })

  it('moves to the next and previous month and back to today', () => {
    renderInLocale('en', <MonthCalendar entries={[cardEntry('1')]} />)
    expect(screen.getByText('Card 1')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }))
    expect(screen.queryByText('Card 1')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }))
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(screen.queryByText('Card 1')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    expect(screen.getByText('Card 1')).toBeTruthy()
  })

  it('marks today', () => {
    renderInLocale('en', <MonthCalendar entries={[]} />)
    expect(document.querySelectorAll('[aria-current="date"]')).toHaveLength(1)
  })
})
