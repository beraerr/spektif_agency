'use client'

import { useState, useMemo } from 'react'
import { useParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  Plus,
  Star,
  Loader2,
  Lock,
  Archive,
  X
} from 'lucide-react'
import { DragDropBoard } from '@/components/board/drag-drop-board'
import { ListData, CardData, ListChanges, ClientOption } from '@/components/board/droppable-list'
import { ArchivedCardsDialog } from '@/components/board/archived-cards-dialog'
import { useBoard } from '@/hooks/use-board'
import { useCardModal } from '@/hooks/use-card-modal'
import { toCardData } from '@/lib/board-cards'
import { useErrorMessage } from '@/hooks/use-error-message'
import { toast } from 'sonner'
import { CardModal } from '@/components/board/card-modal'
import { StaffHeader } from '@/components/staff-header'
import { usePeople } from '@/hooks/use-people'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export default function BoardPage() {
  const params = useParams()
  const boardId = params.boardId as string
  const t = useTranslations()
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

  const { employees, clients } = usePeople()
  const availableMembers = useMemo(() => [
    ...employees.map(emp => ({
      id: emp.id,
      name: `${emp.name} ${emp.surname || ''}`.trim(),
      email: emp.email,
      type: 'employee' as const,
      role: emp.role
    })),
    ...clients.map(client => ({
      id: client.id,
      name: client.name || client.company || client.id,
      email: client.email,
      type: 'client' as const,
      role: 'client'
    }))
  ], [employees, clients])
  const [showMemberDropdown, setShowMemberDropdown] = useState(false)
  const [showAllMembersDropdown, setShowAllMembersDropdown] = useState(false)
  const [isArchivedDialogOpen, setIsArchivedDialogOpen] = useState(false)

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
    cards: list.cards.map(toCardData)
  })), [board])

  // The open card is looked up in the live board, so edits of other people show up without reopening it.
  const allCards = useMemo(() => lists.flatMap(list => list.cards), [lists])
  const cardModal = useCardModal({
    cards: allCards,
    status,
    updateCard,
    archiveCard,
    deleteCard
  })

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

  const handleCardClick = (card: CardData) => cardModal.openCard(card.id)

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
      
      <StaffHeader
        className="relative z-10 border-b border-white/10 bg-black/10 backdrop-blur-sm dark:border-white/20 dark:bg-black/30"
        innerClassName="space-x-3 py-3"
        actions={
          <>
            <div className="flex items-center space-x-1">
              {board?.members?.slice(0, 3).map(memberId => {
                const member = availableMembers.find(m => m.id === memberId)
                if (!member) return null

                const initials = member.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
                return (
                  <Avatar
                    key={memberId}
                    className="h-8 w-8 cursor-pointer border-2 border-white/30 transition-transform hover:scale-110"
                    onClick={() => handleRemoveMember(memberId)}
                    title={t('board.removeMemberHint', { name: member.name })}
                  >
                    <AvatarFallback className={`${member.type === 'employee' ? 'bg-blue-500' : 'bg-purple-500'} text-xs font-medium text-white`}>
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                )
              })}
              {board?.members && board.members.length > 3 && (
                <DropdownMenu open={showAllMembersDropdown} onOpenChange={setShowAllMembersDropdown}>
                  <DropdownMenuTrigger asChild>
                    <Avatar className="h-8 w-8 cursor-pointer border-2 border-white/30 transition-transform hover:scale-110">
                      <AvatarFallback className="bg-gray-500 text-xs font-medium text-white">
                        +{board.members.length - 3}
                      </AvatarFallback>
                    </Avatar>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="max-h-96 w-64 overflow-y-auto bg-white dark:bg-gray-800">
                    <div className="p-2">
                      <p className="mb-2 px-2 text-xs font-semibold text-gray-700 dark:text-gray-300">{t('board.allMembers', { count: board.members.length })}</p>
                      {board.members.slice(3).map(memberId => {
                        const member = availableMembers.find(m => m.id === memberId)
                        if (!member) return null

                        const initials = member.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
                        return (
                          <DropdownMenuItem
                            key={memberId}
                            className="flex cursor-pointer items-center justify-between px-2 py-2 hover:bg-gray-100 dark:hover:bg-gray-700"
                            onSelect={(e) => e.preventDefault()}
                          >
                            <div className="flex flex-1 items-center space-x-2">
                              <Avatar className="h-8 w-8">
                                <AvatarFallback className={`${member.type === 'employee' ? 'bg-blue-500' : 'bg-purple-500'} text-xs font-medium text-white`}>
                                  {initials}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">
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
                              className="h-6 w-6 p-0 text-gray-500 hover:bg-red-100 hover:text-red-600 dark:hover:bg-red-900/30 dark:hover:text-red-400"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleRemoveMember(memberId)
                                setShowAllMembersDropdown(false)
                              }}
                              title={t('board.removeMember')}
                            >
                              <X className="h-4 w-4" />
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
                  <Button variant="ghost" size="sm" className="h-8 w-8 border border-white/20 p-0 text-white/90 hover:bg-white/10">
                    <Plus className="h-4 w-4" />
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
                          <div className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${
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
              className="border border-white/20 text-white/90 hover:bg-white/10"
              onClick={() => setIsArchivedDialogOpen(true)}
            >
              <Archive className="mr-2 h-4 w-4" />
              {t('archivedCards.button')}
            </Button>
          </>
        }
      >
        <div className="flex items-center space-x-3">
          <h1 className="text-lg font-semibold text-white">{board.title || t('board.untitled')}</h1>
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-white/80 hover:bg-white/10">
            <Star className="h-4 w-4" />
          </Button>
        </div>
      </StaffHeader>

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
        card={cardModal.selectedCard}
        isOpen={cardModal.isOpen}
        onClose={cardModal.closeCard}
        onUpdate={cardModal.updateCardData}
        onArchive={cardModal.archiveSelected}
        onDelete={cardModal.deleteSelected}
        boardId={boardId}
        boardMemberIds={board.members}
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