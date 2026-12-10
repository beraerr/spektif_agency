import { describe, expect, it } from 'vitest'
import { dueStateOf } from '@/lib/due-state'

const NOW = new Date(2026, 11, 10, 14, 30)
const day = (offset: number, hour = 9) => new Date(2026, 11, 10 + offset, hour)

describe('dueStateOf', () => {
  it('is overdue for an earlier day', () => {
    expect(dueStateOf(day(-1, 23), NOW, false)).toBe('overdue')
  })

  it('is today for the same calendar day, even when the time has passed', () => {
    expect(dueStateOf(day(0, 8), NOW, false)).toBe('today')
    expect(dueStateOf(day(0, 23), NOW, false)).toBe('today')
  })

  it('is soon for the next two days and later after that', () => {
    expect(dueStateOf(day(1), NOW, false)).toBe('soon')
    expect(dueStateOf(day(2), NOW, false)).toBe('soon')
    expect(dueStateOf(day(3), NOW, false)).toBe('later')
  })

  it('is done for a finished card whatever its date', () => {
    expect(dueStateOf(day(-5), NOW, true)).toBe('done')
    expect(dueStateOf(day(5), NOW, true)).toBe('done')
  })

  it('counts calendar days across a month change', () => {
    const endOfMonth = new Date(2026, 11, 31, 20)
    expect(dueStateOf(new Date(2027, 0, 1, 7), endOfMonth, false)).toBe('soon')
  })
})
