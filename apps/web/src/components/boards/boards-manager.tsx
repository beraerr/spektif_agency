'use client'

import type { Session } from 'next-auth'
import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { EMPLOYEE_LEVELS, DEFAULT_EMPLOYEE_LEVEL, type EmployeeLevel } from '@/types/user'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Calendar, MessageSquare, Users, BarChart3, Home, UserCheck, Building2, LogOut, Sparkles, Folder, Wallet, MoreVertical, Image, Upload, X, Loader2, Edit, Save, Trash2, Pin, PinOff } from 'lucide-react'
import { apiClient } from '@/lib/api'
import { toast } from 'sonner'
import { SalaryFields, formToSalary, salaryToForm, type SalaryForm } from '@/components/employee/salary-fields'
import { DEFAULT_CURRENCY } from '@/types/board'
import type { Salary } from '@/types/user'
import { CreateEmployeeModal } from '@/components/employee/create-employee-modal'
import { CreateClientModal } from '@/components/client/create-client-modal'
import { LiveBoardsProvider, useLiveBoards } from '@/contexts/live-boards-context'
import { useFormat } from '@/hooks/use-format'
import { useErrorMessage } from '@/hooks/use-error-message'
import { boardPath, loginPath } from '@/lib/routes'
import { initialsOf } from '@/lib/people'
import { BoardMemberAvatars } from '@/components/board/board-member-avatars'
import { usePeople } from '@/hooks/use-people'
import type { ClientSummary, StaffSummary } from '@/lib/api'
import { BoardTile } from '@/components/dashboard/board-tile'
import { useNow } from '@/hooks/use-now'

/** A person who can be put on a board: an employee or a client. */
interface AvailableMember {
  id: string
  name: string
  type: 'employee' | 'client'
}

export function BoardsManager({ session }: { session: Session }) {
  const now = useNow()
  const t = useTranslations()
  const errorMessage = useErrorMessage()
  const organizationId: string | undefined = session.user?.organizationId
  const { boards, status, retry } = useLiveBoards()
  const [showBoardSettings, setShowBoardSettings] = useState<string | null>(null)
  const [boardBackgrounds, setBoardBackgrounds] = useState<{[key: string]: string}>({})
  const [isCreating, setIsCreating] = useState(false)
  const { employees, clients, loading: loadingMembers } = usePeople({ enabled: Boolean(organizationId) })
  const availableMembers = useMemo<AvailableMember[]>(() => [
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
  ], [employees, clients])
  const membersLoaded = !loadingMembers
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
          <h3 className="type-h2 text-foreground">{t('boards.templatesTitle')}</h3>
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
        {boards.map((board) => {
          // The cover chosen on this device is the fallback until the board has its own (shared) background.
          const customBackground = board.backgroundUrl || boardBackgrounds[board.id]

          return (
            <div key={board.id} className="relative group">
              <BoardTile
                board={{ ...board, backgroundUrl: customBackground }}
                organizationId={String(organizationId)}
                people={people}
                peopleLoaded={membersLoaded}
                now={now}
                onTogglePin={(target) => handlePinBoard(target.id, target.pinned !== true)}
                cornerAction={
                  <button
                    type="button"
                    aria-label={t('boards.settings.title')}
                    aria-expanded={showBoardSettings === board.id}
                    onClick={() => setShowBoardSettings(showBoardSettings === board.id ? null : board.id)}
                    className="inline-flex size-8 items-center justify-center rounded-full border border-white/20 bg-black/35 text-white backdrop-blur-md transition-colors hover:bg-black/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <MoreVertical className="size-4" aria-hidden />
                  </button>
                }
              />

              {/* Board Settings Menu */}
              {showBoardSettings === board.id && (
                <>
                <div 
                  className="fixed inset-0 z-10"
                  onClick={() => setShowBoardSettings(null)}
                />
                <div 
                  className="absolute top-10 right-2 glass-card bg-popover/95 p-4 z-30 w-72"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between mb-4">
                    <h4 className="font-semibold text-foreground">{t('boards.settings.title')}</h4>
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
                      <h5 className="text-sm font-medium text-foreground-2 mb-2">{t('boards.settings.chooseBackground')}</h5>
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
                        <span className="text-sm font-medium text-foreground-2">{t('boards.settings.uploadPhoto')}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            if (file) {
                              handleBackgroundUpload(board.id, file)
                            }
                          }}
                          className="mt-1 block w-full text-sm text-foreground-3 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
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
                    <div className="border-t border-hairline pt-3">
                      <h5 className="text-sm font-medium text-foreground-2 mb-2">{t('boards.settings.members')}</h5>
                      <div className="space-y-2 max-h-40 overflow-y-auto">
                        {board.members.map(memberId => {
                          const member = availableMembers.find(m => m.id === memberId)
                          if (!member) {
                            // Not in the employee/client lists (for example a deleted user): it can still be removed.
                            return (
                              <div key={memberId} className="flex items-center justify-between p-2 bg-glass-hover rounded">
                                <div className="flex items-center space-x-2">
                                  <div className="w-6 h-6 rounded-full flex items-center justify-center text-xs bg-glass-hover text-foreground-3">?</div>
                                  <p className="text-xs font-medium text-foreground-3">{t('boards.unknownMember')}</p>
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
                            <div key={memberId} className="flex items-center justify-between p-2 bg-glass-hover rounded">
                              <div className="flex items-center space-x-2">
                                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${
                                  member.type === 'employee' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
                                }`}>
                                  {initialsOf(member.name)}
                                </div>
                                <div>
                                  <p className="text-xs font-medium">{member.name}</p>
                                  <p className="text-xs text-foreground-3">{t(`organization.roles.${member.type}`)}</p>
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
                          className="w-full text-sm border border-hairline rounded px-2 py-1"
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
                    <div className="border-t border-hairline pt-3">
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
                    <div className="border-t border-hairline pt-3">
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
