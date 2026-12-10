import { afterEach, describe, expect, it, vi } from 'vitest'
import { cardDigits, detectBrand, formatCardNumber, formatExpiry, passesLuhn, paymentRequestFor, validateCardForm } from '@/lib/card'
import { apiClient } from '@/lib/api'

vi.mock('@/lib/auth-client', () => ({
  getApiToken: vi.fn().mockResolvedValue('test-token'),
  getCurrentUserId: vi.fn(),
  signOutEverywhere: vi.fn(),
}))

const NOW = new Date(2026, 11, 11, 12)
const valid = { name: 'Bella Vista', number: '4242 4242 4242 4242', expiry: '12/26', cvc: '123' }

describe('card helpers', () => {
  it('checks the Luhn digit', () => {
    expect(passesLuhn('4242424242424242')).toBe(true)
    expect(passesLuhn('5555555555554444')).toBe(true)
    expect(passesLuhn('378282246310005')).toBe(true)
    expect(passesLuhn('4242424242424241')).toBe(false)
    expect(passesLuhn('42a2')).toBe(false)
  })

  it('detects the brand from the leading digits', () => {
    expect(detectBrand('4242')).toBe('visa')
    expect(detectBrand('5555')).toBe('mastercard')
    expect(detectBrand('2223')).toBe('mastercard')
    expect(detectBrand('3782')).toBe('amex')
    expect(detectBrand('6011')).toBeNull()
  })

  it('formats what is typed', () => {
    expect(formatCardNumber('4242424242424242')).toBe('4242 4242 4242 4242')
    expect(formatCardNumber('378282246310005')).toBe('3782 822463 10005')
    expect(formatExpiry('1226')).toBe('12/26')
    expect(cardDigits('4242 4242-4242 4242')).toBe('4242424242424242')
  })
})

describe('validateCardForm', () => {
  it('accepts a test card', () => {
    expect(validateCardForm(valid, NOW)).toEqual({})
    expect(validateCardForm({ ...valid, number: '5555 5555 5555 4444' }, NOW)).toEqual({})
  })

  it('rejects a number that fails the Luhn check', () => {
    expect(validateCardForm({ ...valid, number: '4242 4242 4242 4241' }, NOW).number).toBe('numberInvalid')
    expect(validateCardForm({ ...valid, number: '4242' }, NOW).number).toBe('numberInvalid')
  })

  it('rejects a valid-looking number that is not a test card', () => {
    // A real-looking Visa number that passes Luhn.
    expect(passesLuhn('4012888888881881')).toBe(true)
    expect(validateCardForm({ ...valid, number: '4012 8888 8888 1881' }, NOW).number).toBe('numberNotTest')
  })

  it('checks the expiry: format, month, and that it is not in the past', () => {
    expect(validateCardForm({ ...valid, expiry: '1226' }, NOW).expiry).toBe('expiryInvalid')
    expect(validateCardForm({ ...valid, expiry: '13/30' }, NOW).expiry).toBe('expiryInvalid')
    expect(validateCardForm({ ...valid, expiry: '11/26' }, NOW).expiry).toBe('expiryPast')
    // Valid through the end of the month printed on the card.
    expect(validateCardForm({ ...valid, expiry: '12/26' }, NOW).expiry).toBeUndefined()
    expect(validateCardForm({ ...valid, expiry: '01/27' }, NOW).expiry).toBeUndefined()
  })

  it('checks the CVC length for the brand', () => {
    expect(validateCardForm({ ...valid, cvc: '12' }, NOW).cvc).toBe('cvcInvalid')
    expect(validateCardForm({ ...valid, cvc: '1234' }, NOW).cvc).toBe('cvcInvalid')
    const amex = { ...valid, number: '3782 822463 10005' }
    expect(validateCardForm({ ...amex, cvc: '1234' }, NOW).cvc).toBeUndefined()
    expect(validateCardForm({ ...amex, cvc: '123' }, NOW).cvc).toBe('cvcInvalid')
  })

  it('requires the name', () => {
    expect(validateCardForm({ ...valid, name: '  ' }, NOW).name).toBe('nameRequired')
  })
})

describe('the payment request', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is the invoice, the last four digits and the brand, nothing else', () => {
    expect(paymentRequestFor('inv-1', '4242 4242 4242 4242')).toEqual({ invoiceId: 'inv-1', last4: '4242', brand: 'visa' })
    expect(paymentRequestFor('inv-1', '5555555555554444')).toEqual({ invoiceId: 'inv-1', last4: '4444', brand: 'mastercard' })
  })

  it('is refused for a number that is not a test card', () => {
    expect(() => paymentRequestFor('inv-1', '4012888888881881')).toThrow()
  })

  it('reaches the network without the card number, expiry or CVC', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'inv-1' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await apiClient.payClientInvoiceDemo(paymentRequestFor('inv-1', valid.number))

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toContain('/payClientInvoiceDemo')
    const body = String(init.body)
    expect(JSON.parse(body)).toEqual({ invoiceId: 'inv-1', last4: '4242', brand: 'visa' })
    for (const secret of ['4242424242424242', '4242 4242 4242 4242', '12/26', '123', valid.name]) {
      expect(body).not.toContain(secret)
    }
    expect(url).not.toContain('4242424242')
  })
})
