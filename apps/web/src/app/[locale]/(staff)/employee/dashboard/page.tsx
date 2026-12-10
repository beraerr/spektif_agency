'use client'

import { useMemo } from 'react'
import { useSession } from 'next-auth/react'
import { CalendarClock, CheckCircle2, Clock, Hourglass, Briefcase } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { EmptyState } from '@/components/brand/empty-state'
import { BoardsGrid } from '@/components/dashboard/boards-grid'
import { DeadlinesPanel } from '@/components/dashboard/deadlines-panel'
import { DashboardGreeting } from '@/components/dashboard/greeting'
import { KpiTile } from '@/components/dashboard/kpi-tile'
import { PageHeader } from '@/components/shell/page-header'
import { Chip, type ChipTone } from '@/components/ui/chip'
import { GlassCard } from '@/components/ui/glass-card'
import { Stagger, StaggerItem } from '@/components/ui/reveal'
import { useLiveBoards } from '@/contexts/live-boards-context'
import { useFormat } from '@/hooks/use-format'
import { useNow } from '@/hooks/use-now'
import { dueCountsPerDay, overdueCount } from '@/lib/dashboard-metrics'
import { Link } from '@/lib/navigation'
import { boardPath } from '@/lib/routes'

const DUE_WINDOW_DAYS = 14

type TaskStatus = 'pending' | 'in_progress' | 'completed'

interface Task {
  id: string
  title: string
  dueDate: string
  status: TaskStatus
  boardName: string
  boardId: string
}

const STATUS_TONE: Record<TaskStatus, ChipTone> = { pending: 'warning', in_progress: 'info', completed: 'success' }

/** The dashboard of staff who are not administrators: their boards, tasks and deadlines, live. */
export default function EmployeeDashboardPage() {
  const { data: session } = useSession()
  const t = useTranslations('dashboard')
  const tShell = useTranslations('shell')
  const tEmployee = useTranslations('employeeDashboard')
  const format = useFormat()
  const now = useNow()
  const { boards, status } = useLiveBoards({ withContent: true })
  const user = session?.user
  const userId = user?.id
  const ready = status === 'ready'

  // The cards the user is a member of, from the live boards.
  const tasks = useMemo(() => {
    const result: Task[] = []
    if (!userId) return result
    for (const board of boards) {
      for (const list of board.lists) {
        for (const card of list.cards) {
          if (!card.memberIds.includes(userId)) continue
          result.push({
            id: card.id,
            title: card.title,
            dueDate: card.dueDate ?? '',
            status: list.isDone || card.status === 'done' ? 'completed' : card.status === 'in_progress' ? 'in_progress' : 'pending',
            boardName: board.title,
            boardId: board.id,
          })
        }
      }
    }
    return result
  }, [boards, userId])

  const scope = useMemo(() => ({ userId: userId ?? '', isAdmin: false }), [userId])
  const perDay = useMemo(
    () => dueCountsPerDay(boards, scope, now, DUE_WINDOW_DAYS).map((bucket) => ({ label: format.dayMonth(bucket.start), value: bucket.count })),
    [boards, scope, now, format]
  )
  const overdue = useMemo(() => overdueCount(boards, scope, now), [boards, scope, now])

  if (!user) return null

  const count = (state: TaskStatus) => tasks.filter((task) => task.status === state).length
  const failed = status === 'no-access' || status === 'error' ? t('kpi.unavailable') : undefined
  const statusLabels: Record<TaskStatus, string> = {
    pending: tEmployee('status.pending'),
    in_progress: tEmployee('status.in_progress'),
    completed: tEmployee('status.completed'),
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-10 pt-2 sm:px-6">
      <PageHeader title={tShell('nav.dashboard')} />
      <Stagger className="space-y-8">
        <StaggerItem>
          <DashboardGreeting name={user.name?.split(' ')[0] ?? ''} subtitle={t('subtitleEmployee')} />
        </StaggerItem>

        <StaggerItem className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiTile
            label={tEmployee('pending')}
            hint={t('kpi.mine.hint', { days: DUE_WINDOW_DAYS })}
            icon={Clock}
            value={count('pending')}
            ready={ready}
            spark={perDay}
            error={failed}
          />
          <KpiTile
            label={tEmployee('inProgress')}
            hint={t('kpi.inProgress.hint')}
            icon={Briefcase}
            tone="cool"
            value={count('in_progress')}
            ready={ready}
            error={failed}
          />
          <KpiTile
            label={tEmployee('completed')}
            hint={t('kpi.completed.hint')}
            icon={CheckCircle2}
            value={count('completed')}
            ready={ready}
            error={failed}
          />
          <KpiTile
            label={t('kpi.overdue.label')}
            hint={t('kpi.overdue.mineHint')}
            icon={Hourglass}
            tone="warm"
            value={overdue}
            ready={ready}
            error={failed}
          />
        </StaggerItem>

        <StaggerItem>
          <BoardsGrid
            title={tEmployee('assignedBoards', { count: boards.length })}
            limit={6}
            canPin={false}
            emptyDescription={tEmployee('noAssignedBoards')}
          />
        </StaggerItem>

        <StaggerItem className="grid gap-6 lg:grid-cols-2">
          <DeadlinesPanel />
          <GlassCard className="p-5">
            <h2 className="type-h2 mb-4 text-foreground">{tEmployee('myTasks', { count: tasks.length })}</h2>
            {tasks.length === 0 ? (
              <EmptyState illustration="tasks" title={tEmployee('noTasks')} description={t('empty.tasks')} />
            ) : (
              <ul className="space-y-1.5">
                {tasks.map((task) => (
                  <li key={task.id}>
                    <Link
                      href={`${boardPath(user.organizationId, task.boardId)}?card=${encodeURIComponent(task.id)}`}
                      className="flex items-center justify-between gap-3 rounded-inner border border-transparent px-3 py-2.5 transition-colors hover:border-hairline hover:bg-glass-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-ui text-sm font-medium text-foreground">{task.title}</span>
                        <span className="block truncate type-small text-foreground-3">
                          {task.boardName}
                          {task.dueDate ? <> · <CalendarClock className="mb-0.5 inline size-3" aria-hidden /> {format.date(task.dueDate)}</> : null}
                        </span>
                      </span>
                      <Chip tone={STATUS_TONE[task.status]}>{statusLabels[task.status]}</Chip>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </GlassCard>
        </StaggerItem>
      </Stagger>
    </div>
  )
}
