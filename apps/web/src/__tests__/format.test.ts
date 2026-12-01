import { describe, expect, it } from 'vitest'
import { createFormat, WEEK_STARTS_ON } from '@/lib/format'

describe('createFormat', () => {
  it('starts the week on Monday', () => {
    expect(WEEK_STARTS_ON).toBe(1)
    expect(createFormat('en').weekdayNames()[0]).toBe('Monday')
    expect(createFormat('pl').weekdayNames()[0]).toBe('poniedziałek')
    expect(createFormat('tr').weekdayNames()[0]).toBe('Pazartesi')
  })

  it('writes money and months in the locale', () => {
    expect(createFormat('en').currency(1499, 'EUR')).toBe('€1,499.00')
    expect(createFormat('pl').currency(1499, 'PLN')).toContain('zł')
    expect(createFormat('en').monthYear(new Date(2026, 11, 1))).toBe('December 2026')
    expect(createFormat('pl').monthYear(new Date(2026, 11, 1))).toBe('grudzień 2026')
  })

  it('writes relative time in the locale', () => {
    const now = new Date(2026, 11, 1, 12, 0)
    const twoHoursAgo = new Date(2026, 11, 1, 10, 0)
    expect(createFormat('en').relative(twoHoursAgo, now)).toBe('2 hours ago')
    expect(createFormat('pl').relative(twoHoursAgo, now)).toBe('2 godziny temu')
  })

  it('rejects invalid dates instead of printing "Invalid Date"', () => {
    expect(() => createFormat('en').date('not a date')).toThrow(RangeError)
  })
})
