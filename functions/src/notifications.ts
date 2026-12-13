/**
 * In-app notifications (`users/{uid}/notifications/{id}`).
 *
 * Everything here takes the Firestore instance as a parameter and does not initialise the Admin SDK,
 * so the functions in `index.ts` and the emulator tests call exactly the same code.
 *
 * Who is told about what:
 *  - card_member_added: someone else put the user on a card (detected from `memberIds` and `lastModifiedBy`).
 *  - comment_mention / card_comment: someone else mentioned the user, or commented on a card the user is on.
 *    One comment produces at most one notification per recipient; a mention wins over plain membership.
 *  - deadline_tomorrow: a card the user is on is due tomorrow (see sendDeadlineReminders).
 * Only active staff who can read the board are notified. The person who caused the event never is.
 *
 * System writes (the seed, migrations, scheduled jobs) notify nobody: a card written with
 * `lastModifiedBy: null` or a comment written with `authorId: null` has no person behind it.
 */
import { logger } from './logger';
import { FieldValue, Firestore, Timestamp } from 'firebase-admin/firestore';
import { canReadBoard, isActiveStaff } from './access';
import { isOpenDeadlineCard } from './deadlines';
import { addDays, calendarDayIn, formatCalendarDay, zonedTimeToDate } from './seed/dates';
import { DAY_MS, NOTIFICATION_COMMENT_PREVIEW_LENGTH, NOTIFICATION_RETENTION_DAYS } from './shared/limits';
import { NotificationType } from './shared/notifications';

/** Firestore error code for "document already exists" (gRPC ALREADY_EXISTS). */
const ALREADY_EXISTS = 6;
/** Firestore batches are limited to 500 operations. */
const DELETE_BATCH_SIZE = 400;

export interface NewNotification {
  type: NotificationType;
  organizationId: string;
  boardId: string;
  boardTitle: string;
  cardId: string;
  cardTitle: string;
  actorId: string | null;
  actorName: string | null;
  commentId: string | null;
  commentPreview: string | null;
  dueDate: Timestamp | null;
}

function notificationsOf(db: Firestore, userId: string) {
  return db.collection('users').doc(userId).collection('notifications');
}

/** Id of the reminder for a card that is due on `dueDay` (`YYYY-MM-DD`); the daily run and the seed use the same one. */
export function deadlineNotificationId(cardId: string, dueDay: string): string {
  return `deadline_${cardId}_${dueDay}`;
}

/**
 * Writes a notification unless one with this id exists already. The id is derived from the event, so a
 * retried trigger or a repeated reminder run finds its own earlier write and does nothing.
 * Returns whether a notification was created. `readAt` is only set for notifications that are written
 * already read (the seed); the triggers always create unread ones.
 */
export async function createNotificationOnce(
  db: Firestore,
  recipientId: string,
  notificationId: string,
  notification: NewNotification,
  createdAt: Timestamp | FieldValue,
  readAt: Timestamp | null = null
): Promise<boolean> {
  try {
    await notificationsOf(db, recipientId).doc(notificationId).create({ ...notification, createdAt, readAt });
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === ALREADY_EXISTS) {
      logger.info('Notification already exists; not creating it again', { recipientId, notificationId });
      return false;
    }
    throw error;
  }
}

function displayName(user: FirebaseFirestore.DocumentData): string {
  return [user.name, user.surname].filter((part): part is string => typeof part === 'string' && part !== '').join(' ');
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string' && item !== '');
}

/** A missing field counts as "no ids"; anything that is not a list of ids is malformed (null). */
function readIdList(value: unknown): string[] | null {
  if (value === undefined) return [];
  return isStringArray(value) ? value : null;
}

/** The comment text as shown in a notification. */
export function truncate(text: string): string {
  return Array.from(text).slice(0, NOTIFICATION_COMMENT_PREVIEW_LENGTH).join('');
}

/** Active staff who may read the board, loaded once per user. */
class Recipients {
  private readonly cache = new Map<string, Promise<FirebaseFirestore.DocumentData | null>>();

  constructor(private readonly db: Firestore, private readonly boardId: string, private readonly board: FirebaseFirestore.DocumentData) {}

  private user(userId: string) {
    let user = this.cache.get(userId);
    if (!user) {
      user = this.db.collection('users').doc(userId).get().then(doc => (doc.exists ? (doc.data() as FirebaseFirestore.DocumentData) : null));
      this.cache.set(userId, user);
    }
    return user;
  }

  /** True when the user should get notifications about this board; says why not in the log otherwise. */
  async accepts(userId: string): Promise<boolean> {
    const user = await this.user(userId);
    if (!user) {
      logger.warn('Notification recipient does not exist; skipped', { userId, boardId: this.boardId });
      return false;
    }
    if (!isActiveStaff(user)) {
      logger.debug('Notification recipient is not active staff (client or deleted); skipped', { userId, boardId: this.boardId });
      return false;
    }
    if (!canReadBoard(user, userId, this.board)) {
      logger.info('Notification recipient cannot read the board; skipped', { userId, boardId: this.boardId });
      return false;
    }
    return true;
  }
}

