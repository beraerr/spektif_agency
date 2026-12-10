'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { useFormat } from '@/hooks/use-format'
import { toast } from 'sonner'
import { Loader2, Lock, RotateCcw, Trash2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { apiClient } from '@/lib/api'
import { canEditCard } from '@/lib/permissions'
import type { Card } from '@/types'

interface ArchivedCardsDialogProps {
  isOpen: boolean
  onClose: () => void
  boardId: string
  /** Restores the card and reloads the board; must throw when it fails. */
  onRestore: (cardId: string) => Promise<void>
}

export function ArchivedCardsDialog({ isOpen, onClose, boardId, onRestore }: ArchivedCardsDialogProps) {
  const { data: session } = useSession()
  const format = useFormat()
  const t = useTranslations('archivedCards')
  const [cards, setCards] = useState<Card[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [busyCardId, setBusyCardId] = useState<string | null>(null)
  const [cardToDelete, setCardToDelete] = useState<Card | null>(null)

  const loadCards = useCallback(async () => {
    setIsLoading(true)
    setLoadFailed(false)
    try {
      setCards(await apiClient.getArchivedCards(boardId))
    } catch (error) {
      console.error(`Failed to load archived cards of board ${boardId}:`, error)
      setLoadFailed(true)
    } finally {
      setIsLoading(false)
    }
  }, [boardId])

  useEffect(() => {
    if (isOpen) loadCards()
  }, [isOpen, loadCards])

  const handleRestore = async (card: Card) => {
    setBusyCardId(card.id)
    try {
      await onRestore(card.id)
      setCards(previous => previous.filter(item => item.id !== card.id))
      toast.success(t('restored'))
    } catch (error) {
      console.error(`Failed to restore card ${card.id}:`, error)
      toast.error(t('restoreFailed'))
    } finally {
      setBusyCardId(null)
    }
  }

  const handleDelete = async () => {
    if (!cardToDelete) return
    setBusyCardId(cardToDelete.id)
    try {
      await apiClient.deleteCard(cardToDelete.id, boardId)
      setCards(previous => previous.filter(item => item.id !== cardToDelete.id))
      setCardToDelete(null)
      toast.success(t('deleted'))
    } catch (error) {
      console.error(`Failed to delete card ${cardToDelete.id}:`, error)
      toast.error(t('deleteFailed'))
    } finally {
      setBusyCardId(null)
    }
  }

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-w-xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>{t('description')}</DialogDescription>
          </DialogHeader>

          {isLoading ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="w-4 h-4 animate-spin mr-2" />
              <span className="text-sm text-muted-foreground">{t('loading')}</span>
            </div>
          ) : loadFailed ? (
            <div role="alert" className="space-y-3 py-4 text-center">
              <p className="text-sm text-brand-error">{t('loadFailed')}</p>
              <Button variant="outline" size="sm" onClick={loadCards}>{t('retry')}</Button>
            </div>
          ) : cards.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
          ) : (
            <ul className="space-y-2">
              {cards.map(card => {
                const editable = canEditCard(session?.user, card)
                return (
                  <li key={card.id} className="flex items-center justify-between gap-3 rounded-md border p-3">
                    <div className="min-w-0">
                      <p className="flex items-center font-medium text-foreground truncate">
                        {!editable && <Lock className="w-3 h-3 mr-1 flex-shrink-0" aria-label={t('locked')} />}
                        {card.title}
                      </p>
                      {card.archivedAt && (
                        <p className="text-xs text-muted-foreground">
                          {t('archivedOn', { date: format.date(card.archivedAt) })}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-shrink-0 space-x-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!editable || busyCardId === card.id}
                        onClick={() => handleRestore(card)}
                      >
                        <RotateCcw className="w-4 h-4 mr-1" />
                        {t('restore')}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-brand-error hover:text-brand-error"
                        disabled={!editable || busyCardId === card.id}
                        onClick={() => setCardToDelete(card)}
                      >
                        <Trash2 className="w-4 h-4 mr-1" />
                        {t('delete')}
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={cardToDelete !== null} onOpenChange={(open) => !open && busyCardId === null && setCardToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('deleteConfirmTitle')}</DialogTitle>
            <DialogDescription>{t('deleteConfirmBody', { title: cardToDelete?.title ?? '' })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busyCardId !== null} onClick={() => setCardToDelete(null)}>
              {t('cancel')}
            </Button>
            <Button variant="destructive" disabled={busyCardId !== null} onClick={handleDelete}>
              {busyCardId !== null && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {t('delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
