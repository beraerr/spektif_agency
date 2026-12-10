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
import { Plus } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { GlassCard } from '@/components/ui/glass-card'
import { useMotionPreference } from '@/hooks/use-motion-preference'
import { useNow } from '@/hooks/use-now'
import type { PeopleById } from '@/hooks/use-staff-names'
import type { PalettePair } from '@/lib/palette'
import { DroppableList, ListData, ListChanges, ClientOption } from './droppable-list'
import { CardDragPreview, CardData, type CardContext } from './draggable-card'

/** How long the dropped card takes to settle into its place. */
const SETTLE_MS = 280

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
  /** The palette of the board (accent line of its cards). */
  accent: PalettePair
  people: PeopleById
  peopleLoaded: boolean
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
  onDeleteList,
  accent,
  people,
  peopleLoaded
}: DragDropBoardProps) {
  const t = useTranslations('board')
  const { reduced } = useMotionPreference()
  const now = useNow()
  const cardContext: CardContext = { now, accent, people, peopleLoaded }
  // The list a dragged card is over (to highlight it with a gradient border).
  const [overListId, setOverListId] = useState<string | null>(null)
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
    setOverListId(null)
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

    // List reordering is handled when the list is dropped
    if (active.data.current?.type === 'list') return

    if (!over) {
      setOverListId(null)
      return
    }

    const activeId = active.id as string
    const overId = over.id as string

    const card = findCard(activeId)
    if (!card) return

    const fromList = findListByCardId(activeId)
    const overCard = findCard(overId)
    const toList = overCard ? findListByCardId(overId) : findList(overId)
    setOverListId(toList?.id ?? null)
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
      <div className="flex h-full items-start gap-4 overflow-x-auto overflow-y-hidden px-4 pb-4 pt-2 sm:px-6">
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
              cardContext={cardContext}
              highlighted={activeCard !== null && overListId === list.id}
            />
          ))}
        </SortableContext>

        {/* Add List */}
        <div className="w-[19rem] shrink-0 sm:w-80">
          <button
            type="button"
            onClick={onAddList}
            className="glass-card glass-card--compact flex h-12 w-full items-center justify-center gap-2 font-ui text-sm font-semibold text-foreground-2 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" aria-hidden />
            {t('addList')}
          </button>
        </div>
      </div>

      {/* Drag Overlay */}
      <DragOverlay dropAnimation={reduced ? null : { duration: SETTLE_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}>
        {activeCard ? (
          <CardDragPreview
            card={activeCard}
            listDone={findListByCardId(activeCard.id)?.isDone === true}
            {...cardContext}
          />
        ) : activeList ? (
          <GlassCard variant="raised" className="board-card-lifted flex w-[19rem] items-center justify-between gap-2 px-4 py-3 sm:w-80">
            <span className="type-small truncate font-semibold text-foreground">{activeList.title}</span>
            <span className="font-ui text-xs text-foreground-3">{activeList.cards.length}</span>
          </GlassCard>
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}
