import { describe, expect, it } from 'vitest'
import {
  boardProgress, dayPeriod, dueCountsPerDay, groupDeadlines, nextDueDate, openCards, overdueCount
} from '@/lib/dashboard-metrics'
import type { Board, Card, List } from '@/types/board'
import type { Deadline } from '@/lib/deadlines'

const NOW = new Date(2026, 5, 10, 12, 0, 0)
const day = (offset: number, hour = 12) => new Date(2026, 5, 10 + offset, hour, 0, 0)

function card(id: string, overrides: Partial<Card> = {}): Card {
  return {
    id, listId: 'l1', title: id, position: 0, archived: false, memberIds: ['u1'],
    attachments: [], scopes: [], ...overrides,
  }
}

function board(lists: Array<Partial<List> & { cards: Card[] }>): Board {
  return {
    id: 'b1', title: 'Board', organizationId: 'o1', createdAt: '', updatedAt: '', members: [],
    lists: lists.map((list, index) => ({ id: `l${index}`, boardId: 'b1', title: `List ${index}`, position: index, ...list })),
  }
}

describe('dashboard metrics', () => {
  const boards = [
    board([
      { cards: [
        card('open-mine', { dueDate: day(1).toISOString() }),
        card('open-other', { memberIds: ['u2'], dueDate: day(-1).toISOString() }),
        card('archived', { archived: true }),
        card('marked-done', { status: 'done' }),
      ] },
      { isDone: true, cards: [card('in-done-list')] },
    ]),
  ]

  it('counts open cards by scope: admins see all, others only their own', () => {
    expect(openCards(boards, { userId: 'u1', isAdmin: true }).map((c) => c.id)).toEqual(['open-mine', 'open-other'])
    expect(openCards(boards, { userId: 'u1', isAdmin: false }).map((c) => c.id)).toEqual(['open-mine'])
  })

  it('counts overdue open cards', () => {
    expect(overdueCount(boards, { userId: 'u1', isAdmin: true }, NOW)).toBe(1)
    expect(overdueCount(boards, { userId: 'u1', isAdmin: false }, NOW)).toBe(0)
  })

  it('buckets due dates per day without inventing values', () => {
    const buckets = dueCountsPerDay(boards, { userId: 'u1', isAdmin: true }, day(0, 0), 3)
    expect(buckets.map((bucket) => bucket.count)).toEqual([0, 1, 0])
  })

  it('reports board progress from done lists and ignores archived cards', () => {
    expect(boardProgress(boards[0])).toEqual({ done: 1, total: 4 })
  })

  it('prefers denormalized cardCount/doneCount/nextDueAt on the board document', () => {
    const withSummary: Board = {
      ...boards[0],
      cardCount: 33,
      doneCount: 3,
      nextDueAt: day(2).toISOString(),
      lists: [],
    }
    expect(boardProgress(withSummary)).toEqual({ done: 3, total: 33 })
    expect(nextDueDate(withSummary, NOW)?.getTime()).toBe(day(2).getTime())
    expect(nextDueDate({ ...withSummary, nextDueAt: null }, NOW)).toBeNull()
  })

  it('finds the next due date of an open card that is not in the past', () => {
    expect(nextDueDate(boards[0], NOW)?.getTime()).toBe(day(1).getTime())
    expect(nextDueDate(board([{ cards: [] }]), NOW)).toBeNull()
  })

  it('groups deadlines as overdue, today, tomorrow and this week, and drops the rest', () => {
    const make = (cardId: string, dueDate: Date): Deadline => ({
      cardId, title: cardId, boardId: 'b1', boardTitle: 'Board', listTitle: 'List', dueDate, memberIds: [],
      overdue: dueDate.getTime() < NOW.getTime(),
    })
    const groups = groupDeadlines(
      [make('a', day(-1)), make('b', day(0, 18)), make('c', day(1)), make('d', day(4)), make('e', day(20))],
      NOW
    )
    expect(groups.map((group) => [group.id, group.deadlines.map((d) => d.cardId)])).toEqual([
      ['overdue', ['a']], ['today', ['b']], ['tomorrow', ['c']], ['week', ['d']],
    ])
  })

  it('names the part of the day', () => {
    expect(dayPeriod(day(0, 7))).toBe('morning')
    expect(dayPeriod(day(0, 14))).toBe('afternoon')
    expect(dayPeriod(day(0, 20))).toBe('evening')
    expect(dayPeriod(day(0, 2))).toBe('night')
  })
})
