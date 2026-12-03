'use client'

import { useSession } from 'next-auth/react'
import type { Session } from 'next-auth'
import { signOutEverywhere } from '@/lib/auth-client'
import { useRouter } from '@/lib/navigation'
import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { EMPLOYEE_LEVELS, DEFAULT_EMPLOYEE_LEVEL, type EmployeeLevel } from '@/types/user'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Calendar, MessageSquare, Users, BarChart3, Home, UserCheck, Building2, LogOut, Sparkles, Folder, Wallet, MoreVertical, Image, Upload, X, Loader2, Edit, Save, Trash2, Pin, PinOff } from 'lucide-react'
import { ThemeSwitcher } from '@/components/theme-switcher'
import { LanguageSwitcher } from '@/components/language-switcher'
import { apiClient } from '@/lib/api'
import { cache, cacheKeys } from '@/lib/cache'
import { toast } from 'sonner'
import { SalaryFields, formToSalary, salaryToForm, type SalaryForm } from '@/components/employee/salary-fields'
import { DEFAULT_CURRENCY } from '@/types/board'
import type { Salary } from '@/types/user'
import { CreateEmployeeModal } from '@/components/employee/create-employee-modal'
import { CreateClientModal } from '@/components/client/create-client-modal'
import EmployeeDashboardPage from '@/app/[locale]/employee/dashboard/page'
import ClientDashboardPage from '@/app/[locale]/client/dashboard/page'
import { useActivities } from '@/hooks/use-activities'
import { LiveBoardsProvider, useLiveBoards } from '@/contexts/live-boards-context'
import { useFormat } from '@/hooks/use-format'
import { useErrorMessage } from '@/hooks/use-error-message'
import { boardPath, loginPath } from '@/lib/routes'
import { initialsOf } from '@/lib/people'
import { BoardMemberAvatars } from '@/components/board/board-member-avatars'
import { UpcomingDeadlines } from '@/components/dashboard/upcoming-deadlines'
import { ChatUnreadBadge } from '@/components/chat/chat-unread-badge'
import { NotificationBell } from '@/components/notifications/notification-bell'

export default function DashboardPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const t = useTranslations()
  const [activeView, setActiveView] = useState('home')

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push(loginPath())
    }
  }, [status, router])

  // Show loading while session is loading
  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-green-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-white">{t('common.loading')}</p>
        </div>
      </div>
    )
  }

  // Wait for session to be available
  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-green-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-white">{t('common.loading')}</p>
        </div>
      </div>
    )
  }

  const userRole = (session as any)?.user?.role
  
  // Normalize role to uppercase for comparison (backend uses lowercase)
  const normalizedRole = userRole?.toUpperCase()
  
  const isAdmin = normalizedRole === 'ADMIN'
  const isEmployee = normalizedRole === 'EMPLOYEE' || normalizedRole === 'ACCOUNTANT'
  const isClient = normalizedRole === 'CLIENT'
  
  // Show employee dashboard for employees - MUST return early
  if (isEmployee) {
    return <EmployeeDashboardPage />
  }

  // Show client dashboard for clients - MUST return early
  if (isClient) {
    return <ClientDashboardPage />
  }

  // Only show admin dashboard for admins
  if (!isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800">
        <div className="text-center">
          <p className="text-white">{t('common.loading')}</p>
        </div>
      </div>
    )
  }

  return (
    <LiveBoardsProvider>
    <div className="min-h-screen bg-background flex">
      {/* Left Sidebar */}
      <aside className="w-64 bg-card border-r border-border">
        {/* Header */}
        <div className="p-4 border-b border-border">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 bg-brand-primary rounded-md flex items-center justify-center">
              <span className="text-black font-bold text-lg">S</span>
            </div>
            <div>
              <h1 className="text-lg font-bold">{t('common.appName')}</h1>
              <p className="text-xs text-muted-foreground">{t('dashboard.workspace')}</p>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="p-4 space-y-2">
          <Button
            variant={activeView === 'home' ? 'secondary' : 'ghost'}
            className="w-full justify-start"
            onClick={() => setActiveView('home')}
          >
            <Home className="w-4 h-4 mr-3" />
            {t('nav.home')}
          </Button>
          
          <Button
            variant={activeView === 'templates' ? 'secondary' : 'ghost'}
            className="w-full justify-start"
            onClick={() => setActiveView('templates')}
          >
            <Folder className="w-4 h-4 mr-3" />
            {t('dashboard.templates')}
          </Button>

          {/* Only show Members and Clients for Admin */}
          {isAdmin && (
            <>
              <Button
                variant={activeView === 'members' ? 'secondary' : 'ghost'}
                className="w-full justify-start"
                onClick={() => setActiveView('members')}
              >
                <UserCheck className="w-4 h-4 mr-3" />
                {t('dashboard.employees')}
              </Button>

              <Button
                variant={activeView === 'clients' ? 'secondary' : 'ghost'}
                className="w-full justify-start"
                onClick={() => setActiveView('clients')}
              >
                <Building2 className="w-4 h-4 mr-3" />
                {t('dashboard.clients')}
              </Button>

              <Button
                variant="ghost"
                className="w-full justify-start"
                onClick={() => router.push(`/org/${session.user.organizationId}/accounting`)}
              >
                <Wallet className="w-4 h-4 mr-3" />
                {t('nav.accounting')}
              </Button>
            </>
          )}

          <Button
            variant="ghost"
            className="w-full justify-start"
            onClick={() => router.push(`/org/${session.user.organizationId}/calendar`)}
          >
            <Calendar className="w-4 h-4 mr-3" />
            {t('nav.calendar')}
          </Button>

          <Button
            variant="ghost"
            className="w-full justify-start"
            onClick={() => router.push(`/org/${session.user.organizationId}/chat`)}
          >
            <MessageSquare className="w-4 h-4 mr-3" />
            {t('nav.chat')}
            <ChatUnreadBadge className="ml-auto" />
          </Button>

          {/* Logout Button */}
          <div className="pt-4 border-t border-border mt-4">
            <Button
              variant="ghost"
              className="w-full justify-start text-muted-foreground hover:text-foreground"
              onClick={() => signOutEverywhere().catch(error => console.error('Sign-out failed:', error))}
            >
              <LogOut className="w-4 h-4 mr-3" />
              {t('common.signOut')}
            </Button>
          </div>
        </nav>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-auto">
        {/* Top Header */}
        <header className="border-b border-border bg-card">
          <div className="flex items-center justify-between px-6 py-4">
            <div>
              <h2 className="text-xl font-semibold">
                {activeView === 'home' && t('nav.home')}
                {activeView === 'templates' && t('dashboard.templates')}
                {activeView === 'members' && t('dashboard.employees')}
                {activeView === 'clients' && t('dashboard.clients')}
              </h2>
              <p className="text-sm text-muted-foreground">
                {activeView === 'home' && t('dashboard.subtitle.home')}
                {activeView === 'templates' && t('dashboard.subtitle.templates')}
                {activeView === 'members' && t('dashboard.subtitle.employees')}
                {activeView === 'clients' && t('dashboard.subtitle.clients')}
              </p>
            </div>

            <div className="flex items-center space-x-4">
              <NotificationBell />
              <LanguageSwitcher />
              <ThemeSwitcher />
            </div>
          </div>
        </header>

        {/* Content */}
        <div className="p-6">
          {activeView === 'home' && <HomeView session={session} />}
          {activeView === 'templates' && <TemplatesView session={session} />}
          {activeView === 'members' && <MembersView session={session} />}
          {activeView === 'clients' && <ClientsView session={session} />}
        </div>
      </main>
    </div>
    </LiveBoardsProvider>
  )
}

