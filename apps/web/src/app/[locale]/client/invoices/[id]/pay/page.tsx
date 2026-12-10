'use client'

import { useState } from 'react'
import { useParams } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { EmptyState } from '@/components/brand/empty-state'
import { Eyebrow } from '@/components/brand/eyebrow'
import { DemoCardForm } from '@/components/client/demo-card-form'
import { Button } from '@/components/ui/button'
import { GlassCard } from '@/components/ui/glass-card'
import { useClientInvoice } from '@/hooks/use-client-invoice'
import { useErrorMessage } from '@/hooks/use-error-message'
import { useFormat } from '@/hooks/use-format'
import { apiClient } from '@/lib/api'
import { paymentRequestFor } from '@/lib/card'
import { isPayable } from '@/lib/invoices'
import { Link, useRouter } from '@/lib/navigation'

const BACK_TO_PAYMENTS = '/client/dashboard#payments'

export default function PayInvoicePage() {
  const params = useParams<{ id: string }>()
  const invoiceId = params.id
  const t = useTranslations('clientPortal.pay')
  const tCommon = useTranslations('common')
  const format = useFormat()
  const router = useRouter()
  const errorMessage = useErrorMessage()
  const { status, invoice, error, reload } = useClientInvoice(invoiceId)
  const [submitting, setSubmitting] = useState(false)

  const back = (
    <Button asChild variant="ghost" size="sm" className="-ml-2 mb-4">
      <Link href={BACK_TO_PAYMENTS}>
        <ArrowLeft aria-hidden className="size-4" />
        {t('back')}
      </Link>
    </Button>
  )

  const pay = async (cardNumber: string) => {
    setSubmitting(true)
    try {
      // Only the invoice, the last four digits and the brand leave the browser.
      await apiClient.payClientInvoiceDemo(paymentRequestFor(invoiceId, cardNumber))
      toast.success(t('success'))
      router.push(`/client/invoices/${invoiceId}/receipt`)
    } catch (payError) {
      console.error(`[invoices] Demo payment of ${invoiceId} failed:`, payError)
      toast.error(errorMessage(payError))
      setSubmitting(false)
    }
  }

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
  } else if (invoice.status === 'paid') {
    content = (
      <GlassCard className="space-y-4 p-6">
        <p className="text-foreground">{t('alreadyPaid')}</p>
        <Button asChild>
          <Link href={`/client/invoices/${invoice.id}/receipt`}>{t('viewReceipt')}</Link>
        </Button>
      </GlassCard>
    )
  } else if (!isPayable(invoice) || invoice.amount === null) {
    content = (
      <GlassCard>
        <EmptyState illustration="activity" title={t('noAmount')} description={t('noAmountHint')} />
      </GlassCard>
    )
  } else {
    const amountLabel = format.currency(invoice.amount, invoice.currency)
    content = (
      <GlassCard variant="raised" className="p-5 sm:p-6">
        <div className="mb-5 border-b border-hairline pb-4">
          <p className="type-small text-foreground-3">{invoice.date ? format.date(invoice.date) : ''}</p>
          <h2 className="type-title mt-1 break-words text-foreground">{invoice.title}</h2>
          <p className="type-stat mt-2 text-foreground">{amountLabel}</p>
        </div>
        <DemoCardForm amountLabel={amountLabel} submitting={submitting} onValid={pay} />
      </GlassCard>
    )
  }

  return (
    <div className="mx-auto max-w-xl px-3 pb-16 pt-6 sm:px-6 sm:pt-8">
      {back}
      <Eyebrow className="mb-2">{t('eyebrow')}</Eyebrow>
      <h1 className="type-display mb-6 text-foreground">{t('title')}</h1>
      {content}
    </div>
  )
}
