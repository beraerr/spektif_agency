'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useFormat } from '@/hooks/use-format'
import { Hash, Lock, MessageSquare, Plus, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
  const className = 'h-4 w-4 shrink-0 text-muted-foreground'
  if (type === 'dm') return <User className={className} />
  if (type === 'client') return <MessageSquare className={className} />
  return <Hash className={className} />
}

/** Left column of the staff chat: channels grouped by type, unread count per channel. */
export function ChannelList({ channels, selectedId, userId, people, unreadByChannel, onSelect, onNewDirectMessage }: ChannelListProps) {
  const t = useTranslations('chat')
  const locale = useLocale()
  const format = useFormat()
  const labels = { general: t('generalChannel'), agency: t('agency') }

  return (
    <nav className="flex h-full flex-col overflow-y-auto" aria-label={t('title')}>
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
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t(group.labelKey)}</h3>
              {group.type === 'dm' && (
                <Button variant="ghost" size="icon" className="h-6 w-6" onClick={onNewDirectMessage} aria-label={t('newDirectMessage')}>
                  <Plus className="h-4 w-4" />
                </Button>
              )}
            </div>
            <ul>
              {inGroup.map(({ channel, title }) => {
                const unread = unreadByChannel[channel.id] ?? 0
                const selected = channel.id === selectedId
                return (
                  <li key={channel.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(channel.id)}
                      aria-current={selected ? 'true' : undefined}
                      className={`flex w-full items-center gap-2 px-4 py-2 text-left text-sm transition-colors hover:bg-muted ${
                        selected ? 'bg-muted' : ''
                      }`}
                    >
                      <ChannelIcon type={channel.type} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1">
                          <span className={`truncate ${unread > 0 ? 'font-semibold' : ''}`}>{title}</span>
                          {channel.readOnly && <Lock className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />}
                        </span>
                        {channel.lastMessage && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {channel.lastMessage.text === ''
                              ? t('messageDeleted')
                              : `${channel.lastMessage.senderId === userId ? t('you') : channel.lastMessage.senderName.split(' ')[0]}: ${channel.lastMessage.text}`}
                          </span>
                        )}
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        {channel.lastMessage && (
                          <span className="text-[11px] text-muted-foreground">{format.listStamp(channel.lastMessage.createdAt)}</span>
                        )}
                        {unread > 0 && (
                          <span
                            className="min-w-[20px] rounded-full bg-primary px-1.5 text-center text-[11px] font-semibold text-primary-foreground"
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