async function loadBoard(db: Firestore, boardId: string) {
  const doc = await db.collection('boards').doc(boardId).get();
  return doc.exists ? (doc.data() as FirebaseFirestore.DocumentData) : null;
}

async function loadActorName(db: Firestore, actorId: string, path: string): Promise<string | null> {
  const doc = await db.collection('users').doc(actorId).get();
  const name = doc.exists ? displayName(doc.data() as FirebaseFirestore.DocumentData) : '';
  if (!name) {
    logger.error('Notification actor has no known name; no notification written', { path, actorId });
    return null;
  }
  return name;
}

export interface CardWriteEvent {
  /** Event id of the trigger invocation; identical for every retry of the same write. */
  id: string;
  boardId: string;
  cardId: string;
  before: FirebaseFirestore.DocumentData | undefined;
  after: FirebaseFirestore.DocumentData | undefined;
}

/** Tells every staff user who was added to a card (by someone else) about it. */
export async function notifyCardMembersAdded(db: Firestore, event: CardWriteEvent): Promise<void> {
  const path = `boards/${event.boardId}/cards/${event.cardId}`;
  const { before, after } = event;
  if (!after) return; // the card was deleted
  const afterIds = readIdList(after.memberIds);
  const beforeIds = readIdList(before?.memberIds);
  if (afterIds === null || beforeIds === null) {
    logger.error('Card has a memberIds field that is not a list of ids; no notifications written', { path });
    return;
  }
  const added = afterIds.filter(id => !beforeIds.includes(id));
  if (added.length === 0) return;

  const actorId = after.lastModifiedBy;
  if (actorId === null) {
    logger.info('Card written by the system (lastModifiedBy is null); no notifications written', { path });
    return;
  }
  if (typeof actorId !== 'string' || actorId === '' || typeof after.title !== 'string') {
    logger.error('Card has no lastModifiedBy or title; no notifications written', { path });
    return;
  }
  const recipients = added.filter(id => id !== actorId);
  if (recipients.length === 0) return;

  const board = await loadBoard(db, event.boardId);
  if (!board || typeof board.organizationId !== 'string' || typeof board.title !== 'string') {
    logger.error('Board of the card is missing or malformed; no notifications written', { path });
    return;
  }
  const actorName = await loadActorName(db, actorId, path);
  if (!actorName) return;

  const eligible = new Recipients(db, event.boardId, board);
  for (const recipientId of recipients) {
    if (!await eligible.accepts(recipientId)) continue;
    await createNotificationOnce(db, recipientId, `${event.id}_${recipientId}`, {
      type: 'card_member_added',
      organizationId: board.organizationId,
      boardId: event.boardId,
      boardTitle: board.title,
      cardId: event.cardId,
      cardTitle: after.title,
      actorId,
      actorName,
      commentId: null,
      commentPreview: null,
      dueDate: null
    }, FieldValue.serverTimestamp());
  }
}

export interface CommentCreatedEvent {
  id: string;
  boardId: string;
  cardId: string;
  commentId: string;
  comment: FirebaseFirestore.DocumentData | undefined;
}

/** Tells the mentioned users and the other members of the card about a new comment. */
export async function notifyCommentCreated(db: Firestore, event: CommentCreatedEvent): Promise<void> {
  const path = `boards/${event.boardId}/cards/${event.cardId}/comments/${event.commentId}`;
  const { comment } = event;
  const mentionIds = readIdList(comment?.mentionIds);
  if (comment?.authorId === null) {
    logger.info('Comment written by the system (authorId is null); no notifications written', { path });
    return;
  }
  if (!comment || typeof comment.authorId !== 'string' || comment.authorId === '' || typeof comment.text !== 'string' || mentionIds === null) {
    logger.error('Comment has an unexpected shape; no notifications written', { path });
    return;
  }

  const cardDoc = await db.collection('boards').doc(event.boardId).collection('cards').doc(event.cardId).get();
  const card = cardDoc.exists ? (cardDoc.data() as FirebaseFirestore.DocumentData) : null;
  const memberIds = readIdList(card?.memberIds);
  if (!card || typeof card.title !== 'string' || memberIds === null) {
    logger.error('Card of the comment is missing or malformed; no notifications written', { path });
    return;
  }
  const board = await loadBoard(db, event.boardId);
  if (!board || typeof board.organizationId !== 'string' || typeof board.title !== 'string') {
    logger.error('Board of the comment is missing or malformed; no notifications written', { path });
    return;
  }
  const authorName = await loadActorName(db, comment.authorId, path);
  if (!authorName) return;

  const authorDoc = await db.collection('users').doc(comment.authorId).get();
  const authorRole = authorDoc.exists ? String(authorDoc.data()?.role ?? '').toLowerCase() : '';
  const fromClient = authorRole === 'client';

  // Client comments notify staff members of the card (not other clients). Staff comments keep the
  // mention / membership rules. Recipients.accepts already skips non-staff.
  const recipientIds = fromClient
    ? memberIds.filter(id => id !== comment.authorId)
    : Array.from(new Set([...mentionIds, ...memberIds])).filter(id => id !== comment.authorId);
  const eligible = new Recipients(db, event.boardId, board);
  for (const recipientId of recipientIds) {
    if (!await eligible.accepts(recipientId)) continue;
    const type = fromClient
      ? 'client_comment'
      : mentionIds.includes(recipientId) ? 'comment_mention' : 'card_comment';
    await createNotificationOnce(db, recipientId, `${event.id}_${recipientId}`, {
      type,
      organizationId: board.organizationId,
      boardId: event.boardId,
      boardTitle: board.title,
      cardId: event.cardId,
      cardTitle: card.title,
      actorId: comment.authorId,
      actorName: authorName,
      commentId: event.commentId,
      commentPreview: truncate(comment.text),
      dueDate: null
    }, FieldValue.serverTimestamp());
  }
}

