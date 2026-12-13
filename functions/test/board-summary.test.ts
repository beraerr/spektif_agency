import { Timestamp } from 'firebase-admin/firestore'
import { describe, expect, it } from 'vitest'
import { summarizeBoardCards, summariesEqual } from '../src/board-summary'

const now = new Date('2026-06-15T12:00:00.000Z')
const past = Timestamp.fromDate(new Date('2026-06-01T12:00:00.000Z'))
const soon = Timestamp.fromDate(new Date('2026-06-20T12:00:00.000Z'))
const later = Timestamp.fromDate(new Date('2026-07-01T12:00:00.000Z'))

describe('summarizeBoardCards', () => {
  it('counts cards and done cards; picks the earliest future due among open cards', () => {
    const summary = summarizeBoardCards(
      [
        { id: 'todo', isDone: false },
        { id: 'done', isDone: true },
      ],
      [
        { listId: 'todo', archived: false, dueDate: soon },
        { listId: 'todo', archived: false, dueDate: later },
        { listId: 'todo', archived: false, dueDate: past },
        { listId: 'done', archived: false, dueDate: soon },
        { listId: 'todo', archived: true, dueDate: soon },
      ],
      now
    )
    expect(summary.cardCount).toBe(4)
    expect(summary.doneCount).toBe(1)
    expect(summary.nextDueAt?.isEqual(soon)).toBe(true)
  })

  it('does not count status=done toward doneCount, and skips it for next due', () => {
    const summary = summarizeBoardCards(
      [{ id: 'todo', isDone: false }],
      [
        { listId: 'todo', archived: false, status: 'done', dueDate: soon },
        { listId: 'todo', archived: false, dueDate: later },
      ],
      now
    )
    expect(summary.cardCount).toBe(2)
    expect(summary.doneCount).toBe(0)
    expect(summary.nextDueAt?.isEqual(later)).toBe(true)
  })

  it('is idempotent for equal inputs', () => {
    const cards = [
      { listId: 'todo', archived: false, dueDate: soon },
      { listId: 'done', archived: false, dueDate: null },
    ]
    const lists = [
      { id: 'todo', isDone: false },
      { id: 'done', isDone: true },
    ]
    const a = summarizeBoardCards(lists, cards, now)
    const b = summarizeBoardCards(lists, cards, now)
    expect(summariesEqual(a, b)).toBe(true)
  })

  it('returns zeros and null when there are no cards', () => {
    expect(summarizeBoardCards([{ id: 'todo', isDone: false }], [], now)).toEqual({
      cardCount: 0,
      doneCount: 0,
      nextDueAt: null,
    })
  })
})
