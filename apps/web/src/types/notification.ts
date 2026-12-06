import type { NotificationType } from '@spektif/shared/notifications'

export type { NotificationType }

/** A notification of the signed-in user (`users/{uid}/notifications/{id}`), as the bell shows it. */
export interface AppNotification {
  id: string
  type: NotificationType
  organizationId: string
  boardId: string
  boardTitle: string
  cardId: string
  cardTitle: string
  /** Who caused it; null for deadline reminders. */
  actorName: string | null
  /** Start of the comment, for the comment types. */
  commentPreview: string | null
  createdAt: Date
  /** Null until the user has read it. */
  readAt: Date | null
}
