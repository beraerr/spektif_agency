/**
 * Board-related types - Single source of truth for board domain
 */

// Core Board Entity
export interface Board {
  id: string
  title: string
  description?: string
  color?: string
  organizationId: string
  createdAt: string
  updatedAt: string
  lists: List[]
  /** User ids of the staff members of the board (administrators are not necessarily listed). */
  members: string[]
  pinned?: boolean
  /** Cover image chosen on the dashboard (a URL or a data URL). */
  backgroundUrl?: string
  /**
   * Denormalized tile progress, maintained by Cloud Functions from cards/lists.
   * Prefer these over walking `lists` so the Boards page matches the dashboard without
   * subscribing to every card.
   */
  cardCount?: number
  doneCount?: number
  /** ISO due date of the next open card, or null when none. */
  nextDueAt?: string | null
  _count?: {
    lists: number
  }
}

// Card scopes: a fixed set, mirrored from the Firebase Functions (`SCOPES`)
export const SCOPES = ['administrative', 'accounting'] as const
export type Scope = typeof SCOPES[number]

export const CARD_STATUSES = ['planned', 'in_progress', 'done'] as const
export type CardStatus = typeof CARD_STATUSES[number]

export const CURRENCIES = ['EUR', 'TRY', 'PLN'] as const
export type Currency = typeof CURRENCIES[number]
export const DEFAULT_CURRENCY: Currency = 'EUR'

// List Entity
export interface List {
  id: string
  boardId: string
  title: string
  position: number
  isDone?: boolean
  clientId?: string | null
  cards: Card[]
}

// Card Entity
export interface Card {
  id: string
  listId: string
  title: string
  description?: string
  dueDate?: string
  position: number
  archived: boolean
  archivedAt?: string | null
  createdBy?: string
  memberIds: string[] // User document IDs (employees and clients)
  attachments: Attachment[]
  checklist?: ChecklistItem[]
  scopes: Scope[]
  status?: CardStatus
  _count?: {
    comments: number
  }
  comments?: Comment[]
}

// Member Types
export interface BoardMember {
  id: string
  boardId: string
  userId: string
  role: 'ADMIN' | 'EDITOR' | 'VIEWER' | 'CLIENT_VIEW'
  user: {
    id: string
    name: string
    email: string
    image?: string
  }
}

export interface CardMember {
  id: string
  cardId: string
  userId: string
  user: {
    id: string
    name: string
    email: string
    image?: string
  }
}

// Attachment Type
export interface Attachment {
  id: string
  cardId?: string
  url: string
  name: string
  size: number
  mimeType?: string
  uploadedAt: string
}

// Comment Type
export interface Comment {
  id: string
  cardId: string
  /** `null` for a comment written by the system (the demo seed); `author` still says who it is attributed to. */
  authorId: string | null
  text: string
  /** Ids of the people the text mentions with @Name. */
  mentionIds: string[]
  /** Whether the client portal may show this comment (client-authored comments are always true). */
  visibleToClient: boolean
  createdAt: string
  updatedAt: string
  author: {
    id: string
    name: string
  }
}

// Checklist Types
export interface ChecklistItem {
  id: string
  text: string
  done: boolean
}

// Calendar Event (derived from Card)
export interface CalendarEvent {
  id: string
  title: string
  dueDate: string
  cardId: string
  listId: string
  boardId: string
  completed?: boolean
}
