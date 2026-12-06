import { describe, expect, it } from 'vitest'
import { DAY_MS, DEFAULT_DEADLINE_DAYS, MAX_DEADLINE_DAYS } from '@spektif/shared/limits'
import { deriveDeadlines } from '@/lib/deadlines'
import type { Board, Card, List } from '@/types/board'

const NOW = new Date('2026-12-01T12:00:00.000Z')
const USER = 'user-1'
const OTHER = 'user-2'

const inDays = (days: number) => new Date(NOW.getTime() + days * DAY_MS).toISOString()

function card(id: string, overrides: Partial<Card> = {}): Card {
  return {
    id,
    listId: 'list',
    title: `Card ${id}`,
    position: 0,
    archived: false,
    memberIds: [USER],
    attachments: [],
    scopes: [],
    dueDate: inDays(1),
    ...overrides
  }
}

function list(id: string, cards: Card[], overrides: Partial<List> = {}): List {
  return { id, boardId: 'board', title: `List ${id}`, position: 0, isDone: false, cards, ...overrides }
}

function board(lists: List[], overrides: Partial<Board> = {}): Board {
  return {
    id: 'board',
    title: 'Board',
    organizationId: 'org',
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    members: [USER],
    lists,
    ...overrides
  }
}

const idsOf = (boards: Board[], options: { isAdmin?: boolean; days?: number; userId?: string } = {}) =>
  deriveDeadlines(boards, { userId: options.userId ?? USER, isAdmin: options.isAdmin ?? false, days: options.days, now: NOW })
    .map(deadline => deadline.cardId)

describe('deriveDeadlines', () => {
  it('includes cards due inside the window and leaves out later ones', () => {
    const boards = [board([list('todo', [
      card('soon', { dueDate: inDays(3) }),
      card('edge', { dueDate: inDays(DEFAULT_DEADLINE_DAYS) }),
      card('later', { dueDate: new Date(NOW.getTime() + DEFAULT_DEADLINE_DAYS * DAY_MS + 1).toISOString() })
    ])])]
    expect(idsOf(boards)).toEqual(['soon', 'edge'])
  })

  it('uses the requested window and rejects one the backend would reject', () => {
    const boards = [board([list('todo', [card('a', { dueDate: inDays(2) }), card('b', { dueDate: inDays(30) })])])]
    expect(idsOf(boards, { days: 1 })).toEqual([])
    expect(idsOf(boards, { days: 2 })).toEqual(['a'])
    expect(idsOf(boards, { days: MAX_DEADLINE_DAYS })).toEqual(['a', 'b'])
    for (const days of [0, -1, 1.5, MAX_DEADLINE_DAYS + 1, Number.NaN]) {
      expect(() => idsOf(boards, { days })).toThrow(RangeError)
    }
  })

  it('includes overdue cards, flags them, and sorts the earliest first', () => {
    const boards = [board([list('todo', [
      card('tomorrow', { dueDate: inDays(1) }),
      card('overdue', { dueDate: inDays(-2) })
    ])])]
    const deadlines = deriveDeadlines(boards, { userId: USER, isAdmin: false, now: NOW })
    expect(deadlines.map(deadline => [deadline.cardId, deadline.overdue])).toEqual([['overdue', true], ['tomorrow', false]])
  })

  it('turns a card overdue when the clock passes its due date', () => {
    const boards = [board([list('todo', [card('c', { dueDate: inDays(0.5) })])])]
    const before = deriveDeadlines(boards, { userId: USER, isAdmin: false, now: NOW })
    const after = deriveDeadlines(boards, { userId: USER, isAdmin: false, now: new Date(NOW.getTime() + DAY_MS) })
    expect([before[0].overdue, after[0].overdue]).toEqual([false, true])
  })

  it('leaves out cards in a done list', () => {
    const boards = [board([list('todo', [card('open')]), list('done', [card('finished')], { isDone: true })])]
    expect(idsOf(boards)).toEqual(['open'])
  })

  it('leaves out cards with status done, but keeps other statuses', () => {
    const boards = [board([list('todo', [
      card('done', { status: 'done' }),
      card('working', { status: 'in_progress' }),
      card('planned', { status: 'planned' })
    ])])]
    expect(idsOf(boards).sort()).toEqual(['planned', 'working'])
  })

  it('leaves out archived cards and cards without a due date', () => {
    const boards = [board([list('todo', [
      card('archived', { archived: true }),
      card('undated', { dueDate: undefined }),
      card('open')
    ])])]
    expect(idsOf(boards)).toEqual(['open'])
  })

  it('only shows non-admins the cards they are a member of', () => {
    const boards = [board([list('todo', [
      card('mine', { memberIds: [USER, OTHER] }),
      card('theirs', { memberIds: [OTHER] }),
      card('nobody', { memberIds: [] })
    ])])]
    expect(idsOf(boards)).toEqual(['mine'])
    expect(idsOf(boards, { userId: OTHER })).toEqual(['mine', 'theirs'])
  })

  it('shows an admin every card of every board', () => {
    const boards = [
      board([list('todo', [card('mine'), card('theirs', { memberIds: [OTHER], dueDate: inDays(2) })])]),
      board([list('todo', [card('nobody', { memberIds: [], dueDate: inDays(3) })])], { id: 'second', title: 'Second' })
    ]
    expect(idsOf(boards, { isAdmin: true, userId: 'an-admin' })).toEqual(['mine', 'theirs', 'nobody'])
  })

  it('describes the card with its board and list', () => {
    const boards = [board([list('todo', [card('c')], { title: 'Doing' })], { id: 'b1', title: 'Launch' })]
    expect(deriveDeadlines(boards, { userId: USER, isAdmin: false, now: NOW })).toEqual([{
      cardId: 'c',
      title: 'Card c',
      boardId: 'b1',
      boardTitle: 'Launch',
      listTitle: 'Doing',
      dueDate: new Date(inDays(1)),
      memberIds: [USER],
      overdue: false
    }])
  })
})
