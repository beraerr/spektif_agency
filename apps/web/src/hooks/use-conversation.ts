'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getDocs, onSnapshot, query, startAfter, orderBy, limit, Timestamp, type QueryDocumentSnapshot } from 'firebase/firestore'
import {
  deleteMessage, editMessage, latestMessagesQuery, MAX_MESSAGE_LENGTH, MESSAGE_PAGE_SIZE, messagesCollection,
  newMessageId, parseMessage, sendMessage, trackFirestoreListener, TYPING_WRITE_INTERVAL_MS, typingCollection, writeTyping,
  type ChatIdentity
} from '@/lib/chat'
import type { ChatMessage, OutgoingMessage, TypingUser } from '@/types/chat'

export type ConversationStatus = 'loading' | 'ready' | 'error'

export interface Conversation {
  status: ConversationStatus
  error: string | null
  /** Oldest first: loaded history, the live window, and messages that are still being sent or failed. */
  items: ConversationItem[]
  hasOlder: boolean
  loadingOlder: boolean
  loadOlder: () => Promise<void>
  send: (text: string) => void
  retry: (messageId: string) => void
  discard: (messageId: string) => void
  edit: (messageId: string, text: string) => Promise<void>
  remove: (messageId: string) => Promise<void>
  typingUsers: TypingUser[]
  /** Call on every keystroke; writes the typing marker at most once per 3 seconds. */
  notifyTyping: () => void
}

export type ConversationItem =
  | { kind: 'message'; message: ChatMessage }
  | { kind: 'outgoing'; outgoing: OutgoingMessage }

