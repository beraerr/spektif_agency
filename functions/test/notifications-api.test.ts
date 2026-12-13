import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEMO_ADMIN, DEMO_CLIENTS, DEMO_EMPLOYEES } from '../src/seed/demo-data';
import { addDays, calendarDayIn, formatCalendarDay, zonedTimeToDate } from '../src/seed/dates';
import { notifyCardMembersAdded, notifyCommentCreated, sendDeadlineReminders } from '../src/notifications';
import { NOTIFICATION_COMMENT_PREVIEW_LENGTH, NOTIFICATION_RETENTION_DAYS, DAY_MS } from '../src/shared/limits';
import { accounts, call, organizationId, projectId, signInAs } from './helpers';

const db = getFirestore(initializeApp({ projectId }, 'notifications-api-test'));

const ISTANBUL = 'Europe/Istanbul';
const ADMIN_NAME = `${DEMO_ADMIN.name} ${DEMO_ADMIN.surname}`;
const colleague = DEMO_EMPLOYEES.find(user => user.role === 'EMPLOYEE' && user.id !== accounts.employee.id);
// Staff who is on no board of this suite.
const outsider = DEMO_EMPLOYEES.find(user => user.role === 'EMPLOYEE' && user.id !== accounts.employee.id && user.id !== colleague?.id);

interface Notification {
  id: string;
  type: string;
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
  createdAt: Timestamp;
  readAt: Timestamp | null;
}

const tokens = { admin: '', employee: '', colleague: '', client: '' };
const ids = { employee: accounts.employee.id, admin: DEMO_ADMIN.id, colleague: '', outsider: '', client: DEMO_CLIENTS[0].id };
let boardId = '';
let todoListId = '';
let doneListId = '';
let boardTitle = '';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function notificationsOf(userId: string, cardId: string): Promise<Notification[]> {
  const snapshot = await db.collection('users').doc(userId).collection('notifications').where('cardId', '==', cardId).get();
  return snapshot.docs.map(doc => ({ ...(doc.data() as Omit<Notification, 'id'>), id: doc.id }));
}

