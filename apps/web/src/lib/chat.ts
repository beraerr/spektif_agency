import {
  collection, doc, DocumentData, DocumentSnapshot, getCountFromServer, getDoc, limit, orderBy, query,
  QueryDocumentSnapshot, serverTimestamp, setDoc, Timestamp, updateDoc, where
} from 'firebase/firestore'
import { db } from './firebase'
import { CHANNEL_TYPES, type Channel, type ChannelType, type ChatMessage, type LastMessage } from '@/types/chat'

/** Mirrors of the limits in firestore.rules. */
export const MAX_MESSAGE_LENGTH = 4000
export const EDIT_WINDOW_MS = 15 * 60 * 1000
export const MESSAGE_PAGE_SIZE = 50
export const TYPING_DURATION_MS = 5000
export const TYPING_WRITE_INTERVAL_MS = 3000
export const MAX_UNREAD_DISPLAY = 99

/** Same convention as the backend (functions/src/chat/channels.ts). */
export const boardChannelId = (boardId: string) => `board-${boardId}`

export function formatUnread(count: number): string {
  return count > MAX_UNREAD_DISPLAY ? `${MAX_UNREAD_DISPLAY}+` : String(count)
}

const channelsPath = (organizationId: string) => `organizations/${organizationId}/channels`

export const channelRef = (organizationId: string, channelId: string) =>
  doc(db, channelsPath(organizationId), channelId)

export type ChannelFilter = readonly [field: string, op: '==' | 'array-contains', value: string]

/**
 * The filters of the channel list query. firestore.rules only lets a client read channels of type 'client', and
 * Firestore rejects a list query unless the query itself proves that every possible result is allowed, so a
 * client must ask for type == 'client' explicitly; asking only for its memberships is denied (permission-denied).
 */
export function channelFilters(userId: string, role: string): ChannelFilter[] {
  const filters: ChannelFilter[] = [['memberIds', 'array-contains', userId]]
  if (role === 'client') filters.push(['type', '==', 'client'])
  return filters
}

export const channelsQuery = (organizationId: string, userId: string, role: string) =>
  query(
    collection(db, channelsPath(organizationId)),
    ...channelFilters(userId, role).map(([field, op, value]) => where(field, op, value))
  )
export const messagesCollection = (organizationId: string, channelId: string) =>
  collection(db, channelsPath(organizationId), channelId, 'messages')
/** Newest messages first, one page. */
export const latestMessagesQuery = (organizationId: string, channelId: string) =>
  query(messagesCollection(organizationId, channelId), orderBy('createdAt', 'desc'), limit(MESSAGE_PAGE_SIZE))
export const typingCollection = (organizationId: string, channelId: string) =>
  collection(db, channelsPath(organizationId), channelId, 'typing')

// ---------------------------------------------------------------------------
// Parsing: documents are validated, a malformed one is an error, not a guess.
// ---------------------------------------------------------------------------

function requireString(data: DocumentData, field: string, id: string): string {
  const value: unknown = data[field]
  if (typeof value !== 'string') {
    throw new Error(`Chat document ${id} has no string "${field}"`)
  }
  return value
}

function optionalDate(value: unknown): Date | null {
  return value instanceof Timestamp ? value.toDate() : null
}

function isChannelType(value: unknown): value is ChannelType {
  return typeof value === 'string' && (CHANNEL_TYPES as readonly string[]).includes(value)
}

function parseLastMessage(value: unknown, channelId: string): LastMessage | null {
  if (value === null || value === undefined) return null
  const data = value as DocumentData
  const createdAt = optionalDate(data.createdAt)
  if (!createdAt) {
    throw new Error(`Channel ${channelId} has a lastMessage without a timestamp`)
  }
  return {
    text: requireString(data, 'text', channelId),
    senderId: requireString(data, 'senderId', channelId),
    senderName: requireString(data, 'senderName', channelId),
    createdAt,
  }
}

export function parseChannel(snapshot: DocumentSnapshot): Channel {
  const data = snapshot.data()
  if (!data) throw new Error(`Channel ${snapshot.id} has no data`)
  if (!isChannelType(data.type)) throw new Error(`Channel ${snapshot.id} has an unknown type`)
  if (!Array.isArray(data.memberIds)) throw new Error(`Channel ${snapshot.id} has no memberIds`)
  return {
    id: snapshot.id,
    type: data.type,
    name: typeof data.name === 'string' ? data.name : null,
    boardId: typeof data.boardId === 'string' ? data.boardId : undefined,
    clientId: typeof data.clientId === 'string' ? data.clientId : undefined,
    memberIds: data.memberIds.filter((id): id is string => typeof id === 'string'),
    createdAt: optionalDate(data.createdAt),
    lastMessage: parseLastMessage(data.lastMessage, snapshot.id),
    readOnly: data.readOnly === true,
  }
}

