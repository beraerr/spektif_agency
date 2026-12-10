'use client'

import { useCallback, useMemo, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Loader2, MessageSquare, Settings2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useChatChannels } from '@/hooks/use-chat-channels'
import { usePeople } from '@/hooks/use-people'
import type { ChatPerson } from '@/types/chat'
import { chatPaneClasses, chatScreenFor } from '@/lib/chat-view'
import { channelTitle } from './chat-format'
import { ChannelList } from './channel-list'
import { ConversationView } from './conversation-view'
import { ManageMembersDialog } from './manage-members-dialog'
import { NewDirectMessageDialog } from './new-direct-message-dialog'

interface ChatWorkspaceProps {
  /** 'staff': channel list + conversation. 'client': only the client's own channel. */
  variant: 'staff' | 'client'
}

export function ChatWorkspace({ variant }: ChatWorkspaceProps) {
  const t = useTranslations('chat')
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const chat = useChatChannels()
  const isStaff = variant === 'staff'
  const { employees } = usePeople({
    includeClients: false,
    enabled: isStaff && chat.identity !== null
  })
  const people = useMemo(
    () => new Map<string, ChatPerson>(
      employees.map(entry => [entry.id, { id: entry.id, name: [entry.name, entry.surname].filter(Boolean).join(' ') }])
    ),
    [employees]
  )
  const administratorIds = useMemo(
    () => new Set(employees.filter(entry => entry.role.toLowerCase() === 'admin').map(entry => entry.id)),
    [employees]
  )
  const [newDirectOpen, setNewDirectOpen] = useState(false)
  const [membersOpen, setMembersOpen] = useState(false)

  const { channels, identity, markRead } = chat
  const explicitId = isStaff ? searchParams.get('channel') : null
  const defaultChannel = useMemo(
    () => (isStaff ? channels.find(channel => channel.type === 'general') ?? channels[0] : channels.find(channel => channel.type === 'client')) ?? null,
    [isStaff, channels]
  )
  const activeChannel = explicitId ? channels.find(channel => channel.id === explicitId) ?? null : defaultChannel

  const select = useCallback((channelId: string) => {
    router.replace(`${pathname}?channel=${encodeURIComponent(channelId)}`)
  }, [router, pathname])

  const isAdmin = (identity !== null && administratorIds.has(identity.userId))
  const otherStaff = useMemo(
    () => Array.from(people.values()).filter(person => person.id !== identity?.userId),
    [people, identity?.userId]
  )

  if (chat.status === 'loading' || !identity) {
    return (
      <p role="status" className="flex h-full items-center justify-center gap-2 p-8 text-sm text-foreground-3">
        <Loader2 className="size-4 animate-spin" />
        {t('loadingChannels')}
      </p>
    )
  }
  if (chat.status === 'error') {
    return (
      <p role="alert" className="p-8 text-center text-sm text-brand-error">
        {t('loadError')}
      </p>
    )
  }

  const labels = { general: t('generalChannel'), agency: t('agency') }
  const titleOf = (channel: NonNullable<typeof activeChannel>) =>
    channelTitle(channel, identity.userId, people, labels, !isStaff)

  if (!isStaff) {
    return activeChannel ? (
      <ConversationView
        key={activeChannel.id}
        identity={identity}
        channel={activeChannel}
        title={titleOf(activeChannel)}
        unread={chat.unreadByChannel[activeChannel.id] ?? 0}
        markRead={markRead}
      />
    ) : (
      <p className="p-8 text-center text-sm text-foreground-3">{t('portalEmpty')}</p>
    )
  }

  // On a phone the channel list and the conversation are two screens; from md up they sit side by side.
  const panes = chatPaneClasses(chatScreenFor(explicitId))

  return (
    <div className="flex h-full min-h-0">
      <aside className={`${panes.list} w-full shrink-0 flex-col border-r border-hairline md:w-80`}>
        {chat.channels.length === 0 ? (
          <p className="p-4 text-sm text-foreground-3">{t('noChannels')}</p>
        ) : null}
        <ChannelList
          channels={chat.channels}
          selectedId={activeChannel?.id ?? null}
          userId={identity.userId}
          people={people}
          unreadByChannel={chat.unreadByChannel}
          onSelect={select}
          onNewDirectMessage={() => setNewDirectOpen(true)}
        />
      </aside>

      <section className={`${panes.conversation} min-w-0 flex-1 flex-col`}>
        {activeChannel ? (
          <ConversationView
            key={activeChannel.id}
            identity={identity}
            channel={activeChannel}
            title={titleOf(activeChannel)}
            unread={chat.unreadByChannel[activeChannel.id] ?? 0}
            markRead={markRead}
            onBack={() => router.replace(pathname)}
            actions={
              isAdmin && activeChannel.type === 'client' ? (
                <Button variant="outline" size="sm" onClick={() => setMembersOpen(true)}>
                  <Settings2 />
                  {t('manageMembers')}
                </Button>
              ) : null
            }
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center text-foreground-3">
            <MessageSquare className="size-10" aria-hidden />
            <h2 className="type-title text-foreground">{explicitId ? t('channelNotFound') : t('selectChannel')}</h2>
            {!explicitId && <p className="text-sm">{t('selectChannelDescription')}</p>}
          </div>
        )}
      </section>

      <NewDirectMessageDialog open={newDirectOpen} onOpenChange={setNewDirectOpen} people={otherStaff} onOpened={select} />
      {activeChannel && activeChannel.type === 'client' && (
        <ManageMembersDialog
          open={membersOpen}
          onOpenChange={setMembersOpen}
          channel={activeChannel}
          staff={Array.from(people.values())}
          administratorIds={administratorIds}
        />
      )}
    </div>
  )
}
