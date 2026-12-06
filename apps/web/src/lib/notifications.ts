import {
  collection, doc, getDocs, limit, orderBy, query, serverTimestamp, Timestamp, updateDoc, where, writeBatch,
  type DocumentData, type QueryDocumentSnapshot
} from 'firebase/firestore'
import { NOTIFICATION_LIST_LIMIT } from '@spektif/shared/limits'
import { isNotificationType } from '@spektif/shared/notifications'
import { db } from './firebase'
import { MalformedDocumentError } from './board-realtime'
import { boardPath } from './routes'
import type { AppNotification } from '@/types/notification'

/** The badge shows "9+" from ten unread notifications on. */
export const MAX_BADGE_COUNT = 9

export function formatBadge(count: number): string {
  return count > MAX_BADGE_COUNT ? `${MAX_BADGE_COUNT}+` : String(count)
}

/** One more than the badge can show, so the badge knows whether to say "9+" without counting them all. */
export const UNREAD_QUERY_LIMIT = MAX_BADGE_COUNT + 1

/** A batch holds at most 500 writes. */
const MARK_READ_BATCH_SIZE = 500

const notificationsCollection = (userId: string) => collection(db, 'users', userId, 'notifications')

/** The newest notifications of the user (the rules only let the owner read them). */
export const notificationsQuery = (userId: string) =>
  query(notificationsCollection(userId), orderBy('createdAt', 'desc'), limit(NOTIFICATION_LIST_LIMIT))

/** Unread notifications (any age), capped at `UNREAD_QUERY_LIMIT`: this is what the badge counts. */
export const unreadNotificationsQuery = (userId: string) =>
  query(notificationsCollection(userId), where('readAt', '==', null), limit(UNREAD_QUERY_LIMIT))

function requireString(data: DocumentData, field: string): string {
  const value: unknown = data[field]
  if (typeof value !== 'string') throw new MalformedDocumentError(`"${field}" is not a string`)
  return value
}

function nullableString(data: DocumentData, field: string): string | null {
  const value: unknown = data[field]
  if (value === null || value === undefined) return null
  if (typeof value !== 'string') throw new MalformedDocumentError(`"${field}" is not a string`)
  return value
}

/** A malformed notification is a `MalformedDocumentError`, which `parseDocuments` reports and skips. */
export function parseNotification(snapshot: QueryDocumentSnapshot): AppNotification {
  // A write of this browser has no server time yet; the estimate keeps it in order until the server answers.
  const data = snapshot.data({ serverTimestamps: 'estimate' })
  if (!isNotificationType(data.type)) throw new MalformedDocumentError('"type" is not a notification type')
  if (!(data.createdAt instanceof Timestamp)) throw new MalformedDocumentError('"createdAt" is not a timestamp')
  const readAt: unknown = data.readAt
  if (readAt !== null && readAt !== undefined && !(readAt instanceof Timestamp)) {
    throw new MalformedDocumentError('"readAt" is not a timestamp')
  }
  const actorName = nullableString(data, 'actorName')
  if (data.type !== 'deadline_tomorrow' && actorName === null) {
    throw new MalformedDocumentError('a notification about another person has no "actorName"')
  }
  return {
    id: snapshot.id,
    type: data.type,
    organizationId: requireString(data, 'organizationId'),
    boardId: requireString(data, 'boardId'),
    boardTitle: requireString(data, 'boardTitle'),
    cardId: requireString(data, 'cardId'),
    cardTitle: requireString(data, 'cardTitle'),
    actorName,
    commentPreview: nullableString(data, 'commentPreview'),
    createdAt: data.createdAt.toDate(),
    readAt: readAt instanceof Timestamp ? readAt.toDate() : null,
  }
}

/** The card a notification is about, opened on its board. A card or board that is gone shows the board's own messages. */
export function notificationHref(notification: Pick<AppNotification, 'organizationId' | 'boardId' | 'cardId'>): string {
  return `${boardPath(notification.organizationId, notification.boardId)}?card=${encodeURIComponent(notification.cardId)}`
}

/** The rules only allow `readAt` to be set to the server time. */
export function markNotificationRead(userId: string, notificationId: string): Promise<void> {
  return updateDoc(doc(notificationsCollection(userId), notificationId), { readAt: serverTimestamp() })
}

/**
 * Marks every unread notification of the user as read, not just the listed ones: reads them in batches of
 * at most 500 and repeats until none is left (a marked notification leaves the unread query).
 */
export async function markAllNotificationsRead(userId: string): Promise<void> {
  for (;;) {
    const unread = await getDocs(query(notificationsCollection(userId), where('readAt', '==', null), limit(MARK_READ_BATCH_SIZE)))
    if (unread.empty) return
    const batch = writeBatch(db)
    unread.docs.forEach(item => batch.update(item.ref, { readAt: serverTimestamp() }))
    await batch.commit()
  }
}