export function parseMessage(snapshot: QueryDocumentSnapshot): ChatMessage {
  const data = snapshot.data({ serverTimestamps: 'estimate' })
  return {
    id: snapshot.id,
    senderId: requireString(data, 'senderId', snapshot.id),
    senderName: requireString(data, 'senderName', snapshot.id),
    text: requireString(data, 'text', snapshot.id),
    createdAt: optionalDate(data.createdAt),
    editedAt: optionalDate(data.editedAt),
    deleted: data.deleted === true,
    pending: snapshot.metadata.hasPendingWrites,
  }
}

// ---------------------------------------------------------------------------
// Writes the rules allow the browser to make
// ---------------------------------------------------------------------------

export interface ChatIdentity {
  organizationId: string
  userId: string
  /** The display name stored in users/{uid}; firestore.rules compares it with senderName. */
  name: string
  /** The role claim of the user; decides which channels the list query may ask for. */
  role: string
}

/** A new document id for a message, so a failed send can be retried with the same id. */
export function newMessageId(organizationId: string, channelId: string): string {
  return doc(messagesCollection(organizationId, channelId)).id
}

export function sendMessage(identity: ChatIdentity, channelId: string, messageId: string, text: string): Promise<void> {
  return setDoc(doc(messagesCollection(identity.organizationId, channelId), messageId), {
    senderId: identity.userId,
    senderName: identity.name,
    text,
    createdAt: serverTimestamp(),
    deleted: false,
  })
}

export function editMessage(organizationId: string, channelId: string, messageId: string, text: string): Promise<void> {
  return updateDoc(doc(messagesCollection(organizationId, channelId), messageId), { text, editedAt: serverTimestamp() })
}

export function deleteMessage(organizationId: string, channelId: string, messageId: string): Promise<void> {
  return updateDoc(doc(messagesCollection(organizationId, channelId), messageId), { deleted: true })
}

export function markChannelRead(identity: ChatIdentity, channelId: string): Promise<void> {
  return setDoc(doc(channelRef(identity.organizationId, channelId), 'reads', identity.userId), {
    lastReadAt: serverTimestamp(),
  })
}

/** Marks the user as typing for the next few seconds (`durationMs` 0 clears the marker). */
export function writeTyping(identity: ChatIdentity, channelId: string, durationMs = TYPING_DURATION_MS): Promise<void> {
  return setDoc(doc(typingCollection(identity.organizationId, channelId), identity.userId), {
    until: Timestamp.fromMillis(Date.now() + durationMs),
    name: identity.name,
  })
}

/** Messages newer than the user's read marker (all messages when there is none). Capped by the display, not here. */
export async function countUnread(identity: ChatIdentity, channelId: string): Promise<number> {
  const readDoc = await getDoc(doc(channelRef(identity.organizationId, channelId), 'reads', identity.userId))
  const lastReadAt = readDoc.data()?.lastReadAt
  const messages = messagesCollection(identity.organizationId, channelId)
  const unread = lastReadAt instanceof Timestamp
    ? query(messages, where('createdAt', '>', lastReadAt))
    : query(messages)
  const result = await getCountFromServer(unread)
  return result.data().count
}

// ---------------------------------------------------------------------------
// Listener bookkeeping
// ---------------------------------------------------------------------------

const openListeners = new Map<string, number>()

declare global {
  interface Window {
    /** Development aid: number of open Firestore listeners per kind (each open view should hold exactly one of each). */
    __firestoreListeners?: () => Record<string, number>
  }
}

/** Wraps an unsubscribe function so open listeners can be counted (`window.__firestoreListeners()` in the browser console). */
export function trackFirestoreListener(kind: string, unsubscribe: () => void): () => void {
  openListeners.set(kind, (openListeners.get(kind) ?? 0) + 1)
  if (typeof window !== 'undefined') {
    window.__firestoreListeners = () => Object.fromEntries(openListeners)
  }
  let closed = false
  return () => {
    if (closed) return
    closed = true
    openListeners.set(kind, (openListeners.get(kind) ?? 1) - 1)
    unsubscribe()
  }
}
