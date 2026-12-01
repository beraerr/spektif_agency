'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  ArrowLeft,
  Plus,
  Star,
  Users,
  Settings,
  Loader2,
  Lock,
  Archive
} from 'lucide-react'
import { DragDropBoard } from '@/components/board/drag-drop-board'
import { ListData, CardData, ListChanges, ClientOption } from '@/components/board/droppable-list'
import { ArchivedCardsDialog } from '@/components/board/archived-cards-dialog'
import { useBoard } from '@/hooks/use-board'
import { useErrorMessage } from '@/hooks/use-error-message'
import { toast } from 'sonner'
import { CardModal } from '@/components/board/card-modal'
import { ThemeSwitcher } from '@/components/theme-switcher'
import { LanguageSwitcher } from '@/components/language-switcher'
import { apiClient } from '@/lib/api'
import { invalidateDeadlines } from '@/hooks/use-deadlines'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { X } from 'lucide-react'

export default function BoardPage() {
  const params = useParams()
  const orgId = params.orgId as string
  const boardId = params.boardId as string
  const t = useTranslations()
  const searchParams = useSearchParams()
  const requestedCardId = searchParams.get('card')

  const errorMessage = useErrorMessage()

  // The board is live: changes made in this or any other window arrive through Firestore listeners.
  const {
    board,
    status,
    retry,
    createList,
    updateList,
    deleteList,
    createCard,
    updateCard,
    moveCard,
    deleteCard,
    archiveCard,
    restoreCard,
    reorderLists,
    updateBoard
  } = useBoard(boardId)

  // The open card is looked up in the live board, so edits of other people show up without reopening it.
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null)
  const [isCardModalOpen, setIsCardModalOpen] = useState(false)
  // Cards this user archived or deleted: their disappearance is not news.
  const removedByUser = useRef(new Set<string>())
  const [availableMembers, setAvailableMembers] = useState<any[]>([])
  const [showMemberDropdown, setShowMemberDropdown] = useState(false)
  const [showAllMembersDropdown, setShowAllMembersDropdown] = useState(false)
  const [isArchivedDialogOpen, setIsArchivedDialogOpen] = useState(false)
  // Background is handled by the layout

  // Load available members (employees + clients)
  useEffect(() => {
    const loadMembers = async () => {
      try {
        const [employees, clients] = await Promise.all([
          apiClient.getEmployees() as Promise<any[]>,
          apiClient.getClients() as Promise<any[]>
        ])
        
        const allMembers = [
          ...(employees || []).map(emp => ({
            id: emp.id,
            name: `${emp.name} ${emp.surname || ''}`.trim(),
            email: emp.email,
            type: 'employee',
            role: emp.role
          })),
          ...(clients || []).map(client => ({
            id: client.id,
            name: client.name || client.company,
            email: client.email,
            type: 'client',
            role: 'client'
          }))
        ]
        
        setAvailableMembers(allMembers)
      } catch (error) {
        console.error('Error loading members:', error)
      }
    }
    
    loadMembers()
  }, [orgId])

  // Handle member addition/removal
  const handleAddMember = async (memberId: string) => {
    try {
      const memberIds = board?.members ?? []

      if (memberIds.includes(memberId)) {
        toast.error(t('boards.messages.memberAlreadyAdded'))
        return
      }
      
      // Add the new member ID
      const newMembers = [...memberIds, memberId]
      
      await updateBoard({
        members: newMembers
      })
      
      toast.success(t('boards.messages.memberAdded'))
      setShowMemberDropdown(false)
    } catch (error) {
      console.error('Error adding member:', error)
      toast.error(t('boards.messages.memberAddFailed'))
    }
  }

  const handleRemoveMember = async (memberId: string) => {
    try {
      const newMembers = (board?.members ?? []).filter(id => id !== memberId)

      await updateBoard({
        members: newMembers
      })
      
      toast.success(t('boards.messages.memberRemoved'))
    } catch (error) {
      console.error('Error removing member:', error)
      toast.error(t('boards.messages.memberRemoveFailed'))
    }
  }

  // Clients of the organization that a list can be assigned to
  const clientOptions: ClientOption[] = availableMembers
    .filter(member => member.type === 'client')
    .map(member => ({ id: member.id, name: member.name }))

  // Convert board data to ListData format for drag-drop component
  const lists = useMemo<ListData[]>(() => (board?.lists ?? []).map(list => ({
    id: list.id,
    title: list.title,
    isDone: list.isDone === true,
    clientId: list.clientId ?? null,
    cards: list.cards.map(card => ({
      id: card.id,
      title: card.title,
      description: card.description || '',
      dueDate: card.dueDate,
      listId: card.listId,
      scopes: card.scopes,
      status: card.status,
      memberIds: card.memberIds,
      attachments: card.attachments,
      checklist: card.checklist ?? []
    }))
  })), [board])

  const selectedCard = useMemo<CardData | null>(() => {
    if (!selectedCardId) return null
    for (const list of lists) {
      const card = list.cards.find(candidate => candidate.id === selectedCardId)
      if (card) return card
    }
    return null
  }, [lists, selectedCardId])

  const closeCardModal = () => {
    if (selectedCardId) removedByUser.current.delete(selectedCardId)
    setIsCardModalOpen(false)
    setSelectedCardId(null)
  }

  // Open the card named in ?card= (used by deadline links) once the board has loaded
  const [openedRequestedCardId, setOpenedRequestedCardId] = useState<string | null>(null)
  useEffect(() => {
    if (!requestedCardId || openedRequestedCardId === requestedCardId) return
    if (lists.some(list => list.cards.some(card => card.id === requestedCardId))) {
      setSelectedCardId(requestedCardId)
      setIsCardModalOpen(true)
      setOpenedRequestedCardId(requestedCardId)
    }
  }, [requestedCardId, openedRequestedCardId, lists])

  // The open card was archived or deleted (by someone else, unless this user did it): close it and say so.
  useEffect(() => {
    if (!selectedCardId || status !== 'ready' || selectedCard) return
    const removedHere = removedByUser.current.delete(selectedCardId)
    setIsCardModalOpen(false)
    setSelectedCardId(null)
    if (!removedHere) {
      toast.info(t('board.messages.cardUnavailable'))
    }
  }, [selectedCardId, selectedCard, status, t])

  // Drag-and-drop shows its result at once and rolls back with its own error message (see useBoard).
  const handleMoveCard = async (cardId: string, listId: string, index: number) => {
    try {
      await moveCard(cardId, listId, index)
    } catch (error) {
      console.error('Failed to move card:', error)
      toast.error(t('board.moveFailed'), { description: errorMessage(error) })
    }
  }

  const handleReorderLists = async (listIds: string[]) => {
    try {
      await reorderLists(listIds)
    } catch (error) {
      console.error('Failed to reorder lists:', error)
      toast.error(t('board.messages.positionsSaveFailed'), { description: errorMessage(error) })
    }
  }

  const handleCardClick = (card: CardData) => {
    setSelectedCardId(card.id)
    setIsCardModalOpen(true)
  }

  // Archive and delete: remember the card so its disappearance is not reported as someone else's change.
  const handleCardRemoval = async (card: CardData, remove: (cardId: string) => Promise<void>) => {
    removedByUser.current.add(card.id)
    try {
      await remove(card.id)
    } catch (error) {
      removedByUser.current.delete(card.id)
      throw error
    }
  }

  const handleCardUpdate = async (updatedCard: CardData) => {
    try {
      // Membership is changed through the add/remove member endpoints. The board state updates
      // itself when the change arrives from Firestore.
      await updateCard(updatedCard.id, {
        title: updatedCard.title,
        description: updatedCard.description,
        dueDate: updatedCard.dueDate,
        attachments: updatedCard.attachments,
        checklist: updatedCard.checklist ?? [],
        scopes: updatedCard.scopes ?? [],
        status: updatedCard.status ?? null
      })

      invalidateDeadlines()
      toast.success(t('cardModal.cardUpdated'))
    } catch (error) {
      console.error('Failed to update card:', error)
      toast.error(t('cardModal.cardUpdateFailed'))
    }
  }

  const handleListUpdate = async (listId: string, changes: ListChanges) => {
    try {
      await updateList(listId, changes)
      toast.success(t('listMenu.updated'))
    } catch (error) {
      console.error('Failed to update list:', error)
      toast.error(t('listMenu.updateFailed'))
    }
  }

  // The list component shows the failure itself, so errors are passed on.
  const handleDeleteList = async (listId: string) => {
    await deleteList(listId)
    invalidateDeadlines()
    toast.success(t('listMenu.deleted'))
  }

  const handleAddList = async () => {
    try {
      await createList(t('board.defaultListTitle'))
      toast.success(t('board.messages.listCreated'))
    } catch (error) {
      console.error('Failed to create list:', error)
      toast.error(t('board.messages.listCreateFailed'))
    }
  }

  const handleAddCard = async (listId: string) => {
    try {
      await createCard(listId, {
        title: t('board.defaultCardTitle'),
        description: ''
      })
      toast.success(t('board.messages.cardCreated'))
    } catch (error) {
      console.error('Failed to create card:', error)
      toast.error(t('board.messages.cardCreateFailed'))
    }
  }

  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100">
        <div className="text-center">
          <Loader2 className="w-8 h-8 animate-spin mx-auto mb-4 text-blue-600" />
          <p className="text-gray-600">{t('board.loading')}</p>
        </div>
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-red-50 to-pink-100">
        <div className="text-center">
          <p className="text-red-600 mb-4">{t('board.loadFailed')}</p>
          <Button onClick={retry}>
            {t('board.retry')}
          </Button>
        </div>
      </div>
    )
  }

  if (status === 'no-access') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-50 to-slate-100">
        <div className="text-center">
          <Lock className="w-8 h-8 mx-auto mb-4 text-gray-500" />
          <p className="text-gray-700">{t('board.noAccess')}</p>
        </div>
      </div>
    )
  }

  // Not found (or, defensively, no board data although the status says ready)
  if (status === 'not-found' || !board) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-50 to-slate-100">
        <div className="text-center">
          <p className="text-gray-600">{t('board.notFound')}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen relative overflow-hidden">
      
      {/* Header */}
      <header className="relative z-10 bg-black/10 dark:bg-black/30 backdrop-blur-sm border-b border-white/10 dark:border-white/20">
        <div className="flex items-center justify-between px-6 py-3">
          <div className="flex items-center space-x-4">
            <div className="flex items-center space-x-3">
              <h1 className="text-lg font-semibold text-white">{board.title || t('board.untitled')}</h1>
              <Button variant="ghost" size="sm" className="text-white/80 hover:bg-white/10 w-8 h-8 p-0">
                <Star className="w-4 h-4" />
              </Button>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            <div className="flex items-center space-x-1">
              {board?.members?.slice(0, 3).map(memberId => {
                const member = availableMembers.find(m => m.id === memberId)
                if (!member) return null
                
                const initials = member.name.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2)
                return (
                  <Avatar 
                    key={memberId} 
                    className="w-8 h-8 border-2 border-white/30 cursor-pointer hover:scale-110 transition-transform"
                    onClick={() => handleRemoveMember(memberId)}
                    title={t('board.removeMemberHint', { name: member.name })}
                  >
                    <AvatarFallback className={`${member.type === 'employee' ? 'bg-blue-500' : 'bg-purple-500'} text-white text-xs font-medium`}>
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                )
              })}
              {board?.members && board.members.length > 3 && (
                <DropdownMenu open={showAllMembersDropdown} onOpenChange={setShowAllMembersDropdown}>
                  <DropdownMenuTrigger asChild>
                    <Avatar className="w-8 h-8 border-2 border-white/30 cursor-pointer hover:scale-110 transition-transform">
                      <AvatarFallback className="bg-gray-500 text-white text-xs font-medium">
                        +{board.members.length - 3}
                      </AvatarFallback>
                    </Avatar>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-64 bg-white dark:bg-gray-800 max-h-96 overflow-y-auto">
                    <div className="p-2">
                      <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2 px-2">{t('board.allMembers', { count: board.members.length })}</p>
                      {/* Show all members except the first 3 that are already displayed */}
                      {board.members.slice(3).map(memberId => {
                        const member = availableMembers.find(m => m.id === memberId)
                        if (!member) return null
                        
                        const initials = member.name.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2)
                        return (
                          <DropdownMenuItem
                            key={memberId}
                            className="flex items-center justify-between cursor-pointer px-2 py-2 hover:bg-gray-100 dark:hover:bg-gray-700"
                            onSelect={(e) => e.preventDefault()}
                          >
                            <div className="flex items-center space-x-2 flex-1">
                              <Avatar className="w-8 h-8">
                                <AvatarFallback className={`${member.type === 'employee' ? 'bg-blue-500' : 'bg-purple-500'} text-white text-xs font-medium`}>
                                  {initials}
                                </AvatarFallback>
                              </Avatar>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                                  {member.name}
                                </p>
                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                  {t(`organization.roles.${member.type}`)}
                                </p>
                              </div>
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 w-6 p-0 hover:bg-red-100 dark:hover:bg-red-900/30 text-gray-500 hover:text-red-600 dark:hover:text-red-400"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleRemoveMember(memberId)
                                setShowAllMembersDropdown(false)
                              }}
                              title={t('board.removeMember')}
                            >
                              <X className="w-4 h-4" />
                            </Button>
                          </DropdownMenuItem>
                        )
                      })}
                      {board.members.slice(3).length === 0 && (
                        <div className="px-2 py-4 text-center">
                          <p className="text-sm text-gray-500">{t('board.noMembersToShow')}</p>
                        </div>
                      )}
                    </div>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <DropdownMenu open={showMemberDropdown} onOpenChange={setShowMemberDropdown}>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="text-white/90 hover:bg-white/10 border border-white/20 w-8 h-8 p-0">
                    <Plus className="w-4 h-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56 bg-white dark:bg-gray-800">
                  {availableMembers
                    .filter(m => !board?.members?.includes(m.id))
                    .map(member => (
                      <DropdownMenuItem
                        key={member.id}
                        onClick={() => handleAddMember(member.id)}
                        className="cursor-pointer"
                      >
                        <div className="flex items-center space-x-2">
                          <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${
                            member.type === 'employee' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
                          }`}>
                            {member.name.charAt(0)}
                          </div>
                          <div>
                            <p className="text-sm font-medium">{member.name}</p>
                            <p className="text-xs text-gray-500">{t(`organization.roles.${member.type}`)}</p>
                          </div>
                        </div>
                      </DropdownMenuItem>
                    ))}
                  {availableMembers.filter(m => !board?.members?.includes(m.id)).length === 0 && (
                    <DropdownMenuItem disabled>
                      <p className="text-sm text-gray-500">{t('board.allMembersAdded')}</p>
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <Button
              variant="ghost"
              size="sm"
              className="text-white/90 hover:bg-white/10 border border-white/20"
              onClick={() => setIsArchivedDialogOpen(true)}
            >
              <Archive className="w-4 h-4 mr-2" />
              {t('archivedCards.button')}
            </Button>

            <LanguageSwitcher />
            <ThemeSwitcher />
          </div>
        </div>
      </header>

      {/* Board Content */}
      <main className="relative z-10 h-[calc(100vh-64px)] overflow-hidden">
        <div className="h-full pt-6">
          <DragDropBoard
            lists={lists}
            clients={clientOptions}
            onMoveCard={handleMoveCard}
            onReorderLists={handleReorderLists}
            onCardClick={handleCardClick}
            onAddList={handleAddList}
            onAddCard={handleAddCard}
            onUpdateList={handleListUpdate}
            onDeleteList={handleDeleteList}
          />
        </div>
      </main>

      {/* Card Modal */}
      <CardModal
        card={selectedCard}
        isOpen={isCardModalOpen}
        onClose={closeCardModal}
        onUpdate={handleCardUpdate}
        onArchive={card => handleCardRemoval(card, archiveCard)}
        onDelete={card => handleCardRemoval(card, deleteCard)}
        boardId={boardId}
      />

      <ArchivedCardsDialog
        isOpen={isArchivedDialogOpen}
        onClose={() => setIsArchivedDialogOpen(false)}
        boardId={boardId}
        onRestore={restoreCard}
      />
    </div>
  )
}