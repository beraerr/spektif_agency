import { describe, expect, it } from 'vitest'
import { hasChartData, incomeExpenseSeries } from '@/lib/accounting-chart'
import type { AccountingEntry, PayrollEmployee } from '@/types/api'

const NOW = new Date(2026, 11, 10, 12)

function entry(id: string, overrides: Partial<AccountingEntry>): AccountingEntry {
  return {
    id,
    type: 'income',
    title: id,
    amount: 100,
    currency: 'EUR',
    date: new Date(2026, 11, 5, 12).toISOString(),
    status: 'paid',
    source: 'manual',
    cardId: null,
    boardId: null,
    boardTitle: null,
    note: null,
    createdAt: null,
    createdBy: 'user',
    updatedAt: null,
    removed: false,
    paidAt: null,
    paymentMethod: null,
    last4: null,
    brand: null,
    ...overrides
  }
}

const employee = (amount: number, currency: PayrollEmployee['salary']['currency'] = 'EUR'): PayrollEmployee => ({
  id: `e-${amount}`,
  name: 'A',
  surname: 'B',
  position: 'Dev',
  salary: { amount, currency }
})

const december = { kind: 'month', year: 2026, month: 12 } as const

describe('incomeExpenseSeries', () => {
  it('has one point per day of a month period', () => {
    expect(incomeExpenseSeries([], [], december, NOW, 'EUR')).toHaveLength(31)
  })

  it('sums paid income and expenses on the day of the entry', () => {
    const entries = [
      entry('a', { amount: 100.5 }),
      entry('b', { amount: 20.25 }),
      entry('c', { type: 'expense', amount: 40 })
    ]
    const points = incomeExpenseSeries(entries, [], december, NOW, 'EUR')
    expect(points[4]).toMatchObject({ income: 120.75, expenses: 40 })
    expect(points[3]).toMatchObject({ income: 0, expenses: 0 })
  })

  it('leaves out pending income, removed entries, entries without an amount and other currencies', () => {
    const entries = [
      entry('pending', { status: 'pending' }),
      entry('removed', { removed: true }),
      entry('missing', { amount: null }),
      entry('pln', { currency: 'PLN' }),
      entry('other-month', { date: new Date(2026, 10, 5, 12).toISOString() })
    ]
    expect(hasChartData(incomeExpenseSeries(entries, [], december, NOW, 'EUR'))).toBe(false)
  })

  it('books a month of payroll on its first day', () => {
    const points = incomeExpenseSeries([], [employee(1000), employee(500), employee(300, 'PLN')], december, NOW, 'EUR')
    expect(points[0].expenses).toBe(1500)
    expect(points.slice(1).every(point => point.expenses === 0)).toBe(true)
  })

  it('groups a year by month and books payroll for the elapsed months only', () => {
    const entries = [entry('a', { amount: 50, date: new Date(2026, 2, 3, 12).toISOString() })]
    const points = incomeExpenseSeries(entries, [employee(100)], { kind: 'year', year: 2026 }, NOW, 'EUR')
    expect(points).toHaveLength(12)
    expect(points[2].income).toBe(50)
    expect(points[11].expenses).toBe(100)
    expect(points[0].expenses).toBe(100)
  })

  it('covers every month from the first entry to now for all time', () => {
    const entries = [entry('old', { amount: 10, date: new Date(2026, 9, 20, 12).toISOString() })]
    const points = incomeExpenseSeries(entries, [], { kind: 'all' }, NOW, 'EUR')
    expect(points.map(point => point.start.getMonth())).toEqual([9, 10, 11])
    expect(points[0].income).toBe(10)
  })

  it('does not drift on decimals', () => {
    const entries = [0.1, 0.2].map((amount, index) => entry(`d${index}`, { amount }))
    expect(incomeExpenseSeries(entries, [], december, NOW, 'EUR')[4].income).toBe(0.3)
  })
})
