'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { onSnapshot } from 'firebase/firestore'
import { channelsQuery, countUnread, markChannelRead, parseChannel, trackFirestoreListener, type ChatIdentity } from '@/lib/chat'
import type { Channel } from '@/types/chat'

export type ChannelsStatus = 'loading' | 'ready' | 'error'

export interface ChatChannels {
  status: ChannelsStatus
  error: string | null
  identity: ChatIdentity | null
  /** Newest conversation first. */
  channels: Channel[]
  unreadByChannel: Record<string, number>
  totalUnread: number
  /** Writes the read marker of a channel and clears its unread count. */
  markRead: (channelId: string) => Promise<void>
}

/** Changes whenever a channel got a new last message (or was edited), which is when its unread count must be recomputed. */
function signatureOf(channel: Channel): string {
  return `${channel.lastMessage?.createdAt.getTime() ?? 0}:${channel.lastMessage?.text === '' ? 'deleted' : 'text'}`
}

/**
 * The channels of the signed-in user with their unread counts. Opens exactly
 * one Firestore listener (the channel list) and closes it on unmount; unread
 * counts are one-off count queries, recomputed when a channel's lastMessage changes.
 */
export function useChatChannels(): ChatChannels {
  const { data: session } = useSession()
  const userId = session?.user.id
  const organizationId = session?.user.organizationId
  const name = session?.user.name
  const role = session?.user.role

  const identity = useMemo<ChatIdentity | null>(
    () => (userId && organizationId && name && role ? { userId, organizationId, name, role } : null),
    [userId, organizationId, name, role]
  )

  const [channels, setChannels] = useState<Channel[]>([])
  const [status, setStatus] = useState<ChannelsStatus>('loading')
  const [error, setError] = useState<string | null>(null)
  const [unreadByChannel, setUnreadByChannel] = useState<Record<string, number>>({})

  // Signature of the lastMessage each unread count was computed for, and a version
  // per channel that is bumped by markRead so a slower, older count cannot overwrite it.
  const countedSignatures = useRef(new Map<string, string>())
  const readVersions = useRef(new Map<string, number>())

  useEffect(() => {
    if (!identity) return
    setStatus('loading')
    return trackFirestoreListener('channels', onSnapshot(
      channelsQuery(identity.organizationId, identity.userId, identity.role),
      snapshot => {
        try {
          const parsed = snapshot.docs.map(parseChannel)
          parsed.sort(
            (a, b) =>
              (b.lastMessage?.createdAt.getTime() ?? b.createdAt?.getTime() ?? 0) -
              (a.lastMessage?.createdAt.getTime() ?? a.createdAt?.getTime() ?? 0)
          )
          setChannels(parsed)
          setError(null)
          setStatus('ready')
        } catch (parseError) {
          console.error('[chat] Could not read the channel list:', parseError)
          setError(parseError instanceof Error ? parseError.message : String(parseError))
          setStatus('error')
        }
      },
      listenError => {
        console.error('[chat] Channel list listener failed:', listenError)
        setError(listenError.message)
        setStatus('error')
      }
    ))
  }, [identity])

  useEffect(() => {
    if (!identity) return
    for (const channel of channels) {
      const signature = signatureOf(channel)
      if (countedSignatures.current.get(channel.id) === signature) continue
      countedSignatures.current.set(channel.id, signature)
      const version = readVersions.current.get(channel.id) ?? 0
      countUnread(identity, channel.id)
        .then(count => {
          if ((readVersions.current.get(channel.id) ?? 0) !== version) return
          setUnreadByChannel(current => ({ ...current, [channel.id]: count }))
        })
        .catch(countError => {
          console.error(`[chat] Could not count unread messages of ${channel.id}:`, countError)
          // Allow a retry the next time the channel changes.
          countedSignatures.current.delete(channel.id)
        })
    }
  }, [channels, identity])

  const markRead = useCallback(async (channelId: string) => {
    if (!identity) return
    readVersions.current.set(channelId, (readVersions.current.get(channelId) ?? 0) + 1)
    setUnreadByChannel(current => (current[channelId] === 0 ? current : { ...current, [channelId]: 0 }))
    try {
      await markChannelRead(identity, channelId)
    } catch (writeError) {
      // The marker was not saved: count again the next time the channel changes.
      countedSignatures.current.delete(channelId)
      throw writeError
    }
  }, [identity])

  const totalUnread = useMemo(
    () => channels.reduce((sum, channel) => sum + (unreadByChannel[channel.id] ?? 0), 0),
    [channels, unreadByChannel]
  )

  return { status, error, identity, channels, unreadByChannel, totalUnread, markRead }
}
