'use client'

import React, { useRef, useState } from 'react'
import {
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
} from '@dnd-kit/core'
import {
  SortableContext,
  horizontalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable'
import { Button } from '@/components/ui/button'
import { Plus } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { DroppableList, ListData, ListChanges, ClientOption } from './droppable-list'
import { DraggableCard, CardData } from './draggable-card'

interface DragDropBoardProps {
  lists: ListData[]
  clients?: ClientOption[]
  /** Saves a card at `index` of a list (the list it is in or another one). Must report its own errors. */
  onMoveCard: (cardId: string, listId: string, index: number) => Promise<void>
  /** Saves the new order of the lists (all list ids). Must report its own errors. */
  onReorderLists: (listIds: string[]) => Promise<void>
  onCardClick?: (card: CardData) => void
  onAddList?: () => void
  onAddCard?: (listId: string) => void
  onUpdateList?: (listId: string, changes: ListChanges) => void
  onDeleteList?: (listId: string) => Promise<void>
}

/** Where a dragged card started, to tell whether it ended up somewhere else. */
interface CardOrigin {
  cardId: string
  listId: string
  index: number
}

export function DragDropBoard({
  lists,
  clients,
  onMoveCard,
  onReorderLists,
  onCardClick,
  onAddList,
  onAddCard,
  onUpdateList,
  onDeleteList
}: DragDropBoardProps) {
  const t = useTranslations('board')
  const [activeCard, setActiveCard] = useState<CardData | null>(null)
  const [activeList, setActiveList] = useState<ListData | null>(null)
  // The lists as they look while a card is dragged over another list. Only a preview: the board
  // state (live from Firestore) is not touched until the card is dropped.
  const [preview, setPreview] = useState<ListData[] | null>(null)
  const origin = useRef<CardOrigin | null>(null)

  const shownLists = preview ?? lists

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    })
  )

  const findCard = (cardId: string): CardData | undefined => {
    for (const list of shownLists) {
      const card = list.cards.find(card => card.id === cardId)
      if (card) return card
    }
    return undefined
  }

  const findList = (listId: string): ListData | undefined => {
    return shownLists.find(list => list.id === listId)
  }

  const findListByCardId = (cardId: string): ListData | undefined => {
    return shownLists.find(list => list.cards.some(card => card.id === cardId))
  }

  const finishDrag = () => {
    setActiveCard(null)
    setActiveList(null)
    setPreview(null)
    origin.current = null
  }

  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event

    // A list is being dragged
    if (active.data.current?.type === 'list') {
      const list = findList(active.id as string)
      if (list) {
        setActiveList(list)
      }
      return
    }

    const cardId = active.id as string
    const card = findCard(cardId)
    const list = findListByCardId(cardId)
    if (card && list) {
      setActiveCard(card)
      origin.current = { cardId, listId: list.id, index: list.cards.findIndex(candidate => candidate.id === cardId) }
    }
  }

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event

    if (!over) return

    // List reordering is handled when the list is dropped
    if (active.data.current?.type === 'list') return

    const activeId = active.id as string
    const overId = over.id as string

    const card = findCard(activeId)
    if (!card) return

    const fromList = findListByCardId(activeId)
    const overCard = findCard(overId)
    const toList = overCard ? findListByCardId(overId) : findList(overId)
    if (!fromList || !toList || fromList.id === toList.id) return

    // Show the card in the list it is over
    const toIndex = overCard ? toList.cards.findIndex(candidate => candidate.id === overId) : toList.cards.length
    setPreview(shownLists.map(list => {
      if (list.id === fromList.id) {
        return { ...list, cards: list.cards.filter(candidate => candidate.id !== activeId) }
      }
      if (list.id === toList.id) {
        const cards = [...list.cards]
        cards.splice(toIndex, 0, { ...card, listId: toList.id })
        return { ...list, cards }
      }
      return list
    }))
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    const cardOrigin = origin.current

    if (!over) {
      finishDrag()
      return
    }

    const activeId = active.id as string
    const overId = over.id as string

    // Lists are never previewed, so `shownLists` is the board order here.
    if (active.data.current?.type === 'list') {
      const activeIndex = shownLists.findIndex(list => list.id === activeId)
      const overIndex = shownLists.findIndex(list => list.id === overId)
      finishDrag()
      if (activeIndex === -1 || overIndex === -1 || activeIndex === overIndex) return
      void onReorderLists(arrayMove(shownLists, activeIndex, overIndex).map(list => list.id))
      return
    }

    const card = findCard(activeId)
    const activeCardList = findListByCardId(activeId)
    const overCard = findCard(overId)
    const overList = overCard ? findListByCardId(overId) : findList(overId)
    finishDrag()
    if (!card || !activeCardList || !overList || !cardOrigin) return

    // The card is either already in the list it was dropped on (it was previewed there) or in its own list.
    const targetList = activeCardList.id === overList.id ? overList : activeCardList
    const oldIndex = targetList.cards.findIndex(candidate => candidate.id === activeId)
    const overIndex = overCard ? targetList.cards.findIndex(candidate => candidate.id === overId) : -1
    const newIndex = activeId === overId || overIndex === -1 ? oldIndex : overIndex

    if (targetList.id === cardOrigin.listId && newIndex === cardOrigin.index) return
    void onMoveCard(activeId, targetList.id, newIndex)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={finishDrag}
    >
      <div className="flex space-x-4 overflow-x-auto pb-6 px-6 h-full">
        <SortableContext items={shownLists.map(list => list.id)} strategy={horizontalListSortingStrategy}>
          {shownLists.map((list) => (
            <DroppableList
              key={list.id}
              list={list}
              onCardClick={onCardClick}
              onAddCard={() => onAddCard?.(list.id)}
              clients={clients}
              onUpdateList={onUpdateList}
              onDeleteList={onDeleteList}
            />
          ))}
        </SortableContext>

        {/* Add List */}
        <div className="flex-shrink-0 w-80">
          <Button
            variant="ghost"
            className="w-full h-12 bg-white/10 hover:bg-white/20 border border-white/20 text-white transition-colors backdrop-blur-sm"
            onClick={onAddList}
          >
            <Plus className="w-4 h-4 mr-2" />
            {t('addList')}
          </Button>
        </div>
      </div>

      {/* Drag Overlay */}
      <DragOverlay>
        {activeCard ? (
          <DraggableCard card={activeCard} />
        ) : activeList ? (
          <DroppableList list={activeList} />
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}
