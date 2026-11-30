/**
 * Chat types. The data model is documented in firestore.rules and
 * functions/src/chat/channels.ts (organizations/{orgId}/channels/...).
 */

export const CHANNEL_TYPES = ['general', 'board', 'client', 'dm'] as const
export type ChannelType = typeof CHANNEL_TYPES[number]

export interface LastMessage {
  /** First 120 characters; empty when the message was deleted. */
  text: string
  senderId: string
  senderName: string
  createdAt: Date
}

export interface Channel {
  id: string
  type: ChannelType
  /** null for direct messages. */
  name: string | null
  boardId?: string
  clientId?: string
  memberIds: string[]
  createdAt: Date | null
  lastMessage: LastMessage | null
  readOnly: boolean
}

export interface ChatMessage {
  id: string
  senderId: string
  senderName: string
  text: string
  /** null while the server has not stamped the message yet (it is still being sent). */
  createdAt: Date | null
  editedAt: Date | null
  deleted: boolean
  /** The write has not been confirmed by the server yet. */
  pending: boolean
}

/** A message the user sent that is not (or not yet) part of the server's list. */
export interface OutgoingMessage {
  id: string
  text: string
  status: 'sending' | 'failed'
  error?: string
  createdAt: Date
}

export interface TypingUser {
  id: string
  name: string
}

/** A staff member as the chat needs them (names for DMs, member pickers). */
export interface ChatPerson {
  id: string
  name: string
}
