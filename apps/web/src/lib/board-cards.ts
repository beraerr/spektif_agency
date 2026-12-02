import type { CardData } from '@/components/board/draggable-card'
import type { Card } from '@/types/board'

/** A card of a live board in the shape the card components (`DraggableCard`, `CardModal`) work with. */
export function toCardData(card: Card): CardData {
  return {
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
  }
}