export interface ReminderOptions {
  db: Firestore;
  /** IANA time zone of the organization; "tomorrow" is the next calendar day on its wall clock. */
  timeZone: string;
}

export interface ReminderResult {
  /** The day the reminders are for, `YYYY-MM-DD` in the organization's time zone. */
  dueDay: string;
  created: number;
  alreadySent: number;
  expiredDeleted: number;
}

/**
 * The daily run: reminds the members of every card that is due tomorrow (in `timeZone`) and deletes
 * notifications past the retention period. Safe to run again: reminder ids are `deadline_<cardId>_<day>`.
 */
export async function sendDeadlineReminders(now: Date, { db, timeZone }: ReminderOptions): Promise<ReminderResult> {
  const tomorrow = addDays(calendarDayIn(now, timeZone), 1);
  const dueDay = formatCalendarDay(tomorrow);
  const from = Timestamp.fromDate(zonedTimeToDate(tomorrow, 0, 0, timeZone));
  const until = Timestamp.fromDate(zonedTimeToDate(addDays(tomorrow, 1), 0, 0, timeZone));

  const cards = await db.collectionGroup('cards').where('dueDate', '>=', from).where('dueDate', '<', until).get();
  const boards = new Map<string, Promise<FirebaseFirestore.DocumentData | null>>();
  const lists = new Map<string, Promise<FirebaseFirestore.DocumentData | undefined>>();
  const recipients = new Map<string, Recipients>();
  let created = 0;
  let alreadySent = 0;

  for (const cardDoc of cards.docs) {
    const boardId = cardDoc.ref.parent.parent?.id;
    const card = cardDoc.data();
    if (!boardId) {
      logger.error('Card is not stored under a board; skipped', { path: cardDoc.ref.path });
      continue;
    }
    const memberIds = readIdList(card.memberIds);
    if (memberIds === null || typeof card.title !== 'string' || typeof card.listId !== 'string') {
      logger.error('Card has an unexpected shape; no reminder written', { path: cardDoc.ref.path });
      continue;
    }
    if (!boards.has(boardId)) boards.set(boardId, loadBoard(db, boardId));
    const board = await boards.get(boardId);
    if (!board || typeof board.organizationId !== 'string' || typeof board.title !== 'string') {
      logger.error('Board of the card is missing or malformed; no reminder written', { path: cardDoc.ref.path });
      continue;
    }
    const listKey = `${boardId}/${card.listId}`;
    if (!lists.has(listKey)) {
      lists.set(listKey, db.collection('boards').doc(boardId).collection('lists').doc(card.listId).get()
        .then(doc => (doc.exists ? doc.data() : undefined)));
    }
    if (!isOpenDeadlineCard(card, await lists.get(listKey))) continue;

    let eligible = recipients.get(boardId);
    if (!eligible) {
      eligible = new Recipients(db, boardId, board);
      recipients.set(boardId, eligible);
    }
    for (const memberId of memberIds) {
      if (!await eligible.accepts(memberId)) continue;
      const wasCreated = await createNotificationOnce(db, memberId, deadlineNotificationId(cardDoc.id, dueDay), {
        type: 'deadline_tomorrow',
        organizationId: board.organizationId,
        boardId,
        boardTitle: board.title,
        cardId: cardDoc.id,
        cardTitle: card.title,
        actorId: null,
        actorName: null,
        commentId: null,
        commentPreview: null,
        dueDate: card.dueDate as Timestamp
      }, Timestamp.fromDate(now));
      if (wasCreated) created++; else alreadySent++;
    }
  }

  const expiredDeleted = await deleteExpiredNotifications(db, now);
  const result = { dueDay, created, alreadySent, expiredDeleted };
  logger.info('Deadline reminders sent', { ...result, timeZone });
  return result;
}

/** Deletes every notification older than the retention period; returns how many were deleted. */
async function deleteExpiredNotifications(db: Firestore, now: Date): Promise<number> {
  const cutoff = Timestamp.fromMillis(now.getTime() - NOTIFICATION_RETENTION_DAYS * DAY_MS);
  let deleted = 0;
  for (;;) {
    const expired = await db.collectionGroup('notifications').where('createdAt', '<', cutoff).limit(DELETE_BATCH_SIZE).get();
    if (expired.empty) return deleted;
    const batch = db.batch();
    expired.docs.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
    deleted += expired.size;
  }
}
