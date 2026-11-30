'use client'

import React from 'react'
import { useSession } from 'next-auth/react'
import { useLocale, useTranslations } from 'next-intl'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { MessageSquare, Paperclip, Clock, Users } from 'lucide-react'
import { canEditCard } from '@/lib/permissions'
import type { CardStatus, ChecklistItem, Currency, Scope } from '@/types/board'

export interface Attachment {
  id: string
  name: string
  url: string
  size: number
  mimeType: string
  uploadedAt: string
}

export interface CardData {
  id: string
  title: string
  description?: string
  dueDate?: string
  listId?: string // List ID to track which list the card belongs to
  scopes?: Scope[]
  status?: CardStatus
  amount?: number
  currency?: Currency
  memberIds?: string[] // User document IDs (employees and clients)
  attachments?: Attachment[] // Changed from number to array
  checklist?: ChecklistItem[]
  comments?: number
}

interface DraggableCardProps {
  card: CardData
  onClick?: () => void
}

const statusStyles: Record<CardStatus, string> = {
  planned: 'bg-slate-500',
  in_progress: 'bg-blue-500',
  done: 'bg-emerald-500'
}

export function DraggableCard({ card, onClick }: DraggableCardProps) {
  const { data: session } = useSession()
  const locale = useLocale()
  const tStatus = useTranslations('cardStatus')
  // Cards the user may not edit (e.g. administrative ones) cannot be dragged either.
  const canDrag = canEditCard(session?.user, card)
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: card.id, disabled: !canDrag })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const isOverdue = (dueDate: string) => {
    return new Date(dueDate) < new Date()
  }

  const getDueDateColor = (dueDate: string) => {
    const today = new Date()
    const due = new Date(dueDate)
    const diffTime = due.getTime() - today.getTime()
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))

    if (diffDays < 0) return 'text-red-500' // Overdue
    if (diffDays <= 2) return 'text-orange-500' // Due soon
    return 'text-muted-foreground' // Normal
  }

  return (
    <Card
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={`cursor-pointer hover:shadow-md transition-all duration-200 bg-white dark:bg-gray-700 border-0 shadow-sm ${
        isDragging ? 'opacity-50 shadow-lg rotate-1' : ''
      }`}
      onClick={onClick}
    >
      <CardContent className="p-3">
        {/* Status (only shown when set) */}
        {card.status && (
          <div className="mb-2">
            <span className={`px-2 py-1 rounded text-xs text-white font-medium ${statusStyles[card.status]}`}>
              {tStatus(card.status)}
            </span>
          </div>
        )}

        {/* Card Title */}
        <h4 className="font-normal text-sm leading-snug text-gray-800 dark:text-gray-200 mb-2">
          {card.title}
        </h4>

        {/* Card Description */}
        {card.description && (
          <p className="text-xs text-gray-600 dark:text-gray-400 mb-2 line-clamp-2">
            {card.description}
          </p>
        )}

        {/* Due Date */}
        {card.dueDate && (
          <div className="flex items-center text-xs text-gray-500 dark:text-gray-400 mb-2">
            <Clock className="w-3 h-3 mr-1" />
            <span className={getDueDateColor(card.dueDate)}>
              {new Date(card.dueDate).toLocaleDateString(locale)}
            </span>
          </div>
        )}

        {/* Card Footer */}
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">

            {/* Attachments */}
            {card.attachments && card.attachments.length > 0 && (
              <div className="flex items-center text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300">
                <Paperclip className="w-3 h-3 mr-1" />
                {card.attachments.length}
              </div>
            )}

            {/* Comments */}
            {card.comments && card.comments > 0 && (
              <div className="flex items-center text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300">
                <MessageSquare className="w-3 h-3 mr-1" />
                {card.comments}
              </div>
            )}
          </div>

          {/* Member count (the full list is shown in the card modal) */}
          {card.memberIds && card.memberIds.length > 0 && (
            <div className="flex items-center text-xs text-gray-500 dark:text-gray-400">
              <Users className="w-3 h-3 mr-1" />
              {card.memberIds.length}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
