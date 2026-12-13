'use client'

import { useEffect } from 'react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { EmptyState } from '@/components/brand/empty-state'
import { WorkLogTimeline } from '@/components/client/work-log-timeline'
import { PageHeader } from '@/components/shell/page-header'
import { GlassCard } from '@/components/ui/glass-card'
import { useClientPortalData } from '@/hooks/use-client-portal-data'
import { loginPath } from '@/lib/routes'
import { useRouter } from '@/lib/navigation'

export default function ClientWorkLogPage() {
  const { status } = useSession()
  const router = useRouter()
  const tPortal = useTranslations('clientPortal')
  const tCommon = useTranslations('common')
  const { workLog, loading } = useClientPortalData()

  useEffect(() => {
    if (status === 'unauthenticated') router.push(loginPath())
  }, [status, router])

  if (status === 'loading' || loading) {
    return <p role="status" className="type-small p-8 text-center text-foreground-3">{tCommon('loading')}</p>
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-3 pb-16 pt-2 sm:px-6">
      <PageHeader title={tPortal('nav.workLog')} />
      {workLog.length === 0 ? (
        <GlassCard>
          <EmptyState illustration="activity" title={tPortal('workLogEmpty')} description={tPortal('workLogEmptyHint')} />
        </GlassCard>
      ) : (
        <WorkLogTimeline entries={workLog} />
      )}
    </div>
  )
}
