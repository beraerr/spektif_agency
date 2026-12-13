import {
  collection, doc, orderBy, query, Timestamp, where,
  type DocumentData, type DocumentSnapshot, type QueryDocumentSnapshot
} from 'firebase/firestore'
import { MAX_BOARDS } from '@spektif/shared/limits'
import { CALENDAR_ITEM_TYPES, isCalendarDay } from '@spektif/shared/calendar'
import { db } from './firebase'
import {
  CARD_STATUSES, SCOPES,
  type Attachment, type Board, type Card, type CardStatus, type ChecklistItem, type Comment, type List, type Scope
} from '@/types/board'
import type { CalendarItem } from '@/types/calendar'

/**
 * Live reads of a board (the browser never writes under `boards/`, see firestore.rules).
 * The functions here build the queries and turn snapshots into the shapes the
 * board API used to return (`Board`, `List`, `Card`, `Comment`).
 */

export type BoardDetails = Omit<Board, 'lists'>
export type ListDetails = Omit<List, 'cards'>

export const boardRef = (boardId: string) => doc(db, 'boards', boardId)
/** Lists in board order. */
export const listsQuery = (boardId: string) =>
  query(collection(db, 'boards', boardId, 'lists'), orderBy('position', 'asc'))
/**
 * Cards that are not archived. Only an equality filter, so no composite index is needed;
 * the order inside a list is applied by `assembleBoard`.
 */
export const cardsQuery = (boardId: string) =>
  query(collection(db, 'boards', boardId, 'cards'), where('archived', '==', false))
/**
 * The boards a staff user may read, as a query the rules can prove (see `mayReadBoard`):
 * administrators read every board of their organization, other staff the boards they are a member of.
 * Both filter on `deleted == false`, which is why every board document carries that field.
 * Order and the cap of `MAX_BOARDS` are applied by `selectVisibleBoards`.
 */
export function visibleBoardsQuery(user: { id: string; role: string; organizationId: string }) {
  const boards = collection(db, 'boards')
  if (user.role === 'admin') {
    return query(boards, where('organizationId', '==', user.organizationId), where('deleted', '==', false))
  }
  return query(
    boards,
    where('members', 'array-contains', user.id),
    where('organizationId', '==', user.organizationId),
    where('deleted', '==', false)
  )
}
/** Calendar items of one board, by day (a single-field order, so no composite index is needed). */
export const calendarItemsQuery = (boardId: string) =>
  query(collection(db, 'boards', boardId, 'calendarItems'), orderBy('date', 'asc'))
/** Comments of one card, oldest first (staff). */
export const commentsQuery = (boardId: string, cardId: string) =>
  query(collection(db, 'boards', boardId, 'cards', cardId, 'comments'), orderBy('createdAt', 'asc'))

/**
 * Comments a client may read on a card they belong to. The `visibleToClient == true` equality
 * is required by firestore.rules for client list queries.
 */
export const clientVisibleCommentsQuery = (boardId: string, cardId: string) =>
  query(
    collection(db, 'boards', boardId, 'cards', cardId, 'comments'),
    where('visibleToClient', '==', true),
    orderBy('createdAt', 'asc')
  )

// ---------------------------------------------------------------------------
// Validation helpers: a document that does not have the expected shape is an
// error (reported and skipped by `parseDocuments`), never a guess.
// ---------------------------------------------------------------------------

export class MalformedDocumentError extends Error {}

function requireString(data: DocumentData, field: string): string {
  const value: unknown = data[field]
  if (typeof value !== 'string') throw new MalformedDocumentError(`"${field}" is not a string`)
  return value
}

/** `undefined` and `null` both mean "not set". */
function optionalStringValue(value: unknown, label: string): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new MalformedDocumentError(`${label} is not a string`)
  return value
}

function optionalString(data: DocumentData, field: string): string | undefined {
  return optionalStringValue(data[field], `"${field}"`)
}

function requireNumber(data: DocumentData, field: string): number {
  const value: unknown = data[field]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new MalformedDocumentError(`"${field}" is not a number`)
  }
  return value
}

function optionalIso(data: DocumentData, field: string): string | undefined {
  const value: unknown = data[field]
  if (value === undefined || value === null) return undefined
  if (!(value instanceof Timestamp)) throw new MalformedDocumentError(`"${field}" is not a timestamp`)
  return value.toDate().toISOString()
}

