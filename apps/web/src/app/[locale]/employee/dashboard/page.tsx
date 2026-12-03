'use client'

import { useSession } from 'next-auth/react'
import { useRouter, Link } from '@/lib/navigation'
import { boardPath, loginPath } from '@/lib/routes'
import { useFormat } from '@/hooks/use-format'
import { useEffect, useMemo } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { 
  CheckCircle2, 
  Clock, 
  Calendar,
  LogOut,
  User,
  Briefcase,
  ListTodo,
  Folder,
  Wallet,
  MessageSquare
} from 'lucide-react'
import { signOutEverywhere } from '@/lib/auth-client'
import { useTranslations } from 'next-intl'
import { canAccessAccounting } from '@/lib/permissions'
import { UpcomingDeadlines } from '@/components/dashboard/upcoming-deadlines'
import { ChatUnreadBadge } from '@/components/chat/chat-unread-badge'
import { LiveBoardsProvider, useLiveBoards } from '@/contexts/live-boards-context'
import { NotificationBell } from '@/components/notifications/notification-bell'

interface Task {
  id: string
  title: string
  dueDate: string
  status: 'pending' | 'in_progress' | 'completed'
  boardName: string
  boardId: string
}

/** The dashboard of staff who are not administrators: their boards, tasks and deadlines, live. */
export default function EmployeeDashboardPage() {
  return (
    <LiveBoardsProvider>
      <EmployeeDashboard />
    </LiveBoardsProvider>
  )
}

