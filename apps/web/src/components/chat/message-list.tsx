'use client'

import { Fragment, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useFormat } from '@/hooks/use-format'
import { Pencil, RotateCcw, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { LinkifiedText } from '@/components/ui/linkified-text'
import { EDIT_WINDOW_MS, MAX_MESSAGE_LENGTH } from '@/lib/chat'
import type { ConversationItem } from '@/hooks/use-conversation'
import type { ChatMessage, OutgoingMessage } from '@/types/chat'
import { isSameDay } from '@/lib/format'
import { cn } from '@/lib/utils'

const GROUP_GAP_MS = 5 * 60 * 1000

interface MessageListProps {
  items: ConversationItem[]
  userId: string
  readOnly: boolean
  onEdit: (messageId: string, text: string) => Promise<void>
  onDelete: (messageId: string) => Promise<void>
  onRetry: (messageId: string) => void
  onDiscard: (messageId: string) => void
}

interface Row {
  key: string
  senderId: string
  senderName: string
  at: Date
  item: ConversationItem
}

function toRow(item: ConversationItem, userId: string): Row {
  if (item.kind === 'message') {
    const { message } = item
    return { key: message.id, senderId: message.senderId, senderName: message.senderName, at: message.createdAt ?? new Date(), item }
  }
  return { key: item.outgoing.id, senderId: userId, senderName: '', at: item.outgoing.createdAt, item }
}

export function MessageList({ items, userId, readOnly, onEdit, onDelete, onRetry, onDiscard }: MessageListProps) {
  const format = useFormat()
  const t = useTranslations('chat')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)

  const rows = items.map(item => toRow(item, userId))

  const startEdit = (message: ChatMessage) => {
    setEditingId(message.id)
    setDraft(message.text)
  }

  const saveEdit = async (message: ChatMessage) => {
    const text = draft.trim()
    if (text === '' || text.length > MAX_MESSAGE_LENGTH || text === message.text) {
      setEditingId(null)
      return
    }
    setSavingEdit(true)
    try {
      await onEdit(message.id, text)
      setEditingId(null)
    } catch (error) {
      console.error(`[chat] Editing message ${message.id} failed:`, error)
      toast.error(t('editFailed'))
    } finally {
      setSavingEdit(false)
    }
  }

  const remove = async (message: ChatMessage) => {
    try {
      await onDelete(message.id)
    } catch (error) {
      console.error(`[chat] Deleting message ${message.id} failed:`, error)
      toast.error(t('deleteFailed'))
    }
  }

  return (
    <div className="flex flex-col gap-0.5 px-4 py-3">
      {rows.map((row, index) => {
        const previous = rows[index - 1]
        const newDay = !previous || !isSameDay(previous.at, row.at)
        const own = row.senderId === userId
        const startsGroup = newDay || previous.senderId !== row.senderId || row.at.getTime() - previous.at.getTime() > GROUP_GAP_MS
        const message = row.item.kind === 'message' ? row.item.message : null
        const outgoing: OutgoingMessage | null = row.item.kind === 'outgoing' ? row.item.outgoing : null
        const canChange = own && message !== null && !message.deleted && !message.pending && !readOnly
          && message.createdAt !== null && Date.now() - message.createdAt.getTime() < EDIT_WINDOW_MS

        return (
          <Fragment key={row.key}>
            {newDay && (
              <div className="my-4 flex items-center gap-3" role="separator">
                <span className="h-px flex-1 bg-hairline" />
                <span className="rounded-full border border-hairline bg-glass-fill px-3 py-0.5 font-ui text-xs font-semibold text-foreground-2 backdrop-blur-sm">
                  {format.dayLabel(row.at)}
                </span>
                <span className="h-px flex-1 bg-hairline" />
              </div>
            )}
            <div className={`group flex flex-col ${own ? 'items-end' : 'items-start'} ${startsGroup ? 'mt-2' : ''}`}>
              {startsGroup && !own && (
                <span className="mb-0.5 px-1 font-ui text-xs font-semibold text-foreground-2">{row.senderName}</span>
              )}
              <div className={`flex max-w-[85%] items-end gap-2 ${own ? 'flex-row-reverse' : ''}`}>
                <div
                  className={cn(
                    'rounded-2xl px-3 py-2 text-sm',
                    own
                      ? 'rounded-br-md text-primary-foreground shadow-layered'
                      : 'rounded-bl-md border border-hairline bg-glass-fill text-foreground backdrop-blur-md',
                    outgoing?.status === 'failed' && 'outline outline-2 -outline-offset-2 outline-brand-error'
                  )}
                  style={own ? { background: 'var(--gradient-brand)' } : undefined}
                >
                  {message?.deleted ? (
                    <span className="italic opacity-80">{t('messageDeleted')}</span>
                  ) : message && editingId === message.id ? (
                    <div className="flex w-72 max-w-full flex-col gap-2">
                      <Textarea
                        value={draft}
                        autoFocus
                        rows={2}
                        
                        onChange={event => setDraft(event.target.value)}
                        onKeyDown={event => {
                          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                            event.preventDefault()
                            void saveEdit(message)
                          }
                          if (event.key === 'Escape') setEditingId(null)
                        }}
                      />
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="secondary" onClick={() => setEditingId(null)}>{t('cancel')}</Button>
                        <Button size="sm" onClick={() => void saveEdit(message)} disabled={savingEdit}>{t('save')}</Button>
                      </div>
                    </div>
                  ) : (
                    <LinkifiedText text={message ? message.text : outgoing?.text ?? ''} />
                  )}
                </div>
                {canChange && message && editingId !== message.id && (
                  <span className="flex gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100">
                    <Button size="icon" variant="ghost" className="size-7" onClick={() => startEdit(message)} aria-label={t('edit')}>
                      <Pencil className="size-3" />
                    </Button>
                    <Button size="icon" variant="ghost" className="size-7" onClick={() => void remove(message)} aria-label={t('delete')}>
                      <Trash2 className="size-3" />
                    </Button>
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex items-center gap-2 px-1 text-[0.6875rem] text-foreground-3">
                {outgoing ? (
                  outgoing.status === 'sending' ? (
                    <span>{t('sending')}</span>
                  ) : (
                    <>
                      <span className="text-brand-error">{t('sendFailed')}</span>
                      <Button size="sm" variant="ghost" className="h-5 px-1 text-[11px]" onClick={() => onRetry(outgoing.id)}>
                        <RotateCcw className="mr-1 h-3 w-3" />
                        {t('retry')}
                      </Button>
                      <Button size="sm" variant="ghost" className="h-5 px-1 text-[11px]" onClick={() => onDiscard(outgoing.id)}>
                        {t('discard')}
                      </Button>
                    </>
                  )
                ) : (
                  <>
                    <span>{format.time(row.at)}</span>
                    {message?.pending && <span>{t('sending')}</span>}
                    {message && !message.deleted && message.editedAt && <span>({t('edited')})</span>}
                  </>
                )}
              </div>
            </div>
          </Fragment>
        )
      })}
    </div>
  )
}
