'use client'

import React, { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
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
import { DraggableCard, CardData } from './draggable-card'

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
}

const NO_CLIENT = 'none'

export function DroppableList({
  list,
  clients = [],
  onAddCard,
  onCardClick,
  onUpdateList,
  onDeleteList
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

  const { setNodeRef, isOver } = useDroppable({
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
      <div 
        ref={setSortableNodeRef} 
        style={style} 
        className="flex-shrink-0 w-80 opacity-30"
      >
        <div className="bg-white/95 dark:bg-gray-800/95 backdrop-blur-sm rounded-xl p-3 shadow-sm border border-white/20 dark:border-gray-700/50 border-dashed">
          <div className="h-8 bg-gray-200 dark:bg-gray-700 rounded mb-3"></div>
          <div className="space-y-2">
            <div className="h-16 bg-gray-100 dark:bg-gray-600 rounded"></div>
            <div className="h-16 bg-gray-100 dark:bg-gray-600 rounded"></div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div 
      ref={setSortableNodeRef} 
      style={style} 
      className="flex-shrink-0 w-80"
    >
      <div className="bg-white/95 dark:bg-gray-800/95 backdrop-blur-sm rounded-xl p-3 shadow-sm border border-white/20 dark:border-gray-700/50 hover:shadow-md transition-shadow">
        {/* List Header */}
        <div 
          className="flex items-center justify-between mb-3 cursor-grab active:cursor-grabbing"
          {...attributes}
          {...listeners}
        >
          {isEditingTitle ? (
            <div className="flex-1 flex items-center space-x-2">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="text-sm font-semibold h-6"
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
              <Button 
                size="sm" 
                className="h-6 w-6 p-0"
                aria-label={t('saveTitle')}
                onClick={saveTitle}
              >
                <Check className="w-3 h-3" />
              </Button>
              <Button 
                variant="ghost" 
                size="sm" 
                className="h-6 w-6 p-0"
                aria-label={t('cancelRename')}
                onClick={() => {
                  setTitle(list.title)
                  setIsEditingTitle(false)
                }}
              >
                <X className="w-3 h-3" />
              </Button>
            </div>
          ) : (
            <h3 
              className="font-semibold text-sm text-gray-800 dark:text-gray-200 flex-1 select-none hover:bg-gray-100 dark:hover:bg-gray-700 p-1 rounded cursor-pointer flex items-center"
              onClick={(e) => {
                e.stopPropagation()
                setIsEditingTitle(true)
              }}
            >
              {list.title}
              {list.isDone && (
                <CheckCircle2
                  className="w-4 h-4 ml-2 text-emerald-600 dark:text-emerald-400"
                  aria-label={t('doneList')}
                />
              )}
            </h3>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 w-6 p-0 hover:bg-gray-100 dark:hover:bg-gray-700"
                aria-label={t('menu')}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <MoreHorizontal className="w-4 h-4 text-gray-600 dark:text-gray-400" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onSelect={() => setIsEditingTitle(true)}>
                <Pencil className="w-4 h-4 mr-2" />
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
                  <UserRound className="w-4 h-4 mr-2" />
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
                className="text-red-600 focus:text-red-600"
                onSelect={() => {
                  setDeleteFailed(false)
                  setIsDeleteDialogOpen(true)
                }}
              >
                <Trash2 className="w-4 h-4 mr-2" />
                {t('deleteList')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Assigned client */}
        {list.clientId && (
          <div className="-mt-2 mb-3 px-1">
            <Badge variant="secondary" className="text-xs font-normal">
              <UserRound className="w-3 h-3 mr-1" />
              {assignedClient?.name ?? t('unknownClient')}
            </Badge>
          </div>
        )}

        {/* Cards Container */}
        <div
          ref={setNodeRef}
          className={`min-h-[50px] space-y-2 transition-colors ${
            isOver ? 'bg-blue-50 dark:bg-blue-900/30 rounded-lg p-2' : ''
          }`}
        >
          <SortableContext items={list.cards.map(card => card.id)} strategy={verticalListSortingStrategy}>
            {list.cards.map((card) => (
              <DraggableCard
                key={card.id}
                card={card}
                onClick={() => onCardClick?.(card)}
              />
            ))}
          </SortableContext>

          {/* Add Card Button */}
          <Button
            variant="ghost"
            className="w-full justify-start text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors text-sm"
            onClick={onAddCard}
          >
            <Plus className="w-4 h-4 mr-2" />
            {tBoard('addCard')}
          </Button>
        </div>
      </div>

      <Dialog open={isDeleteDialogOpen} onOpenChange={(open) => !isDeleting && setIsDeleteDialogOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('deleteConfirmTitle', { title: list.title })}</DialogTitle>
            <DialogDescription>{t('deleteConfirmBody', { count: list.cards.length })}</DialogDescription>
          </DialogHeader>
          {deleteFailed && (
            <p role="alert" className="text-sm text-red-600">{t('deleteFailed')}</p>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={isDeleting} onClick={() => setIsDeleteDialogOpen(false)}>
              {t('cancel')}
            </Button>
            <Button variant="destructive" disabled={isDeleting} onClick={confirmDelete}>
              {isDeleting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {t('deleteList')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