function stringArray(data: DocumentData, field: string): string[] {
  const value: unknown = data[field]
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || !value.every((item): item is string => typeof item === 'string')) {
    throw new MalformedDocumentError(`"${field}" is not a list of strings`)
  }
  return value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isOneOf<T extends string>(allowed: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
}

function parseChecklist(value: unknown): ChecklistItem[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw new MalformedDocumentError('"checklist" is not a list')
  return value.map((item: unknown): ChecklistItem => {
    if (!isRecord(item) || typeof item.id !== 'string' || typeof item.text !== 'string' || typeof item.done !== 'boolean') {
      throw new MalformedDocumentError('a checklist item is not { id, text, done }')
    }
    return { id: item.id, text: item.text, done: item.done }
  })
}

/** Attachments store `uploadedAt` as an ISO string (uploads from the board) or as a Timestamp (copied from a file document). */
function parseAttachments(value: unknown): Attachment[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw new MalformedDocumentError('"attachments" is not a list')
  return value.map((item: unknown): Attachment => {
    if (!isRecord(item) || typeof item.id !== 'string' || typeof item.name !== 'string'
        || typeof item.url !== 'string' || typeof item.size !== 'number') {
      throw new MalformedDocumentError('an attachment is not { id, name, url, size, ... }')
    }
    const uploadedAt = item.uploadedAt instanceof Timestamp ? item.uploadedAt.toDate().toISOString() : item.uploadedAt
    if (typeof uploadedAt !== 'string') throw new MalformedDocumentError('an attachment has no upload time')
    return {
      id: item.id,
      name: item.name,
      url: item.url,
      size: item.size,
      mimeType: optionalStringValue(item.mimeType, 'an attachment mimeType'),
      uploadedAt,
      cardId: optionalStringValue(item.cardId, 'an attachment cardId')
    }
  })
}

function parseStatus(value: unknown): CardStatus | undefined {
  if (value === undefined || value === null) return undefined
  if (!isOneOf(CARD_STATUSES, value)) throw new MalformedDocumentError('"status" is not a known card status')
  return value
}

/** Same rule as the backend (`cardScopes`): unknown scope names are ignored. */
function parseScopes(value: unknown): Scope[] {
  return Array.isArray(value) ? value.filter((scope): scope is Scope => isOneOf(SCOPES, scope)) : []
}

// ---------------------------------------------------------------------------
// Parsers
// ---------------------------------------------------------------------------

export function parseBoard(snapshot: DocumentSnapshot): BoardDetails {
  const data = snapshot.data()
  if (!data) throw new MalformedDocumentError('the board has no data')
  const createdAt = optionalIso(data, 'createdAt')
  if (createdAt === undefined) throw new MalformedDocumentError('the board has no "createdAt"')
  const cardCount = data.cardCount
  const doneCount = data.doneCount
  return {
    id: snapshot.id,
    title: requireString(data, 'title'),
    description: optionalString(data, 'description'),
    color: optionalString(data, 'color'),
    organizationId: requireString(data, 'organizationId'),
    createdAt,
    updatedAt: optionalIso(data, 'updatedAt') ?? createdAt,
    members: stringArray(data, 'members'),
    pinned: data.pinned === true,
    backgroundUrl: optionalString(data, 'backgroundUrl'),
    cardCount: typeof cardCount === 'number' && Number.isFinite(cardCount) ? cardCount : undefined,
    doneCount: typeof doneCount === 'number' && Number.isFinite(doneCount) ? doneCount : undefined,
    nextDueAt: data.nextDueAt === null ? null : optionalIso(data, 'nextDueAt'),
  }
}

export function parseList(snapshot: QueryDocumentSnapshot): ListDetails {
  const data = snapshot.data()
  return {
    id: snapshot.id,
    boardId: requireString(data, 'boardId'),
    title: requireString(data, 'title'),
    position: requireNumber(data, 'position'),
    isDone: data.isDone === true,
    clientId: optionalString(data, 'clientId') ?? null
  }
}

export function parseCard(snapshot: QueryDocumentSnapshot): Card {
  const data = snapshot.data()
  return {
    id: snapshot.id,
    listId: requireString(data, 'listId'),
    title: requireString(data, 'title'),
    description: optionalString(data, 'description'),
    dueDate: optionalIso(data, 'dueDate'),
    position: requireNumber(data, 'position'),
    archived: data.archived === true,
    archivedAt: optionalIso(data, 'archivedAt') ?? null,
    createdBy: optionalString(data, 'createdBy'),
    memberIds: stringArray(data, 'memberIds'),
    attachments: parseAttachments(data.attachments),
    checklist: parseChecklist(data.checklist),
    scopes: parseScopes(data.scopes),
    status: parseStatus(data.status)
  }
}

