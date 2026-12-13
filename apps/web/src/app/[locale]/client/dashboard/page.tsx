'use client'

import { useEffect, useMemo } from 'react'
import { useSession } from 'next-auth/react'
import { CheckCircle2, Clock, TrendingUp } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Eyebrow } from '@/components/brand/eyebrow'
import { KpiTile } from '@/components/dashboard/kpi-tile'
import { PageHeader } from '@/components/shell/page-header'
import { GlassCard } from '@/components/ui/glass-card'
import { Stagger, StaggerItem } from '@/components/ui/reveal'
import { useClientPortalData } from '@/hooks/use-client-portal-data'
import { useFormat } from '@/hooks/use-format'
import { isProjectDone, nextDueProject } from '@/lib/client-portal'
import { loginPath } from '@/lib/routes'
import { useRouter } from '@/lib/navigation'

function PortalSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="mx-auto max-w-6xl space-y-6 px-3 py-8 sm:px-6">
      <div className="h-24 animate-pulse rounded-card bg-glass-fill" />
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((key) => (
          <div key={key} className="h-32 animate-pulse rounded-card bg-glass-fill" />
        ))}
      </div>
    </div>
  )
}

/** Client portal overview: greeting, KPIs and next due. */
export default function ClientOverviewPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const t = useTranslations('dashboard')
  const tPortal = useTranslations('clientPortal')
  const tShell = useTranslations('shell')
  const tCommon = useTranslations('common')
  const format = useFormat()
  const { projects, loading } = useClientPortalData()
  const nextDue = useMemo(() => nextDueProject(projects), [projects])

  useEffect(() => {
    if (status === 'unauthenticated') router.push(loginPath())
  }, [status, router])

  if (status === 'loading' || loading) {
    return <PortalSkeleton label={tCommon('loading')} />
  }
  const user = session?.user
  if (!user) return null

  const completedProjects = projects.filter(isProjectDone).length
  const activeProjects = projects.length - completedProjects

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-3 pb-16 pt-2 sm:px-6">
      <PageHeader title={tShell('nav.dashboard')} />
      <Stagger>
        <StaggerItem>
          <header className="mb-2">
            <Eyebrow className="mb-2">{tPortal('title')}</Eyebrow>
            <h1 className="type-display break-words text-foreground">{tPortal('greeting', { name: user.name ?? '' })}</h1>
            <p className="mt-2 max-w-xl text-foreground-2">{tPortal('welcome')}</p>
          </header>
        </StaggerItem>
        <StaggerItem>
          <div className="grid gap-4 sm:grid-cols-3">
            <KpiTile
              label={t('activeProjects')}
              value={activeProjects}
              ready
              hint={tPortal('activeHint')}
              icon={TrendingUp}
              tone="brand"
              className="min-h-0"
            />
            <KpiTile
              label={tPortal('completed')}
              value={completedProjects}
              ready
              hint={tPortal('completedHint')}
              icon={CheckCircle2}
              tone="cool"
              className="min-h-0"
            />
            <GlassCard variant="raised" className="flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <p className="type-eyebrow text-foreground-3">{tPortal('nextDue')}</p>
                <span
                  aria-hidden
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-inner bg-gradient-warm text-primary-foreground shadow-layered"
                >
                  <Clock className="size-4" />
                </span>
              </div>
              {nextDue?.dueDate ? (
                <>
                  <p className="type-stat mt-3 text-foreground">{format.dayMonth(new Date(nextDue.dueDate))}</p>
                  <p className="type-small mt-1.5 truncate text-foreground-3">{nextDue.title}</p>
                </>
              ) : (
                <>
                  <p className="type-stat mt-3 text-foreground">–</p>
                  <p className="type-small mt-1.5 text-foreground-3">{tPortal('noDue')}</p>
                </>
              )}
            </GlassCard>
          </div>
        </StaggerItem>
      </Stagger>
    </div>
  )
}
