'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Loader2, MessageSquare, Settings2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useChatChannels } from '@/hooks/use-chat-channels'
import { apiClient } from '@/lib/api'
import type { ChatPerson } from '@/types/chat'
import { channelTitle } from './chat-format'
import { ChannelList } from './channel-list'
import { ConversationView } from './conversation-view'
import { ManageMembersDialog } from './manage-members-dialog'
import { NewDirectMessageDialog } from './new-direct-message-dialog'

interface StaffEntry {
  id: string
  name: string
  surname?: string
  role: string
}

interface StaffDirectory {
  people: Map<string, ChatPerson>
  administratorIds: Set<string>
}

const EMPTY_DIRECTORY: StaffDirectory = { people: new Map(), administratorIds: new Set() }

/** Names of the organization's staff (for direct messages and the member picker). */
function useStaffDirectory(enabled: boolean): StaffDirectory {
  const t = useTranslations('chat')
  const [directory, setDirectory] = useState<StaffDirectory>(EMPTY_DIRECTORY)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    apiClient.getEmployees()
      .then(response => {
        if (cancelled) return
        const entries = response as StaffEntry[]
        setDirectory({
          people: new Map(entries.map((entry): [string, ChatPerson] => [entry.id, { id: entry.id, name: [entry.name, entry.surname].filter(Boolean).join(' ') }])),
          administratorIds: new Set(entries.filter(entry => entry.role.toLowerCase() === 'admin').map(entry => entry.id)),
        })
      })
      .catch(error => {
        console.error('[chat] Could not load the staff directory:', error)
        if (!cancelled) toast.error(t('membersLoadFailed'))
      })
    return () => { cancelled = true }
  }, [enabled, t])

  return directory
}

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
  const directory = useStaffDirectory(isStaff && chat.identity !== null)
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

  const isAdmin = (identity !== null && directory.administratorIds.has(identity.userId))
  const otherStaff = useMemo(
    () => Array.from(directory.people.values()).filter(person => person.id !== identity?.userId),
    [directory.people, identity?.userId]
  )

  if (chat.status === 'loading' || !identity) {
    return (
      <p className="flex h-full items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        {t('loadingChannels')}
      </p>
    )
  }
  if (chat.status === 'error') {
    return (
      <p role="alert" className="p-8 text-center text-sm text-destructive">
        {t('loadError')}
        {chat.error && <span className="mt-1 block text-xs opacity-80">{chat.error}</span>}
      </p>
    )
  }

  const labels = { general: t('generalChannel'), agency: t('agency') }
  const titleOf = (channel: NonNullable<typeof activeChannel>) =>
    channelTitle(channel, identity.userId, directory.people, labels, !isStaff)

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
      <p className="p-8 text-center text-sm text-muted-foreground">{t('portalEmpty')}</p>
    )
  }

  return (
    <div className="flex h-full min-h-0">
      <aside className={`${explicitId ? 'hidden md:flex' : 'flex'} w-full shrink-0 flex-col border-r border-border md:w-80`}>
        {chat.channels.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">{t('noChannels')}</p>
        ) : null}
        <ChannelList
          channels={chat.channels}
          selectedId={activeChannel?.id ?? null}
          userId={identity.userId}
          people={directory.people}
          unreadByChannel={chat.unreadByChannel}
          onSelect={select}
          onNewDirectMessage={() => setNewDirectOpen(true)}
        />
      </aside>

      <section className={`${explicitId ? 'flex' : 'hidden md:flex'} min-w-0 flex-1 flex-col`}>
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
                  <Settings2 className="mr-2 h-4 w-4" />
                  {t('manageMembers')}
                </Button>
              ) : null
            }
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center text-muted-foreground">
            <MessageSquare className="h-10 w-10" />
            <h2 className="text-lg font-semibold text-foreground">{explicitId ? t('channelNotFound') : t('selectChannel')}</h2>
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
          staff={Array.from(directory.people.values())}
          administratorIds={directory.administratorIds}
        />
      )}
    </div>
  )
}
