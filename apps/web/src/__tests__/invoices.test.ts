import { describe, expect, it } from 'vitest'
import { isPayable, summarizeInvoices } from '@/lib/invoices'
import type { ClientInvoice } from '@/types/api'

function invoice(id: string, overrides: Partial<ClientInvoice>): ClientInvoice {
  return {
    id, title: id, date: '2026-12-01T10:00:00.000Z', amount: 100, currency: 'EUR', status: 'pending',
    paidAt: null, paymentMethod: null, last4: null, brand: null, ...overrides,
  }
}

describe('summarizeInvoices', () => {
  it('totals paid and outstanding per currency without converting', () => {
    const summary = summarizeInvoices([
      invoice('a', { status: 'paid', amount: 450.1 }),
      invoice('b', { status: 'paid', amount: 450.2 }),
      invoice('c', { amount: 100 }),
      invoice('d', { currency: 'PLN', amount: 7500, status: 'paid' }),
    ])
    expect(summary.totals).toEqual([
      { currency: 'EUR', paid: 900.3, outstanding: 100 },
      { currency: 'PLN', paid: 7500, outstanding: 0 },
    ])
  })

  it('picks the pending invoice with an amount that is due first, and skips unpriced ones', () => {
    const summary = summarizeInvoices([
      invoice('later', { date: '2026-12-20T10:00:00.000Z' }),
      invoice('first', { date: '2026-12-05T10:00:00.000Z' }),
      invoice('unpriced', { date: '2026-12-01T10:00:00.000Z', amount: null }),
      invoice('done', { date: '2026-11-01T10:00:00.000Z', status: 'paid' }),
    ])
    expect(summary.nextDue?.id).toBe('first')
  })

  it('has nothing due when everything is paid', () => {
    expect(summarizeInvoices([invoice('a', { status: 'paid' })]).nextDue).toBeNull()
    expect(summarizeInvoices([]).totals).toEqual([])
  })

  it('only lets a pending invoice with an amount be paid', () => {
    expect(isPayable(invoice('a', {}))).toBe(true)
    expect(isPayable(invoice('b', { amount: null }))).toBe(false)
    expect(isPayable(invoice('c', { status: 'paid' }))).toBe(false)
  })
})
