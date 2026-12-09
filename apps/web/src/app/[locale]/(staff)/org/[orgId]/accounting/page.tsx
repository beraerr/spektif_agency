'use client'

import { useParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { AccountingSection } from '@/components/accounting/accounting-section'
import { PageHeader } from '@/components/shell/page-header'
import { canAccessAccounting } from '@/lib/permissions'

export default function AccountingPage() {
  const params = useParams()
  const orgId = params.orgId as string
  const t = useTranslations('accounting')
  const { data: session, status } = useSession()

  if (status === 'loading') {
    return (
      <div className="flex justify-center py-24">
        <div className="size-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    )
  }

  // The backend refuses everyone else as well; this only avoids showing an empty page.
  const allowed = canAccessAccounting(session?.user) && session?.user?.organizationId === orgId

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-10 pt-2 sm:px-6">
      <PageHeader title={t('title')} />
      <p className="type-body mb-6 text-foreground-2">{t('description')}</p>
      {allowed ? (
        <AccountingSection organizationId={orgId} />
      ) : (
        <p role="alert" className="type-small py-16 text-center text-destructive">{t('forbidden')}</p>
      )}
    </div>
  )
}
