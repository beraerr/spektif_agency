'use client'

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { useTranslations } from 'next-intl'
import { useFormat } from '@/hooks/use-format'
import { Link } from '@/lib/navigation'
import { ChevronDown, ChevronRight, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { CountUp } from '@/components/ui/count-up'
import { GlassCard } from '@/components/ui/glass-card'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { apiClient, ApiError } from '@/lib/api'
import { useErrorMessage } from '@/hooks/use-error-message'
import { boardPath } from '@/lib/routes'
import {
  currentPeriod,
  entryDate,
  isInPeriod,
  monthlyPayroll,
  payrollMonths,
  summarize,
  type CurrencyTotals,
  type MonthRef,
  type Period
} from '@/lib/accounting'
import { incomeExpenseSeries } from '@/lib/accounting-chart'

const IncomeExpenseChart = dynamic(
  () => import('@/components/accounting/income-expense-chart').then(mod => ({ default: mod.IncomeExpenseChart })),
  { ssr: false, loading: () => <div className="h-64 animate-pulse rounded-card bg-glass-fill" /> }
)
import { EntryDialog, type ManualEntryValues } from '@/components/accounting/entry-dialog'
import type { AccountingEntry, AccountingType, PayrollEmployee } from '@/types/api'
import { CURRENCIES, type Currency } from '@/types/board'

interface AccountingSectionProps {
  organizationId: string
}

type LoadError = 'forbidden' | 'failed'
type PeriodKind = Period['kind']
const ALL = 'all'
/** Rows rendered per table before "show more": a long year would otherwise put thousands of rows in the DOM. */
const ROW_LIMIT = 100

const monthInputValue = (period: Period): string =>
  period.kind === 'month' ? `${period.year}-${String(period.month).padStart(2, '0')}` : ''

/** The accounting section of the admin panel: KPIs, income and expense tables for a period. */
export function AccountingSection({ organizationId }: AccountingSectionProps) {
  const t = useTranslations('accounting')
  const format = useFormat()
  const errorMessage = useErrorMessage()
  const now = useMemo(() => new Date(), [])

  const [entries, setEntries] = useState<AccountingEntry[]>([])
  const [employees, setEmployees] = useState<PayrollEmployee[]>([])
  const [baseCurrency, setBaseCurrency] = useState<Currency>('EUR')
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<LoadError | null>(null)

  const [period, setPeriod] = useState<Period>(() => currentPeriod(now))
  const [typeFilter, setTypeFilter] = useState<AccountingType | typeof ALL>(ALL)
  const [statusFilter, setStatusFilter] = useState<string>(ALL)
  const [sourceFilter, setSourceFilter] = useState<string>(ALL)
  const [boardFilter, setBoardFilter] = useState<string>(ALL)
  const [search, setSearch] = useState('')
  const [showRemoved, setShowRemoved] = useState(false)
  const [rowLimit, setRowLimit] = useState(ROW_LIMIT)

  const [dialog, setDialog] = useState<{ type: AccountingType; entry: AccountingEntry | null } | null>(null)
  const [entryToDelete, setEntryToDelete] = useState<AccountingEntry | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [expandedPayroll, setExpandedPayroll] = useState<string | null>(null)

  const load = useCallback(async () => {
    setIsLoading(true)
    setLoadError(null)
    try {
      const [entriesResponse, payrollResponse] = await Promise.all([
        apiClient.getAccountingEntries(organizationId),
        apiClient.getPayroll(organizationId)
      ])
      setEntries(entriesResponse.entries)
      setBaseCurrency(entriesResponse.baseCurrency)
      setEmployees(payrollResponse.employees)
    } catch (error) {
      console.error(`Failed to load the accounting data of organization ${organizationId}:`, error)
      setLoadError(error instanceof ApiError && error.status === 403 ? 'forbidden' : 'failed')
    } finally {
      setIsLoading(false)
    }
  }, [organizationId])

  useEffect(() => {
    load()
  }, [load])

  // KPIs follow the period only (not the table filters) and are derived from the entries, so they update instantly.
  const summary = useMemo(() => summarize(entries, employees, period, now), [entries, employees, period, now])
  const chartPoints = useMemo(
    () => incomeExpenseSeries(entries, employees, period, now, baseCurrency),
    [entries, employees, period, now, baseCurrency]
  )
  const months = useMemo(() => payrollMonths(period, entries, now), [period, entries, now])

  const years = useMemo(() => {
    const first = entries.reduce((min, entry) => {
      const date = entryDate(entry)
      return date ? Math.min(min, date.getFullYear()) : min
    }, now.getFullYear())
    return Array.from({ length: now.getFullYear() - first + 1 }, (_, index) => now.getFullYear() - index)
  }, [entries, now])

  const boards = useMemo(() => {
    const byId = new Map<string, string>()
    entries.forEach(entry => {
      if (entry.boardId) byId.set(entry.boardId, entry.boardTitle ?? entry.boardId)
    })
    return Array.from(byId, ([id, title]) => ({ id, title }))
  }, [entries])

  const visibleEntries = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return entries
      .filter(entry => {
        const date = entryDate(entry)
        if (!date || !isInPeriod(date, period)) return false
        if (entry.removed && !showRemoved) return false
        if (statusFilter !== ALL && entry.status !== statusFilter) return false
        if (sourceFilter !== ALL && entry.source !== sourceFilter) return false
        if (boardFilter !== ALL && entry.boardId !== boardFilter) return false
        if (needle && !entry.title.toLowerCase().includes(needle)) return false
        return true
      })
      .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  }, [entries, period, showRemoved, statusFilter, sourceFilter, boardFilter, search])

  const incomeEntries = visibleEntries.filter(entry => entry.type === 'income')
  const expenseEntries = visibleEntries.filter(entry => entry.type === 'expense')

  const payrollLabel = t('tables.payroll')
  // Payroll rows are derived rows: they only fit filters that do not narrow to something they are not.
  const showPayrollRows = employees.length > 0
    && statusFilter === ALL && sourceFilter === ALL && boardFilter === ALL
    && (search.trim() === '' || payrollLabel.toLowerCase().includes(search.trim().toLowerCase()))

  const replaceEntry = (updated: AccountingEntry) =>
    setEntries(current => current.map(entry => entry.id === updated.id ? updated : entry))

  /** Marks an entry as paid / pending right away and rolls back with an error toast when the request fails. */
  const togglePaid = async (entry: AccountingEntry, paid: boolean) => {
    const previous = entry
    replaceEntry({ ...entry, status: paid ? 'paid' : 'pending' })
    try {
      await apiClient.updateAccountingEntry(organizationId, entry.id, { status: paid ? 'paid' : 'pending' })
    } catch (error) {
      console.error(`Failed to change the status of accounting entry ${entry.id}:`, error)
      replaceEntry(previous)
      toast.error(errorMessage(error))
    }
  }

  const submitEntry = async (values: ManualEntryValues) => {
    if (!dialog) return
    const fields = { ...values, note: values.note === '' ? undefined : values.note }
    if (dialog.entry) {
      const updated = await apiClient.updateAccountingEntry(organizationId, dialog.entry.id, {
        ...fields,
        note: values.note === '' ? null : values.note
      })
      replaceEntry(updated)
    } else {
      const created = await apiClient.createAccountingEntry(organizationId, fields)
      setEntries(current => [created, ...current])
    }
    toast.success(t('messages.saved'))
    setDialog(null)
  }

  const confirmDelete = async () => {
    if (!entryToDelete) return
    setIsDeleting(true)
    try {
      await apiClient.deleteAccountingEntry(organizationId, entryToDelete.id)
      setEntries(current => current.filter(entry => entry.id !== entryToDelete.id))
      setEntryToDelete(null)
      toast.success(t('messages.deleted'))
    } catch (error) {
      console.error(`Failed to delete accounting entry ${entryToDelete.id}:`, error)
      toast.error(t('messages.deleteFailed'))
    } finally {
      setIsDeleting(false)
    }
  }

  const changePeriodKind = (kind: PeriodKind) => {
    if (kind === 'month') setPeriod(currentPeriod(now))
    else if (kind === 'year') setPeriod({ kind: 'year', year: now.getFullYear() })
    else setPeriod({ kind: 'all' })
  }

  const changeMonth = (value: string) => {
    const [year, month] = value.split('-').map(Number)
    if (year && month) setPeriod({ kind: 'month', year, month })
  }

  const monthLabel = (month: MonthRef) =>
    format.monthYear(new Date(month.year, month.month - 1, 1))

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="mr-2 size-5 animate-spin" />
        <span role="status" className="text-sm text-foreground-3">{t('loading')}</span>
      </div>
    )
  }

  if (loadError) {
    return (
      <div role="alert" className="space-y-3 py-16 text-center">
        <p className="text-sm text-brand-error">{t(loadError === 'forbidden' ? 'forbidden' : 'loadFailed')}</p>
        {loadError === 'failed' && <Button variant="outline" size="sm" onClick={load}>{t('retry')}</Button>}
      </div>
    )
  }

  const kpis: { key: string; label: string; totals: CurrencyTotals; gradient: string }[] = [
    { key: 'incomePaid', label: t('kpi.incomePaid'), totals: summary.incomePaid, gradient: 'var(--gradient-brand)' },
    { key: 'incomePending', label: t('kpi.incomePending'), totals: summary.incomePending, gradient: 'var(--gradient-cool)' },
    { key: 'expenses', label: t('kpi.expenses'), totals: summary.expenses, gradient: 'var(--gradient-warm)' },
    { key: 'payroll', label: t('kpi.payroll'), totals: summary.payroll, gradient: 'var(--gradient-warm)' },
    { key: 'net', label: t('kpi.net'), totals: summary.net, gradient: 'var(--gradient-brand)' }
  ]

  const renderAmount = (entry: AccountingEntry) =>
    entry.amount === null
      ? <Chip tone="warning">{t('tables.amountMissing')}</Chip>
      : format.currency(entry.amount, entry.currency)

  const renderEntryRows = (rows: AccountingEntry[]) => rows.map(entry => (
    <tr key={entry.id} className={`border-b border-hairline transition-colors last:border-0 hover:bg-glass-hover ${entry.removed ? 'opacity-60' : ''}`}>
      <td className="py-2 pr-4 whitespace-nowrap">
        {entry.date ? format.date(entry.date) : '—'}
      </td>
      <td className="py-2 pr-4">
        <span className={entry.removed ? 'line-through' : ''}>{entry.title}</span>
        {entry.removed && <Chip className="ml-2">{t('tables.removed')}</Chip>}
        {entry.note && <p className="text-xs text-foreground-3">{entry.note}</p>}
        {entry.paymentMethod === 'card_demo' && entry.last4 && entry.paidAt && (
          <p className="text-xs text-foreground-3">{t('tables.paidByCard', { last4: entry.last4, date: format.date(entry.paidAt) })}</p>
        )}
      </td>
      <td className="py-2 pr-4">
        {entry.source === 'card' && entry.boardId && entry.cardId ? (
          <Link
            href={`${boardPath(organizationId, entry.boardId)}?card=${entry.cardId}`}
            className="text-accent-text underline-offset-2 hover:underline"
          >
            {entry.boardTitle ?? entry.boardId}
          </Link>
        ) : (
          <span className="text-foreground-3">{t('tables.manual')}</span>
        )}
      </td>
      <td className="py-2 pr-4 text-right whitespace-nowrap">{renderAmount(entry)}</td>
      <td className="py-2 pr-4 text-center">
        {/* A disabled control gets no hover events, so the hint sits on a wrapper. */}
        <span className="inline-flex items-center gap-2" title={entry.amount === null && !entry.removed ? t('tables.paidNeedsAmount') : undefined}>
          <Checkbox
            aria-label={t('paid')}
            checked={entry.status === 'paid'}
            disabled={entry.removed || entry.amount === null}
            onCheckedChange={checked => togglePaid(entry, checked === true)}
          />
          <Chip tone={entry.status === 'paid' ? 'success' : 'neutral'}>{t(entry.status === 'paid' ? 'paid' : 'pending')}</Chip>
        </span>
      </td>
      <td className="py-2 text-right whitespace-nowrap">
        {entry.source === 'manual' && (
          <>
            <Button variant="ghost" size="icon" aria-label={t('edit')} onClick={() => setDialog({ type: entry.type, entry })}>
              <Pencil />
            </Button>
            <Button variant="ghost" size="icon" aria-label={t('delete')} onClick={() => setEntryToDelete(entry)}>
              <Trash2 />
            </Button>
          </>
        )}
      </td>
    </tr>
  ))

  const renderPayrollRows = () => {
    const perMonth = monthlyPayroll(employees)
    return [...months].reverse().map(month => {
      const key = `${month.year}-${month.month}`
      const expanded = expandedPayroll === key
      return (
        <Fragment key={`payroll-${key}`}>
          <tr className="border-b border-hairline bg-glass-hover">
            <td className="py-2 pr-4 whitespace-nowrap">{monthLabel(month)}</td>
            <td className="py-2 pr-4">
              <button
                type="button"
                className="flex items-center gap-1 font-medium"
                aria-expanded={expanded}
                onClick={() => setExpandedPayroll(expanded ? null : key)}
              >
                {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                {payrollLabel}
                <span className="text-xs font-normal text-foreground-3">
                  ({t('tables.employees', { count: employees.length })})
                </span>
              </button>
            </td>
            <td className="py-2 pr-4 text-foreground-3">{t('tables.payrollSource')}</td>
            <td className="py-2 pr-4 text-right whitespace-nowrap">
              {CURRENCIES.flatMap(currency => {
                const cents = perMonth[currency]
                return cents === undefined ? [] : [<div key={currency}>{format.currency(cents / 100, currency)}</div>]
              })}
            </td>
            <td />
            <td />
          </tr>
          {expanded && employees.map(employee => (
            <tr key={`${key}-${employee.id}`} className="border-b border-hairline text-foreground-3">
              <td />
              <td className="py-1 pr-4 pl-6">
                {employee.name} {employee.surname}
                <span className="ml-2 text-xs">{employee.position}</span>
              </td>
              <td />
              <td className="py-1 pr-4 text-right whitespace-nowrap">
                {format.currency(employee.salary.amount, employee.salary.currency)}
              </td>
              <td />
              <td />
            </tr>
          ))}
        </Fragment>
      )
    })
  }

  const tableHead = (
    <thead>
      <tr className="border-b border-hairline text-left">
        <th className="type-eyebrow sticky top-0 z-10 bg-background py-2 pr-4 text-foreground-3">{t('date')}</th>
        <th className="type-eyebrow sticky top-0 z-10 bg-background py-2 pr-4 text-foreground-3">{t('titleLabel')}</th>
        <th className="type-eyebrow sticky top-0 z-10 bg-background py-2 pr-4 text-foreground-3">{t('tables.source')}</th>
        <th className="type-eyebrow sticky top-0 z-10 bg-background py-2 pr-4 text-right text-foreground-3">{t('amount')}</th>
        <th className="type-eyebrow sticky top-0 z-10 bg-background py-2 pr-4 text-center text-foreground-3">{t('paid')}</th>
        <th className="sticky top-0 z-10 bg-background py-2" />
      </tr>
    </thead>
  )

  const showMore = (total: number) => total > rowLimit && (
    <div className="pt-3 text-center">
      <Button variant="outline" size="sm" onClick={() => setRowLimit(current => current + ROW_LIMIT)}>
        {t('tables.showMore', { shown: rowLimit, total })}
      </Button>
    </div>
  )

  const incomeVisible = typeFilter !== 'expense'
  const expensesVisible = typeFilter !== 'income'

  return (
    <div className="space-y-6">
      {/* Period */}
      <div className="flex flex-wrap items-center gap-3">
        <span className="type-small text-foreground-3">{t('period.label')}</span>
        <Select value={period.kind} onValueChange={value => changePeriodKind(value as PeriodKind)}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="month">{t('period.month')}</SelectItem>
            <SelectItem value="year">{t('period.year')}</SelectItem>
            <SelectItem value="all">{t('period.all')}</SelectItem>
          </SelectContent>
        </Select>
        {period.kind === 'month' && (
          <Input
            type="month"
            className="w-44"
            aria-label={t('period.month')}
            value={monthInputValue(period)}
            onChange={event => changeMonth(event.target.value)}
          />
        )}
        {period.kind === 'year' && (
          <Select value={String(period.year)} onValueChange={value => setPeriod({ kind: 'year', year: Number(value) })}>
            <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
            <SelectContent>
              {years.map(year => <SelectItem key={year} value={String(year)}>{year}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        <div className="ml-auto flex gap-2">
          <Button onClick={() => setDialog({ type: 'income', entry: null })}>
            <Plus />{t('actions.addIncome')}
          </Button>
          <Button variant="outline" onClick={() => setDialog({ type: 'expense', entry: null })}>
            <Plus />{t('actions.addExpense')}
          </Button>
        </div>
      </div>

      {/* KPIs: base currency first, other currencies as separate lines (never converted) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
        {kpis.map(kpi => {
          const others = CURRENCIES.filter(currency => currency !== baseCurrency && (kpi.totals[currency] ?? 0) !== 0)
          return (
            <GlassCard key={kpi.key} variant="raised" className="relative overflow-hidden p-5" data-testid={`kpi-${kpi.key}`}>
              <span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ background: kpi.gradient }} />
              <p className="type-eyebrow text-foreground-3">{kpi.label}</p>
              <CountUp
                className="type-stat mt-2 block text-foreground"
                value={kpi.totals[baseCurrency] ?? 0}
                render={cents => format.currency(cents / 100, baseCurrency)}
              />
              {others.map(currency => {
                const cents = kpi.totals[currency] ?? 0
                return (
                  <p key={currency} className="mt-1 text-xs text-foreground-3">
                    {cents < 0 ? '−' : '+'} {format.currency(Math.abs(cents) / 100, currency, 'code')}
                  </p>
                )
              })}
            </GlassCard>
          )
        })}
      </div>

      <IncomeExpenseChart points={chartPoints} period={period} currency={baseCurrency} />

      {/* Filters */}
      <GlassCard className="flex flex-wrap items-center gap-3 p-3">
        <Input
          className="w-56"
          placeholder={t('filters.search')}
          aria-label={t('filters.search')}
          value={search}
          onChange={event => setSearch(event.target.value)}
        />
        <Select value={typeFilter} onValueChange={value => setTypeFilter(value as AccountingType | typeof ALL)}>
          <SelectTrigger className="w-36" aria-label={t('type')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t('filters.allTypes')}</SelectItem>
            <SelectItem value="income">{t('income')}</SelectItem>
            <SelectItem value="expense">{t('expense')}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-36" aria-label={t('status')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t('filters.allStatuses')}</SelectItem>
            <SelectItem value="pending">{t('pending')}</SelectItem>
            <SelectItem value="paid">{t('paid')}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={sourceFilter} onValueChange={setSourceFilter}>
          <SelectTrigger className="w-36" aria-label={t('tables.source')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t('filters.allSources')}</SelectItem>
            <SelectItem value="card">{t('filters.sourceCard')}</SelectItem>
            <SelectItem value="manual">{t('tables.manual')}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={boardFilter} onValueChange={setBoardFilter}>
          <SelectTrigger className="w-44" aria-label={t('filters.board')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t('filters.allBoards')}</SelectItem>
            {boards.map(board => <SelectItem key={board.id} value={board.id}>{board.title}</SelectItem>)}
          </SelectContent>
        </Select>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={showRemoved} onCheckedChange={checked => setShowRemoved(checked === true)} />
          {t('filters.showRemoved')}
        </label>
      </GlassCard>

      {incomeVisible && (
        <GlassCard className="p-5">
          <h2 className="type-title mb-3 text-foreground">{t('tables.incomeTitle')}</h2>
          <div>
            {incomeEntries.length === 0 ? (
              <p className="py-6 text-center text-sm text-foreground-3">{t('tables.emptyIncome')}</p>
            ) : (
              <div className="max-h-[32rem] overflow-auto">
                <table className="w-full text-sm">
                  {tableHead}
                  <tbody>{renderEntryRows(incomeEntries.slice(0, rowLimit))}</tbody>
                </table>
                {showMore(incomeEntries.length)}
              </div>
            )}
          </div>
        </GlassCard>
      )}

      {expensesVisible && (
        <GlassCard className="p-5">
          <h2 className="type-title mb-3 text-foreground">{t('tables.expenseTitle')}</h2>
          <div>
            {expenseEntries.length === 0 && !showPayrollRows ? (
              <p className="py-6 text-center text-sm text-foreground-3">{t('tables.emptyExpense')}</p>
            ) : (
              <div className="max-h-[32rem] overflow-auto">
                <table className="w-full text-sm">
                  {tableHead}
                  <tbody>
                    {showPayrollRows && renderPayrollRows()}
                    {renderEntryRows(expenseEntries.slice(0, rowLimit))}
                  </tbody>
                </table>
                {showMore(expenseEntries.length)}
              </div>
            )}
          </div>
        </GlassCard>
      )}

      <EntryDialog
        open={dialog !== null}
        type={dialog?.type ?? 'income'}
        entry={dialog?.entry ?? null}
        baseCurrency={baseCurrency}
        onClose={() => setDialog(null)}
        onSubmit={submitEntry}
      />

      <Dialog open={entryToDelete !== null} onOpenChange={open => { if (!open) setEntryToDelete(null) }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('deleteDialog.title')}</DialogTitle>
            <DialogDescription>{t('deleteDialog.description', { title: entryToDelete?.title ?? '' })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEntryToDelete(null)} disabled={isDeleting}>{t('cancel')}</Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={isDeleting}>
              {isDeleting && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {t('delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
