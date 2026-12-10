'use client'

import React from 'react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { AlertTriangle, CheckCircle2, Clock, MessageSquare, Paperclip } from 'lucide-react'
import { BoardMemberAvatars } from '@/components/board/board-member-avatars'
import { Chip } from '@/components/ui/chip'
import { GlassCard } from '@/components/ui/glass-card'
import type { PeopleById } from '@/hooks/use-staff-names'
import { useFormat } from '@/hooks/use-format'
import { DUE_TONE } from '@/lib/due-chip'
import { dueStateOf } from '@/lib/due-state'
import { gradientOf, type PalettePair } from '@/lib/palette'
import { canEditCard } from '@/lib/permissions'
import { SCOPE_PAIRS } from '@/lib/scope-style'
import { cn } from '@/lib/utils'
import type { CardStatus, ChecklistItem, Scope } from '@/types/board'

export interface Attachment {
  id: string
  name: string
  url: string
  size: number
  mimeType?: string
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
  memberIds?: string[] // User document IDs (employees and clients)
  attachments?: Attachment[] // Changed from number to array
  checklist?: ChecklistItem[]
  /** Number of comments, when the data carries it. */
  comments?: number
}

/** What every card needs to be drawn besides its own data. */
export interface CardContext {
  /** The current time (refreshed by the board), for the due chip. */
  now: Date
  /** The palette of the board: the accent line on the left of the card. */
  accent: PalettePair
  people: PeopleById
  peopleLoaded: boolean
}

interface CardBodyProps extends CardContext {
  card: CardData
  /** The card sits in a done list. */
  listDone: boolean
}

const STATUS_TONE = { planned: 'neutral', in_progress: 'info', done: 'success' } as const

/** The content of a card: accent line, chips, title, progress and counts. */
export function CardBody({ card, listDone, now, accent, people, peopleLoaded }: CardBodyProps) {
  const format = useFormat()
  const t = useTranslations('board.card')
  const tStatus = useTranslations('cardStatus')
  const tScopes = useTranslations('scopes')

  const checklist = card.checklist ?? []
  const checked = checklist.filter(item => item.done).length
  const percent = checklist.length === 0 ? 0 : Math.round((checked / checklist.length) * 100)
  const due = card.dueDate ? new Date(card.dueDate) : null
  const dueState = due ? dueStateOf(due, now, listDone || card.status === 'done') : null
  const DueIcon = dueState === 'overdue' ? AlertTriangle : dueState === 'done' ? CheckCircle2 : Clock
  const attachmentCount = card.attachments?.length ?? 0
  const commentCount = card.comments ?? 0
  const memberIds = card.memberIds ?? []
  const scopes = card.scopes ?? []

  return (
    <>
      <span
        aria-hidden
        className="absolute inset-y-3 left-0 w-1 rounded-r-full"
        style={{ background: gradientOf(accent, 180) }}
      />
      <div className="flex flex-col gap-2 p-3 pl-4">
        {(card.status || scopes.length > 0) && (
          <div className="flex flex-wrap gap-1.5">
            {card.status && <Chip tone={STATUS_TONE[card.status]}>{tStatus(card.status)}</Chip>}
            {scopes.map(scope => (
              <Chip key={scope} pair={SCOPE_PAIRS[scope]}>{tScopes(scope)}</Chip>
            ))}
          </div>
        )}

        <h4 className="type-small break-words font-semibold leading-snug text-foreground">{card.title}</h4>

        {card.description && (
          <p className="type-small line-clamp-2 text-foreground-3">{card.description}</p>
        )}

        {checklist.length > 0 && (
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={checklist.length}
            aria-valuenow={checked}
            aria-label={t('checklistProgress', { done: checked, total: checklist.length })}
            className="flex items-center gap-2"
          >
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-glass-hover">
              <span
                className="block h-full rounded-full"
                style={{ width: `${percent}%`, background: 'var(--gradient-brand)' }}
              />
            </span>
            <span className="font-ui text-[0.6875rem] font-semibold tabular-nums text-foreground-3">
              {checked}/{checklist.length}
            </span>
          </div>
        )}

        {(due || attachmentCount > 0 || commentCount > 0 || memberIds.length > 0) && (
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {due && dueState && (
                <Chip
                  tone={DUE_TONE[dueState]}
                  title={t(`due.${dueState}`)}
                  aria-label={`${t(`due.${dueState}`)}: ${format.date(due)}`}
                  data-due-state={dueState}
                >
                  <DueIcon className="size-3" aria-hidden />
                  {format.date(due)}
                </Chip>
              )}
              {attachmentCount > 0 && (
                <span
                  className="inline-flex items-center gap-1 font-ui text-xs text-foreground-3"
                  aria-label={t('attachments', { count: attachmentCount })}
                >
                  <Paperclip className="size-3" aria-hidden />
                  {attachmentCount}
                </span>
              )}
              {commentCount > 0 && (
                <span
                  className="inline-flex items-center gap-1 font-ui text-xs text-foreground-3"
                  aria-label={t('comments', { count: commentCount })}
                >
                  <MessageSquare className="size-3" aria-hidden />
                  {commentCount}
                </span>
              )}
            </div>
            {memberIds.length > 0 && (
              <BoardMemberAvatars memberIds={memberIds} people={people} loaded={peopleLoaded} />
            )}
          </div>
        )}
      </div>
    </>
  )
}

interface DraggableCardProps extends CardContext {
  card: CardData
  listDone: boolean
  onClick?: () => void
}

export function DraggableCard({ card, listDone, onClick, ...context }: DraggableCardProps) {
  const { data: session } = useSession()
  // Cards the user may not edit (e.g. administrative ones) cannot be dragged either.
  const canDrag = canEditCard(session?.user, card)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
    disabled: !canDrag,
  })

  return (
    <GlassCard
      ref={setNodeRef}
      variant="interactive"
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
      className={cn('glass-card--compact cursor-pointer overflow-hidden', isDragging && 'board-card-slot')}
      onClick={onClick}
    >
      <CardBody card={card} listDone={listDone} {...context} />
    </GlassCard>
  )
}

/** The copy of a card that follows the pointer while it is dragged: tilted, with a stronger shadow. */
export function CardDragPreview({ card, listDone, ...context }: Omit<DraggableCardProps, 'onClick'>) {
  return (
    <GlassCard variant="raised" className="board-card-lifted glass-card--compact overflow-hidden">
      <CardBody card={card} listDone={listDone} {...context} />
    </GlassCard>
  )
}
