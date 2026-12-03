import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEMO_BOARDS, DEMO_NOTIFICATIONS } from '../src/seed/demo-data';
import { call, projectId } from './helpers';

const db = getFirestore(initializeApp({ projectId }, 'seed-notifications-test'));

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
/** The triggers of the seed's own writes run asynchronously; give them time to (wrongly) write something. */
const TRIGGER_SETTLE_MS = 5000;

interface StoredNotification {
  type: string;
  boardId: string;
  cardId: string;
  cardTitle: string;
  commentId: string | null;
  actorId: string | null;
  dueDate: Timestamp | null;
  createdAt: Timestamp;
  readAt: Timestamp | null;
}

async function seed() {
  const result = await call('seedDatabase', { method: 'POST', body: {} });
  expect(result.status, result.text).toBe(200);
}

async function allNotifications() {
  const snapshot = await db.collectionGroup('notifications').get();
  return snapshot.docs.map(doc => ({
    id: doc.id,
    recipient: doc.ref.parent.parent?.id ?? '',
    ...(doc.data() as StoredNotification)
  }));
}

beforeAll(async () => {
  await seed();
  // The chat triggers of the first run are still busy; seeding on top of them times out on locks.
  await sleep(TRIGGER_SETTLE_MS);
  await seed(); // running it again must leave the same inbox, not add to it
  await sleep(TRIGGER_SETTLE_MS);
});

describe('seeded notifications', () => {
  it('are exactly the declared set: the triggers add nothing for the seed\'s own writes', async () => {
    const stored = await allNotifications();
    const key = (recipient: string, type: string, cardId: string) => `${recipient}|${type}|${cardId}`;
    expect(stored.map(item => key(item.recipient, item.type, item.cardId)).sort())
      .toEqual(DEMO_NOTIFICATIONS.map(item => key(item.recipient, item.type, item.card)).sort());
  });

  it('give two to four notifications to each of a few employees and one or two to the admin', async () => {
    const perRecipient = new Map<string, number>();
    for (const item of DEMO_NOTIFICATIONS) perRecipient.set(item.recipient, (perRecipient.get(item.recipient) ?? 0) + 1);
    for (const [recipient, count] of perRecipient) {
      const [min, max] = recipient === 'admin' ? [1, 2] : [2, 4];
      expect(count, recipient).toBeGreaterThanOrEqual(min);
      expect(count, recipient).toBeLessThanOrEqual(max);
    }
    expect(perRecipient.size).toBeGreaterThanOrEqual(3);
    const types = new Set(DEMO_NOTIFICATIONS.map(item => item.type));
    expect(types).toEqual(new Set(['card_member_added', 'card_comment', 'comment_mention', 'deadline_tomorrow']));
    expect(DEMO_NOTIFICATIONS.some(item => item.read)).toBe(true);
    expect(DEMO_NOTIFICATIONS.some(item => !item.read)).toBe(true);
  });

  it('point to a real seeded board, card and comment', async () => {
    const boardOf = new Map(DEMO_BOARDS.flatMap(board => board.lists.flatMap(list => list.cards.map(card => [card.id, board.id] as const))));
    for (const item of await allNotifications()) {
      expect(item.boardId, item.id).toBe(boardOf.get(item.cardId));
      const card = await db.collection('boards').doc(item.boardId).collection('cards').doc(item.cardId).get();
      expect(card.exists, `${item.id}: card`).toBe(true);
      expect(item.cardTitle, item.id).toBe(card.data()?.title);
      if (item.commentId) {
        const comment = await card.ref.collection('comments').doc(item.commentId).get();
        expect(comment.exists, `${item.id}: comment`).toBe(true);
        if (item.type === 'comment_mention') expect(comment.data()?.mentionIds, item.id).toContain(item.recipient);
        expect(comment.data()?.author?.id, item.id).toBe(item.actorId);
      } else {
        expect(['card_member_added', 'deadline_tomorrow']).toContain(item.type);
      }
      expect(card.data()?.memberIds, item.id).toContain(item.recipient);
    }
  });

  it('are dated relative to the seed, and a deadline notification is for a card that is due tomorrow', async () => {
    const now = Date.now();
    for (const item of await allNotifications()) {
      expect(item.createdAt.toMillis(), item.id).toBeLessThan(now);
      expect(item.createdAt.toMillis(), item.id).toBeGreaterThan(now - 3 * 24 * 60 * 60 * 1000);
      if (item.readAt) expect(item.readAt.toMillis(), item.id).toBeGreaterThanOrEqual(item.createdAt.toMillis());
      if (item.type === 'deadline_tomorrow') {
        const hoursUntilDue = ((item.dueDate?.toMillis() ?? 0) - now) / 3_600_000;
        expect(hoursUntilDue, item.id).toBeGreaterThan(0);
        expect(hoursUntilDue, item.id).toBeLessThan(48);
      }
    }
  });
});
