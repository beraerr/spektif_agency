'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { CardData } from '@/components/board/draggable-card'
import type { BoardStatus } from '@/hooks/use-board'
import type { Card } from '@/types/board'
import type { UpdateCardDto } from '@/types/api'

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
 */
export function useCardModal({ cards, status, updateCard, archiveCard, deleteCard }: CardModalOptions) {
  const t = useTranslations()
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null)
  // Cards this user archived or deleted: their disappearance is not news.
  const removedByUser = useRef(new Set<string>())

  const selectedCard = useMemo<CardData | null>(
    () => (selectedCardId ? cards.find(candidate => candidate.id === selectedCardId) ?? null : null),
    [cards, selectedCardId]
  )

  const openCard = useCallback((cardId: string) => setSelectedCardId(cardId), [])

  const closeCard = useCallback(() => {
    if (selectedCardId) removedByUser.current.delete(selectedCardId)
    setSelectedCardId(null)
  }, [selectedCardId])

  // The open card was archived or deleted (by someone else, unless this user did it): close it and say so.
  useEffect(() => {
    if (!selectedCardId || status !== 'ready' || selectedCard) return
    const removedHere = removedByUser.current.delete(selectedCardId)
    setSelectedCardId(null)
    if (!removedHere) {
      toast.info(t('board.messages.cardUnavailable'))
    }
  }, [selectedCardId, selectedCard, status, t])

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
