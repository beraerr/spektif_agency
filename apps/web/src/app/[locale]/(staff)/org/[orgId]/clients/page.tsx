'use client'

import { useParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { ClientsView } from '@/components/boards/clients-view'
import { PageHeader } from '@/components/shell/page-header'

/** Client management: administrators only (the backend enforces it as well). */
export default function ClientsPage() {
  const params = useParams<{ orgId: string }>()
  const t = useTranslations('clients')
  const tShell = useTranslations('shell')
  const { data: session } = useSession()

  if (!session) return null
  const allowed = session.user.role.toLowerCase().trim() === 'admin' && session.user.organizationId === params.orgId

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-10 pt-2 sm:px-6">
      <PageHeader title={tShell('nav.clients')} />
      {allowed ? (
        <ClientsView session={session} />
      ) : (
        <p role="alert" className="type-small py-16 text-center text-foreground-2">{t('forbidden')}</p>
      )}
    </div>
  )
}
