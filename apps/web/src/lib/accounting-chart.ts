import type { AccountingEntry, PayrollEmployee } from '@/types/api'
import type { Currency } from '@/types/board'
import {
  countsInTotals,
  entryDate,
  isInPeriod,
  monthlyPayroll,
  payrollMonths,
  type MonthRef,
  type Period
} from '@/lib/accounting'

/** One bar group of the income-vs-expenses chart. Amounts are in major units of a single currency. */
export interface ChartPoint {
  /** First day of the bucket (local time): a day for a month period, a month otherwise. */
  start: Date
  income: number
  expenses: number
}

const monthIndex = (ref: MonthRef): number => ref.year * 12 + (ref.month - 1)

function bucketStarts(period: Period, entries: AccountingEntry[], now: Date): Date[] {
  if (period.kind === 'month') {
    const days = new Date(period.year, period.month, 0).getDate()
    return Array.from({ length: days }, (_, index) => new Date(period.year, period.month - 1, index + 1))
  }
  if (period.kind === 'year') {
    return Array.from({ length: 12 }, (_, index) => new Date(period.year, index, 1))
  }
  return payrollMonths(period, entries, now).map(month => new Date(month.year, month.month - 1, 1))
}

/**
 * Paid income and expenses per day (month period) or per month (year / all) for the entries of one currency,
 * derived from the same rules as `summarize`: entries without an amount or removed do not count, nothing is converted.
 * Payroll has no pay date in the data, so a month's payroll is booked on the first day of that month.
 */
export function incomeExpenseSeries(
  entries: AccountingEntry[],
  employees: PayrollEmployee[],
  period: Period,
  now: Date,
  currency: Currency
): ChartPoint[] {
  const starts = bucketStarts(period, entries, now)
  const points: ChartPoint[] = starts.map(start => ({ start, income: 0, expenses: 0 }))
  const first = starts[0]
  if (!first) return points

  const indexOf = (date: Date): number => {
    if (period.kind === 'month') return date.getDate() - 1
    if (period.kind === 'year') return date.getMonth()
    return date.getFullYear() * 12 + date.getMonth() - (first.getFullYear() * 12 + first.getMonth())
  }

  const incomeCents = starts.map(() => 0)
  const expenseCents = starts.map(() => 0)

  for (const entry of entries) {
    const date = entryDate(entry)
    if (!countsInTotals(entry) || !date || entry.amount === null || entry.currency !== currency) continue
    if (!isInPeriod(date, period)) continue
    const index = indexOf(date)
    if (index < 0 || index >= starts.length) continue
    const cents = Math.round(entry.amount * 100)
    if (entry.type === 'expense') expenseCents[index] += cents
    else if (entry.status === 'paid') incomeCents[index] += cents
  }

  const monthlyCents = monthlyPayroll(employees)[currency]
  if (monthlyCents !== undefined) {
    for (const month of payrollMonths(period, entries, now)) {
      const index = period.kind === 'month'
        ? 0
        : period.kind === 'year'
          ? month.month - 1
          : monthIndex(month) - (first.getFullYear() * 12 + first.getMonth())
      if (index >= 0 && index < starts.length) expenseCents[index] += monthlyCents
    }
  }

  return points.map((point, index) => ({ ...point, income: incomeCents[index] / 100, expenses: expenseCents[index] / 100 }))
}

/** True when the series has something to draw. */
export function hasChartData(points: ChartPoint[]): boolean {
  return points.some(point => point.income !== 0 || point.expenses !== 0)
}
