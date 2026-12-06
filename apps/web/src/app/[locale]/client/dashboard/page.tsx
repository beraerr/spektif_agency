'use client'

import { useSession } from 'next-auth/react'
import { useRouter } from '@/lib/navigation'
import { loginPath } from '@/lib/routes'
import { useFormat } from '@/hooks/use-format'
import { Suspense, useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { 
  Building2,
  LogOut,
  CheckCircle2,
  TrendingUp,
  Calendar,
  MessageSquare,
  Folder,
  Paperclip,
  ListChecks
} from 'lucide-react'
import { signOutEverywhere } from '@/lib/auth-client'
import { apiClient } from '@/lib/api'
import { toast } from 'sonner'
import { useTranslations } from 'next-intl'
import type { ClientCard, ClientWorkLogEntry } from '@/types/api'
import type { CardStatus } from '@/types/board'
import { LinkifiedText } from '@/components/ui/linkified-text'
import { ChatWorkspace } from '@/components/chat/chat-workspace'
import { MonthCalendar } from '@/components/calendar/month-calendar'
import { clientCardEntries } from '@/lib/calendar'
import { useNow } from '@/hooks/use-now'

const statusStyles: Record<CardStatus, string> = {
  planned: 'bg-slate-500/20 text-slate-200',
  in_progress: 'bg-blue-500/20 text-blue-300',
  done: 'bg-green-500/20 text-green-400'
}

/** A project counts as done when its status says so or it sits in a list marked as done. */
function isProjectDone(project: ClientCard): boolean {
  return project.status === 'done' || project.listIsDone
}

export default function ClientDashboardPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const t = useTranslations('dashboard')
  const tPortal = useTranslations('clientPortal')
  const tStatus = useTranslations('cardStatus')
  const tChat = useTranslations('chat')
  const tCommon = useTranslations('common')
  const format = useFormat()
  const [projects, setProjects] = useState<ClientCard[]>([])
  const [workLog, setWorkLog] = useState<ClientWorkLogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const now = useNow()

  // The due dates this page already loads (projects and work log), shown on a month view.
  const dueEntries = useMemo(
    () => clientCardEntries([...projects, ...workLog], { now }),
    [projects, workLog, now]
  )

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

        const [cards, log] = await Promise.all([
          apiClient.getClientCards(),
          apiClient.getClientWorkLog()
        ])
        setProjects(cards)
        setWorkLog(log)
      } catch (error) {
        console.error('Error loading data:', error)
        toast.error(t('loadFailed'))
      } finally {
        setLoading(false)
      }
    }

    if (session) {
      loadData()

      // Set up polling for real-time updates every 10 seconds
      const interval = setInterval(loadData, 10000)
      return () => clearInterval(interval)
    }
  }, [session, t])

  if (status === 'loading' || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-purple-900 to-indigo-900">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-white">{tCommon('loading')}</p>
        </div>
      </div>
    )
  }

  const user = session?.user
  if (!user) {
    return null
  }
  const completedProjects = projects.filter(isProjectDone).length
  const activeProjects = projects.length - completedProjects

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-900 to-indigo-900">
      {/* Header */}
      <header className="bg-purple-800/50 border-b border-purple-700 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <div className="w-10 h-10 bg-purple-500 rounded-full flex items-center justify-center">
              <Building2 className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">
                {tPortal('greeting', { name: user.name ?? '' })}
              </h1>
              <p className="text-sm text-purple-300">{tPortal('title')}</p>
            </div>
          </div>
          <Button 
            variant="ghost" 
            className="text-purple-300 hover:text-white"
            onClick={() => signOutEverywhere().catch(error => console.error('Sign-out failed:', error))}
          >
            <LogOut className="w-4 h-4 mr-2" />
            {tCommon('signOut')}
          </Button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
          <Card className="bg-purple-800/50 border-purple-700">
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-purple-300">{t('activeProjects')}</p>
                  <p className="text-3xl font-bold text-white">{activeProjects}</p>
                </div>
                <TrendingUp className="w-10 h-10 text-purple-400" />
              </div>
            </CardContent>
          </Card>
          
          <Card className="bg-purple-800/50 border-purple-700">
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-purple-300">{tPortal('completed')}</p>
                  <p className="text-3xl font-bold text-green-400">{completedProjects}</p>
                </div>
                <CheckCircle2 className="w-10 h-10 text-green-400/50" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Due dates */}
        <section className="mb-6" aria-labelledby="client-calendar-title">
          <h2 id="client-calendar-title" className="mb-3 flex items-center text-xl font-semibold text-white">
            <Calendar className="w-5 h-5 mr-2" />
            {tPortal('calendar')}
          </h2>
          {dueEntries.length === 0 && <p className="mb-3 text-sm text-purple-300">{tPortal('calendarEmpty')}</p>}
          <MonthCalendar entries={dueEntries} maxVisible={2} />
        </section>

        {/* Work log */}
        <Card className="bg-purple-800/50 border-purple-700 mb-6">
          <CardHeader>
            <CardTitle className="text-white flex items-center">
              <ListChecks className="w-5 h-5 mr-2" />
              {tPortal('workLog')} ({workLog.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {workLog.length === 0 ? (
              <p className="text-purple-300 text-center py-4">{tPortal('workLogEmpty')}</p>
            ) : (
              <ol className="relative border-l border-purple-600 ml-2 space-y-6">
                {workLog.map((entry) => (
                  <li key={entry.cardId} className="ml-6">
                    <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full bg-purple-400" />
                    <div className="p-4 bg-purple-700/50 rounded-lg">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <h3 className="text-white font-medium">{entry.title}</h3>
                        {entry.status && (
                          <Badge className={statusStyles[entry.status]}>{tStatus(entry.status)}</Badge>
                        )}
                      </div>
                      <p className="text-xs text-purple-300 mb-2">
                        {entry.boardTitle} · {entry.listTitle}
                        {entry.createdAt && ` · ${format.date(entry.createdAt)}`}
                      </p>
                      {entry.description && (
                        <LinkifiedText text={entry.description} className="block text-sm text-purple-100 mb-3" />
                      )}
                      {entry.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-3">
                          {entry.attachments.map((attachment) =>
                            attachment.mimeType.startsWith('image/') ? (
                              <a
                                key={attachment.id}
                                href={attachment.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block h-20 w-20 overflow-hidden rounded border border-purple-500"
                                aria-label={tPortal('openFullSize', { name: attachment.name })}
                              >
                                <img
                                  src={attachment.url}
                                  alt={attachment.name}
                                  className="h-full w-full object-cover"
                                  loading="lazy"
                                />
                              </a>
                            ) : (
                              <a
                                key={attachment.id}
                                href={attachment.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                download={attachment.mimeType === 'link' ? undefined : attachment.name}
                                className="inline-flex items-center rounded border border-purple-500 px-3 py-2 text-sm text-purple-100 hover:bg-purple-600/50"
                              >
                                <Paperclip className="w-4 h-4 mr-2" />
                                {attachment.name}
                              </a>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-6">
          {/* Projects */}
          <Card className="bg-purple-800/50 border-purple-700">
            <CardHeader>
              <CardTitle className="text-white flex items-center">
                <Folder className="w-5 h-5 mr-2" />
                {tPortal('projects')} ({projects.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {projects.length === 0 ? (
                <p className="text-purple-300 text-center py-4">{tPortal('projectsEmpty')}</p>
              ) : (
                <div className="space-y-4">
                  {projects.map((project) => (
                    <div
                      key={project.cardId}
                      className="p-4 bg-purple-700/50 rounded-lg"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="text-white font-medium">{project.title}</h3>
                        <Badge className={
                          isProjectDone(project)
                            ? 'bg-green-500/20 text-green-400'
                            : 'bg-blue-500/20 text-blue-400'
                        }>
                          {project.status ? tStatus(project.status) : project.listTitle}
                        </Badge>
                      </div>
                      {project.description && (
                        <LinkifiedText text={project.description} className="block text-sm text-purple-300 mb-2" />
                      )}
                      <div className="flex items-center justify-between text-sm text-purple-300">
                        <span>{project.boardTitle}</span>
                        <div className="flex items-center space-x-3">
                          {project.attachmentCount > 0 && (
                            <span className="flex items-center">
                              <Paperclip className="w-4 h-4 mr-1" />
                              {project.attachmentCount}
                            </span>
                          )}
                          {project.dueDate && (
                            <span className="flex items-center">
                              <Calendar className="w-4 h-4 mr-1" />
                              {tPortal('due', { date: format.date(project.dueDate) })}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Messages: the client's conversation with the agency */}
        <section id="messages" className="mt-8">
          <h2 className="mb-1 flex items-center text-xl font-semibold text-white">
            <MessageSquare className="w-5 h-5 mr-2" />
            {tChat('portalTitle')}
          </h2>
          <p className="mb-3 text-sm text-purple-300">{tChat('portalDescription')}</p>
          <div className="h-[32rem] overflow-hidden rounded-lg border border-purple-700 bg-background text-foreground">
            <Suspense fallback={null}>
              <ChatWorkspace variant="client" />
            </Suspense>
          </div>
        </section>
      </main>
    </div>
  )
}
