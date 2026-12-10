'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { CalendarDays, CheckCircle2, Clock, CreditCard, Folder, ListChecks, MessageSquare, TrendingUp } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Eyebrow } from '@/components/brand/eyebrow'
import { EmptyState } from '@/components/brand/empty-state'
import { MonthCalendar } from '@/components/calendar/month-calendar'
import { ChatWorkspace } from '@/components/chat/chat-workspace'
import { ProjectCard } from '@/components/client/project-card'
import { PaymentsSection } from '@/components/client/payments-section'
import { WorkLogTimeline } from '@/components/client/work-log-timeline'
import { KpiTile } from '@/components/dashboard/kpi-tile'
import { GlassCard } from '@/components/ui/glass-card'
import { Stagger, StaggerItem } from '@/components/ui/reveal'
import { useFormat } from '@/hooks/use-format'
import { useNow } from '@/hooks/use-now'
import { apiClient } from '@/lib/api'
import { clientCardEntries } from '@/lib/calendar'
import { isProjectDone, nextDueProject } from '@/lib/client-portal'
import { loginPath } from '@/lib/routes'
import { useRouter } from '@/lib/navigation'
import type { ClientCard, ClientInvoice, ClientWorkLogEntry } from '@/types/api'

/** How often the portal refreshes its data (the same polling the portal always had). */
const REFRESH_MS = 10_000

function SectionTitle({ id, icon: Icon, children, count }: { id: string; icon: typeof Folder; children: string; count?: number }) {
  return (
    <h2 id={id} className="type-h2 mb-4 flex items-center gap-2.5 text-foreground">
      <span
        aria-hidden
        className="inline-flex size-8 items-center justify-center rounded-inner bg-gradient-brand text-primary-foreground shadow-layered"
      >
        <Icon className="size-4" />
      </span>
      {children}
      {count !== undefined ? <span className="type-small text-foreground-3">({count})</span> : null}
    </h2>
  )
}

function PortalSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="mx-auto max-w-6xl space-y-6 px-3 py-8 sm:px-6">
      <div className="h-24 animate-pulse rounded-card bg-glass-fill" />
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((key) => (
          <div key={key} className="h-32 animate-pulse rounded-card bg-glass-fill" />
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((key) => (
          <div key={key} className="h-48 animate-pulse rounded-card bg-glass-fill" />
        ))}
      </div>
    </div>
  )
}

export default function ClientDashboardPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const t = useTranslations('dashboard')
  const tPortal = useTranslations('clientPortal')
  const tChat = useTranslations('chat')
  const tCommon = useTranslations('common')
  const format = useFormat()
  const [projects, setProjects] = useState<ClientCard[]>([])
  const [workLog, setWorkLog] = useState<ClientWorkLogEntry[]>([])
  const [invoices, setInvoices] = useState<ClientInvoice[]>([])
  const [loading, setLoading] = useState(true)
  const now = useNow()

  // The due dates this page already loads (projects and work log), shown on a month view.
  const dueEntries = useMemo(
    () => clientCardEntries([...projects, ...workLog], { now }),
    [projects, workLog, now]
  )
  const nextDue = useMemo(() => nextDueProject(projects), [projects])

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push(loginPath())
    }
  }, [status, router])

  useEffect(() => {
    // Load the cards this client is a member of and the work log of their lists
    const loadData = async () => {
      try {
        const user = session?.user
        if (!user?.id || !user.organizationId) {
          setLoading(false)
          return
        }

        const [cards, log, clientInvoices] = await Promise.all([
          apiClient.getClientCards(),
          apiClient.getClientWorkLog(),
          apiClient.getClientInvoices()
        ])
        setProjects(cards)
        setWorkLog(log)
        setInvoices(clientInvoices)
      } catch (error) {
        console.error('Error loading data:', error)
        toast.error(t('loadFailed'))
      } finally {
        setLoading(false)
      }
    }

    if (session) {
      loadData()
      const interval = setInterval(loadData, REFRESH_MS)
      return () => clearInterval(interval)
    }
  }, [session, t])

  if (status === 'loading' || loading) {
    return <PortalSkeleton label={tCommon('loading')} />
  }

  const user = session?.user
  if (!user) {
    return null
  }
  const completedProjects = projects.filter(isProjectDone).length
  const activeProjects = projects.length - completedProjects

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-3 pb-16 pt-6 sm:px-6 sm:pt-8">
      <Stagger>
        <StaggerItem>
          <header className="mb-6">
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

      <section aria-labelledby="client-projects-title">
        <SectionTitle id="client-projects-title" icon={Folder} count={projects.length}>
          {tPortal('projects')}
        </SectionTitle>
        {projects.length === 0 ? (
          <GlassCard>
            <EmptyState illustration="boards" title={tPortal('projectsEmpty')} description={tPortal('projectsEmptyHint')} />
          </GlassCard>
        ) : (
          <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => (
              <StaggerItem key={project.cardId}>
                <ProjectCard project={project} />
              </StaggerItem>
            ))}
          </Stagger>
        )}
      </section>

      <section aria-labelledby="client-worklog-title">
        <SectionTitle id="client-worklog-title" icon={ListChecks} count={workLog.length}>
          {tPortal('workLog')}
        </SectionTitle>
        {workLog.length === 0 ? (
          <GlassCard>
            <EmptyState illustration="activity" title={tPortal('workLogEmpty')} description={tPortal('workLogEmptyHint')} />
          </GlassCard>
        ) : (
          <WorkLogTimeline entries={workLog} />
        )}
      </section>

      <section id="payments" aria-labelledby="client-payments-title" className="scroll-mt-24">
        <SectionTitle id="client-payments-title" icon={CreditCard} count={invoices.length}>
          {tPortal('payments.title')}
        </SectionTitle>
        <PaymentsSection invoices={invoices} />
      </section>

      <section id="calendar" aria-labelledby="client-calendar-title" className="scroll-mt-24">
        <SectionTitle id="client-calendar-title" icon={CalendarDays}>
          {tPortal('calendar')}
        </SectionTitle>
        {dueEntries.length === 0 ? <p className="type-small mb-3 text-foreground-3">{tPortal('calendarEmpty')}</p> : null}
        <MonthCalendar entries={dueEntries} maxVisible={2} />
      </section>

      {/* Messages: the client's conversation with the agency */}
      <section id="messages" aria-labelledby="client-messages-title" className="scroll-mt-24">
        <SectionTitle id="client-messages-title" icon={MessageSquare}>
          {tChat('portalTitle')}
        </SectionTitle>
        <p className="type-small -mt-2 mb-3 text-foreground-3">{tChat('portalDescription')}</p>
        <div className="h-[32rem] max-h-[75vh] overflow-hidden rounded-card border border-glass-ring bg-glass-fill text-foreground shadow-brand">
          <Suspense fallback={null}>
            <ChatWorkspace variant="client" />
          </Suspense>
        </div>
      </section>
    </div>
  )
}
