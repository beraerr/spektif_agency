'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { fromDateInputValue, parseAmountInput, toDateInputValue } from '@/lib/accounting'
import { ACCOUNTING_STATUSES, type AccountingEntry, type AccountingStatus, type AccountingType } from '@/types/api'
import { CURRENCIES, type Currency } from '@/types/board'

export interface ManualEntryValues {
  title: string
  type: AccountingType
  amount: number
  currency: Currency
  date: string
  status: AccountingStatus
  note: string
}

interface EntryDialogProps {
  open: boolean
  /** Type of a new entry; ignored when editing. */
  type: AccountingType
  /** The manual entry to edit, or null to add a new one. */
  entry: AccountingEntry | null
  baseCurrency: Currency
  onClose: () => void
  /** Must throw when saving fails (the dialog stays open and shows the error). */
  onSubmit: (values: ManualEntryValues) => Promise<void>
}

/** Add or edit a manual income / expense. */
export function EntryDialog({ open, type, entry, baseCurrency, onClose, onSubmit }: EntryDialogProps) {
  const t = useTranslations('accounting')
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState<Currency>(baseCurrency)
  const [date, setDate] = useState(toDateInputValue(null))
  const [status, setStatus] = useState<AccountingStatus>('pending')
  const [note, setNote] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Fill the form whenever the dialog opens.
  useEffect(() => {
    if (!open) return
    setTitle(entry?.title ?? '')
    setAmount(entry?.amount != null ? String(entry.amount) : '')
    setCurrency(entry?.currency ?? baseCurrency)
    setDate(toDateInputValue(entry?.date ?? null))
    setStatus(entry?.status ?? 'pending')
    setNote(entry?.note ?? '')
    setError(null)
  }, [open, entry, baseCurrency])

  const effectiveType = entry?.type ?? type

  const submit = async () => {
    const parsedAmount = parseAmountInput(amount)
    if (!title.trim() || parsedAmount === null || date === '') {
      setError(t('entryDialog.invalid'))
      return
    }
    setIsSaving(true)
    setError(null)
    try {
      await onSubmit({
        title: title.trim(),
        type: effectiveType,
        amount: parsedAmount,
        currency,
        date: fromDateInputValue(date),
        status,
        note: note.trim()
      })
    } catch (submitError) {
      console.error('Failed to save the accounting entry:', submitError)
      setError(t('entryDialog.saveFailed'))
    } finally {
      setIsSaving(false)
    }
  }

  const heading = entry
    ? t('entryDialog.edit')
    : t(effectiveType === 'income' ? 'entryDialog.addIncome' : 'entryDialog.addExpense')

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{heading}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="entry-title">{t('titleLabel')}</Label>
            <Input id="entry-title" value={title} onChange={event => setTitle(event.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="entry-amount">{t('amount')}</Label>
              <Input id="entry-amount" inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>{t('currency')}</Label>
              <Select value={currency} onValueChange={value => setCurrency(value as Currency)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map(code => <SelectItem key={code} value={code}>{code}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="entry-date">{t('date')}</Label>
              <Input id="entry-date" type="date" value={date} onChange={event => setDate(event.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>{t('status')}</Label>
              <Select value={status} onValueChange={value => setStatus(value as AccountingStatus)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ACCOUNTING_STATUSES.map(option => <SelectItem key={option} value={option}>{t(option)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="entry-note">{t('note')}</Label>
            <Textarea id="entry-note" value={note} onChange={event => setNote(event.target.value)} rows={3} />
          </div>
          {error && <p role="alert" className="text-sm text-brand-error">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isSaving}>{t('cancel')}</Button>
          <Button onClick={submit} disabled={isSaving}>
            {isSaving && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
            {t('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
