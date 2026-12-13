'use client'

import { CalendarClock, FileText, Receipt } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { EmptyState } from '@/components/brand/empty-state'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { GlassCard } from '@/components/ui/glass-card'
import { useFormat } from '@/hooks/use-format'
import { isPayable, summarizeInvoices, type CurrencyTotals } from '@/lib/invoices'
import { Link } from '@/lib/navigation'
import type { ClientInvoice } from '@/types/api'

/** Paid against outstanding for one currency, as a two-part bar. Currencies are never added together. */
function TotalsCard({ totals }: { totals: CurrencyTotals }) {
  const t = useTranslations('clientPortal.payments')
  const format = useFormat()
  const sum = totals.paid + totals.outstanding
  const paidShare = sum === 0 ? 0 : Math.round((totals.paid / sum) * 100)
  const paid = format.currency(totals.paid, totals.currency)
  const outstanding = format.currency(totals.outstanding, totals.currency)

  return (
    <GlassCard variant="raised" className="p-5" data-testid={`payments-total-${totals.currency}`}>
      <p className="type-eyebrow text-foreground-3">{totals.currency}</p>
      {/* Stacked rows: side-by-side grid-cols-2 overlaps once amounts get long (€5,000.00). */}
      <dl className="mt-3 flex flex-col gap-3">
        <div>
          <dt className="type-small text-foreground-3">{t('paid')}</dt>
          <dd className="type-stat mt-1 text-foreground" data-testid={`payments-paid-${totals.currency}`}>
            {paid}
          </dd>
        </div>
        <div>
          <dt className="type-small text-foreground-3">{t('outstanding')}</dt>
          <dd className="type-stat mt-1 text-foreground" data-testid={`payments-outstanding-${totals.currency}`}>
            {outstanding}
          </dd>
        </div>
      </dl>
      <div
        role="img"
        aria-label={t('chartLabel', { paid, outstanding, percent: paidShare })}
        className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-foreground/10"
      >
        <span className="bg-gradient-brand" style={{ width: `${paidShare}%` }} />
        <span className="bg-gradient-warm" style={{ width: `${sum === 0 ? 0 : 100 - paidShare}%` }} />
      </div>
      <div className="type-small mt-2 flex items-center justify-between text-foreground-3">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-full bg-gradient-brand" />
          {t('paid')}
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-full bg-gradient-warm" />
          {t('outstanding')}
        </span>
      </div>
    </GlassCard>
  )
}

function InvoiceRow({ invoice }: { invoice: ClientInvoice }) {
  const t = useTranslations('clientPortal.payments')
  const format = useFormat()
  const amountMissing = invoice.amount === null

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-hairline px-4 py-3 last:border-b-0">
      <div className="min-w-0 flex-1 basis-56">
        <p className="truncate font-medium text-foreground">{invoice.title}</p>
        <p className="type-small text-foreground-3">
          {invoice.date ? format.date(invoice.date) : t('noDate')}
          {invoice.status === 'paid' && invoice.paymentMethod === 'card_demo' && invoice.last4 ? (
            <> · {t('paidWithCard', { last4: invoice.last4 })}</>
          ) : null}
        </p>
      </div>
      <p className="font-ui text-sm font-semibold tabular-nums text-foreground">
        {invoice.amount === null ? t('amountMissing') : format.currency(invoice.amount, invoice.currency)}
      </p>
      <Chip tone={invoice.status === 'paid' ? 'success' : amountMissing ? 'neutral' : 'warning'}>
        {invoice.status === 'paid' ? t('statusPaid') : amountMissing ? t('statusDraft') : t('statusPending')}
      </Chip>
      <div className="flex min-w-[7rem] justify-end">
        {isPayable(invoice) ? (
          <Button asChild size="sm">
            <Link href={`/client/invoices/${invoice.id}/pay`}>{t('pay')}</Link>
          </Button>
        ) : invoice.status === 'paid' ? (
          <Button asChild size="sm" variant="outline">
            <Link href={`/client/invoices/${invoice.id}/receipt`}>
              <Receipt aria-hidden className="size-4" />
              {t('receipt')}
            </Link>
          </Button>
        ) : null}
      </div>
    </li>
  )
}

/** What the client owes and has paid: totals per currency, the next due invoice, and every invoice with its state. */
export function PaymentsSection({ invoices }: { invoices: ClientInvoice[] }) {
  const t = useTranslations('clientPortal.payments')
  const format = useFormat()

  if (invoices.length === 0) {
    return (
      <GlassCard>
        <EmptyState illustration="activity" title={t('empty')} description={t('emptyHint')} />
      </GlassCard>
    )
  }

  const { totals, nextDue } = summarizeInvoices(invoices)

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {totals.map((row) => (
          <TotalsCard key={row.currency} totals={row} />
        ))}
        <GlassCard variant="raised" className="flex flex-col p-5">
          <div className="flex items-start justify-between gap-3">
            <p className="type-eyebrow text-foreground-3">{t('nextDue')}</p>
            <span
              aria-hidden
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-inner bg-gradient-warm text-primary-foreground shadow-layered"
            >
              <CalendarClock className="size-4" />
            </span>
          </div>
          {nextDue && nextDue.amount !== null ? (
            <>
              <p className="type-stat mt-3 text-foreground" data-testid="payments-next-due-amount">
                {format.currency(nextDue.amount, nextDue.currency)}
              </p>
              <p className="type-small mt-1.5 truncate text-foreground-3">
                {nextDue.date ? `${format.date(nextDue.date)} · ` : ''}
                {nextDue.title}
              </p>
            </>
          ) : (
            <>
              <p className="type-stat mt-3 text-foreground" data-testid="payments-next-due-amount">
                –
              </p>
              <p className="type-small mt-1.5 text-foreground-3">{t('nothingDue')}</p>
            </>
          )}
        </GlassCard>
      </div>

      <GlassCard className="overflow-hidden p-0">
        <h3 className="type-title flex items-center gap-2 border-b border-hairline px-4 py-3 text-foreground">
          <FileText aria-hidden className="size-4 text-foreground-3" />
          {t('invoices')}
        </h3>
        <ul>
          {invoices.map((invoice) => (
            <InvoiceRow key={invoice.id} invoice={invoice} />
          ))}
        </ul>
      </GlassCard>
    </div>
  )
}
