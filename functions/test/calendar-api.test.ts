import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEMO_BOARDS, DEMO_EMPLOYEES, STAFF_IDS } from '../src/seed/demo-data';
import { MAX_CALENDAR_ITEM_TITLE_LENGTH } from '../src/shared/limits';
import { accounts, call, organizationId, signIn } from './helpers';

const db = getFirestore(initializeApp({ projectId: process.env.GCLOUD_PROJECT }, 'calendar-api-test'));

interface Item {
  id: string;
  title: string;
  description: string;
  date: string;
  type: string;
  completed: boolean;
  createdBy: string;
  organizationId: string;
}
interface ApiError { error: { code: string } }

const director = DEMO_EMPLOYEES.find(user => user.id === STAFF_IDS.elena);
// A plain staff member of the same board who neither created the item nor is a director.
const otherStaff = DEMO_EMPLOYEES.find(user => user.id === STAFF_IDS.tom);
const board = DEMO_BOARDS.find(candidate => candidate.memberIds.includes(accounts.employee.id));
const foreignBoard = DEMO_BOARDS.find(candidate => !candidate.memberIds.includes(accounts.employee.id));

const roles = ['admin', 'creator', 'director', 'other', 'client'] as const;
type Role = typeof roles[number];
const tokens = {} as Record<Role, string>;

function api(role: Role, endpoint: string, body: unknown) {
  return call(endpoint, { token: tokens[role], body });
}

async function createItem(role: Role, fields: Record<string, unknown> = {}, boardId = board!.id) {
  const result = await api(role, 'createCalendarItem', { boardId, title: 'Shoot day', date: '2026-03-14', type: 'event', ...fields });
  expect(result.status, result.text).toBe(200);
  return result.body as Item;
}

const storedItems = (boardId: string) => db.collection('boards').doc(boardId).collection('calendarItems');

beforeAll(async () => {
  expect(director && otherStaff && board && foreignBoard).toBeTruthy();
  expect(board!.memberIds).toEqual(expect.arrayContaining([director!.id, otherStaff!.id]));
  const seed = await call('seedDatabase', { method: 'POST', body: {} });
  expect(seed.status, seed.text).toBe(200);
  const credentials: Record<Role, { email: string; password: string }> = {
    admin: accounts.admin,
    creator: accounts.employee,
    director: director!,
    other: otherStaff!,
    client: accounts.client
  };
  for (const role of roles) {
    tokens[role] = (await signIn(credentials[role].email, credentials[role].password)).idToken;
  }
});