function EmployeeDashboard() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const t = useTranslations('dashboard')
  const tNav = useTranslations('nav')
  const tEmployee = useTranslations('employeeDashboard')
  const tBoards = useTranslations('boards')
  const tCommon = useTranslations('common')
  const tRole = useTranslations('organization.roles')
  const format = useFormat()
  const { boards, status: boardsStatus, retry } = useLiveBoards()
  const userId = session?.user?.id

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push(loginPath())
      return
    }
  }, [status, router])

  // The cards the user is a member of, from the live boards.
  const tasks = useMemo(() => {
    const allTasks: Task[] = []
    if (!userId) return allTasks
    for (const board of boards) {
      for (const list of board.lists) {
        for (const card of list.cards) {
          if (!card.memberIds.includes(userId)) continue
          allTasks.push({
            id: card.id,
            title: card.title,
            dueDate: card.dueDate || '',
            status: list.isDone || card.status === 'done' ? 'completed' :
                    card.status === 'in_progress' ? 'in_progress' : 'pending',
            boardName: board.title,
            boardId: board.id
          })
        }
      }
    }
    return allTasks
  }, [boards, userId])

  // Show loading while session is loading
  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-green-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-white">{tCommon('loading')}</p>
        </div>
      </div>
    )
  }
  
  // Show loading if no session
  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-green-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-white">{tCommon('loading')}</p>
        </div>
      </div>
    )
  }

  if (boardsStatus === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-green-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-white">{tCommon('loading')}</p>
        </div>
      </div>
    )
  }

  const user = session.user
  const pendingTasks = tasks.filter(t => t.status === 'pending').length
  const inProgressTasks = tasks.filter(t => t.status === 'in_progress').length
  const completedTasks = tasks.filter(t => t.status === 'completed').length

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800">
      {/* Header */}
      <header className="bg-slate-800/50 border-b border-slate-700 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <div className="w-10 h-10 bg-green-500 rounded-full flex items-center justify-center">
              <User className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">
                {tEmployee('greeting', { name: user.name ?? '' })}
              </h1>
              <p className="text-sm text-slate-400">{tRole('employee')}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
          <NotificationBell />
          <Link href={`/org/${user.organizationId}/calendar`}>
            <Button variant="ghost" className="text-slate-400 hover:text-white">
              <Calendar className="w-4 h-4 mr-2" />
              {tNav('calendar')}
            </Button>
          </Link>
          <Link href={`/org/${user.organizationId}/chat`}>
            <Button variant="ghost" className="text-slate-400 hover:text-white">
              <MessageSquare className="w-4 h-4 mr-2" />
              {tNav('chat')}
              <ChatUnreadBadge className="ml-2" />
            </Button>
          </Link>
          {/* Accountants get Boards (this page) and Accounting, nothing else. */}
          {canAccessAccounting(user) && (
            <Link href={`/org/${user.organizationId}/accounting`}>
              <Button variant="ghost" className="text-slate-400 hover:text-white">
                <Wallet className="w-4 h-4 mr-2" />
                {tNav('accounting')}
              </Button>
            </Link>
          )}
          <Button 
            variant="ghost" 
            className="text-slate-400 hover:text-white"
            onClick={() => signOutEverywhere().catch(error => console.error('Sign-out failed:', error))}
          >
            <LogOut className="w-4 h-4 mr-2" />
            {tCommon('signOut')}
          </Button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <Card className="bg-slate-800/50 border-slate-700">
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-slate-400">{tEmployee('pending')}</p>
                  <p className="text-3xl font-bold text-yellow-500">{pendingTasks}</p>
                </div>
                <Clock className="w-10 h-10 text-yellow-500/50" />
              </div>
            </CardContent>
          </Card>
          
          <Card className="bg-slate-800/50 border-slate-700">
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-slate-400">{tEmployee('inProgress')}</p>
                  <p className="text-3xl font-bold text-blue-500">{inProgressTasks}</p>
                </div>
                <Briefcase className="w-10 h-10 text-blue-500/50" />
              </div>
            </CardContent>
          </Card>
          
          <Card className="bg-slate-800/50 border-slate-700">
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-slate-400">{tEmployee('completed')}</p>
                  <p className="text-3xl font-bold text-green-500">{completedTasks}</p>
                </div>
                <CheckCircle2 className="w-10 h-10 text-green-500/50" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Assigned boards */}
        <Card className="bg-slate-800/50 border-slate-700 mb-8">
          <CardHeader>
            <CardTitle className="text-white flex items-center">
              <Folder className="w-5 h-5 mr-2" />
              {tEmployee('assignedBoards', { count: boards.length })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {boardsStatus === 'no-access' ? (
              <p className="text-slate-400 text-center py-4">{tBoards('noAccess')}</p>
            ) : boardsStatus === 'error' ? (
              <div className="text-center py-4">
                <p className="text-red-400 mb-3">{tBoards('messages.loadFailed')}</p>
                <Button variant="outline" onClick={retry}>{tBoards('retry')}</Button>
              </div>
            ) : boards.length === 0 ? (
              <p className="text-slate-400 text-center py-4">{tEmployee('noAssignedBoards')}</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {boards.map((board) => (
                  <Link 
                    key={board.id}
                    href={boardPath(String(user.organizationId), board.id)}
                  >
                    <div 
                      className="p-4 rounded-lg cursor-pointer hover:opacity-80 transition-opacity border border-slate-600"
                      style={{ backgroundColor: board.color || '#3B82F6' }}
                    >
                      <h3 className="text-white font-bold">{board.title}</h3>
                      {board.contentStatus === 'unavailable' && (
                        <p className="text-white text-xs font-medium">{tBoards('unavailable')}</p>
                      )}
                      <p className="text-white/70 text-sm">{board.description || tCommon('noDescription')}</p>
                      <div className="flex items-center justify-between mt-2">
                        <p className="text-white/50 text-xs">
                          {tBoards('listCount', { count: board.lists.length })}
                        </p>
                        <p className="text-white/50 text-xs">
                          {tBoards('cardCount', { count: board.lists.reduce((total, list) => total + list.cards.length, 0) })}
                        </p>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Upcoming deadlines */}
        <Card className="bg-slate-800/50 border-slate-700 mb-8 text-white">
          <CardHeader>
            <CardTitle className="text-white flex items-center">
              <Calendar className="w-5 h-5 mr-2" />
              {t('upcomingDeadlines')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <UpcomingDeadlines tone="dark" />
          </CardContent>
        </Card>

        {/* Tasks */}
        <Card className="bg-slate-800/50 border-slate-700">
          <CardHeader>
            <CardTitle className="text-white flex items-center">
              <ListTodo className="w-5 h-5 mr-2" />
              {tEmployee('myTasks', { count: tasks.length })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {tasks.length === 0 ? (
              <p className="text-slate-400 text-center py-4">{tEmployee('noTasks')}</p>
            ) : (
            <div className="space-y-4">
              {tasks.map((task) => (
                <Link
                  key={task.id}
                  href={`${boardPath(String(user.organizationId), task.boardId)}?card=${task.id}`}
                >
                  <div 
                    className="flex items-center justify-between p-4 bg-slate-700/50 rounded-lg hover:bg-slate-600/50 cursor-pointer"
                  >
                    <div className="flex items-center space-x-4">
                      <div className={`w-3 h-3 rounded-full ${
                        task.status === 'completed' ? 'bg-green-500' :
                        task.status === 'in_progress' ? 'bg-blue-500' : 'bg-yellow-500'
                      }`} />
                      <div>
                        <p className="text-white font-medium">{task.title}</p>
                        <p className="text-sm text-slate-400">{task.boardName}</p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-4">
                      {task.dueDate && (
                        <div className="flex items-center text-sm text-slate-400">
                          <Calendar className="w-4 h-4 mr-1" />
                          {format.date(task.dueDate)}
                        </div>
                      )}
                      <Badge className={
                        task.status === 'completed' ? 'bg-green-500/20 text-green-400' :
                        task.status === 'in_progress' ? 'bg-blue-500/20 text-blue-400' : 
                        'bg-yellow-500/20 text-yellow-400'
                      }>
                        {tEmployee(`status.${task.status}`)}
                      </Badge>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  )
}

