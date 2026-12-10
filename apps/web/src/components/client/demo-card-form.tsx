'use client'

import { useId, useState, type FormEvent } from 'react'
import { CreditCard, ShieldAlert } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useNow } from '@/hooks/use-now'
import {
  cardDigits, detectBrand, formatCardNumber, formatExpiry, validateCardForm, TEST_CARDS,
  type CardFormErrors, type CardFormValues,
} from '@/lib/card'

interface DemoCardFormProps {
  /** Amount and currency as text, for the button. */
  amountLabel: string
  submitting: boolean
  /** Called with the validated card number only so the caller can derive last4 and brand; nothing else is passed on. */
  onValid: (cardNumber: string) => void
}

/**
 * The card form of the demo payment. The number, expiry and CVC live only in this component's state and are
 * handed to nobody: `onValid` receives the number so the caller can reduce it to the last four digits and the brand.
 */
export function DemoCardForm({ amountLabel, submitting, onValid }: DemoCardFormProps) {
  const t = useTranslations('clientPortal.pay')
  const baseId = useId()
  const now = useNow()
  const [values, setValues] = useState<CardFormValues>({ name: '', number: '', expiry: '', cvc: '' })
  const [errors, setErrors] = useState<CardFormErrors>({})

  const brand = detectBrand(cardDigits(values.number))

  const set = (field: keyof CardFormValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const found = validateCardForm(values, now)
    setErrors(found)
    if (Object.keys(found).length === 0) onValid(values.number)
  }

  const field = (name: keyof CardFormValues) => `${baseId}-${name}`
  const describedBy = (name: keyof CardFormValues) => (errors[name] ? `${field(name)}-error` : undefined)
  const message = (name: keyof CardFormValues) =>
    errors[name] ? (
      <p id={`${field(name)}-error`} role="alert" className="type-small mt-1 text-destructive">
        {t(`errors.${errors[name]}`)}
      </p>
    ) : null

  const messages = {
    name: message('name'),
    number: message('number'),
    expiry: message('expiry'),
    cvc: message('cvc'),
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4" data-testid="demo-card-form">
      <div
        role="note"
        className="flex items-start gap-3 rounded-inner border border-hairline bg-glass-fill p-3 text-sm text-foreground"
      >
        <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-text" />
        <p>{t('banner')}</p>
      </div>

      <div>
        <Label htmlFor={field('name')}>{t('name')}</Label>
        <Input
          id={field('name')}
          className="mt-1.5"
          autoComplete="off"
          value={values.name}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={describedBy('name')}
          onChange={(event) => set('name', event.target.value)}
        />
        {messages.name}
      </div>

      <div>
        <Label htmlFor={field('number')}>{t('number')}</Label>
        <div className="relative mt-1.5">
          <Input
            id={field('number')}
            inputMode="numeric"
            autoComplete="off"
            placeholder="4242 4242 4242 4242"
            value={values.number}
            aria-invalid={errors.number ? true : undefined}
            aria-describedby={describedBy('number')}
            onChange={(event) => set('number', formatCardNumber(event.target.value))}
            className="pr-24"
          />
          <span
            aria-live="polite"
            className="type-small pointer-events-none absolute inset-y-0 right-3 flex items-center gap-1.5 text-foreground-3"
          >
            <CreditCard aria-hidden className="size-4" />
            {brand ? t(`brand.${brand}`) : null}
          </span>
        </div>
        {messages.number}
        <p className="type-small mt-1 text-foreground-3">
          {t('testCards', { numbers: Object.keys(TEST_CARDS).map(formatCardNumber).join(' · ') })}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor={field('expiry')}>{t('expiry')}</Label>
          <Input
            id={field('expiry')}
            className="mt-1.5"
            inputMode="numeric"
            autoComplete="off"
            placeholder={t('expiryPlaceholder')}
            value={values.expiry}
            aria-invalid={errors.expiry ? true : undefined}
            aria-describedby={describedBy('expiry')}
            onChange={(event) => set('expiry', formatExpiry(event.target.value))}
          />
          {messages.expiry}
        </div>
        <div>
          <Label htmlFor={field('cvc')}>{t('cvc')}</Label>
          <Input
            id={field('cvc')}
            className="mt-1.5"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            placeholder="123"
            value={values.cvc}
            aria-invalid={errors.cvc ? true : undefined}
            aria-describedby={describedBy('cvc')}
            onChange={(event) => set('cvc', event.target.value.replace(/\D/g, ''))}
          />
          {messages.cvc}
        </div>
      </div>

      <Button type="submit" className="w-full" disabled={submitting}>
        {submitting ? t('paying') : t('submit', { amount: amountLabel })}
      </Button>
    </form>
  )
}
