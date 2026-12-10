'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { useFormat } from '@/hooks/use-format'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { apiClient } from '@/lib/api'
import { useErrorMessage } from '@/hooks/use-error-message'
import { fromDateInputValue, parseAmountInput, toDateInputValue } from '@/lib/accounting'
import { ACCOUNTING_STATUSES, ACCOUNTING_TYPES, type AccountingEntry, type AccountingStatus, type AccountingType } from '@/types/api'
import { CURRENCIES, type Currency } from '@/types/board'

interface CardAccountingBoxProps {
  cardId: string
  boardId: string
  /** Changes whenever the card's accounting scope was saved, so the entries are loaded again. */
  reloadKey: number
  readOnly: boolean
}

/**
 * Accounting box of the card modal. Only rendered for administrators and
 * accountants; the amounts are saved through the accounting endpoints and never
 * stored on the card.
 */
export function CardAccountingBox({ cardId, boardId, reloadKey, readOnly }: CardAccountingBoxProps) {
  const t = useTranslations('accounting')
  const [entries, setEntries] = useState<AccountingEntry[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [hasFailed, setHasFailed] = useState(false)

  const load = useCallback(async () => {
    setIsLoading(true)
    setHasFailed(false)
    try {
      const response = await apiClient.getCardAccounting(cardId, boardId)
      setEntries(response.entries)
    } catch (error) {
      console.error(`Failed to load the accounting entries of card ${cardId}:`, error)
      setHasFailed(true)
    } finally {
      setIsLoading(false)
    }
  }, [cardId, boardId])

  useEffect(() => {
    load()
  }, [load, reloadKey])

  if (isLoading) {
    return (
      <div className="flex items-center text-sm text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin mr-2" />
        {t('cardBox.loading')}
      </div>
    )
  }
  if (hasFailed) {
    return (
      <div role="alert" className="space-y-2">
        <p className="text-sm text-brand-error">{t('cardBox.loadFailed')}</p>
        <Button variant="outline" size="sm" onClick={load}>{t('retry')}</Button>
      </div>
    )
  }
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('cardBox.noEntry')}</p>
  }

  return (
    <div className="space-y-4">
      {entries.map(entry => (
        <CardEntryForm
          key={entry.id}
          entry={entry}
          showDate={entries.length > 1}
          readOnly={readOnly}
          onSaved={saved => setEntries(current => current.map(existing => existing.id === saved.id ? saved : existing))}
        />
      ))}
    </div>
  )
}

interface CardEntryFormProps {
  entry: AccountingEntry
  showDate: boolean
  readOnly: boolean
  onSaved: (entry: AccountingEntry) => void
}

function CardEntryForm({ entry, showDate, readOnly, onSaved }: CardEntryFormProps) {
  const { data: session } = useSession()
  const t = useTranslations('accounting')
  const format = useFormat()
  const errorMessage = useErrorMessage()
  const [type, setType] = useState<AccountingType>(entry.type)
  const [amount, setAmount] = useState(entry.amount === null ? '' : String(entry.amount))
  const [currency, setCurrency] = useState<Currency>(entry.currency)
  const [date, setDate] = useState(toDateInputValue(entry.date))
  const [status, setStatus] = useState<AccountingStatus>(entry.status)
  const [isSaving, setIsSaving] = useState(false)
  const organizationId = session?.user?.organizationId

  const trimmedAmount = amount.trim()
  const paidWithoutAmount = status === 'paid' && trimmedAmount === ''

  const save = async () => {
    if (!organizationId || paidWithoutAmount) return
    const trimmed = trimmedAmount
    const parsedAmount = trimmed === '' ? null : parseAmountInput(trimmed)
    if (trimmed !== '' && parsedAmount === null) {
      toast.error(t('amountInvalid'))
      return
    }
    setIsSaving(true)
    try {
      const saved = await apiClient.updateAccountingEntry(organizationId, entry.id, {
        type,
        amount: parsedAmount,
        currency,
        date: fromDateInputValue(date),
        status
      })
      onSaved(saved)
      toast.success(t('cardBox.saved'))
    } catch (error) {
      console.error(`Failed to save accounting entry ${entry.id}:`, error)
      toast.error(errorMessage(error))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="space-y-2">
      {showDate && entry.date && (
        <p className="text-xs font-medium text-muted-foreground">
          {format.monthYear(entry.date)}
        </p>
      )}
      <div className="space-y-1">
        <Label className="text-xs">{t('type')}</Label>
        <Select value={type} disabled={readOnly} onValueChange={value => setType(value as AccountingType)}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {ACCOUNTING_TYPES.map(option => (
              <SelectItem key={option} value={option}>{t(option)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label htmlFor={`amount-${entry.id}`} className="text-xs">{t('amount')}</Label>
          <Input
            id={`amount-${entry.id}`}
            inputMode="decimal"
            value={amount}
            disabled={readOnly}
            aria-invalid={paidWithoutAmount}
            onChange={event => setAmount(event.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">{t('currency')}</Label>
          <Select value={currency} disabled={readOnly} onValueChange={value => setCurrency(value as Currency)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {CURRENCIES.map(code => (
                <SelectItem key={code} value={code}>{code}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`date-${entry.id}`} className="text-xs">{t('date')}</Label>
        <Input
          id={`date-${entry.id}`}
          type="date"
          value={date}
          disabled={readOnly}
          onChange={event => setDate(event.target.value)}
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">{t('status')}</Label>
        <Select value={status} disabled={readOnly} onValueChange={value => setStatus(value as AccountingStatus)}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {ACCOUNTING_STATUSES.map(option => (
              <SelectItem
                key={option}
                value={option}
                disabled={option === 'paid' && trimmedAmount === '' && status !== 'paid'}
                title={option === 'paid' && trimmedAmount === '' ? t('tables.paidNeedsAmount') : undefined}
              >
                {t(option)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {paidWithoutAmount && (
          <p role="alert" className="text-xs text-destructive">{t('cardBox.paidNeedsAmount')}</p>
        )}
      </div>
      <Button size="sm" className="w-full" disabled={readOnly || isSaving || date === '' || paidWithoutAmount} onClick={save}>
        {isSaving && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
        {t('save')}
      </Button>
    </div>
  )
}