function byTime(a: ChatMessage, b: ChatMessage): number {
  return (a.createdAt?.getTime() ?? Number.MAX_SAFE_INTEGER) - (b.createdAt?.getTime() ?? Number.MAX_SAFE_INTEGER)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * One open conversation. It holds exactly two listeners, both released when
 * the channel changes or the view unmounts: the newest 50 messages, and the
 * typing markers. Older messages are fetched page by page (no listener).
 */
export function useConversation(identity: ChatIdentity | null, channelId: string | null, readOnly: boolean): Conversation {
  const [messages, setMessages] = useState<Map<string, ChatMessage>>(new Map())
  const [status, setStatus] = useState<ConversationStatus>('loading')
  const [error, setError] = useState<string | null>(null)
  const [hasOlder, setHasOlder] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [outgoing, setOutgoing] = useState<OutgoingMessage[]>([])
  const [typingDocs, setTypingDocs] = useState<{ id: string; name: string; until: number }[]>([])
  const [now, setNow] = useState(() => Date.now())

  // Cursor of the oldest message loaded so far, and whether older pages were fetched.
  const oldestDoc = useRef<QueryDocumentSnapshot | null>(null)
  const olderLoaded = useRef(false)
  const lastTypingWrite = useRef(0)

  const organizationId = identity?.organizationId
  const userId = identity?.userId

  // Live window: the newest messages.
  useEffect(() => {
    setMessages(new Map())
    setOutgoing([])
    setTypingDocs([])
    setHasOlder(false)
    setError(null)
    oldestDoc.current = null
    olderLoaded.current = false
    lastTypingWrite.current = 0
    if (!organizationId || !channelId) return
    setStatus('loading')

    return trackFirestoreListener('messages', onSnapshot(
      latestMessagesQuery(organizationId, channelId),
      { includeMetadataChanges: true },
      snapshot => {
        try {
          const parsed = snapshot.docs.map(parseMessage)
          setMessages(current => {
            // Messages that slid out of the live window stay (they are older history now).
            const next = new Map(current)
            parsed.forEach(message => next.set(message.id, message))
            return next
          })
          if (!olderLoaded.current) {
            oldestDoc.current = snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null
            setHasOlder(snapshot.docs.length >= MESSAGE_PAGE_SIZE)
          }
          setError(null)
          setStatus('ready')
        } catch (parseError) {
          console.error(`[chat] Could not read messages of ${channelId}:`, parseError)
          setError(errorMessage(parseError))
          setStatus('error')
        }
      },
      listenError => {
        console.error(`[chat] Message listener of ${channelId} failed:`, listenError)
        setError(listenError.message)
        setStatus('error')
      }
    ))
  }, [organizationId, channelId])

  // Typing markers of the other members.
  useEffect(() => {
    if (!organizationId || !channelId || !userId) return
    return trackFirestoreListener('typing', onSnapshot(
      typingCollection(organizationId, channelId),
      snapshot => {
        setTypingDocs(
          snapshot.docs
            .filter(typingDoc => typingDoc.id !== userId)
            .flatMap(typingDoc => {
              const { until, name } = typingDoc.data()
              if (!(until instanceof Timestamp) || typeof name !== 'string') {
                console.error(`[chat] Typing marker ${typingDoc.id} of ${channelId} is malformed`)
                return []
              }
              return [{ id: typingDoc.id, name, until: until.toMillis() }]
            })
        )
      },
      listenError => console.error(`[chat] Typing listener of ${channelId} failed:`, listenError)
    ))
  }, [organizationId, channelId, userId])

  // Re-evaluate who is still typing while at least one marker is running.
  const nextExpiry = useMemo(
    () => typingDocs.reduce((latest, typingDoc) => (typingDoc.until > now ? Math.max(latest, typingDoc.until) : latest), 0),
    [typingDocs, now]
  )
  useEffect(() => {
    if (nextExpiry === 0) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [nextExpiry])
  useEffect(() => setNow(Date.now()), [typingDocs])

  const typingUsers = useMemo<TypingUser[]>(
    () => typingDocs.filter(typingDoc => typingDoc.until > now).map(({ id, name }) => ({ id, name })),
    [typingDocs, now]
  )

  const loadOlder = useCallback(async () => {
    const cursor = oldestDoc.current
    if (!organizationId || !channelId || !cursor || loadingOlder) return
    setLoadingOlder(true)
    try {
      const page = await getDocs(query(
        messagesCollection(organizationId, channelId),
        orderBy('createdAt', 'desc'),
        startAfter(cursor),
        limit(MESSAGE_PAGE_SIZE)
      ))
      const parsed = page.docs.map(parseMessage)
      olderLoaded.current = true
      if (page.docs.length > 0) oldestDoc.current = page.docs[page.docs.length - 1]
      setMessages(current => {
        const next = new Map(current)
        parsed.forEach(message => next.set(message.id, message))
        return next
      })
      setHasOlder(page.docs.length >= MESSAGE_PAGE_SIZE)
    } catch (loadError) {
      console.error(`[chat] Could not load older messages of ${channelId}:`, loadError)
      setError(errorMessage(loadError))
    } finally {
      setLoadingOlder(false)
    }
  }, [organizationId, channelId, loadingOlder])

  const deliver = useCallback((messageId: string, text: string) => {
    if (!identity || !channelId) return
    sendMessage(identity, channelId, messageId, text)
      .then(() => setOutgoing(current => current.filter(item => item.id !== messageId)))
      .catch(sendError => {
        console.error(`[chat] Sending message ${messageId} to ${channelId} failed:`, sendError)
        // The rejected write disappears from the server's list; drop its local copy and show it as failed instead.
        setMessages(current => {
          if (!current.get(messageId)?.pending) return current
          const next = new Map(current)
          next.delete(messageId)
          return next
        })
        setOutgoing(current => current.map(item =>
          item.id === messageId ? { ...item, status: 'failed', error: errorMessage(sendError) } : item))
      })
  }, [identity, channelId])

  const send = useCallback((rawText: string) => {
    const text = rawText.trim()
    if (!identity || !channelId || readOnly || text === '' || text.length > MAX_MESSAGE_LENGTH) return
    const id = newMessageId(identity.organizationId, channelId)
    setOutgoing(current => [...current, { id, text, status: 'sending', createdAt: new Date() }])
    deliver(id, text)
    // The typing marker ends with the message.
    if (lastTypingWrite.current > 0) {
      lastTypingWrite.current = 0
      writeTyping(identity, channelId, 0).catch(typingError =>
        console.error(`[chat] Could not clear the typing marker of ${channelId}:`, typingError))
    }
  }, [identity, channelId, readOnly, deliver])

  const retry = useCallback((messageId: string) => {
    const failed = outgoing.find(item => item.id === messageId && item.status === 'failed')
    if (!failed) return
    setOutgoing(current => current.map(item => item.id === messageId ? { ...item, status: 'sending', error: undefined } : item))
    deliver(messageId, failed.text)
  }, [outgoing, deliver])

  const discard = useCallback((messageId: string) => {
    setOutgoing(current => current.filter(item => item.id !== messageId))
  }, [])

  const edit = useCallback(async (messageId: string, text: string) => {
    if (!organizationId || !channelId) return
    await editMessage(organizationId, channelId, messageId, text.trim())
  }, [organizationId, channelId])

  const remove = useCallback(async (messageId: string) => {
    if (!organizationId || !channelId) return
    await deleteMessage(organizationId, channelId, messageId)
  }, [organizationId, channelId])

  const notifyTyping = useCallback(() => {
    if (!identity || !channelId || readOnly) return
    const time = Date.now()
    if (time - lastTypingWrite.current < TYPING_WRITE_INTERVAL_MS) return
    lastTypingWrite.current = time
    writeTyping(identity, channelId).catch(typingError =>
      console.error(`[chat] Could not write the typing marker of ${channelId}:`, typingError))
  }, [identity, channelId, readOnly])

  const items = useMemo<ConversationItem[]>(() => {
    const confirmed = Array.from(messages.values()).sort(byTime)
    // A message the server list already contains (even still pending) is shown from there.
    const unseen = outgoing.filter(item => !messages.has(item.id))
    return [
      ...confirmed.map((message): ConversationItem => ({ kind: 'message', message })),
      ...unseen.map((item): ConversationItem => ({ kind: 'outgoing', outgoing: item })),
    ]
  }, [messages, outgoing])

  return { status, error, items, hasOlder, loadingOlder, loadOlder, send, retry, discard, edit, remove, typingUsers, notifyTyping }
}