describe('seeded calendar items', () => {
  it('writes items on every board, as YYYY-MM-DD days created by board members', async () => {
    for (const demoBoard of DEMO_BOARDS) {
      const snapshot = await storedItems(demoBoard.id).get();
      expect(snapshot.size, demoBoard.id).toBe(demoBoard.calendarItems.length);
      expect(snapshot.size).toBeGreaterThan(0);
      for (const doc of snapshot.docs) {
        expect(doc.data().date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(demoBoard.memberIds).toContain(doc.data().createdBy);
      }
    }
  });
});

describe('createCalendarItem', () => {
  it('lets a board member create an item and stores the validated fields', async () => {
    const item = await createItem('creator', { title: '  Shoot day  ', description: 'Studio', type: 'task' });
    expect(item).toMatchObject({
      title: 'Shoot day', description: 'Studio', date: '2026-03-14', type: 'task', completed: false,
      createdBy: accounts.employee.id, organizationId
    });
    const stored = (await storedItems(board!.id).doc(item.id).get()).data();
    expect(stored).toMatchObject({ title: 'Shoot day', date: '2026-03-14', type: 'task', createdBy: accounts.employee.id });
  });

  it('lets an administrator who is not listed on the board create an item', async () => {
    const item = await createItem('admin', { type: 'note' });
    expect(item.createdBy).toBe(accounts.admin.id);
  });

  it('only keeps `completed` on tasks', async () => {
    expect((await createItem('creator', { type: 'task', completed: true })).completed).toBe(true);
    expect((await createItem('creator', { type: 'note', completed: true })).completed).toBe(false);
  });

  it('denies staff who are not on the board with BOARD_NOT_MEMBER', async () => {
    const result = await api('creator', 'createCalendarItem', { boardId: foreignBoard!.id, title: 'x', date: '2026-03-14', type: 'event' });
    expect(result.status).toBe(403);
    expect((result.body as ApiError).error.code).toBe('BOARD_NOT_MEMBER');
  });

  it('denies clients', async () => {
    const result = await api('client', 'createCalendarItem', { boardId: board!.id, title: 'x', date: '2026-03-14', type: 'event' });
    expect(result.status).toBe(403);
    expect((result.body as ApiError).error.code).toBe('STAFF_ONLY');
  });

  it('answers 404 for a board that does not exist and 400 without a board', async () => {
    expect((await api('admin', 'createCalendarItem', { boardId: 'no-such-board', title: 'x', date: '2026-03-14', type: 'event' })).status).toBe(404);
    expect((await api('admin', 'createCalendarItem', { title: 'x', date: '2026-03-14', type: 'event' })).status).toBe(400);
  });

  it.each(['2026-02-30', '2026-1-5', '2026-13-01', '2026-03-14T10:00:00Z', '14.03.2026', '', null, 20260314])(
    'rejects the invalid date %j', async date => {
      const result = await api('creator', 'createCalendarItem', { boardId: board!.id, title: 'x', date, type: 'event' });
      expect(result.status, result.text).toBe(400);
      expect((result.body as ApiError).error.code).toBe('VALIDATION_INVALID_FIELD');
    });

  it('accepts a leap day and rejects a non-leap one', async () => {
    expect((await createItem('creator', { date: '2028-02-29' })).date).toBe('2028-02-29');
    expect((await api('creator', 'createCalendarItem', { boardId: board!.id, title: 'x', date: '2027-02-29', type: 'event' })).status).toBe(400);
  });

  it.each(['meeting', '', null, undefined, 5])('rejects the invalid type %j', async type => {
    const result = await api('creator', 'createCalendarItem', { boardId: board!.id, title: 'x', date: '2026-03-14', type });
    expect(result.status, result.text).toBe(400);
    expect((result.body as ApiError).error.code).toBe('VALIDATION_INVALID_FIELD');
  });

  it('rejects an empty, blank, missing or too long title', async () => {
    for (const title of ['', '   ', undefined, 7]) {
      const result = await api('creator', 'createCalendarItem', { boardId: board!.id, title, date: '2026-03-14', type: 'event' });
      expect(result.status, String(title)).toBe(400);
    }
    const tooLong = await api('creator', 'createCalendarItem', {
      boardId: board!.id, title: 'x'.repeat(MAX_CALENDAR_ITEM_TITLE_LENGTH + 1), date: '2026-03-14', type: 'event'
    });
    expect(tooLong.status).toBe(400);
    expect((await createItem('creator', { title: 'x'.repeat(MAX_CALENDAR_ITEM_TITLE_LENGTH) })).title).toHaveLength(MAX_CALENDAR_ITEM_TITLE_LENGTH);
  });
});

describe('updateCalendarItem', () => {
  it('lets the creator change the fields and completes a task', async () => {
    const item = await createItem('creator', { type: 'task' });
    const result = await api('creator', 'updateCalendarItem', {
      boardId: board!.id, itemId: item.id, title: 'Renamed', date: '2026-03-20', description: 'More', completed: true
    });
    expect(result.status, result.text).toBe(200);
    expect(result.body).toMatchObject({ id: item.id, title: 'Renamed', date: '2026-03-20', description: 'More', completed: true, createdBy: item.createdBy });
  });

  it('clears `completed` when a task becomes another type', async () => {
    const item = await createItem('creator', { type: 'task', completed: true });
    const result = await api('creator', 'updateCalendarItem', { boardId: board!.id, itemId: item.id, type: 'note' });
    expect(result.status, result.text).toBe(200);
    expect(result.body).toMatchObject({ type: 'note', completed: false });
    const stillNote = await api('creator', 'updateCalendarItem', { boardId: board!.id, itemId: item.id, completed: true });
    expect((stillNote.body as Item).completed).toBe(false);
  });

  it('lets an administrator and a director who did not create the item change it', async () => {
    const item = await createItem('creator');
    const byAdmin = await api('admin', 'updateCalendarItem', { boardId: board!.id, itemId: item.id, title: 'By admin' });
    expect(byAdmin.status, byAdmin.text).toBe(200);
    const byDirector = await api('director', 'updateCalendarItem', { boardId: board!.id, itemId: item.id, title: 'By director' });
    expect(byDirector.status, byDirector.text).toBe(200);
    expect((byDirector.body as Item).createdBy).toBe(accounts.employee.id);
  });

  it('denies a staff member who is neither creator, administrator nor director with CALENDAR_ITEM_FORBIDDEN', async () => {
    const item = await createItem('creator');
    const result = await api('other', 'updateCalendarItem', { boardId: board!.id, itemId: item.id, title: 'Hijacked' });
    expect(result.status).toBe(403);
    expect((result.body as ApiError).error.code).toBe('CALENDAR_ITEM_FORBIDDEN');
    expect((await storedItems(board!.id).doc(item.id).get()).data()?.title).toBe('Shoot day');
  });

  it('denies staff who are not on the board, and clients', async () => {
    const adminItem = await createItem('admin', {}, foreignBoard!.id);
    const outsider = await api('creator', 'updateCalendarItem', { boardId: foreignBoard!.id, itemId: adminItem.id, title: 'x' });
    expect(outsider.status).toBe(403);
    expect((outsider.body as ApiError).error.code).toBe('BOARD_NOT_MEMBER');
    expect((await api('client', 'updateCalendarItem', { boardId: board!.id, itemId: adminItem.id, title: 'x' })).status).toBe(403);
  });

  it('rejects invalid values and unknown fields without changing the item', async () => {
    const item = await createItem('creator');
    const invalid: Record<string, unknown>[] = [
      { date: '2026-02-30' }, { date: '2026-1-5' }, { date: '' }, { type: 'meeting' }, { title: '  ' }, { completed: 'yes' }
    ];
    for (const change of invalid) {
      const result = await api('creator', 'updateCalendarItem', { boardId: board!.id, itemId: item.id, ...change });
      expect(result.status, JSON.stringify(change)).toBe(400);
    }
    const unknown = await api('creator', 'updateCalendarItem', { boardId: board!.id, itemId: item.id, createdBy: 'someone-else' });
    expect(unknown.status).toBe(400);
    expect((unknown.body as ApiError).error.code).toBe('VALIDATION_UNSUPPORTED_FIELDS');
    expect(((await storedItems(board!.id).doc(item.id).get()).data())).toMatchObject({ title: 'Shoot day', date: '2026-03-14', createdBy: accounts.employee.id });
  });

  it('answers 404 for an item that does not exist', async () => {
    const result = await api('admin', 'updateCalendarItem', { boardId: board!.id, itemId: 'no-such-item', title: 'x' });
    expect(result.status).toBe(404);
    expect((result.body as ApiError).error.code).toBe('CALENDAR_ITEM_NOT_FOUND');
  });
});

describe('deleteCalendarItem', () => {
  it('lets the creator delete the item', async () => {
    const item = await createItem('creator');
    expect((await api('creator', 'deleteCalendarItem', { boardId: board!.id, itemId: item.id })).status).toBe(200);
    expect((await storedItems(board!.id).doc(item.id).get()).exists).toBe(false);
  });

  it('lets an administrator and a director who did not create the item delete it', async () => {
    const first = await createItem('creator');
    expect((await api('admin', 'deleteCalendarItem', { boardId: board!.id, itemId: first.id })).status).toBe(200);
    const second = await createItem('creator');
    expect((await api('director', 'deleteCalendarItem', { boardId: board!.id, itemId: second.id })).status).toBe(200);
    expect((await storedItems(board!.id).doc(second.id).get()).exists).toBe(false);
  });

  it('denies a staff member who is neither creator, administrator nor director', async () => {
    const item = await createItem('creator');
    const result = await api('other', 'deleteCalendarItem', { boardId: board!.id, itemId: item.id });
    expect(result.status).toBe(403);
    expect((result.body as ApiError).error.code).toBe('CALENDAR_ITEM_FORBIDDEN');
    expect((await storedItems(board!.id).doc(item.id).get()).exists).toBe(true);
  });

  it('denies staff who are not on the board, and clients', async () => {
    const adminItem = await createItem('admin', {}, foreignBoard!.id);
    const outsider = await api('creator', 'deleteCalendarItem', { boardId: foreignBoard!.id, itemId: adminItem.id });
    expect(outsider.status).toBe(403);
    expect((outsider.body as ApiError).error.code).toBe('BOARD_NOT_MEMBER');
    expect((await api('client', 'deleteCalendarItem', { boardId: board!.id, itemId: adminItem.id })).status).toBe(403);
    expect((await storedItems(foreignBoard!.id).doc(adminItem.id).get()).exists).toBe(true);
  });

  it('answers 404 for an item that does not exist', async () => {
    expect((await api('admin', 'deleteCalendarItem', { boardId: board!.id, itemId: 'no-such-item' })).status).toBe(404);
  });
});

describe('board deletion', () => {
  it('removes the calendar items of the board', async () => {
    const created = await api('admin', 'createBoard', { title: `Calendar cleanup ${Date.now()}` });
    expect(created.status, created.text).toBe(200);
    const boardId = (created.body as { id: string }).id;
    await createItem('admin', {}, boardId);
    await createItem('admin', { type: 'note' }, boardId);
    expect((await storedItems(boardId).get()).size).toBe(2);

    const removed = await api('admin', 'updateBoard', { id: boardId, deleted: true });
    expect(removed.status, removed.text).toBe(200);
    expect((await storedItems(boardId).get()).size).toBe(0);
  });
});
