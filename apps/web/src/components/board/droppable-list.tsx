'use client'

import React, { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Chip } from '@/components/ui/chip'
import { GlassCard } from '@/components/ui/glass-card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Plus, MoreHorizontal, Check, X, Pencil, Trash2, UserRound, CheckCircle2, Loader2 } from 'lucide-react'
import { DraggableCard, CardData, type CardContext } from './draggable-card'

// Re-export CardData for other components
export type { CardData }

export interface ListData {
  id: string
  title: string
  isDone?: boolean
  clientId?: string | null
  cards: CardData[]
}

export interface ClientOption {
  id: string
  name: string
}

/** Fields of a list that can be changed from the list menu. */
export interface ListChanges {
  title?: string
  isDone?: boolean
  clientId?: string | null
}

interface DroppableListProps {
  list: ListData
  clients?: ClientOption[]
  onAddCard?: () => void
  onCardClick?: (card: CardData) => void
  onUpdateList?: (listId: string, changes: ListChanges) => void
  onDeleteList?: (listId: string) => Promise<void>
  /** What the cards need to be drawn (time, board palette, people). */
  cardContext: CardContext
  /** A card is being dragged over this list. */
  highlighted?: boolean
}

const NO_CLIENT = 'none'

export function DroppableList({
  list,
  clients = [],
  onAddCard,
  onCardClick,
  onUpdateList,
  onDeleteList,
  cardContext,
  highlighted = false
}: DroppableListProps) {
  const t = useTranslations('listMenu')
  const tBoard = useTranslations('board')
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [title, setTitle] = useState(list.title)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)

  // Keep the input in sync when the list is renamed elsewhere.
  useEffect(() => {
    if (!isEditingTitle) setTitle(list.title)
  }, [list.title, isEditingTitle])

  const { setNodeRef } = useDroppable({
    id: list.id,
  })

  const {
    attributes,
    listeners,
    setNodeRef: setSortableNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: list.id,
    data: {
      type: 'list',
      list,
    },
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const assignedClient = list.clientId ? clients.find(client => client.id === list.clientId) : undefined

  const saveTitle = () => {
    const trimmed = title.trim()
    if (trimmed && trimmed !== list.title) {
      onUpdateList?.(list.id, { title: trimmed })
    } else {
      setTitle(list.title)
    }
    setIsEditingTitle(false)
  }

  const confirmDelete = async () => {
    if (!onDeleteList) return
    setIsDeleting(true)
    setDeleteFailed(false)
    try {
      await onDeleteList(list.id)
      setIsDeleteDialogOpen(false)
    } catch (error) {
      console.error(`Failed to delete list ${list.id}:`, error)
      setDeleteFailed(true)
    } finally {
      setIsDeleting(false)
    }
  }

  if (isDragging) {
    return (
      <div ref={setSortableNodeRef} style={style} className="max-h-full w-[19rem] shrink-0 self-start sm:w-80">
        <div className="glass-card glass-card--compact h-40 border border-dashed border-hairline opacity-40" aria-hidden />
      </div>
    )
  }

  return (
    <div ref={setSortableNodeRef} style={style} className="flex max-h-full w-[19rem] shrink-0 flex-col self-start sm:w-80">
      <GlassCard
        data-over={highlighted ? 'true' : undefined}
        className="flex min-h-0 flex-col overflow-hidden bg-background/55 backdrop-blur-md [[data-board-photo=true]_&]:bg-background/40"
      >
        {/* List header: local scrim so the title stays readable over a photo background */}
        <div
          className="flex shrink-0 cursor-grab items-center gap-2 bg-background/50 px-3 pb-2 pt-3 backdrop-blur-sm active:cursor-grabbing [[data-board-photo=true]_&]:bg-background/65"
          {...attributes}
          {...listeners}
        >
          {isEditingTitle ? (
            <div className="flex flex-1 items-center gap-2">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-8 text-sm font-semibold"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    saveTitle()
                  } else if (e.key === 'Escape') {
                    setTitle(list.title)
                    setIsEditingTitle(false)
                  }
                }}
              />
              <Button size="icon" className="size-8 shrink-0" aria-label={t('saveTitle')} onClick={saveTitle}>
                <Check className="size-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                aria-label={t('cancelRename')}
                onClick={() => {
                  setTitle(list.title)
                  setIsEditingTitle(false)
                }}
              >
                <X className="size-3.5" />
              </Button>
            </div>
          ) : (
            <>
              <h3
                className="type-small min-w-0 flex-1 cursor-pointer select-none truncate rounded-md px-1 py-1 font-semibold text-foreground transition-colors hover:bg-glass-hover"
                onClick={(e) => {
                  e.stopPropagation()
                  setIsEditingTitle(true)
                }}
              >
                {list.title}
              </h3>
              {list.isDone && (
                <CheckCircle2
                  className="size-4 shrink-0 text-accent-text"
                  role="img"
                  aria-label={t('doneList')}
                />
              )}
              <Chip aria-label={t('cardCount', { count: list.cards.length })}>{list.cards.length}</Chip>
            </>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                aria-label={t('menu')}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onSelect={() => setIsEditingTitle(true)}>
                <Pencil className="mr-2 size-4" />
                {t('rename')}
              </DropdownMenuItem>

              <DropdownMenuCheckboxItem
                checked={list.isDone === true}
                onCheckedChange={(checked) => onUpdateList?.(list.id, { isDone: checked === true })}
              >
                {t('markAsDone')}
              </DropdownMenuCheckboxItem>

              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <UserRound className="mr-2 size-4" />
                  {t('assignToClient')}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-56">
                  <DropdownMenuRadioGroup
                    value={list.clientId ?? NO_CLIENT}
                    onValueChange={(value) =>
                      onUpdateList?.(list.id, { clientId: value === NO_CLIENT ? null : value })
                    }
                  >
                    <DropdownMenuRadioItem value={NO_CLIENT}>{t('noClient')}</DropdownMenuRadioItem>
                    {clients.map(client => (
                      <DropdownMenuRadioItem key={client.id} value={client.id}>
                        {client.name}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>

              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-brand-error focus:text-brand-error"
                onSelect={() => {
                  setDeleteFailed(false)
                  setIsDeleteDialogOpen(true)
                }}
              >
                <Trash2 className="mr-2 size-4" />
                {t('deleteList')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Assigned client */}
        {list.clientId && (
          <div className="shrink-0 px-3 pb-2">
            <Chip>
              <UserRound className="size-3" aria-hidden />
              {assignedClient?.name ?? t('unknownClient')}
            </Chip>
          </div>
        )}

        {/* Cards: this part scrolls on its own */}
        <div
          ref={setNodeRef}
          className="min-h-[3.5rem] flex-1 space-y-2 overflow-y-auto overscroll-contain px-2 pb-2"
        >
          <SortableContext items={list.cards.map(card => card.id)} strategy={verticalListSortingStrategy}>
            {list.cards.map((card) => (
              <DraggableCard
                key={card.id}
                card={card}
                listDone={list.isDone === true}
                onClick={() => onCardClick?.(card)}
                {...cardContext}
              />
            ))}
          </SortableContext>
        </div>

        {/* Add card: always visible at the bottom of the list */}
        <div className="shrink-0 border-t border-hairline p-1.5">
          <Button variant="ghost" className="w-full justify-start text-foreground-3" onClick={onAddCard}>
            <Plus className="size-4" />
            {tBoard('addCard')}
          </Button>
        </div>
      </GlassCard>

      <Dialog open={isDeleteDialogOpen} onOpenChange={(open) => !isDeleting && setIsDeleteDialogOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('deleteConfirmTitle', { title: list.title })}</DialogTitle>
            <DialogDescription>{t('deleteConfirmBody', { count: list.cards.length })}</DialogDescription>
          </DialogHeader>
          {deleteFailed && (
            <p role="alert" className="text-sm text-brand-error">{t('deleteFailed')}</p>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={isDeleting} onClick={() => setIsDeleteDialogOpen(false)}>
              {t('cancel')}
            </Button>
            <Button variant="destructive" disabled={isDeleting} onClick={confirmDelete}>
              {isDeleting && <Loader2 className="size-4 animate-spin" />}
              {t('deleteList')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
