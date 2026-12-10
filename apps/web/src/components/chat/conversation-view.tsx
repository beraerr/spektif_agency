'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowLeft, Loader2, Users } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useConversation } from '@/hooks/use-conversation'
import type { ChatIdentity } from '@/lib/chat'
import type { Channel } from '@/types/chat'
import { MessageComposer } from './message-composer'
import { MessageList } from './message-list'

const NEAR_BOTTOM_PX = 120
const LOAD_OLDER_THRESHOLD_PX = 40

interface ConversationViewProps {
  identity: ChatIdentity
  channel: Channel
  title: string
  unread: number
  markRead: (channelId: string) => Promise<void>
  /** Shown next to the title (e.g. the "Manage members" button of a client channel). */
  actions?: React.ReactNode
  /** Mobile only: leave the conversation and show the channel list again. */
  onBack?: () => void
}

/** The open conversation: realtime messages, composer, typing line, read marking. */
export function ConversationView({ identity, channel, title, unread, markRead, actions, onBack }: ConversationViewProps) {
  const t = useTranslations('chat')
  const conversation = useConversation(identity, channel.id, channel.readOnly)
  const { items, status, loadOlder, hasOlder, loadingOlder } = conversation

  const scrollRef = useRef<HTMLDivElement>(null)
  const nearBottom = useRef(true)
  const restore = useRef<{ height: number; top: number } | null>(null)

  // Whether the user can actually see the conversation right now.
  const [attentive, setAttentive] = useState(() => typeof document !== 'undefined' && document.visibilityState === 'visible' && document.hasFocus())
  useEffect(() => {
    const update = () => setAttentive(document.visibilityState === 'visible' && document.hasFocus())
    update()
    window.addEventListener('focus', update)
    window.addEventListener('blur', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.removeEventListener('focus', update)
      window.removeEventListener('blur', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  useEffect(() => {
    if (!attentive || unread === 0) return
    markRead(channel.id).catch(error => {
      console.error(`[chat] Could not mark ${channel.id} as read:`, error)
      toast.error(t('markReadFailed'))
    })
  }, [attentive, unread, channel.id, markRead, t])

  useEffect(() => {
    nearBottom.current = true
  }, [channel.id])

  const requestOlder = useCallback(async () => {
    const element = scrollRef.current
    if (element) restore.current = { height: element.scrollHeight, top: element.scrollTop }
    await loadOlder()
    // Nothing was added: do not keep a stale restore point for the next render.
    if (restore.current && scrollRef.current && scrollRef.current.scrollHeight === restore.current.height) {
      restore.current = null
    }
  }, [loadOlder])

  // Keep the viewport: stay at the bottom for new messages, stay put when older ones are added above.
  useLayoutEffect(() => {
    const element = scrollRef.current
    if (!element) return
    if (restore.current) {
      element.scrollTop = element.scrollHeight - restore.current.height + restore.current.top
      restore.current = null
    } else if (nearBottom.current) {
      element.scrollTop = element.scrollHeight
    }
  }, [items, status, conversation.typingUsers.length])

  const onScroll = () => {
    const element = scrollRef.current
    if (!element) return
    nearBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < NEAR_BOTTOM_PX
    if (element.scrollTop < LOAD_OLDER_THRESHOLD_PX && hasOlder && !loadingOlder) {
      void requestOlder()
    }
  }

  const typing = conversation.typingUsers
  const typingText =
    typing.length === 0 ? null
      : typing.length === 1 ? t('typingOne', { name: typing[0].name })
      : typing.length === 2 ? t('typingTwo', { first: typing[0].name, second: typing[1].name })
      : t('typingMany')

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center justify-between gap-2 border-b border-hairline px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          {onBack && (
            <Button variant="ghost" size="icon" className="md:hidden" onClick={onBack} aria-label={t('backToChannels')}>
              <ArrowLeft />
            </Button>
          )}
          <div className="min-w-0">
            <h2 className="type-title truncate text-foreground">{title}</h2>
            <p className="flex items-center gap-1 text-xs text-foreground-3">
              <Users className="size-3" aria-hidden />
              {t('memberCount', { count: channel.memberIds.length })}
            </p>
          </div>
        </div>
        {actions}
      </header>

      <div ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto">
        {status === 'loading' && (
          <p role="status" className="flex items-center justify-center gap-2 p-6 text-sm text-foreground-3">
            <Loader2 className="size-4 animate-spin" />
            {t('messagesLoading')}
          </p>
        )}
        {status === 'error' && (
          <p role="alert" className="p-6 text-center text-sm text-brand-error">
            {t('messagesError')}
          </p>
        )}
        {status === 'ready' && hasOlder && (
          <div className="flex justify-center pt-3">
            <Button variant="ghost" size="sm" onClick={() => void requestOlder()} disabled={loadingOlder}>
              {loadingOlder ? t('loadingOlder') : t('loadOlder')}
            </Button>
          </div>
        )}
        {status === 'ready' && items.length === 0 && (
          <p className="p-6 text-center text-sm text-foreground-3">{t('noMessages')}</p>
        )}
        <MessageList
          items={items}
          userId={identity.userId}
          readOnly={channel.readOnly}
          onEdit={conversation.edit}
          onDelete={conversation.remove}
          onRetry={conversation.retry}
          onDiscard={conversation.discard}
        />
      </div>

      <div className="flex h-6 items-center gap-2 px-4 text-xs text-foreground-3" aria-live="polite">
        {typingText && (
          <>
            <span aria-hidden className="inline-flex items-center gap-1">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </span>
            <span>{typingText}</span>
          </>
        )}
      </div>

      {channel.readOnly ? (
        <p className="border-t border-hairline p-3 text-center text-sm text-foreground-3">{t('readOnlyNotice')}</p>
      ) : (
        <MessageComposer onSend={conversation.send} onTyping={conversation.notifyTyping} />
      )}
    </div>
  )
}
