'use client'

import { useParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { ArrowLeft, Printer } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { EmptyState } from '@/components/brand/empty-state'
import { Button } from '@/components/ui/button'
import { GlassCard } from '@/components/ui/glass-card'
import { useClientInvoice } from '@/hooks/use-client-invoice'
import { useErrorMessage } from '@/hooks/use-error-message'
import { useFormat } from '@/hooks/use-format'
import { Link } from '@/lib/navigation'

export default function InvoiceReceiptPage() {
  const params = useParams<{ id: string }>()
  const t = useTranslations('clientPortal.receipt')
  const tCommon = useTranslations('common')
  const format = useFormat()
  const errorMessage = useErrorMessage()
  const { data: session } = useSession()
  const { status, invoice, error, reload } = useClientInvoice(params.id)

  let content
  if (status === 'loading') {
    content = <div role="status" aria-label={tCommon('loading')} className="h-72 animate-pulse rounded-card bg-glass-fill" />
  } else if (status === 'error') {
    content = (
      <GlassCard className="space-y-4 p-6">
        <p role="alert" className="text-foreground">{errorMessage(error)}</p>
        <Button onClick={reload}>{t('retry')}</Button>
      </GlassCard>
    )
  } else if (status === 'notFound' || !invoice) {
    content = (
      <GlassCard>
        <EmptyState illustration="activity" title={t('notFound')} description={t('notFoundHint')} />
      </GlassCard>
    )
  } else if (invoice.status !== 'paid' || invoice.amount === null || !invoice.paidAt) {
    content = (
      <GlassCard className="space-y-4 p-6">
        <p className="text-foreground">{t('notPaid')}</p>
        <Button asChild>
          <Link href={`/client/invoices/${invoice.id}/pay`}>{t('payNow')}</Link>
        </Button>
      </GlassCard>
    )
  } else {
    const rows: [string, string][] = [
      [t('invoice'), invoice.title],
      [t('client'), session?.user.name ?? ''],
      [t('invoiceDate'), invoice.date ? format.date(invoice.date) : '–'],
      [t('paidOn'), format.dateTime(invoice.paidAt)],
      [
        t('method'),
        invoice.paymentMethod === 'card_demo' && invoice.last4
          ? t('methodCard', { last4: invoice.last4 })
          : t('methodRecorded'),
      ],
      [t('reference'), invoice.id],
    ]
    content = (
      <GlassCard variant="raised" className="p-6 print:border print:border-black print:bg-white print:text-black print:shadow-none">
        <p className="type-eyebrow text-foreground-3 print:text-black">{t('demoNotice')}</p>
        <p className="type-stat mt-3 text-foreground print:text-black">{format.currency(invoice.amount, invoice.currency)}</p>
        <dl className="mt-5 divide-y divide-hairline text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-2.5">
              <dt className="text-foreground-3 print:text-black">{label}</dt>
              <dd className="break-all text-right font-medium text-foreground print:text-black">{value}</dd>
            </div>
          ))}
        </dl>
      </GlassCard>
    )
  }

  return (
    <div className="mx-auto max-w-xl px-3 pb-16 pt-6 sm:px-6 sm:pt-8">
      <div className="mb-4 flex items-center justify-between gap-3 print:hidden">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link href="/client/dashboard#payments">
            <ArrowLeft aria-hidden className="size-4" />
            {t('back')}
          </Link>
        </Button>
        {status === 'ready' && invoice?.status === 'paid' ? (
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer aria-hidden className="size-4" />
            {t('print')}
          </Button>
        ) : null}
      </div>
      <h1 className="type-display mb-6 text-foreground print:text-black">{t('title')}</h1>
      {content}
    </div>
  )
}
