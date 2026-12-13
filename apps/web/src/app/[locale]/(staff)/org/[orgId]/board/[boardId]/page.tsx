'use client'

import { useState, useMemo } from 'react'
import dynamic from 'next/dynamic'
import { useParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { GlassCard } from '@/components/ui/glass-card'
import { PersonAvatar } from '@/components/brand/person-avatar'
import {
  Loader2,
  Lock,
  Archive,
  ImageIcon,
  Plus,
  Users,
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
import { PageHeader } from '@/components/shell/page-header'

const CardModal = dynamic(
  () => import('@/components/board/card-modal').then(mod => ({ default: mod.CardModal })),
  { ssr: false }
)
import { usePeople } from '@/hooks/use-people'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { BoardBackgroundDialog } from '@/components/boards/board-background-dialog'
import { useBoardBackgroundContext } from '@/contexts/board-background-context'
import { useSession } from 'next-auth/react'
import { paletteFor } from '@/lib/palette'
import type { PeopleById } from '@/hooks/use-staff-names'

export default function BoardPage() {
  const params = useParams()
  const boardId = params.boardId as string
  const orgId = params.orgId as string
  const t = useTranslations()
  const errorMessage = useErrorMessage()
  const { data: session } = useSession()
  const { backgroundUrl, syncBackground } = useBoardBackgroundContext()
  const [backgroundOpen, setBackgroundOpen] = useState(false)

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

  const { employees, clients, loading: peopleLoading } = usePeople()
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
  const peopleById = useMemo<PeopleById>(
    () => new Map(availableMembers.map(member => [member.id, { name: member.name }])),
    [availableMembers]
  )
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

  if (status !== 'ready' || !board) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <PageHeader title={t('board.untitled')} />
        <GlassCard variant="raised" className="flex max-w-sm flex-col items-center gap-3 p-8 text-center">
          {status === 'loading' ? (
            <>
              <Loader2 className="size-8 animate-spin text-accent-text" aria-hidden />
              <p role="status" className="type-body text-foreground-2">{t('board.loading')}</p>
            </>
          ) : status === 'error' ? (
            <>
              <p role="alert" className="type-body text-brand-error">{t('board.loadFailed')}</p>
              <Button onClick={retry}>{t('board.retry')}</Button>
            </>
          ) : status === 'no-access' ? (
            <>
              <Lock className="size-8 text-foreground-3" aria-hidden />
              <p role="alert" className="type-body text-foreground-2">{t('board.noAccess')}</p>
            </>
          ) : (
            // Not found (or, defensively, no board data although the status says ready)
            <p role="alert" className="type-body text-foreground-2">{t('board.notFound')}</p>
          )}
        </GlassCard>
      </div>
    )
  }

  const boardMemberIds = board.members ?? []
  const openCardList = lists.find(candidate => candidate.id === cardModal.selectedCard?.listId)
  const addableMembers = availableMembers.filter(member => !boardMemberIds.includes(member.id))

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <PageHeader
        title={board.title || t('board.untitled')}
        breadcrumbs={[{ label: t('shell.nav.boards'), href: `/org/${orgId}/boards` }]}
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" aria-label={t('board.members.open', { count: boardMemberIds.length })}>
                  {boardMemberIds.length === 0 ? (
                    <Users aria-hidden />
                  ) : (
                    <span className="flex items-center -space-x-2">
                      {boardMemberIds.slice(0, 3).map(memberId => (
                        <PersonAvatar
                          key={memberId}
                          id={memberId}
                          name={peopleById.get(memberId)?.name ?? '?'}
                          size="xs"
                          className="ring-2 ring-background"
                        />
                      ))}
                      {boardMemberIds.length > 3 ? (
                        <span className="relative z-[1] inline-flex size-6 items-center justify-center rounded-full bg-glass-fill font-ui text-[0.625rem] font-semibold text-foreground-2 ring-2 ring-background">
                          +{boardMemberIds.length - 3}
                        </span>
                      ) : null}
                    </span>
                  )}
                  <span className="hidden sm:inline">{t('board.members.title')}</span>
                  <span className="font-ui text-xs tabular-nums text-foreground-3">{boardMemberIds.length}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-96 w-72 overflow-y-auto">
                <DropdownMenuLabel>{t('board.allMembers', { count: boardMemberIds.length })}</DropdownMenuLabel>
                {boardMemberIds.length === 0 && (
                  <p className="type-small px-2 py-3 text-center text-foreground-3">{t('board.noMembersToShow')}</p>
                )}
                {boardMemberIds.map(memberId => {
                  const member = availableMembers.find(candidate => candidate.id === memberId)
                  if (!member) return null
                  return (
                    <DropdownMenuItem
                      key={memberId}
                      className="gap-2"
                      onSelect={(event) => event.preventDefault()}
                    >
                      <PersonAvatar id={member.id} name={member.name} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="type-small block truncate font-semibold">{member.name}</span>
                        <span className="type-small block text-foreground-3">{t(`organization.roles.${member.type}`)}</span>
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 shrink-0 hover:text-brand-error"
                        onClick={() => handleRemoveMember(memberId)}
                        aria-label={`${t('board.removeMember')}: ${member.name}`}
                        title={t('board.removeMember')}
                      >
                        <X />
                      </Button>
                    </DropdownMenuItem>
                  )
                })}
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="type-eyebrow text-foreground-3">{t('board.members.add')}</DropdownMenuLabel>
                {addableMembers.map(member => (
                  <DropdownMenuItem key={member.id} onSelect={() => handleAddMember(member.id)} className="gap-2">
                    <PersonAvatar id={member.id} name={member.name} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="type-small block truncate font-semibold">{member.name}</span>
                      <span className="type-small block text-foreground-3">{t(`organization.roles.${member.type}`)}</span>
                    </span>
                    <Plus className="size-4 text-foreground-3" aria-hidden />
                  </DropdownMenuItem>
                ))}
                {addableMembers.length === 0 && (
                  <p className="type-small px-2 py-3 text-center text-foreground-3">{t('board.allMembersAdded')}</p>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {session?.user.role === 'admin' ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setBackgroundOpen(true)}
                aria-label={t('boards.background.change')}
              >
                <ImageIcon aria-hidden />
                <span className="hidden sm:inline">{t('boards.background.change')}</span>
              </Button>
            ) : null}

            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsArchivedDialogOpen(true)}
              aria-label={t('archivedCards.button')}
            >
              <Archive aria-hidden />
              <span className="hidden sm:inline">{t('archivedCards.button')}</span>
            </Button>
          </>
        }
      />

      {/* The board fills the content area; its lists scroll sideways and each list scrolls on its own. */}
      <div className="min-h-0 flex-1">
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
          accent={paletteFor(board.id)}
          people={peopleById}
          peopleLoaded={!peopleLoading}
        />
      </div>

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
        list={openCardList ? { title: openCardList.title, isDone: openCardList.isDone === true } : undefined}
      />

      {session?.user.role === 'admin' ? (
        <BoardBackgroundDialog
          open={backgroundOpen}
          onOpenChange={setBackgroundOpen}
          boardId={boardId}
          current={backgroundUrl}
          onSaved={(next) => { syncBackground(next) }}
        />
      ) : null}
      <ArchivedCardsDialog
        isOpen={isArchivedDialogOpen}
        onClose={() => setIsArchivedDialogOpen(false)}
        boardId={boardId}
        onRestore={restoreCard}
      />
    </div>
  )
}