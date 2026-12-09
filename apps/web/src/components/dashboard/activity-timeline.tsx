'use client'

import { AlertTriangle, Building2, Kanban, MoveRight, UserPlus, Wallet, type LucideIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { EmptyState } from '@/components/brand/empty-state'
import { Button } from '@/components/ui/button'
import { GlassCard } from '@/components/ui/glass-card'
import { Stagger, StaggerItem } from '@/components/ui/reveal'
import { useActivities } from '@/hooks/use-activities'
import { useFormat } from '@/hooks/use-format'
import { INK, gradientOf, PALETTE } from '@/lib/palette'
import type { ActivityType } from '@/types/api'

const pairOf = (id: string) => {
  const pair = PALETTE.find((candidate) => candidate.id === id)
  if (!pair) throw new Error(`Unknown palette pair "${id}"`)
  return pair
}

const TYPE_STYLE: Record<ActivityType, { icon: LucideIcon; background: string; color: string }> = {
  project_created: { icon: Kanban, background: gradientOf(pairOf('indigo')), color: INK.light },
  employee_added: { icon: UserPlus, background: gradientOf(pairOf('mint')), color: INK.dark },
  client_added: { icon: Building2, background: gradientOf(pairOf('plum')), color: INK.light },
  card_moved: { icon: MoveRight, background: gradientOf(pairOf('ice')), color: INK.dark },
  payment_received: { icon: Wallet, background: gradientOf(pairOf('amber')), color: INK.dark },
  payment_overdue: { icon: AlertTriangle, background: 'linear-gradient(135deg, #e11d48, #b91c1c)', color: INK.light },
}

const FEED_LENGTH = 8

/** The organization's activity as a vertical timeline: an icon per type, the sentence, and the relative time. */
export function ActivityTimeline() {
  const t = useTranslations('dashboard')
  const format = useFormat()
  const { activities, loading, error, retry } = useActivities(FEED_LENGTH)

  let body
  if (loading) {
    body = <p role="status" className="type-small py-8 text-center text-foreground-3">{t('activityLoading')}</p>
  } else if (error === 'no-access') {
    body = <p className="type-small py-8 text-center text-foreground-3">{t('activityNoAccess')}</p>
  } else if (error === 'error') {
    body = (
      <div className="py-8 text-center">
        <p role="alert" className="type-small mb-3 text-foreground-2">{t('activityLoadFailed')}</p>
        <Button variant="outline" size="sm" onClick={retry}>{t('retry')}</Button>
      </div>
    )
  } else if (activities.length === 0) {
    body = <EmptyState illustration="activity" title={t('noActivity')} description={t('empty.activity')} />
  } else {
    body = (
      <Stagger>
        <ol className="relative space-y-4">
          <span aria-hidden className="absolute bottom-3 left-[15px] top-3 w-px bg-hairline" />
          {activities.map((activity) => {
            const style = TYPE_STYLE[activity.type]
            const Icon = style.icon
            return (
              <StaggerItem key={activity.id} as="li" className="relative flex gap-3">
                <>
                  <span
                    aria-hidden
                    className="relative z-10 inline-flex size-8 shrink-0 items-center justify-center rounded-full shadow-layered"
                    style={{ background: style.background, color: style.color }}
                  >
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 pt-0.5">
                    <p className="type-small text-foreground-2">
                      {t.rich(`activity.${activity.type}`, {
                        userName: activity.userName ?? t('activity.someone'),
                        projectName: activity.projectName ?? '',
                        b: (chunks) => <span className="font-semibold text-foreground">{chunks}</span>,
                      })}
                    </p>
                    {activity.timestamp ? (
                      <p className="type-small text-foreground-3">{format.relative(activity.timestamp)}</p>
                    ) : null}
                  </div>
                </>
              </StaggerItem>
            )
          })}
        </ol>
      </Stagger>
    )
  }

  return (
    <GlassCard className="p-5">
      <h2 className="type-h2 mb-4 text-foreground">{t('recentActivity')}</h2>
      {body}
    </GlassCard>
  )
}
