import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen } from '@testing-library/react'
import { PaymentsSection } from '@/components/client/payments-section'
import type { ClientInvoice } from '@/types/api'
import { createFormat } from '@/lib/format'
import { renderInLocale, type TestLocale } from './test-utils'

afterEach(() => {
  cleanup()
})

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  })
})

function invoice(overrides: Partial<ClientInvoice> = {}): ClientInvoice {
  return {
    id: 'inv-1',
    title: 'Long amount invoice',
    date: '2026-12-01T10:00:00.000Z',
    amount: 1_234_567.89,
    currency: 'EUR',
    status: 'pending',
    paidAt: null,
    paymentMethod: null,
    last4: null,
    brand: null,
    ...overrides,
  }
}

describe('PaymentsSection long amounts', () => {
  it.each(['en', 'pl'] as const satisfies readonly TestLocale[])(
    'renders a long Paid/Outstanding/Next-due amount without stacking into one cell (%s)',
    (locale) => {
      const format = createFormat(locale)
      const paidLabel = format.currency(1_234_567.89, 'EUR')
      const outstandingLabel = format.currency(2_400_000.5, 'EUR')

      renderInLocale(
        locale,
        <PaymentsSection
          invoices={[
            invoice({ id: 'paid', status: 'paid', amount: 1_234_567.89 }),
            invoice({ id: 'due', status: 'pending', amount: 2_400_000.5 }),
          ]}
        />
      )

      const paid = screen.getByTestId('payments-paid-EUR')
      const outstanding = screen.getByTestId('payments-outstanding-EUR')
      const nextDue = screen.getByTestId('payments-next-due-amount')

      expect(paid.textContent).toBe(paidLabel)
      expect(outstanding.textContent).toBe(outstandingLabel)
      expect(nextDue.textContent).toBe(outstandingLabel)

      // Stacked layout: each figure is its own block, not a side-by-side grid cell.
      expect(paid.parentElement?.tagName).toBe('DIV')
      expect(outstanding.parentElement?.tagName).toBe('DIV')
      expect(paid.parentElement).not.toBe(outstanding.parentElement)
      expect(paid.className).toMatch(/\btype-stat\b/)
      expect(outstanding.className).toMatch(/\btype-stat\b/)
      expect(nextDue.className).toMatch(/\btype-stat\b/)

      const list = paid.closest('dl')
      expect(list?.className).toMatch(/\bflex\b/)
      expect(list?.className).toMatch(/\bflex-col\b/)
      expect(list?.className).not.toMatch(/grid-cols-2/)
    }
  )
})
