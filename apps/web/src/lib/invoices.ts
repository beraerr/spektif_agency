import type { ClientInvoice } from '@/types/api'
import type { Currency } from '@/types/board'

export interface CurrencyTotals {
  currency: Currency
  paid: number
  outstanding: number
}

export interface InvoiceSummary {
  /** One row per currency, never converted; sorted by currency code. */
  totals: CurrencyTotals[]
  /** The pending invoice with an amount that is due first, or null. */
  nextDue: ClientInvoice | null
}

const cents = (value: number) => Math.round(value * 100)

/** Totals of what was paid and what is still outstanding, per currency, and the next invoice due. */
export function summarizeInvoices(invoices: ClientInvoice[]): InvoiceSummary {
  const byCurrency = new Map<Currency, { paid: number; outstanding: number }>()
  let nextDue: ClientInvoice | null = null
  for (const invoice of invoices) {
    if (invoice.amount === null) continue
    const row = byCurrency.get(invoice.currency) ?? { paid: 0, outstanding: 0 }
    if (invoice.status === 'paid') {
      row.paid += cents(invoice.amount)
    } else {
      row.outstanding += cents(invoice.amount)
      const candidate = invoice.date ? new Date(invoice.date).getTime() : Number.POSITIVE_INFINITY
      const current = nextDue?.date ? new Date(nextDue.date).getTime() : Number.POSITIVE_INFINITY
      if (!nextDue || candidate < current) nextDue = invoice
    }
    byCurrency.set(invoice.currency, row)
  }
  const totals = Array.from(byCurrency, ([currency, row]): CurrencyTotals => ({
    currency,
    paid: row.paid / 100,
    outstanding: row.outstanding / 100,
  })).sort((a, b) => a.currency.localeCompare(b.currency))
  return { totals, nextDue }
}

/** An invoice can be paid when it is pending and has an amount. */
export function isPayable(invoice: ClientInvoice): boolean {
  return invoice.status === 'pending' && invoice.amount !== null
}
