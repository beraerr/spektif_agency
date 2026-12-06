'use client'

import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { CardData } from '@/components/board/draggable-card'
import type { BoardStatus } from '@/hooks/use-board'
import type { Card } from '@/types/board'
import type { UpdateCardDto } from '@/types/api'
import { usePathname, useRouter } from '@/lib/navigation'

/** The query parameter that holds the id of the open card. */
export const CARD_QUERY_PARAM = 'card'

interface CardModalOptions {
  /** The cards of the live board. The open card is looked up here, so edits of other people show up without reopening it. */
  cards: CardData[]
  status: BoardStatus
  updateCard: (cardId: string, data: UpdateCardDto) => Promise<Card>
  archiveCard: (cardId: string) => Promise<void>
  deleteCard: (cardId: string) => Promise<void>
}

/**
 * The data flow of the `CardModal` on a live board (shared by the board and its calendar): which card is
 * open, saving it, and closing the modal when the card is archived or deleted - saying so when somebody
 * else did it.
 *
 * The URL is the single source of truth for the open card: `?card=<id>`. Opening a card (click or deep link)
 * and closing it only change the URL (`router.replace`, no history entry, other parameters untouched).
 */
export function useCardModal({ cards, status, updateCard, archiveCard, deleteCard }: CardModalOptions) {
  const t = useTranslations()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const selectedCardId = searchParams.get(CARD_QUERY_PARAM)
  // Cards this user archived or deleted: their disappearance is not news.
  const removedByUser = useRef(new Set<string>())

  const selectedCard = useMemo<CardData | null>(
    () => (selectedCardId ? cards.find(candidate => candidate.id === selectedCardId) ?? null : null),
    [cards, selectedCardId]
  )

  const setCardParam = useCallback((cardId: string | null) => {
    const next = new URLSearchParams(searchParams.toString())
    if (cardId) next.set(CARD_QUERY_PARAM, cardId)
    else next.delete(CARD_QUERY_PARAM)
    const query = next.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [router, pathname, searchParams])

  const openCard = useCallback((cardId: string) => setCardParam(cardId), [setCardParam])

  const closeCard = useCallback(() => {
    if (selectedCardId) removedByUser.current.delete(selectedCardId)
    setCardParam(null)
  }, [selectedCardId, setCardParam])

  // The id in the URL is not on the board (archived, deleted, no access) or the open card was removed by
  // someone else: say so once and drop the parameter. A card this user removed is not news.
  // Cards we already had open and then lost were archived/deleted while open; a deep link to a missing
  // id is "not found or no access".
  const reportedMissing = useRef<string | null>(null)
  const previouslyOpenIds = useRef(new Set<string>())
  useEffect(() => {
    if (selectedCardId && selectedCard) {
      previouslyOpenIds.current.add(selectedCardId)
    }
  }, [selectedCardId, selectedCard])

  useEffect(() => {
    if (!selectedCardId) {
      reportedMissing.current = null
      return
    }
    if (status !== 'ready' || selectedCard || reportedMissing.current === selectedCardId) return
    reportedMissing.current = selectedCardId
    const removedHere = removedByUser.current.delete(selectedCardId)
    const wasOpenHere = previouslyOpenIds.current.delete(selectedCardId)
    setCardParam(null)
    if (!removedHere) {
      toast.info(t(wasOpenHere ? 'board.messages.cardRemovedWhileOpen' : 'board.messages.cardNotFoundOrNoAccess'))
    }
  }, [selectedCardId, selectedCard, status, t, setCardParam])

  const updateCardData = async (updatedCard: CardData) => {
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

      toast.success(t('cardModal.cardUpdated'))
    } catch (error) {
      console.error('Failed to update card:', error)
      toast.error(t('cardModal.cardUpdateFailed'))
    }
  }

  // Archive and delete: remember the card so its disappearance is not reported as someone else's change.
  const removeCard = async (card: CardData, remove: (cardId: string) => Promise<void>) => {
    removedByUser.current.add(card.id)
    try {
      await remove(card.id)
    } catch (error) {
      removedByUser.current.delete(card.id)
      throw error
    }
  }

  return {
    selectedCard,
    isOpen: selectedCard !== null,
    openCard,
    closeCard,
    updateCardData,
    archiveSelected: (card: CardData) => removeCard(card, archiveCard),
    deleteSelected: (card: CardData) => removeCard(card, deleteCard)
  }
}
