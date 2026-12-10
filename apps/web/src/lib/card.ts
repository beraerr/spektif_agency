import type { CardBrand, PayInvoiceRequest } from '@/types/api'

/**
 * Demo card form rules. Everything here runs in the browser: the card number, expiry and CVC are checked here and
 * never leave it. `paymentRequestFor` is the only thing that builds what is sent to the backend.
 */

/** The only numbers the demo accepts (the well-known public test numbers of the payment providers). */
export const TEST_CARDS: Readonly<Record<string, CardBrand>> = {
  '4242424242424242': 'visa',
  '5555555555554444': 'mastercard',
  '378282246310005': 'amex',
}

export type CardFieldError =
  | 'nameRequired'
  | 'numberInvalid'
  | 'numberNotTest'
  | 'expiryInvalid'
  | 'expiryPast'
  | 'cvcInvalid'

export interface CardFormValues {
  name: string
  number: string
  expiry: string
  cvc: string
}

export type CardFormErrors = Partial<Record<keyof CardFormValues, CardFieldError>>

/** Digits of what the user typed ("4242 4242-4242 4242" -> "4242424242424242"). */
export function cardDigits(input: string): string {
  return input.replace(/[\s-]/g, '')
}

/** Luhn check of a string of digits. */
export function passesLuhn(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false
  let sum = 0
  let double = false
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index])
    if (double) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
    double = !double
  }
  return sum % 10 === 0
}

/** The brand a number belongs to, from its leading digits, or null when it is none of the three we know. */
export function detectBrand(digits: string): CardBrand | null {
  if (/^3[47]/.test(digits)) return 'amex'
  if (/^4/.test(digits)) return 'visa'
  if (/^5[1-5]/.test(digits)) return 'mastercard'
  const leadingFour = Number(digits.slice(0, 4))
  if (digits.length >= 4 && leadingFour >= 2221 && leadingFour <= 2720) return 'mastercard'
  return null
}

/** Groups digits for display: 4-6-5 for American Express, 4-4-4-4 otherwise. */
export function formatCardNumber(input: string): string {
  const digits = cardDigits(input).replace(/\D/g, '').slice(0, 19)
  const groups = detectBrand(digits) === 'amex' ? [4, 6, 5] : [4, 4, 4, 4, 3]
  const parts: string[] = []
  let position = 0
  for (const size of groups) {
    if (position >= digits.length) break
    parts.push(digits.slice(position, position + size))
    position += size
  }
  return parts.join(' ')
}

/** "1226" -> "12/26", "12/2" -> "12/2". */
export function formatExpiry(input: string): string {
  const digits = input.replace(/\D/g, '').slice(0, 4)
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits
}

function expiryError(expiry: string, now: Date): CardFieldError | null {
  const match = /^(\d{2})\/(\d{2})$/.exec(expiry.trim())
  if (!match) return 'expiryInvalid'
  const month = Number(match[1])
  const year = 2000 + Number(match[2])
  if (month < 1 || month > 12) return 'expiryInvalid'
  // A card is valid through the last day of the month printed on it.
  const firstDayAfter = new Date(year, month, 1)
  return firstDayAfter.getTime() > now.getTime() ? null : 'expiryPast'
}

export function validateCardForm(values: CardFormValues, now: Date): CardFormErrors {
  const errors: CardFormErrors = {}
  if (values.name.trim() === '') errors.name = 'nameRequired'

  const digits = cardDigits(values.number)
  if (!/^\d{13,19}$/.test(digits) || !passesLuhn(digits)) errors.number = 'numberInvalid'
  else if (!(digits in TEST_CARDS)) errors.number = 'numberNotTest'

  const expiry = expiryError(values.expiry, now)
  if (expiry) errors.expiry = expiry

  const brand = detectBrand(digits)
  const cvcLength = brand === 'amex' ? 4 : 3
  if (!new RegExp(`^\\d{${cvcLength}}$`).test(values.cvc)) errors.cvc = 'cvcInvalid'
  return errors
}

/**
 * What the backend receives: the invoice, the last four digits and the brand. The number, expiry, CVC and name
 * are deliberately not parameters of this function, so they cannot end up in a request.
 */
export function paymentRequestFor(invoiceId: string, cardNumber: string): PayInvoiceRequest {
  const digits = cardDigits(cardNumber)
  const brand = TEST_CARDS[digits]
  if (!brand) throw new Error('Only the demo test cards can be paid with')
  return { invoiceId, last4: digits.slice(-4), brand }
}
