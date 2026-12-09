'use client'

import { LayoutGroup, motion, AnimatePresence } from 'motion/react'
import { useTranslations } from 'next-intl'
import { EmptyState } from '@/components/brand/empty-state'
import { Button } from '@/components/ui/button'
import { Chip, type ChipTone } from '@/components/ui/chip'
import { GlassCard } from '@/components/ui/glass-card'
import { useDeadlines } from '@/hooks/use-deadlines'
import { useFormat } from '@/hooks/use-format'
import { useNow } from '@/hooks/use-now'
import { useSession } from 'next-auth/react'
import { groupDeadlines, type DeadlineGroupId } from '@/lib/dashboard-metrics'
import { Link } from '@/lib/navigation'
import { boardPath } from '@/lib/routes'

const WINDOW_DAYS = 7
const GROUP_TONE: Record<DeadlineGroupId, ChipTone> = {
  overdue: 'danger',
  today: 'warning',
  tomorrow: 'info',
  week: 'success',
}

/** Deadlines of the next seven days (and overdue ones), grouped; cards move between groups as time passes or dates change. */
export function DeadlinesPanel() {
  const t = useTranslations('dashboard')
  const format = useFormat()
  const { data: session } = useSession()
  const organizationId = session?.user.organizationId
  const now = useNow()
  const { deadlines, loading, error, retry } = useDeadlines(WINDOW_DAYS)
  const groups = groupDeadlines(deadlines, now)

  const groupLabels: Record<DeadlineGroupId, string> = {
    overdue: t('deadlineGroups.overdue'),
    today: t('deadlineGroups.today'),
    tomorrow: t('deadlineGroups.tomorrow'),
    week: t('deadlineGroups.week'),
  }

  let body
  if (loading) {
    body = <p role="status" className="type-small py-8 text-center text-foreground-3">{t('deadlinesLoading')}</p>
  } else if (error === 'no-access') {
    body = <p className="type-small py-8 text-center text-foreground-3">{t('deadlinesNoAccess')}</p>
  } else if (error === 'error') {
    body = (
      <div className="py-8 text-center">
        <p role="alert" className="type-small mb-3 text-foreground-2">{t('deadlinesError')}</p>
        <Button variant="outline" size="sm" onClick={retry}>{t('retry')}</Button>
      </div>
    )
  } else if (groups.length === 0 || !organizationId) {
    body = <EmptyState illustration="deadlines" title={t('noUpcomingDeadlines')} description={t('empty.deadlines')} />
  } else {
    body = (
      <LayoutGroup>
        <div className="space-y-5">
          {groups.map((group) => (
            <section key={group.id} aria-label={groupLabels[group.id]}>
              <div className="mb-2 flex items-center gap-2">
                <Chip tone={GROUP_TONE[group.id]}>{groupLabels[group.id]}</Chip>
                <span className="type-small tabular-nums text-foreground-3">{group.deadlines.length}</span>
              </div>
              <ul className="space-y-1.5">
                <AnimatePresence initial={false}>
                  {group.deadlines.map((deadline) => (
                    <motion.li
                      key={deadline.cardId}
                      layoutId={`deadline-${deadline.cardId}`}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 38 }}
                    >
                      <Link
                        href={`${boardPath(organizationId, deadline.boardId)}?card=${encodeURIComponent(deadline.cardId)}`}
                        className="flex items-center justify-between gap-3 rounded-inner border border-transparent px-3 py-2.5 transition-colors hover:border-hairline hover:bg-glass-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-ui text-sm font-medium text-foreground">{deadline.title}</span>
                          <span className="block truncate type-small text-foreground-3">
                            {deadline.boardTitle} · {deadline.listTitle}
                          </span>
                        </span>
                        <span className="shrink-0 type-small tabular-nums text-foreground-2">
                          {group.id === 'week' || group.id === 'overdue' ? format.dayMonth(deadline.dueDate) : format.time(deadline.dueDate)}
                        </span>
                      </Link>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            </section>
          ))}
        </div>
      </LayoutGroup>
    )
  }

  return (
    <GlassCard className="p-5">
      <h2 className="type-h2 mb-4 text-foreground">{t('upcomingDeadlines')}</h2>
      {body}
    </GlassCard>
  )
}
