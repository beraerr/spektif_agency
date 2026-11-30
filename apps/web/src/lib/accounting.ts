import type { AccountingEntry, PayrollEmployee } from '@/types/api'
import { CURRENCIES, type Currency } from '@/types/board'

/**
 * Accounting calculations. Amounts are summed in cents so that decimals never
 * drift, and every currency is totaled on its own: nothing is converted.
 */

export type Period =
  | { kind: 'month'; year: number; month: number } // month: 1-12
  | { kind: 'year'; year: number }
  | { kind: 'all' }

export interface MonthRef {
  year: number
  month: number // 1-12
}

/** Totals in cents per currency. */
export type CurrencyTotals = Partial<Record<Currency, number>>

export interface PeriodSummary {
  incomePaid: CurrencyTotals
  incomePending: CurrencyTotals
  expenses: CurrencyTotals
  payroll: CurrencyTotals
  net: CurrencyTotals
}

export const toCents = (amount: number): number => Math.round(amount * 100)

function add(totals: CurrencyTotals, currency: Currency, cents: number): void {
  totals[currency] = (totals[currency] ?? 0) + cents
}

export function currentPeriod(now: Date): Period {
  return { kind: 'month', year: now.getFullYear(), month: now.getMonth() + 1 }
}

export function isInPeriod(date: Date, period: Period): boolean {
  if (period.kind === 'all') return true
  if (date.getFullYear() !== period.year) return false
  return period.kind === 'year' || date.getMonth() + 1 === period.month
}

/** An entry takes part in the totals when it has an amount and was not removed. */
export function countsInTotals(entry: AccountingEntry): boolean {
  return !entry.removed && entry.amount !== null
}

export function entryDate(entry: AccountingEntry): Date | null {
  return entry.date ? new Date(entry.date) : null
}

/** The months payroll is paid in for a period: one for a month, the elapsed months of a year, all months since the first entry. */
export function payrollMonths(period: Period, entries: AccountingEntry[], now: Date): MonthRef[] {
  const nowMonth: MonthRef = { year: now.getFullYear(), month: now.getMonth() + 1 }
  if (period.kind === 'month') return [{ year: period.year, month: period.month }]
  if (period.kind === 'year') {
    const lastMonth = period.year < nowMonth.year ? 12 : period.year === nowMonth.year ? nowMonth.month : 0
    return Array.from({ length: lastMonth }, (_, index) => ({ year: period.year, month: index + 1 }))
  }

  const dates = entries.flatMap(entry => {
    const date = entryDate(entry)
    return date ? [date] : []
  })
  const first = dates.length > 0
    ? new Date(Math.min(...dates.map(date => date.getTime())))
    : now
  const months: MonthRef[] = []
  let year = first.getFullYear()
  let month = first.getMonth() + 1
  while (year < nowMonth.year || (year === nowMonth.year && month <= nowMonth.month)) {
    months.push({ year, month })
    month += 1
    if (month > 12) {
      month = 1
      year += 1
    }
  }
  return months
}

/** Sum of the monthly salaries, per currency, in cents. */
export function monthlyPayroll(employees: PayrollEmployee[]): CurrencyTotals {
  const totals: CurrencyTotals = {}
  employees.forEach(employee => add(totals, employee.salary.currency, toCents(employee.salary.amount)))
  return totals
}

export function summarize(
  entries: AccountingEntry[],
  employees: PayrollEmployee[],
  period: Period,
  now: Date
): PeriodSummary {
  const summary: PeriodSummary = { incomePaid: {}, incomePending: {}, expenses: {}, payroll: {}, net: {} }

  for (const entry of entries) {
    const date = entryDate(entry)
    if (!countsInTotals(entry) || !date || !isInPeriod(date, period) || entry.amount === null) continue
    const cents = toCents(entry.amount)
    if (entry.type === 'expense') {
      add(summary.expenses, entry.currency, cents)
    } else {
      add(entry.status === 'paid' ? summary.incomePaid : summary.incomePending, entry.currency, cents)
    }
  }

  const months = payrollMonths(period, entries, now).length
  const perMonth = monthlyPayroll(employees)
  for (const currency of CURRENCIES) {
    const monthly = perMonth[currency]
    if (monthly === undefined) continue
    add(summary.payroll, currency, monthly * months)
    add(summary.expenses, currency, monthly * months)
  }

  for (const currency of CURRENCIES) {
    const paid = summary.incomePaid[currency] ?? 0
    const spent = summary.expenses[currency] ?? 0
    if (paid !== 0 || spent !== 0) summary.net[currency] = paid - spent
  }
  return summary
}

/** Form value (yyyy-mm-dd) for the local calendar day of an ISO date. */
export function toDateInputValue(iso: string | null): string {
  const date = iso ? new Date(iso) : new Date()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** ISO date for a form value (yyyy-mm-dd): noon local time, so the day never shifts across time zones. */
export function fromDateInputValue(value: string): string {
  return new Date(`${value}T12:00:00`).toISOString()
}

/** Parses an amount typed by the user; null when it is not a valid positive amount with at most 2 decimals. */
export function parseAmountInput(text: string): number | null {
  const normalized = text.trim().replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null
  const value = Number(normalized)
  return value > 0 ? value : null
}
