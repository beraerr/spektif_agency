'use client'

import { useMemo } from 'react'
import { useSession } from 'next-auth/react'
import { CalendarClock, Hourglass, Kanban, Layers } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { ActivityTimeline } from '@/components/dashboard/activity-timeline'
import { BoardsGrid } from '@/components/dashboard/boards-grid'
import { DeadlinesPanel } from '@/components/dashboard/deadlines-panel'
import { DashboardGreeting } from '@/components/dashboard/greeting'
import { KpiTile } from '@/components/dashboard/kpi-tile'
import { MoneyCard } from '@/components/dashboard/money-card'
import { PageHeader } from '@/components/shell/page-header'
import { Stagger, StaggerItem } from '@/components/ui/reveal'
import { useLiveBoards } from '@/contexts/live-boards-context'
import { useFormat } from '@/hooks/use-format'
import { useNow } from '@/hooks/use-now'
import { dueCountsPerDay, dueCountsPerWeek, openCards, overdueCount } from '@/lib/dashboard-metrics'
import ClientDashboardPage from '@/app/[locale]/client/dashboard/page'
import EmployeeDashboardPage from '@/app/[locale]/(staff)/employee/dashboard/page'

const DUE_WINDOW_DAYS = 14
const WORKLOAD_WEEKS = 8

/** `/dashboard` is the home of administrators; staff and clients who land here are shown their own dashboard. */
export default function DashboardPage() {
  const { data: session } = useSession()
  const role = session?.user.role.toLowerCase().trim()

  if (role === 'client') return <ClientDashboardPage />
  if (role === 'employee' || role === 'accountant') return <EmployeeDashboardPage />
  if (role === 'admin') return <AdminDashboard />
  return null
}

function AdminDashboard() {
  const t = useTranslations('dashboard')
  const tShell = useTranslations('shell')
  const format = useFormat()
  const now = useNow()
  const { data: session } = useSession()
  const { boards, status } = useLiveBoards({ withContent: true })
  const user = session?.user
  const ready = status === 'ready'

  const scope = useMemo(() => ({ userId: user?.id ?? '', isAdmin: true }), [user?.id])
  const perDay = useMemo(
    () => dueCountsPerDay(boards, scope, now, DUE_WINDOW_DAYS).map((bucket) => ({ label: format.dayMonth(bucket.start), value: bucket.count })),
    [boards, scope, now, format]
  )
  const perWeek = useMemo(
    () => dueCountsPerWeek(boards, scope, now, WORKLOAD_WEEKS).map((bucket) => ({ label: format.dayMonth(bucket.start), value: bucket.count })),
    [boards, scope, now, format]
  )
  const open = useMemo(() => openCards(boards, scope).length, [boards, scope])
  const overdue = useMemo(() => overdueCount(boards, scope, now), [boards, scope, now])
  const dueSoon = perDay.reduce((sum, point) => sum + point.value, 0)

  if (!user) return null
  const failed = status === 'no-access' || status === 'error' ? t('kpi.unavailable') : undefined

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-10 pt-2 sm:px-6">
      <PageHeader title={tShell('nav.dashboard')} />
      <Stagger className="space-y-8">
        <StaggerItem>
          <DashboardGreeting name={user.name?.split(' ')[0] ?? ''} subtitle={t('subtitleAdmin')} />
        </StaggerItem>

        <StaggerItem className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiTile
            label={t('kpi.boards.label')}
            hint={t('kpi.boards.hint')}
            icon={Kanban}
            value={boards.length}
            ready={ready}
            error={failed}
          />
          <KpiTile
            label={t('kpi.dueSoon.label')}
            hint={t('kpi.dueSoon.hint', { days: DUE_WINDOW_DAYS })}
            icon={CalendarClock}
            value={dueSoon}
            ready={ready}
            spark={perDay}
            error={failed}
          />
          <KpiTile
            label={t('kpi.open.label')}
            hint={t('kpi.open.hint', { weeks: WORKLOAD_WEEKS })}
            icon={Layers}
            tone="cool"
            value={open}
            ready={ready}
            spark={perWeek}
            error={failed}
          />
          <KpiTile
            label={t('kpi.overdue.label')}
            hint={t('kpi.overdue.hint')}
            icon={Hourglass}
            tone="warm"
            value={overdue}
            ready={ready}
            error={failed}
          />
        </StaggerItem>

        <StaggerItem>
          <MoneyCard organizationId={user.organizationId} />
        </StaggerItem>

        <StaggerItem>
          <BoardsGrid title={t('boardsTitle')} limit={6} canPin emptyDescription={t('empty.boardsAdmin')} />
        </StaggerItem>

        <StaggerItem className="grid gap-6 lg:grid-cols-2">
          <DeadlinesPanel />
          <ActivityTimeline />
        </StaggerItem>
      </Stagger>
    </div>
  )
}
