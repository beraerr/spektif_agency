'use client'

import { useEffect, useMemo } from 'react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { MonthCalendar } from '@/components/calendar/month-calendar'
import { PageHeader } from '@/components/shell/page-header'
import { useClientPortalData } from '@/hooks/use-client-portal-data'
import { useNow } from '@/hooks/use-now'
import { clientCardEntries } from '@/lib/calendar'
import { loginPath } from '@/lib/routes'
import { useRouter } from '@/lib/navigation'

export default function ClientCalendarPage() {
  const { status } = useSession()
  const router = useRouter()
  const tPortal = useTranslations('clientPortal')
  const tCommon = useTranslations('common')
  const { projects, workLog, loading } = useClientPortalData()
  const now = useNow()
  const dueEntries = useMemo(
    () => clientCardEntries([...projects, ...workLog], { now }),
    [projects, workLog, now]
  )

  useEffect(() => {
    if (status === 'unauthenticated') router.push(loginPath())
  }, [status, router])

  if (status === 'loading' || loading) {
    return <p role="status" className="type-small p-8 text-center text-foreground-3">{tCommon('loading')}</p>
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-3 pb-16 pt-2 sm:px-6">
      <PageHeader title={tPortal('nav.calendar')} />
      {dueEntries.length === 0 ? (
        <p className="type-small text-foreground-3">{tPortal('calendarEmpty')}</p>
      ) : null}
      <MonthCalendar entries={dueEntries} maxVisible={2} />
    </div>
  )
}
