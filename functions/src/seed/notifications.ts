/**
 * The few notifications that are in the inboxes right after the seed.
 *
 * The seed writes cards and comments as a system write (`lastModifiedBy: null`, `authorId: null`), which the
 * notification triggers ignore. So the inboxes hold exactly what is declared in `DEMO_NOTIFICATIONS` and
 * nothing the triggers made on their own. The documents have the shape of the trigger and reminder ones;
 * the reminders even use their id, so a later reminder run finds them and writes no second copy.
 */
import { Firestore, Timestamp } from 'firebase-admin/firestore';
import { createNotificationOnce, deadlineNotificationId, NewNotification, truncate } from '../notifications';
import { calendarDayIn, formatCalendarDay } from './dates';
import { DemoNotification } from './demo-data';

const MINUTE_MS = 60 * 1000;
/** A read notification was opened this long after it arrived (but never in the future). */
const READ_AFTER_MS = 20 * MINUTE_MS;

export interface SeededComment {
  id: string;
  text: string;
  authorId: string;
}

export interface SeededCard {
  boardId: string;
  boardTitle: string;
  title: string;
  dueDate: Timestamp | null;
  comments: SeededComment[];
}

export interface SeededNotificationContext {
  db: Firestore;
  organizationId: string;
  /** Seed time (ms). Notifications are dated relative to it. */
  now: number;
  /** Time zone in which the daily reminder run decides what "tomorrow" is. */
  reminderTimeZone: string;
  /** Display names of the staff, by id. */
  userNames: Map<string, string>;
  /** What the seed wrote, by card id. */
  cards: Map<string, SeededCard>;
}

function requireName(context: SeededNotificationContext, userId: string): string {
  const name = context.userNames.get(userId);
  if (!name) throw new Error(`Seeded notification refers to unknown user ${userId}`);
  return name;
}

/** Writes the declared notifications and returns how many were created. */
export async function writeSeededNotifications(context: SeededNotificationContext, declared: DemoNotification[]): Promise<number> {
  let created = 0;
  for (const item of declared) {
    const card = context.cards.get(item.card);
    if (!card) throw new Error(`Seeded notification points to card ${item.card}, which was not seeded`);
    const comment = item.comment === undefined ? null : card.comments[item.comment] ?? null;
    if (item.comment !== undefined && !comment) {
      throw new Error(`Seeded notification points to comment ${item.comment} of card ${item.card}, which was not seeded`);
    }

    const actorId = item.type === 'card_member_added' ? item.by ?? null : comment?.authorId ?? null;
    const notification: NewNotification = {
      type: item.type,
      organizationId: context.organizationId,
      boardId: card.boardId,
      boardTitle: card.boardTitle,
      cardId: item.card,
      cardTitle: card.title,
      actorId,
      actorName: actorId ? requireName(context, actorId) : null,
      commentId: comment?.id ?? null,
      commentPreview: comment ? truncate(comment.text) : null,
      dueDate: item.type === 'deadline_tomorrow' ? card.dueDate : null
    };

    let notificationId: string;
    if (item.type === 'deadline_tomorrow') {
      if (!card.dueDate) throw new Error(`Seeded deadline notification points to card ${item.card}, which has no due date`);
      notificationId = deadlineNotificationId(item.card, formatCalendarDay(calendarDayIn(card.dueDate.toDate(), context.reminderTimeZone)));
    } else {
      // The triggers use the event id here; the seed has none, so the id says where the notification comes from.
      notificationId = ['seed', item.type, item.card, comment?.id, item.recipient].filter(Boolean).join('_');
    }

    const createdAtMs = context.now - item.minutesAgo * MINUTE_MS;
    const readAtMs = Math.min(createdAtMs + READ_AFTER_MS, context.now);
    const wasCreated = await createNotificationOnce(
      context.db,
      item.recipient,
      notificationId,
      notification,
      Timestamp.fromMillis(createdAtMs),
      item.read ? Timestamp.fromMillis(readAtMs) : null
    );
    if (wasCreated) created++;
  }
  return created;
}