export function parseCalendarItem(snapshot: QueryDocumentSnapshot): CalendarItem {
  const data = snapshot.data()
  const boardId = snapshot.ref.parent.parent?.id
  if (!boardId) throw new MalformedDocumentError('the calendar item is not inside a board')
  const date: unknown = data.date
  if (!isCalendarDay(date)) throw new MalformedDocumentError('"date" is not a YYYY-MM-DD day')
  const type: unknown = data.type
  if (!isOneOf(CALENDAR_ITEM_TYPES, type)) throw new MalformedDocumentError('"type" is not a known calendar item type')
  return {
    id: snapshot.id,
    boardId,
    title: requireString(data, 'title'),
    description: optionalString(data, 'description') ?? '',
    date,
    type,
    completed: type === 'task' && data.completed === true,
    organizationId: requireString(data, 'organizationId'),
    createdBy: requireString(data, 'createdBy')
  }
}

function parseAuthor(value: unknown): Comment['author'] | undefined {
  if (value === undefined || value === null) return undefined
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string') {
    throw new MalformedDocumentError('"author" is not { id, name }')
  }
  return { id: value.id, name: value.name }
}

/** Comments written before mentions existed have no `mentionIds`. */
function parseMentionIds(value: unknown): string[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || !value.every((id): id is string => typeof id === 'string')) {
    throw new MalformedDocumentError('"mentionIds" is not a list of ids')
  }
  return value
}

export function parseComment(snapshot: QueryDocumentSnapshot, cardId: string): Comment {
  const data = snapshot.data({ serverTimestamps: 'estimate' })
  // A system write (the demo seed) has no author id; its `author` snapshot is all there is.
  const authorId = data.authorId === null ? null : requireString(data, 'authorId')
  const author = parseAuthor(data.author)
  if (!author && authorId === null) throw new MalformedDocumentError('the comment has neither "authorId" nor "author"')
  const createdAt = optionalIso(data, 'createdAt')
  if (createdAt === undefined) throw new MalformedDocumentError('the comment has no "createdAt"')
  return {
    id: snapshot.id,
    cardId,
    authorId,
    text: requireString(data, 'text'),
    mentionIds: parseMentionIds(data.mentionIds),
    visibleToClient: data.visibleToClient === true,
    createdAt,
    updatedAt: optionalIso(data, 'updatedAt') ?? createdAt,
    // Without an author snapshot the author id is shown with an empty name, like the backend (`serializeComment`).
    author: author ?? { id: authorId ?? '', name: '' }
  }
}

/**
 * Parses every document of a snapshot. A malformed document is logged with its
 * path and left out, so one bad document cannot take the whole board down.
 */
export function parseDocuments<T>(
  docs: QueryDocumentSnapshot[],
  parse: (snapshot: QueryDocumentSnapshot) => T
): T[] {
  const parsed: T[] = []
  for (const snapshot of docs) {
    try {
      parsed.push(parse(snapshot))
    } catch (error) {
      if (!(error instanceof MalformedDocumentError)) throw error
      console.error(`[board] Skipping malformed document ${snapshot.ref.path}: ${error.message}`)
    }
  }
  return parsed
}

/** Pinned boards first, then the newest; at most `MAX_BOARDS` (the same order and cap as the `getBoards` endpoint). */
export function selectVisibleBoards<T extends BoardDetails>(boards: T[]): T[] {
  return [...boards]
    .sort((a, b) =>
      Number(b.pinned === true) - Number(a.pinned === true)
      || Date.parse(b.createdAt) - Date.parse(a.createdAt)
      || a.id.localeCompare(b.id))
    .slice(0, MAX_BOARDS)
}

/** Lists in board order, each with its cards in card order (ties broken by id so every client agrees). */
export function assembleBoard(details: BoardDetails, lists: ListDetails[], cards: Card[]): Board {
  const byPosition = <T extends { id: string; position: number }>(a: T, b: T) =>
    a.position - b.position || a.id.localeCompare(b.id)
  const cardsByList = new Map<string, Card[]>()
  for (const card of cards) {
    const listCards = cardsByList.get(card.listId)
    if (listCards) listCards.push(card)
    else cardsByList.set(card.listId, [card])
  }
  return {
    ...details,
    lists: [...lists].sort(byPosition).map(list => ({
      ...list,
      cards: (cardsByList.get(list.id) ?? []).sort(byPosition)
    }))
  }
}