function HomeView({ session }: { session: Session }) {
  const t = useTranslations()
  const format = useFormat()
  const firstName = session.user?.name?.split(' ')[0] || ''
  const { boards, status: boardsStatus, retry: retryBoards } = useLiveBoards()
  const [memberCount, setMemberCount] = useState<number | null>(null)
  const [membersFailed, setMembersFailed] = useState(false)

  const organizationId: string | undefined = session.user?.organizationId
  const { activities, loading: activitiesLoading, error: activitiesError, retry: retryActivities } = useActivities(10)

  // The employee and client tables are managed over HTTP; the statistics below come from the live boards.
  useEffect(() => {
    if (!session.user?.id || !organizationId) return
    let cancelled = false
    Promise.all([apiClient.getEmployees(), apiClient.getClients()])
      .then(([employees, clients]) => {
        if (cancelled) return
        const count = (list: unknown) => (Array.isArray(list) ? list.length : 0)
        setMemberCount(count(employees) + count(clients))
        setMembersFailed(false)
      })
      .catch(error => {
        console.error('Error loading the team member count:', error)
        if (!cancelled) setMembersFailed(true)
      })
    return () => { cancelled = true }
  }, [session.user?.id, organizationId])

  const stats = useMemo(() => {
    let completed = 0
    let pending = 0
    for (const board of boards) {
      for (const list of board.lists) {
        if (list.isDone === true) completed += list.cards.length
        else pending += list.cards.length
      }
    }
    return { projects: boards.length, completed, pending }
  }, [boards])
  const statsReady = boardsStatus === 'ready'

  return (
    <div className="space-y-6">
      <div className="mb-8">
        <h3 className="text-2xl font-bold mb-2">
          {t('dashboard.greeting', { name: firstName })}
        </h3>
        <p className="text-muted-foreground">
          {t('dashboard.greetingQuestion')}
        </p>
      </div>

      {(boardsStatus === 'no-access' || boardsStatus === 'error') && (
        <div className="flex items-center justify-between rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          <span>{boardsStatus === 'no-access' ? t('boards.noAccess') : t('boards.messages.loadFailed')}</span>
          {boardsStatus === 'error' && (
            <Button variant="outline" size="sm" onClick={retryBoards}>{t('boards.retry')}</Button>
          )}
        </div>
      )}

      {/* Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t('dashboard.activeProjects')}</CardTitle>
            <Folder className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{statsReady ? stats.projects : '…'}</div>
            <p className="text-xs text-muted-foreground">{t('dashboard.stats.projectsHint')}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t('dashboard.completedTasks')}</CardTitle>
            <Sparkles className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{statsReady ? stats.completed : '…'}</div>
            <p className="text-xs text-muted-foreground">{t('dashboard.stats.completedHint')}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t('dashboard.pendingTasks')}</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{statsReady ? stats.pending : '…'}</div>
            <p className="text-xs text-muted-foreground">{t('dashboard.stats.pendingHint')}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t('dashboard.teamMembers')}</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{memberCount ?? (membersFailed ? '–' : '…')}</div>
            {membersFailed ? (
              <p className="text-xs text-red-500">{t('dashboard.loadFailed')}</p>
            ) : (
              <p className="text-xs text-muted-foreground">{t('dashboard.stats.membersHint')}</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>{t('dashboard.recentActivity')}</CardTitle>
          </CardHeader>
          <CardContent>
            {activitiesLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-5 h-5 animate-spin" />
              </div>
            ) : activitiesError === 'no-access' ? (
              <div className="text-center py-8 text-muted-foreground">
                <p className="text-sm">{t('dashboard.activityNoAccess')}</p>
              </div>
            ) : activitiesError === 'error' ? (
              <div className="text-center py-8 text-muted-foreground">
                <p className="text-sm text-red-500 mb-3">{t('dashboard.activityLoadFailed')}</p>
                <Button variant="outline" size="sm" onClick={retryActivities}>{t('dashboard.retry')}</Button>
              </div>
            ) : activities.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <p className="text-sm">{t('dashboard.noActivity')}</p>
              </div>
            ) : (
              <div className="space-y-4">
                {activities.map((activity) => {
                  const dotColor = 
                    activity.type === 'project_created' ? 'bg-brand-primary' :
                    activity.type === 'employee_added' ? 'bg-blue-500' :
                    activity.type === 'client_added' ? 'bg-purple-500' :
                    activity.type === 'payment_received' ? 'bg-green-500' :
                    activity.type === 'payment_overdue' ? 'bg-red-500' :
                    'bg-gray-500'
                  
                  return (
                    <div key={activity.id} className="flex items-center space-x-3">
                      <div className={`w-2 h-2 ${dotColor} rounded-full`}></div>
                      <div className="flex-1">
                        <p className="text-sm">
                          {t.rich(`dashboard.activity.${activity.type}`, {
                            userName: activity.userName ?? t('dashboard.activity.someone'),
                            projectName: activity.projectName ?? '',
                            b: (chunks) => <span className="font-medium">{chunks}</span>,
                          })}
                        </p>
                        {activity.timestamp && (
                          <p className="text-xs text-muted-foreground">
                            {format.relative(activity.timestamp)}
                          </p>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('dashboard.upcomingDeadlines')}</CardTitle>
          </CardHeader>
          <CardContent>
            <UpcomingDeadlines />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

/** A person who can be put on a board: an employee or a client. */
interface AvailableMember {
  id: string
  name: string
  type: 'employee' | 'client'
}

function TemplatesView({ session }: { session: Session }) {
  const t = useTranslations()
  const router = useRouter()
  const errorMessage = useErrorMessage()
  const organizationId: string | undefined = session.user?.organizationId
  const { boards, status, retry } = useLiveBoards()
  const [showBoardSettings, setShowBoardSettings] = useState<string | null>(null)
  const [boardBackgrounds, setBoardBackgrounds] = useState<{[key: string]: string}>({})
  const [isCreating, setIsCreating] = useState(false)
  const [availableMembers, setAvailableMembers] = useState<AvailableMember[]>([]) // Employees + Clients
  const [loadingMembers, setLoadingMembers] = useState(false)
  const [membersLoaded, setMembersLoaded] = useState(false)
  const people = useMemo(
    () => new Map(availableMembers.map((member): [string, { name: string }] => [member.id, { name: member.name }])),
    [availableMembers]
  )

  // Load saved backgrounds from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('boardBackgrounds')
    if (saved) {
      setBoardBackgrounds(JSON.parse(saved))
    }
  }, [])

  // Load available members (employees + clients) for board assignment
  useEffect(() => {
    const loadMembers = async () => {
      try {
        setLoadingMembers(true)
        if (!organizationId) return
        const [employees, clients] = await Promise.all([
          apiClient.getEmployees(),
          apiClient.getClients()
        ])
        
        // Combine employees and clients
        const allMembers: AvailableMember[] = [
          ...employees.map((emp): AvailableMember => ({
            id: emp.id,
            name: `${emp.name} ${emp.surname || ''}`.trim(),
            type: 'employee'
          })),
          ...clients.map((client): AvailableMember => ({
            id: client.id,
            name: client.name || client.company || '',
            type: 'client'
          }))
        ]
        
        setAvailableMembers(allMembers)
        setMembersLoaded(true)
      } catch (error) {
        console.error('Error loading members:', error)
      } finally {
        setLoadingMembers(false)
      }
    }
    
    loadMembers()
  }, [])

  // Save backgrounds to localStorage, board context, and database
  // `null` removes the background.
  const saveBoardBackground = async (boardId: string, backgroundUrl: string | null) => {
    const newBackgrounds = { ...boardBackgrounds }
    if (backgroundUrl === null) delete newBackgrounds[boardId]
    else newBackgrounds[boardId] = backgroundUrl
    setBoardBackgrounds(newBackgrounds)
    localStorage.setItem('boardBackgrounds', JSON.stringify(newBackgrounds))
    
    // Also save to global context for use in board pages
    if (backgroundUrl === null) localStorage.removeItem(`boardBackground_${boardId}`)
    else localStorage.setItem(`boardBackground_${boardId}`, backgroundUrl)
    
    // Save to database so all users see the same background
    try {
      await apiClient.updateBoardBackground(boardId, backgroundUrl)
      toast.success(t('boards.messages.backgroundSaved'))
    } catch (error) {
      console.error('Error saving background to database:', error)
      toast.error(t('boards.messages.backgroundSaveFailed'))
    }
  }

  // Handle file upload
  const handleBackgroundUpload = (boardId: string, file: File) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const result = e.target?.result as string
      saveBoardBackground(boardId, result)
      setShowBoardSettings(null)
    }
    reader.readAsDataURL(file)
  }

  // Handle board pinning
  const handlePinBoard = async (boardId: string, pinned: boolean) => {
    try {
      await apiClient.pinBoard(boardId, pinned)
      toast.success(pinned ? t('boards.messages.pinned') : t('boards.messages.unpinned'))
      setShowBoardSettings(null)
    } catch (error) {
      console.error('Error pinning board:', error)
      toast.error(t('boards.messages.pinFailed'))
    }
  }

  // Handle board member addition/removal
  const handleAddBoardMember = async (boardId: string, memberId: string) => {
    try {
      const board = boards.find(b => b.id === boardId)
      if (!board) return
      
      const currentMembers = board.members || []
      if (currentMembers.includes(memberId)) {
        toast.error(t('boards.messages.memberAlreadyAdded'))
        return
      }
      
      await apiClient.updateBoard(boardId, {
        members: [...currentMembers, memberId]
      })
      toast.success(t('boards.messages.memberAdded'))
    } catch (error) {
      console.error('Error adding board member:', error)
      toast.error(t('boards.messages.memberAddFailed'))
    }
  }

  const handleRemoveBoardMember = async (boardId: string, memberId: string) => {
    try {
      const board = boards.find(b => b.id === boardId)
      if (!board) return
      
      const currentMembers = board.members || []
      const newMembers = currentMembers.filter(id => id !== memberId)
      
      await apiClient.updateBoard(boardId, {
        members: newMembers
      })
      toast.success(t('boards.messages.memberRemoved'))
    } catch (error) {
      console.error('Error removing board member:', error)
      toast.error(t('boards.messages.memberRemoveFailed'))
    }
  }

  // Handle board deletion
  const handleDeleteBoard = async (boardId: string) => {
    if (!confirm(t('boards.messages.deleteConfirm'))) {
      return
    }
    
    try {
      await apiClient.deleteBoard(boardId)
      toast.success(t('boards.messages.deleted'))
      setShowBoardSettings(null)
    } catch (error) {
      console.error('Error deleting board:', error)
      toast.error(errorMessage(error))
    }
  }

  // Handle board creation
  const handleCreateBoard = async () => {
    try {
      setIsCreating(true)
      if (!session.user?.id || !organizationId) {
        console.error('Cannot create board: session has no user or organization')
        toast.error(t('boards.messages.createFailed'))
        return
      }

      // The backend records the "board created" activity itself.
      const newBoard = await apiClient.createBoard({
        title: t('boards.defaultTitle'),
        description: t('boards.defaultDescription'),
        color: '#4ADE80'
      })

      // Create default lists for the new board
      try {
        await apiClient.createList({ boardId: newBoard.id, title: t('boards.defaultLists.todo') })
        await apiClient.createList({ boardId: newBoard.id, title: t('boards.defaultLists.inProgress') })
        await apiClient.createList({ boardId: newBoard.id, title: t('boards.defaultLists.done') })
      } catch (listError) {
        console.error(`Error creating default lists of board ${newBoard.id}:`, listError)
        // Don't fail board creation if lists fail
      }

      toast.success(t('boards.messages.created'))
    } catch (error) {
      console.error('Board creation error:', error)
      toast.error(errorMessage(error))
    } finally {
      setIsCreating(false)
    }
  }

  // Predefined beautiful backgrounds
  const predefinedBackgrounds = [
    'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=800&h=600&fit=crop',
    'https://images.unsplash.com/photo-1501594907352-04cda38ebc29?w=800&h=600&fit=crop',
    'https://images.unsplash.com/photo-1500382017468-9049fed747ef?w=800&h=600&fit=crop',
    'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=800&h=600&fit=crop',
    'https://images.unsplash.com/photo-1519904981063-b0cf448d479e?w=800&h=600&fit=crop',
    'https://images.unsplash.com/photo-1464822759844-d150baec843a?w=800&h=600&fit=crop'
  ]

  if (status === 'loading') {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="w-8 h-8 bg-brand-primary rounded-full animate-spin mx-auto mb-4"></div>
          <p>{t('dashboard.templatesLoading')}</p>
        </div>
      </div>
    )
  }

  if (status === 'no-access' || status === 'error') {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-center">
        <p className={status === 'error' ? 'text-red-500 mb-4' : 'text-muted-foreground'}>
          {status === 'no-access' ? t('boards.noAccess') : t('boards.messages.loadFailed')}
        </p>
        {status === 'error' && <Button onClick={retry}>{t('boards.retry')}</Button>}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-medium">{t('boards.templatesTitle')}</h3>
          <p className="text-sm text-muted-foreground">
            {t('boards.templatesDescription')}
          </p>
        </div>
        <Button onClick={handleCreateBoard} disabled={isCreating}>
          {isCreating ? (
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
          ) : (
            <Folder className="w-4 h-4 mr-2" />
          )}
          {t('boards.newBoard')}
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {boards.map((board, index) => {
          // Check if board has custom background
          const customBackground = board.backgroundUrl || boardBackgrounds[board.id]
          
          // Beautiful gradient backgrounds like Trello
          const gradients = [
            'bg-gradient-to-br from-blue-400 via-blue-500 to-blue-600',
            'bg-gradient-to-br from-emerald-400 via-emerald-500 to-emerald-600', 
            'bg-gradient-to-br from-purple-400 via-purple-500 to-purple-600',
            'bg-gradient-to-br from-orange-400 via-orange-500 to-orange-600',
            'bg-gradient-to-br from-pink-400 via-pink-500 to-pink-600',
            'bg-gradient-to-br from-indigo-400 via-indigo-500 to-indigo-600',
          ]
          const gradient = gradients[index % gradients.length]
          
          return (
            <div key={board.id} className="relative group">
              <div
                className="rounded-lg overflow-hidden shadow-md hover:shadow-xl transition-all duration-300 cursor-pointer transform hover:-translate-y-1 relative"
                onClick={() => {
                  router.push(boardPath(String(organizationId), board.id))
                }}
              >
                {/* Cover Image - Large like Trello */}
                <div className="h-40 relative overflow-hidden">
                  {customBackground ? (
                    <img
                      src={customBackground}
                      alt={board.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className={`w-full h-full ${gradient}`} />
                  )}
                  {/* Subtle overlay for text readability */}
                  <div className="absolute inset-0 bg-black/20"></div>
                </div>
                
                {board.contentStatus === 'unavailable' && (
                  <div className="absolute bottom-2 right-2 z-20 rounded bg-red-600 px-2 py-0.5 text-xs text-white">
                    {t('boards.unavailable')}
                  </div>
                )}

                {/* Pinned Indicator */}
                {board.pinned && (
                  <div className="absolute top-2 left-2 z-20">
                    <Pin className="w-5 h-5 text-yellow-400 fill-yellow-400 drop-shadow-lg" />
                  </div>
                )}

                {/* Board Settings Menu Button */}
                <Button
                  variant="ghost"
                  size="sm"
                  className="absolute top-2 right-2 h-8 w-8 p-0 bg-black/20 hover:bg-black/40 text-white backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity z-20"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setShowBoardSettings(showBoardSettings === board.id ? null : board.id)
                  }}
                >
                  <MoreVertical className="w-4 h-4" />
                </Button>
                {/* Board Header with relative positioning */}
                {/* Board Info - Clean white background like Trello */}
                <div className="bg-white p-4">
                  <h3 className="font-semibold text-lg mb-2 text-gray-800">
                    {board.title}
                  </h3>
                  {board.description && (
                    <p className="text-gray-600 text-sm line-clamp-2 mb-3">
                      {board.description}
                    </p>
                  )}
                </div>
                
                {/* Board Stats - Clean Trello style */}
                <div className="bg-white border-t border-gray-200 p-3">
                  <div className="flex items-center justify-between text-gray-600 text-sm mb-3">
                    <div className="flex items-center space-x-4">
                      <span className="flex items-center">
                        <Folder className="w-4 h-4 mr-1" />
                        {t('boards.listCount', { count: board.lists.length })}
                      </span>
                      <span className="flex items-center">
                        <Calendar className="w-4 h-4 mr-1" />
                        {t('boards.cardCount', { count: board.lists.reduce((total, list) => total + list.cards.length, 0) })}
                      </span>
                    </div>
                  </div>
                  
                  {/* Team Members */}
                  <div className="flex items-center justify-between">
                    <BoardMemberAvatars memberIds={board.members} people={people} loaded={membersLoaded} />
                    
                    {/* Quick action indicators */}
                    <div className="flex space-x-1">
                      {board.lists.some(list => list.cards.some(card => card.dueDate)) && (
                        <div className="w-6 h-6 rounded bg-white/20 flex items-center justify-center">
                          <Calendar className="w-3 h-3 text-white" />
                        </div>
                      )}
                      <div className="w-6 h-6 rounded bg-white/20 flex items-center justify-center">
                        <MessageSquare className="w-3 h-3 text-white" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              
              {/* Board Settings Menu */}
              {showBoardSettings === board.id && (
                <>
                <div 
                  className="fixed inset-0 z-10"
                  onClick={() => setShowBoardSettings(null)}
                />
                <div 
                  className="absolute top-10 right-2 bg-white rounded-lg shadow-xl border border-gray-200 p-4 z-20 w-72"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between mb-4">
                    <h4 className="font-semibold text-gray-900">{t('boards.settings.title')}</h4>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowBoardSettings(null)}
                      className="h-6 w-6 p-0"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                  
                  <div className="space-y-3">
                    <div>
                      <h5 className="text-sm font-medium text-gray-700 mb-2">{t('boards.settings.chooseBackground')}</h5>
                      <div className="grid grid-cols-3 gap-2 mb-3">
                        {predefinedBackgrounds.map((bg, idx) => (
                          <div
                            key={idx}
                            className="w-full h-12 rounded cursor-pointer border-2 border-transparent hover:border-blue-500 transition-all"
                            style={{
                              backgroundImage: `url(${bg})`,
                              backgroundSize: 'cover',
                              backgroundPosition: 'center'
                            }}
                            onClick={() => {
                              saveBoardBackground(board.id, bg)
                              setShowBoardSettings(null)
                            }}
                          />
                        ))}
                      </div>
                    </div>
                    
                    <div>
                      <label className="block">
                        <span className="text-sm font-medium text-gray-700">{t('boards.settings.uploadPhoto')}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            if (file) {
                              handleBackgroundUpload(board.id, file)
                            }
                          }}
                          className="mt-1 block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                        />
                      </label>
                    </div>
                    
                    {customBackground && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          saveBoardBackground(board.id, null)
                          setShowBoardSettings(null)
                        }}
                        className="w-full"
                      >
                        {t('boards.settings.removeBackground')}
                      </Button>
                    )}

                    {/* Board Members Management */}
                    <div className="border-t border-gray-200 pt-3">
                      <h5 className="text-sm font-medium text-gray-700 mb-2">{t('boards.settings.members')}</h5>
                      <div className="space-y-2 max-h-40 overflow-y-auto">
                        {board.members.map(memberId => {
                          const member = availableMembers.find(m => m.id === memberId)
                          if (!member) {
                            // Not in the employee/client lists (for example a deleted user): it can still be removed.
                            return (
                              <div key={memberId} className="flex items-center justify-between p-2 bg-gray-50 rounded">
                                <div className="flex items-center space-x-2">
                                  <div className="w-6 h-6 rounded-full flex items-center justify-center text-xs bg-gray-200 text-gray-500">?</div>
                                  <p className="text-xs font-medium text-gray-500">{t('boards.unknownMember')}</p>
                                </div>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleRemoveBoardMember(board.id, memberId)}
                                  className="h-6 w-6 p-0 text-red-500 hover:text-red-700"
                                >
                                  <X className="w-3 h-3" />
                                </Button>
                              </div>
                            )
                          }
                          return (
                            <div key={memberId} className="flex items-center justify-between p-2 bg-gray-50 rounded">
                              <div className="flex items-center space-x-2">
                                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${
                                  member.type === 'employee' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
                                }`}>
                                  {initialsOf(member.name)}
                                </div>
                                <div>
                                  <p className="text-xs font-medium">{member.name}</p>
                                  <p className="text-xs text-gray-500">{t(`organization.roles.${member.type}`)}</p>
                                </div>
                              </div>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleRemoveBoardMember(board.id, memberId)}
                                className="h-6 w-6 p-0 text-red-500 hover:text-red-700"
                              >
                                <X className="w-3 h-3" />
                              </Button>
                            </div>
                          )
                        })}
                      </div>
                      <div className="mt-2">
                        <select
                          className="w-full text-sm border border-gray-300 rounded px-2 py-1"
                          onChange={(e) => {
                            const memberId = e.target.value
                            if (memberId) {
                              handleAddBoardMember(board.id, memberId)
                              e.target.value = ''
                            }
                          }}
                          defaultValue=""
                        >
                          <option value="">{t('boards.settings.addMember')}</option>
                          {availableMembers
                            .filter(m => !board.members.includes(m.id))
                            .map(member => (
                              <option key={member.id} value={member.id}>
                                {member.name} ({t(`organization.roles.${member.type}`)})
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>

                    {/* Pin Board */}
                    <div className="border-t border-gray-200 pt-3">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handlePinBoard(board.id, !board.pinned)}
                        className="w-full justify-start"
                      >
                        {board.pinned ? (
                          <>
                            <PinOff className="w-4 h-4 mr-2" />
                            {t('boards.settings.unpin')}
                          </>
                        ) : (
                          <>
                            <Pin className="w-4 h-4 mr-2" />
                            {t('boards.settings.pin')}
                          </>
                        )}
                      </Button>
                    </div>

                    {/* Delete Board */}
                    <div className="border-t border-gray-200 pt-3">
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => handleDeleteBoard(board.id)}
                        className="w-full justify-start"
                      >
                        <Trash2 className="w-4 h-4 mr-2" />
                        {t('boards.settings.delete')}
                      </Button>
                    </div>
                  </div>
                </div>
                </>
              )}
            </div>
          )
        })}

        {boards.length === 0 && (
          <div className="col-span-full flex flex-col items-center justify-center py-12 text-center">
            <Folder className="w-12 h-12 text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-2">{t('boards.empty.title')}</h3>
            <p className="text-muted-foreground mb-4">
              {t('boards.empty.description')}
            </p>
            <Button onClick={handleCreateBoard} disabled={isCreating}>
              {isCreating ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Folder className="w-4 h-4 mr-2" />
              )}
              {t('boards.createBoard')}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

interface Member {
  id: string
  name: string
  surname: string
  email: string
  position: string
  phone: string
  role: string
  level?: EmployeeLevel
  /** Only present when the viewer is an administrator or accountant. */
  salary?: Salary
  avatar: string
  joinDate: string
}

function MembersView({ session }: { session: any }) {
  const tLevel = useTranslations('employeeLevel')
  const tSalary = useTranslations('accounting.salary')
  const t = useTranslations('employees')
  const tRole = useTranslations('organization.roles')
  const tCommon = useTranslations('common')
  const format = useFormat()
  const errorMessage = useErrorMessage()
  const [salaryForm, setSalaryForm] = useState<SalaryForm>({ amount: '', currency: DEFAULT_CURRENCY })
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [members, setMembers] = useState<Member[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [editingMember, setEditingMember] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<Partial<Member & { password?: string }>>({})

  const organizationId: string = session.user?.organizationId

  // Load members function - ONLY employees, NOT clients
  const loadMembers = async () => {
    try {
      setIsLoading(true)
      
      // Clear any cached employees data
      cache.delete(cacheKeys.employees(organizationId))
      
      const allUsers = await apiClient.getEmployees() as Member[]
      
      // STRICT FILTER: Only show employees, accountants, admins - NO CLIENTS
      const employees = (allUsers || []).filter((user: any) => {
        const role = String(user.role || '').toUpperCase().trim()
        // EXCLUDE clients completely
        if (role === 'CLIENT') {
          return false
        }
        // Only include: EMPLOYEE, ACCOUNTANT, ADMIN
        return role === 'EMPLOYEE' || role === 'ACCOUNTANT' || role === 'ADMIN'
      })
      
      console.log('Loaded employees (filtered):', employees.length, 'from', allUsers.length, 'total users')
      setMembers(employees)
    } catch (error) {
      console.error('Error fetching employees:', error)
      toast.error(t('messages.loadFailed'))
    } finally {
      setIsLoading(false)
    }
  }

  // Fetch employees on component mount
  useEffect(() => {
    loadMembers()
  }, [])

  const handleEmployeeCreated = async () => {
    // Reload members to get fresh data from backend
    await loadMembers()
  }

  const handleEditMember = (member: Member) => {
    setEditingMember(member.id)
    setEditForm({
      name: member.name,
      surname: member.surname,
      email: member.email,
      position: member.position,
      role: member.role,
      level: member.level ?? DEFAULT_EMPLOYEE_LEVEL
    })
    setSalaryForm(salaryToForm(member.salary, DEFAULT_CURRENCY))
  }

  const handleSaveEdit = async (memberId: string) => {
    try {
      // Only send password if it's provided (not empty)
      const { salary: _ignoredSalary, ...updateData } = editForm
      if (!updateData.password || updateData.password.trim() === '') {
        delete updateData.password
      }

      let salary: Salary | null | undefined
      try {
        salary = formToSalary(salaryForm, members.find(member => member.id === memberId)?.salary !== undefined)
      } catch (salaryError) {
        console.error('Invalid salary:', salaryError)
        toast.error(tSalary('invalid'))
        return
      }
      
      // API call to update member
      await apiClient.updateEmployee(memberId, {
        ...updateData,
        ...(salary !== undefined ? { salary } : {})
      })
      
      // Reload members to get fresh data from backend
      await loadMembers()
      
      setEditingMember(null)
      setEditForm({})
      toast.success(t('messages.updated'))
    } catch (error) {
      console.error('Error updating member:', error)
      toast.error(errorMessage(error))
    }
  }

  const handleCancelEdit = () => {
    setEditingMember(null)
    setEditForm({})
  }

  const handleDeleteMember = async (memberId: string) => {
    if (!confirm(t('messages.deleteConfirm'))) return
    
    try {
      console.log('Deleting employee:', { organizationId, memberId })
      const result = await apiClient.deleteEmployee(memberId)
      console.log('Delete employee result:', result)
      // Reload members to get fresh data from backend
      await loadMembers()
      toast.success(t('messages.deleted'))
    } catch (error) {
      console.error('Error deleting employee:', error)
      toast.error(errorMessage(error))
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-medium">{t('title')}</h3>
          <p className="text-sm text-muted-foreground">
            {t('description')}
          </p>
        </div>
        <Button onClick={() => setIsCreateModalOpen(true)}>
          <UserCheck className="w-4 h-4 mr-2" />
          {t('add')}
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <div className="flex items-center space-x-2">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>{t('loading')}</span>
          </div>
        </div>
      ) : members.length === 0 ? (
        <div className="text-center py-8">
          <UserCheck className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
          <h3 className="text-lg font-medium mb-2">{t('emptyTitle')}</h3>
          <p className="text-muted-foreground mb-4">
            {t('emptyDescription')}
          </p>
          <Button onClick={() => setIsCreateModalOpen(true)}>
            <UserCheck className="w-4 h-4 mr-2" />
            {t('addFirst')}
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {members.map((member) => (
            <Card key={member.id} className="relative">
              {/* Edit Button */}
              <div className="absolute top-3 right-3 flex space-x-1">
                {editingMember === member.id ? (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 hover:bg-green-100 hover:text-green-600"
                      onClick={() => handleSaveEdit(member.id)}
                    >
                      <Save className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 hover:bg-gray-100"
                      onClick={handleCancelEdit}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 hover:bg-blue-100 hover:text-blue-600"
                      onClick={() => handleEditMember(member)}
                    >
                      <Edit className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 hover:bg-red-100 hover:text-red-600"
                      onClick={() => handleDeleteMember(member.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </>
                )}
              </div>

              <CardHeader className="pb-3 pr-16">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 bg-brand-primary/10 rounded-full flex items-center justify-center">
                    <span className="text-brand-primary font-medium">
                      {member.name?.charAt(0) ?? ''}
                    </span>
                  </div>
                  <div className="flex-1">
                    {editingMember === member.id ? (
                      <div className="space-y-2">
                        <Input
                          value={editForm.name || ''}
                          onChange={(e) => setEditForm({...editForm, name: e.target.value})}
                          placeholder={t('firstName')}
                          className="h-8 text-sm"
                        />
                        <Input
                          value={editForm.surname || ''}
                          onChange={(e) => setEditForm({...editForm, surname: e.target.value})}
                          placeholder={t('lastName')}
                          className="h-8 text-sm"
                        />
                        <Input
                          value={editForm.email || ''}
                          onChange={(e) => setEditForm({...editForm, email: e.target.value})}
                          placeholder={t('email')}
                          className="h-8 text-sm"
                        />
                      </div>
                    ) : (
                      <>
                        <CardTitle className="text-base">
                          {member.name} {member.surname}
                        </CardTitle>
                        <p className="text-sm text-muted-foreground">{member.email}</p>
                      </>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('position')}:</span>
                    {editingMember === member.id ? (
                      <Input
                        value={editForm.position || ''}
                        onChange={(e) => setEditForm({...editForm, position: e.target.value})}
                        placeholder={t('position')}
                        className="h-6 text-xs w-24"
                      />
                    ) : (
                      <span className="text-sm font-medium">{member.position || tCommon('notSpecified')}</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('role')}:</span>
                    {editingMember === member.id ? (
                      <select
                        value={editForm.role || member.role}
                        onChange={(e) => setEditForm({...editForm, role: e.target.value})}
                        className="h-6 text-xs w-20 border rounded px-1"
                      >
                        <option value="EMPLOYEE">{tRole('employee')}</option>
                        <option value="ACCOUNTANT">{tRole('accountant')}</option>
                        <option value="ADMIN">{tRole('admin')}</option>
                      </select>
                    ) : (
                      <span className={`text-sm px-2 py-1 rounded-full ${
                        member.role === 'ADMIN' 
                          ? 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200'
                          : member.role === 'ACCOUNTANT'
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200'
                          : 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                      }`}>
                        {member.role === 'ADMIN' ? tRole('admin') :
                         member.role === 'ACCOUNTANT' ? tRole('accountant') : tRole('employee')}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{tLevel('label')}:</span>
                    {editingMember === member.id ? (
                      <select
                        value={editForm.level ?? member.level ?? DEFAULT_EMPLOYEE_LEVEL}
                        onChange={(e) => setEditForm({...editForm, level: e.target.value as EmployeeLevel})}
                        className="h-6 text-xs w-24 border rounded px-1"
                      >
                        {EMPLOYEE_LEVELS.map(level => (
                          <option key={level} value={level}>{tLevel(level)}</option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-sm">{tLevel(member.level ?? DEFAULT_EMPLOYEE_LEVEL)}</span>
                    )}
                  </div>
                  {(editingMember === member.id || member.salary) && (
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">{tSalary('label')}:</span>
                      {editingMember === member.id ? (
                        <SalaryFields id={`salary-${member.id}`} value={salaryForm} onChange={setSalaryForm} className="h-6 text-xs w-24" />
                      ) : member.salary && (
                        <span className="text-sm">
                          {format.currency(member.salary.amount, member.salary.currency)}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('joinDate')}:</span>
                    <span className="text-sm">
                      {member.joinDate ? format.date(member.joinDate) : tCommon('notSpecified')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('password')}:</span>
                    {editingMember === member.id ? (
                      <Input
                        type="password"
                        value={editForm.password || ''}
                        onChange={(e) => setEditForm({...editForm, password: e.target.value})}
                        placeholder={t('newPasswordPlaceholder')}
                        className="h-6 text-xs w-40"
                      />
                    ) : (
                      <span className="text-sm text-muted-foreground">••••••••</span>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create Employee Modal */}
      {organizationId && (
        <CreateEmployeeModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onEmployeeCreated={handleEmployeeCreated}
        />
      )}
    </div>
  )
}

function ClientsView({ session }: { session: any }) {
  const tClientStatus = useTranslations('clientStatus')
  const t = useTranslations('clients')
  const tCommon = useTranslations('common')
  const errorMessage = useErrorMessage()
  const [clients, setClients] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [editingClient, setEditingClient] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<Partial<any>>({})
  const organizationId: string = session.user?.organizationId

  useEffect(() => {
    loadClients()
  }, [])

  const loadClients = async () => {
    try {
      setIsLoading(true)
      const clientsData = await apiClient.getClients() as any[]
      setClients(clientsData)
    } catch (error) {
      console.error('Error loading clients:', error)
      toast.error(t('messages.loadFailed'))
    } finally {
      setIsLoading(false)
    }
  }

  const handleClientCreated = () => {
    loadClients()
  }

  const handleEditClient = (client: any) => {
    setEditingClient(client.id)
    setEditForm({
      name: client.name,
      email: client.email,
      phone: client.phone,
      company: client.company,
      address: client.address,
      notes: client.notes
    })
  }

  const handleSaveClientEdit = async (clientId: string) => {
    try {
      // Only send password if it's provided (not empty)
      const updateData = { ...editForm }
      if (!updateData.password || updateData.password.trim() === '') {
        delete updateData.password
      }
      
      await apiClient.updateClient(clientId, updateData)
      
      // Reload clients to get fresh data from backend
      await loadClients()
      
      setEditingClient(null)
      setEditForm({})
      toast.success(t('messages.updated'))
    } catch (error) {
      console.error('Error updating client:', error)
      toast.error(errorMessage(error))
    }
  }

  const handleCancelClientEdit = () => {
    setEditingClient(null)
    setEditForm({})
  }

  const handleDeleteClient = async (clientId: string) => {
    if (!confirm(t('messages.deleteConfirm'))) return
    
    try {
      console.log('Deleting client:', { organizationId, clientId })
      const result = await apiClient.deleteClient(clientId)
      console.log('Delete client result:', result)
      // Reload clients to get fresh data from backend
      await loadClients()
      toast.success(t('messages.deleted'))
    } catch (error) {
      console.error('Error deleting client:', error)
      toast.error(errorMessage(error))
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
          <p className="mt-2 text-sm text-muted-foreground">{t('loading')}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-medium">{t('title')}</h3>
          <p className="text-sm text-muted-foreground">
            {t('description')}
          </p>
        </div>
        <Button onClick={() => setIsCreateModalOpen(true)}>
          <Building2 className="w-4 h-4 mr-2" />
          {t('add')}
        </Button>
      </div>

      {clients.length === 0 ? (
        <div className="text-center py-12">
          <Building2 className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-semibold mb-2">{t('emptyTitle')}</h3>
          <p className="text-muted-foreground mb-4">{t('emptyDescription')}</p>
          <Button onClick={() => setIsCreateModalOpen(true)}>
            <Building2 className="w-4 h-4 mr-2" />
            {t('addFirst')}
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {clients.map((client) => (
            <Card key={client.id} className="relative">
              {/* Edit Button */}
              <div className="absolute top-3 right-3 flex space-x-1">
                {editingClient === client.id ? (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 hover:bg-green-100 hover:text-green-600"
                      onClick={() => handleSaveClientEdit(client.id)}
                    >
                      <Save className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 hover:bg-gray-100"
                      onClick={handleCancelClientEdit}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 hover:bg-blue-100 hover:text-blue-600"
                      onClick={() => handleEditClient(client)}
                    >
                      <Edit className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 hover:bg-red-100 hover:text-red-600"
                      onClick={() => handleDeleteClient(client.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </>
                )}
              </div>

              <CardHeader className="pb-3 pr-16">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 bg-blue-100 dark:bg-blue-900 rounded-full flex items-center justify-center">
                    <Building2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div className="flex-1">
                    {editingClient === client.id ? (
                      <div className="space-y-2">
                        <Input
                          value={editForm.name || ''}
                          onChange={(e) => setEditForm({...editForm, name: e.target.value})}
                          placeholder={t('namePlaceholder')}
                          className="h-8 text-sm"
                        />
                        <Input
                          value={editForm.email || ''}
                          onChange={(e) => setEditForm({...editForm, email: e.target.value})}
                          placeholder={t('email')}
                          className="h-8 text-sm"
                        />
                      </div>
                    ) : (
                      <>
                        <CardTitle className="text-base">{client.name}</CardTitle>
                        <p className="text-sm text-muted-foreground">{client.email}</p>
                      </>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('company')}:</span>
                    {editingClient === client.id ? (
                      <Input
                        value={editForm.company || ''}
                        onChange={(e) => setEditForm({...editForm, company: e.target.value})}
                        placeholder={t('company')}
                        className="h-6 text-xs w-24"
                      />
                    ) : (
                      <span className="text-sm font-medium">{client.company || tCommon('notSpecified')}</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('phone')}:</span>
                    {editingClient === client.id ? (
                      <Input
                        value={editForm.phone || ''}
                        onChange={(e) => setEditForm({...editForm, phone: e.target.value})}
                        placeholder={t('phone')}
                        className="h-6 text-xs w-24"
                      />
                    ) : (
                      <span className="text-sm">{client.phone || '-'}</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('status')}:</span>
                    {editingClient === client.id ? (
                      <select
                        value={editForm.status || client.status || 'active'}
                        onChange={(e) => setEditForm({...editForm, status: e.target.value})}
                        className="h-6 text-xs w-24 border rounded px-1"
                      >
                        <option value="active">{tClientStatus('active')}</option>
                        <option value="inactive">{tClientStatus('inactive')}</option>
                      </select>
                    ) : (
                      <span className={`text-sm px-2 py-1 rounded-full ${
                        client.status === 'active' 
                          ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200' 
                          : 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-200'
                      }`}>
                        {client.status === 'active' || client.status === 'inactive' ? tClientStatus(client.status) : client.status}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('projects')}:</span>
                    <span className="text-sm font-medium">{client.projects}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('password')}:</span>
                    {editingClient === client.id ? (
                      <Input
                        type="password"
                        value={editForm.password || ''}
                        onChange={(e) => setEditForm({...editForm, password: e.target.value})}
                        placeholder={t('newPasswordPlaceholder')}
                        className="h-6 text-xs w-40"
                      />
                    ) : (
                      <span className="text-sm text-muted-foreground">••••••••</span>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create Client Modal */}
      {organizationId && (
        <CreateClientModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onClientCreated={handleClientCreated}
        />
      )}
    </div>
  )
}
