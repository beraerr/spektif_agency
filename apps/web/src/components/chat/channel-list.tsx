'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useFormat } from '@/hooks/use-format'
import { Hash, Lock, MessageSquare, Plus, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { formatUnread } from '@/lib/chat'
import type { Channel, ChannelType, ChatPerson } from '@/types/chat'
import { channelTitle } from './chat-format'

interface ChannelListProps {
  channels: Channel[]
  selectedId: string | null
  userId: string
  people: Map<string, ChatPerson>
  unreadByChannel: Record<string, number>
  onSelect: (channelId: string) => void
  onNewDirectMessage: () => void
}

const GROUPS: { type: ChannelType; labelKey: 'groupGeneral' | 'groupBoards' | 'groupClients' | 'groupDirect' }[] = [
  { type: 'general', labelKey: 'groupGeneral' },
  { type: 'board', labelKey: 'groupBoards' },
  { type: 'client', labelKey: 'groupClients' },
  { type: 'dm', labelKey: 'groupDirect' },
]

function ChannelIcon({ type }: { type: ChannelType }) {
  const className = 'size-4'
  const icon = type === 'dm' ? <User className={className} /> : type === 'client' ? <MessageSquare className={className} /> : <Hash className={className} />
  return (
    <span aria-hidden className="inline-flex size-8 shrink-0 items-center justify-center rounded-inner bg-glass-hover text-foreground-2">
      {icon}
    </span>
  )
}

/** Left column of the staff chat: channels grouped by type, unread count per channel. */
export function ChannelList({ channels, selectedId, userId, people, unreadByChannel, onSelect, onNewDirectMessage }: ChannelListProps) {
  const t = useTranslations('chat')
  const locale = useLocale()
  const format = useFormat()
  const labels = { general: t('generalChannel'), agency: t('agency') }

  return (
    <nav className="flex h-full flex-col overflow-y-auto py-1" aria-label={t('title')}>
      {GROUPS.map(group => {
        const inGroup = channels
          .filter(channel => channel.type === group.type)
          .map(channel => ({ channel, title: channelTitle(channel, userId, people, labels, false) }))
        // The general and direct groups stay visible so there is always a place to start from.
        if (inGroup.length === 0 && group.type !== 'dm') return null
        if (group.type !== 'dm') inGroup.sort((a, b) => a.title.localeCompare(b.title, locale))

        return (
          <section key={group.type} className="py-2">
            <div className="flex items-center justify-between px-4 pb-1">
              <h3 className="type-eyebrow text-foreground-3">{t(group.labelKey)}</h3>
              {group.type === 'dm' && (
                <Button variant="ghost" size="icon" className="size-7" onClick={onNewDirectMessage} aria-label={t('newDirectMessage')}>
                  <Plus />
                </Button>
              )}
            </div>
            <ul className="space-y-0.5 px-2">
              {inGroup.map(({ channel, title }) => {
                const unread = unreadByChannel[channel.id] ?? 0
                const selected = channel.id === selectedId
                return (
                  <li key={channel.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(channel.id)}
                      aria-current={selected ? 'true' : undefined}
                      className={cn(
                        'relative flex w-full items-center gap-3 rounded-inner px-2 py-2 text-left text-sm transition-colors hover:bg-glass-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        selected && 'bg-glass-hover'
                      )}
                    >
                      {selected && (
                        <span aria-hidden className="absolute inset-y-2 left-0 w-1 rounded-r-full" style={{ background: 'var(--gradient-brand)' }} />
                      )}
                      <ChannelIcon type={channel.type} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1">
                          <span className={cn('truncate text-foreground', unread > 0 && 'font-semibold')}>{title}</span>
                          {channel.readOnly && <Lock className="size-3 shrink-0 text-foreground-3" aria-hidden />}
                        </span>
                        {channel.lastMessage && (
                          <span className="block truncate text-xs text-foreground-3">
                            {channel.lastMessage.text === ''
                              ? t('messageDeleted')
                              : `${channel.lastMessage.senderId === userId ? t('you') : channel.lastMessage.senderName.split(' ')[0]}: ${channel.lastMessage.text}`}
                          </span>
                        )}
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        {channel.lastMessage && (
                          <span className="text-[0.6875rem] text-foreground-3">{format.listStamp(channel.lastMessage.createdAt)}</span>
                        )}
                        {unread > 0 && (
                          <span
                            className="min-w-[20px] rounded-full px-1.5 text-center font-ui text-[0.6875rem] font-semibold tabular-nums text-primary-foreground"
                            style={{ background: 'var(--gradient-brand)' }}
                            aria-label={t('unreadMessages', { count: unread })}
                          >
                            {formatUnread(unread)}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </nav>
  )
}