/** Polls until the trigger has written what the test expects (triggers run asynchronously). */
async function waitForNotifications(userId: string, cardId: string, predicate: (found: Notification[]) => boolean): Promise<Notification[]> {
  const deadline = Date.now() + 20_000;
  for (;;) {
    const found = await notificationsOf(userId, cardId);
    if (predicate(found)) return found;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for notifications of ${userId} on ${cardId}; found ${JSON.stringify(found)}`);
    await sleep(250);
  }
}

/** Gives a trigger that should do nothing time to run, then returns what exists. */
async function settledNotifications(userId: string, cardId: string): Promise<Notification[]> {
  await sleep(2500);
  return notificationsOf(userId, cardId);
}

async function createCard(fields: Record<string, unknown> = {}, listId = todoListId, token = tokens.admin): Promise<string> {
  const result = await call('createCard', { token, body: { boardId, listId, title: 'Notification card', ...fields } });
  expect(result.status, result.text).toBe(200);
  return (result.body as { id: string }).id;
}

async function addMember(cardId: string, userId: string, token = tokens.admin) {
  const result = await call('addCardMember', { token, body: { boardId, cardId, userId } });
  expect(result.status, result.text).toBe(200);
}

const cardRef = (cardId: string) => db.collection('boards').doc(boardId).collection('cards').doc(cardId);
const lastModifiedBy = async (cardId: string) => (await cardRef(cardId).get()).data()?.lastModifiedBy;

beforeAll(async () => {
  expect(colleague && outsider).toBeTruthy();
  ids.colleague = colleague?.id ?? '';
  ids.outsider = outsider?.id ?? '';
  const seed = await call('seedDatabase', { method: 'POST', body: {} });
  expect(seed.status, seed.text).toBe(200);
  tokens.admin = (await signInAs(accounts.admin)).idToken;
  tokens.employee = (await signInAs(accounts.employee)).idToken;
  tokens.colleague = (await signInAs({ id: colleague?.id ?? '' })).idToken;
  tokens.client = (await signInAs(accounts.client)).idToken;

  boardTitle = 'Notification board';
  const board = await call('createBoard', { token: tokens.admin, body: { title: boardTitle } });
  expect(board.status, board.text).toBe(200);
  boardId = (board.body as { id: string }).id;
  const members = await call('updateBoard', { token: tokens.admin, body: { id: boardId, members: [ids.admin, ids.employee, ids.colleague] } });
  expect(members.status, members.text).toBe(200);
  const todo = await call('createList', { token: tokens.admin, body: { boardId, title: 'To do', position: 0 } });
  todoListId = (todo.body as { id: string }).id;
  const done = await call('createList', { token: tokens.admin, body: { boardId, title: 'Done', position: 1 } });
  doneListId = (done.body as { id: string }).id;
  const flagged = await call('updateList', { token: tokens.admin, body: { id: doneListId, boardId, isDone: true } });
  expect(flagged.status, flagged.text).toBe(200);
});

describe('lastModifiedBy', () => {
  it('is the actor of every endpoint that writes a card', async () => {
    const cardId = await createCard({}, todoListId, tokens.employee);
    expect(await lastModifiedBy(cardId)).toBe(ids.employee);

    const steps: Array<[string, string, Record<string, unknown>]> = [
      ['updateCard', 'admin', { id: cardId, boardId, title: 'Renamed' }],
      ['moveCard', 'employee', { cardId, boardId, listId: doneListId, position: 1 }],
      ['addCardMember', 'admin', { cardId, boardId, userId: ids.colleague }],
      ['removeCardMember', 'employee', { cardId, boardId, userId: ids.colleague }],
      ['createComment', 'admin', { cardId, boardId, text: 'Hello' }],
      ['archiveCard', 'employee', { cardId, boardId }],
      ['restoreCard', 'admin', { cardId, boardId }]
    ];
    for (const [endpoint, who, body] of steps) {
      const token = who === 'admin' ? tokens.admin : tokens.employee;
      const result = await call(endpoint, { token, body });
      expect(result.status, `${endpoint}: ${result.text}`).toBe(200);
      expect(await lastModifiedBy(cardId), endpoint).toBe(who === 'admin' ? ids.admin : ids.employee);
    }

    const upload = await call('uploadFile', {
      token: tokens.admin,
      body: { boardId, cardId, fileName: 'note.txt', fileType: 'text/plain', fileData: Buffer.from('hello').toString('base64') }
    });
    expect(upload.status, upload.text).toBe(200);
    const attachmentId = (upload.body as { id: string }).id;
    const attach = await call('updateCardAttachments', { token: tokens.employee, body: { cardId, boardId, attachmentId } });
    expect(attach.status, attach.text).toBe(200);
    expect(await lastModifiedBy(cardId), 'updateCardAttachments').toBe(ids.employee);
    const detach = await call('removeCardAttachment', { token: tokens.admin, body: { cardId, boardId, attachmentId } });
    expect(detach.status, detach.text).toBe(200);
    expect(await lastModifiedBy(cardId), 'removeCardAttachment').toBe(ids.admin);
  });
});

describe('card_member_added', () => {
  it('notifies the new member through addCardMember, with titles copied, and not the actor', async () => {
    const cardId = await createCard({ title: 'Add me' });
    await addMember(cardId, ids.admin);
    await addMember(cardId, ids.employee);
    const [notification] = await waitForNotifications(ids.employee, cardId, found => found.length >= 1);
    expect(notification).toMatchObject({
      type: 'card_member_added',
      organizationId,
      boardId,
      boardTitle,
      cardId,
      cardTitle: 'Add me',
      actorId: ids.admin,
      actorName: ADMIN_NAME,
      commentId: null,
      commentPreview: null,
      dueDate: null,
      readAt: null
    });
    expect(notification.createdAt).toBeInstanceOf(Timestamp);
    expect(await settledNotifications(ids.admin, cardId)).toEqual([]);
  });

  it('does not notify when a card is renamed or someone is removed', async () => {
    const cardId = await createCard();
    await addMember(cardId, ids.employee);
    await waitForNotifications(ids.employee, cardId, found => found.length === 1);
    const renamed = await call('updateCard', { token: tokens.admin, body: { id: cardId, boardId, title: 'Renamed' } });
    expect(renamed.status, renamed.text).toBe(200);
    const removed = await call('removeCardMember', { token: tokens.admin, body: { cardId, boardId, userId: ids.employee } });
    expect(removed.status, removed.text).toBe(200);
    expect(await settledNotifications(ids.employee, cardId)).toHaveLength(1);
  });

  it('rejects memberIds in updateCard, so membership only changes through the member endpoints', async () => {
    const cardId = await createCard();
    const result = await call('updateCard', { token: tokens.admin, body: { id: cardId, boardId, memberIds: [ids.employee] } });
    expect(result.status).toBe(400);
  });

  it('notifies members present when a card is written with members, and on later updates', async () => {
    const created = cardRef('trigger-created');
    await created.set({
      title: 'Written directly', listId: todoListId, boardId, organizationId, archived: false,
      memberIds: [ids.employee, ids.admin], lastModifiedBy: ids.admin, createdAt: FieldValue.serverTimestamp()
    });
    await waitForNotifications(ids.employee, 'trigger-created', found => found.length === 1);
    await created.update({ memberIds: FieldValue.arrayUnion(ids.colleague), lastModifiedBy: ids.admin });
    await waitForNotifications(ids.colleague, 'trigger-created', found => found.length === 1);
    expect(await settledNotifications(ids.employee, 'trigger-created')).toHaveLength(1);
    expect(await notificationsOf(ids.admin, 'trigger-created')).toEqual([]);
  });

  it('skips clients, staff who cannot read the board and unknown users', async () => {
    const cardId = await createCard();
    await addMember(cardId, ids.client);
    const adminAddsOutsider = cardRef(cardId);
    await adminAddsOutsider.update({
      memberIds: FieldValue.arrayUnion(ids.outsider, 'user-that-does-not-exist'),
      lastModifiedBy: ids.admin
    });
    await addMember(cardId, ids.employee);
    await waitForNotifications(ids.employee, cardId, found => found.length === 1);
    expect(await notificationsOf(ids.client, cardId)).toEqual([]);
    expect(await settledNotifications(ids.outsider, cardId)).toEqual([]);
    expect(await notificationsOf('user-that-does-not-exist', cardId)).toEqual([]);
  });

  it('does not notify a deleted staff user', async () => {
    const deletedId = 'notification-deleted-user';
    await db.collection('users').doc(deletedId).set({ name: 'Gone', role: 'EMPLOYEE', organizationId, deleted: true });
    await call('updateBoard', { token: tokens.admin, body: { id: boardId, members: [ids.admin, ids.employee, ids.colleague, deletedId] } });
    const cardId = await createCard();
    await cardRef(cardId).update({ memberIds: FieldValue.arrayUnion(deletedId), lastModifiedBy: ids.admin });
    expect(await settledNotifications(deletedId, cardId)).toEqual([]);
    await call('updateBoard', { token: tokens.admin, body: { id: boardId, members: [ids.admin, ids.employee, ids.colleague] } });
  });

  it('skips a card without lastModifiedBy instead of guessing the actor', async () => {
    const cardId = await createCard();
    await cardRef(cardId).update({ memberIds: FieldValue.arrayUnion(ids.employee), lastModifiedBy: FieldValue.delete() });
    expect(await settledNotifications(ids.employee, cardId)).toEqual([]);
  });

  it('sends nothing for a system write (lastModifiedBy is null), however members change', async () => {
    const cardId = await createCard();
    await cardRef(cardId).update({ memberIds: FieldValue.arrayUnion(ids.employee, ids.colleague), lastModifiedBy: null });
    expect(await settledNotifications(ids.employee, cardId)).toEqual([]);
    expect(await notificationsOf(ids.colleague, cardId)).toEqual([]);
    const created = await db.collection('boards').doc(boardId).collection('cards').add({
      title: 'Written by the system', boardId, listId: todoListId, memberIds: [ids.employee], lastModifiedBy: null
    });
    expect(await settledNotifications(ids.employee, created.id)).toEqual([]);
  });

  it('writes one notification when the handler runs twice for the same event', async () => {
    const cardId = await createCard({ title: 'Retried' });
    const event = {
      id: 'retry-card-event', boardId, cardId,
      before: { memberIds: [] as string[] },
      after: { title: 'Retried', memberIds: [ids.colleague], lastModifiedBy: ids.admin }
    };
    await notifyCardMembersAdded(db, event);
    await notifyCardMembersAdded(db, event);
    const found = await notificationsOf(ids.colleague, cardId);
    expect(found.map(notification => notification.id)).toEqual([`retry-card-event_${ids.colleague}`]);
  });

  it('logs and skips a card whose memberIds is malformed', async () => {
    const cardId = await createCard();
    await notifyCardMembersAdded(db, {
      id: 'malformed-card-event', boardId, cardId, before: undefined,
      after: { title: 'Broken', memberIds: 'not-a-list', lastModifiedBy: ids.admin }
    });
    expect(await notificationsOf(ids.employee, cardId)).toEqual([]);
  });
});

describe('createComment mentions', () => {
  async function comment(token: string, cardId: string, fields: Record<string, unknown>) {
    return call('createComment', { token, body: { cardId, boardId, text: 'Comment', ...fields } });
  }

  it('rejects a mention of staff who cannot read the board, of clients, of unknown users and of duplicates', async () => {
    const cardId = await createCard();
    const rejected: Array<[unknown[], string]> = [
      [[ids.outsider], 'MENTION_NOT_ALLOWED'],
      [[ids.client], 'MENTION_NOT_ALLOWED'],
      [['nobody'], 'MENTION_NOT_ALLOWED'],
      [[ids.employee, ids.employee], 'MENTION_DUPLICATE']
    ];
    for (const [mentionIds, code] of rejected) {
      const result = await comment(tokens.admin, cardId, { mentionIds });
      expect(result.status, result.text).toBe(400);
      expect((result.body as { error: { code: string } }).error.code).toBe(code);
    }
    const notAList = await comment(tokens.admin, cardId, { mentionIds: 'x' });
    expect(notAList.status).toBe(400);
    expect((notAList.body as { error: { code: string } }).error.code).toBe('VALIDATION_INVALID_FIELD');
    expect((await db.collection('boards').doc(boardId).collection('cards').doc(cardId).collection('comments').get()).size).toBe(0);
  });

  it('stores and returns the mentions', async () => {
    const cardId = await createCard();
    const result = await comment(tokens.admin, cardId, { mentionIds: [ids.employee] });
    expect(result.status, result.text).toBe(200);
    expect((result.body as { mentionIds: string[] }).mentionIds).toEqual([ids.employee]);
    const plain = await comment(tokens.admin, cardId, {});
    expect((plain.body as { mentionIds: string[] }).mentionIds).toEqual([]);
  });
});

describe('comment notifications', () => {
  it('sends card_comment to the other members and never to the author', async () => {
    const cardId = await createCard({ title: 'Discussed' });
    await addMember(cardId, ids.admin);
    await addMember(cardId, ids.employee);
    await addMember(cardId, ids.client);
    const text = 'x'.repeat(NOTIFICATION_COMMENT_PREVIEW_LENGTH + 50);
    const posted = await call('createComment', { token: tokens.admin, body: { cardId, boardId, text } });
    expect(posted.status, posted.text).toBe(200);
    const commentId = (posted.body as { id: string }).id;

    const found = await waitForNotifications(ids.employee, cardId, list => list.some(item => item.type === 'card_comment'));
    const notification = found.find(item => item.type === 'card_comment');
    expect(notification).toMatchObject({
      actorId: ids.admin, actorName: ADMIN_NAME, cardTitle: 'Discussed', commentId, readAt: null
    });
    expect(notification?.commentPreview).toBe(text.slice(0, NOTIFICATION_COMMENT_PREVIEW_LENGTH));
    expect((await settledNotifications(ids.admin, cardId)).filter(item => item.type !== 'card_member_added')).toEqual([]);
    expect(await notificationsOf(ids.client, cardId)).toEqual([]);
  });

  it('sends client_comment to staff members when the client comments', async () => {
    const cardId = await createCard({ title: 'Client feedback' });
    await addMember(cardId, ids.admin);
    await addMember(cardId, ids.employee);
    await addMember(cardId, ids.client);
    const posted = await call('createComment', {
      token: tokens.client,
      body: { cardId, boardId, text: 'Please keep the rose accent' }
    });
    expect(posted.status, posted.text).toBe(200);
    const commentId = (posted.body as { id: string }).id;

    const found = await waitForNotifications(
      ids.employee,
      cardId,
      list => list.some(item => item.type === 'client_comment' && item.commentId === commentId)
    );
    expect(found.find(item => item.commentId === commentId)).toMatchObject({
      type: 'client_comment',
      actorId: ids.client,
      cardTitle: 'Client feedback',
      commentId
    });
    expect((await notificationsOf(ids.client, cardId)).filter(item => item.commentId === commentId)).toEqual([]);
  });

  it('sends one comment_mention, not two, to a mentioned member and card_comment to the others', async () => {
    const cardId = await createCard();
    await addMember(cardId, ids.employee);
    await addMember(cardId, ids.colleague);
    const posted = await call('createComment', {
      token: tokens.admin, body: { cardId, boardId, text: '@Employee please look', mentionIds: [ids.employee] }
    });
    expect(posted.status, posted.text).toBe(200);
    const commentId = (posted.body as { id: string }).id;
    const commentNotifications = async (userId: string) =>
      (await waitForNotifications(userId, cardId, found => found.some(item => item.commentId === commentId)))
        .filter(item => item.commentId === commentId);

    const employee = await commentNotifications(ids.employee);
    await settledNotifications(ids.employee, cardId);
    expect((await notificationsOf(ids.employee, cardId)).filter(item => item.commentId === commentId)).toHaveLength(1);
    expect(employee[0].type).toBe('comment_mention');
    expect((await commentNotifications(ids.colleague))[0].type).toBe('card_comment');
  });

  it('notifies a mentioned colleague who is not a member of the card', async () => {
    const cardId = await createCard();
    const posted = await call('createComment', {
      token: tokens.employee, body: { cardId, boardId, text: 'Ping', mentionIds: [ids.colleague, ids.admin] }
    });
    expect(posted.status, posted.text).toBe(200);
    for (const userId of [ids.colleague, ids.admin]) {
      const found = await waitForNotifications(userId, cardId, list => list.length === 1);
      expect(found[0]).toMatchObject({ type: 'comment_mention', actorId: ids.employee });
    }
  });

  it('does not notify the author even when they mention themselves', async () => {
    const cardId = await createCard();
    await addMember(cardId, ids.employee);
    await call('createComment', { token: tokens.employee, body: { cardId, boardId, text: 'Note to self', mentionIds: [ids.employee] } });
    const found = await settledNotifications(ids.employee, cardId);
    expect(found.filter(item => item.commentId !== null)).toEqual([]);
  });

  it('sends nothing for a system-written comment (authorId is null), even with a mention', async () => {
    const cardId = await createCard();
    await addMember(cardId, ids.employee);
    await addMember(cardId, ids.colleague);
    await cardRef(cardId).collection('comments').add({
      cardId, boardId, authorId: null, text: 'Written by the system', mentionIds: [ids.employee],
      author: { id: ids.admin, name: ADMIN_NAME }, createdAt: FieldValue.serverTimestamp()
    });
    expect((await settledNotifications(ids.employee, cardId)).filter(item => item.type !== 'card_member_added')).toEqual([]);
    expect((await notificationsOf(ids.colleague, cardId)).filter(item => item.type !== 'card_member_added')).toEqual([]);
  });

  it('writes one notification when the handler runs twice for the same event, and skips a malformed comment', async () => {
    const cardId = await createCard({ title: 'Retried comment' });
    await addMember(cardId, ids.colleague);
    await waitForNotifications(ids.colleague, cardId, found => found.length === 1);
    const event = {
      id: 'retry-comment-event', boardId, cardId, commentId: 'c1',
      comment: { authorId: ids.admin, text: 'Retry me', mentionIds: [] as string[] }
    };
    await notifyCommentCreated(db, event);
    await notifyCommentCreated(db, event);
    const retried = (await notificationsOf(ids.colleague, cardId)).filter(item => item.commentId === 'c1');
    expect(retried.map(item => item.id)).toEqual([`retry-comment-event_${ids.colleague}`]);

    await notifyCommentCreated(db, { ...event, id: 'malformed-comment-event', commentId: 'c2', comment: { authorId: ids.admin, text: 5 } });
    expect((await notificationsOf(ids.colleague, cardId)).filter(item => item.commentId === 'c2')).toEqual([]);
  });
});

describe('deadline reminders', () => {
  const now = new Date();
  const todayInIstanbul = calendarDayIn(now, ISTANBUL);
  const tomorrow = addDays(todayInIstanbul, 1);
  const tomorrowKey = formatCalendarDay(tomorrow);
  const reminderId = (cardId: string) => `deadline_${cardId}_${tomorrowKey}`;

  async function dueCard(due: Date, fields: Record<string, unknown> = {}, members = [ids.employee, ids.admin]): Promise<string> {
    const cardId = await createCard({ dueDate: due.toISOString(), ...fields });
    for (const member of members) await addMember(cardId, member);
    return cardId;
  }

  const reminders = async (userId: string, cardId: string) =>
    (await notificationsOf(userId, cardId)).filter(item => item.type === 'deadline_tomorrow');

  it('reminds each member once about a card due tomorrow in the configured time zone', async () => {
    const cardId = await dueCard(zonedTimeToDate(tomorrow, 10, 0, ISTANBUL), { title: 'Due tomorrow' });
    const result = await sendDeadlineReminders(new Date(), { db, timeZone: ISTANBUL });
    expect(result.dueDay).toBe(tomorrowKey);
    expect(result.created).toBeGreaterThanOrEqual(2);

    for (const userId of [ids.employee, ids.admin]) {
      const [reminder] = await reminders(userId, cardId);
      expect(reminder).toMatchObject({
        id: reminderId(cardId), type: 'deadline_tomorrow', organizationId, boardId, boardTitle, cardId,
        cardTitle: 'Due tomorrow', actorId: null, actorName: null, commentId: null, commentPreview: null, readAt: null
      });
      expect(reminder.dueDate?.toDate().toISOString()).toBe(zonedTimeToDate(tomorrow, 10, 0, ISTANBUL).toISOString());
    }
  });

  it('does not duplicate or reset a reminder when it runs again', async () => {
    const cardId = await dueCard(zonedTimeToDate(tomorrow, 11, 0, ISTANBUL));
    await sendDeadlineReminders(new Date(), { db, timeZone: ISTANBUL });
    const ref = db.collection('users').doc(ids.employee).collection('notifications').doc(reminderId(cardId));
    await ref.update({ readAt: Timestamp.now() });

    const second = await sendDeadlineReminders(new Date(), { db, timeZone: ISTANBUL });
    expect(second.alreadySent).toBeGreaterThanOrEqual(2);
    expect(await reminders(ids.employee, cardId)).toHaveLength(1);
    expect((await ref.get()).data()?.readAt).not.toBeNull();
  });

  it('decides "tomorrow" on the wall clock of the time zone, not in UTC', async () => {
    // 23:30 UTC on the calendar day that is tomorrow in Istanbul is already the day after tomorrow there.
    const lateTomorrowUtc = new Date(Date.UTC(tomorrow.year, tomorrow.month - 1, tomorrow.day, 23, 30));
    const dayAfter = await dueCard(lateTomorrowUtc);
    // The last minute of today in Istanbul is still today.
    const today = await dueCard(zonedTimeToDate(addDays(todayInIstanbul, 1), 0, 0, ISTANBUL) , {}, [ids.employee]);
    const lastMinuteToday = await dueCard(new Date(zonedTimeToDate(tomorrow, 0, 0, ISTANBUL).getTime() - 60_000));
    const firstMinuteTomorrow = await dueCard(zonedTimeToDate(tomorrow, 0, 0, ISTANBUL));
    const lastMinuteTomorrow = await dueCard(new Date(zonedTimeToDate(addDays(tomorrow, 1), 0, 0, ISTANBUL).getTime() - 60_000));
    await sendDeadlineReminders(new Date(), { db, timeZone: ISTANBUL });

    expect(await reminders(ids.employee, dayAfter)).toEqual([]);
    expect(await reminders(ids.employee, lastMinuteToday)).toEqual([]);
    expect(await reminders(ids.employee, today)).toHaveLength(1);
    expect(await reminders(ids.employee, firstMinuteTomorrow)).toHaveLength(1);
    expect(await reminders(ids.employee, lastMinuteTomorrow)).toHaveLength(1);
  });

  it('uses the configured time zone', async () => {
    const zone = 'America/Los_Angeles';
    const tomorrowThere = addDays(calendarDayIn(new Date(), zone), 1);
    const cardId = await dueCard(zonedTimeToDate(tomorrowThere, 9, 0, zone), {}, [ids.colleague]);
    const result = await sendDeadlineReminders(new Date(), { db, timeZone: zone });
    expect(result.dueDay).toBe(formatCalendarDay(tomorrowThere));
    const [reminder] = await reminders(ids.colleague, cardId);
    expect(reminder.id).toBe(`deadline_${cardId}_${formatCalendarDay(tomorrowThere)}`);
  });

  it('skips cards in a done list, marked done, archived or without a due day tomorrow', async () => {
    const due = zonedTimeToDate(tomorrow, 14, 0, ISTANBUL);
    const inDoneList = await dueCard(due, {}, [ids.employee]);
    await call('moveCard', { token: tokens.admin, body: { cardId: inDoneList, boardId, listId: doneListId, position: 0 } });
    const markedDone = await dueCard(due, {}, [ids.employee]);
    await call('updateCard', { token: tokens.admin, body: { id: markedDone, boardId, status: 'done' } });
    const archived = await dueCard(due, {}, [ids.employee]);
    await call('archiveCard', { token: tokens.admin, body: { cardId: archived, boardId } });
    const noDueDate = await dueCard(due, {}, [ids.employee]);
    await call('updateCard', { token: tokens.admin, body: { id: noDueDate, boardId, dueDate: null } });
    const noMembers = await dueCard(due, {}, []);
    const open = await dueCard(due, {}, [ids.employee]);

    await sendDeadlineReminders(new Date(), { db, timeZone: ISTANBUL });
    for (const cardId of [inDoneList, markedDone, archived, noDueDate, noMembers]) {
      expect(await reminders(ids.employee, cardId), cardId).toEqual([]);
    }
    expect(await reminders(ids.employee, open)).toHaveLength(1);
  });

  it('skips members that are clients or cannot read the board', async () => {
    const cardId = await dueCard(zonedTimeToDate(tomorrow, 15, 0, ISTANBUL), {}, [ids.client]);
    await cardRef(cardId).update({ memberIds: FieldValue.arrayUnion(ids.outsider, ids.employee), lastModifiedBy: ids.admin });
    await sendDeadlineReminders(new Date(), { db, timeZone: ISTANBUL });
    expect(await reminders(ids.client, cardId)).toEqual([]);
    expect(await reminders(ids.outsider, cardId)).toEqual([]);
    expect(await reminders(ids.employee, cardId)).toHaveLength(1);
  });

  it('can be triggered through the emulator-only endpoint', async () => {
    const cardId = await dueCard(zonedTimeToDate(tomorrow, 16, 0, ISTANBUL), {}, [ids.employee]);
    const first = await call('runDeadlineReminders', { method: 'POST', body: {} });
    expect(first.status, first.text).toBe(200);
    expect(first.body).toMatchObject({ success: true, dueDay: tomorrowKey });
    const second = await call('runDeadlineReminders', { method: 'POST', body: {} });
    expect(second.status, second.text).toBe(200);
    expect(await reminders(ids.employee, cardId)).toHaveLength(1);
  });

  it('deletes notifications older than the retention period and keeps newer ones', async () => {
    const notifications = db.collection('users').doc(ids.colleague).collection('notifications');
    const base = { type: 'card_comment', organizationId, boardId, boardTitle, cardId: 'retention-card', cardTitle: 'Old', actorId: ids.admin, actorName: 'Admin', commentId: null, commentPreview: null, dueDate: null, readAt: null };
    const at = (days: number) => Timestamp.fromMillis(Date.now() - days * DAY_MS);
    await notifications.doc('retention-expired').set({ ...base, createdAt: at(NOTIFICATION_RETENTION_DAYS + 1) });
    await notifications.doc('retention-kept').set({ ...base, createdAt: at(NOTIFICATION_RETENTION_DAYS - 1) });
    const result = await sendDeadlineReminders(new Date(), { db, timeZone: ISTANBUL });
    expect(result.expiredDeleted).toBeGreaterThanOrEqual(1);
    expect((await notifications.doc('retention-expired').get()).exists).toBe(false);
    expect((await notifications.doc('retention-kept').get()).exists).toBe(true);
  });
});
