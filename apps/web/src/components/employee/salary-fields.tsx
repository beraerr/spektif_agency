'use client'

import { useTranslations } from 'next-intl'
import { Input } from '@/components/ui/input'
import { CURRENCIES, type Currency } from '@/types/board'
import type { Salary } from '@/types/user'
import { parseAmountInput } from '@/lib/accounting'

export interface SalaryForm {
  amount: string
  currency: Currency
}

export const salaryToForm = (salary: Salary | undefined, fallbackCurrency: Currency): SalaryForm => ({
  amount: salary ? String(salary.amount) : '',
  currency: salary?.currency ?? fallbackCurrency
})

/**
 * Turns the form into the API value: undefined = leave the salary alone (empty
 * form for a new employee), null = clear it, a Salary = set it. Throws when the
 * amount is not a valid amount.
 */
export function formToSalary(form: SalaryForm, hadSalary: boolean): Salary | null | undefined {
  if (form.amount.trim() === '') return hadSalary ? null : undefined
  const amount = parseAmountInput(form.amount)
  if (amount === null) throw new Error('Invalid salary amount')
  return { amount, currency: form.currency }
}

interface SalaryFieldsProps {
  id: string
  value: SalaryForm
  onChange: (value: SalaryForm) => void
  className?: string
}

/** "Monthly salary" (amount + currency). Only rendered for administrators and accountants. */
export function SalaryFields({ id, value, onChange, className }: SalaryFieldsProps) {
  const t = useTranslations('accounting.salary')
  return (
    <div className="flex gap-2">
      <Input
        id={id}
        inputMode="decimal"
        placeholder={t('placeholder')}
        aria-label={t('label')}
        value={value.amount}
        onChange={event => onChange({ ...value, amount: event.target.value })}
        className={className}
      />
      <select
        aria-label={t('currency')}
        value={value.currency}
        onChange={event => onChange({ ...value, currency: event.target.value as Currency })}
        className="h-10 rounded-md border border-input bg-background px-2 text-sm"
      >
        {CURRENCIES.map(code => <option key={code} value={code}>{code}</option>)}
      </select>
    </div>
  )
}
