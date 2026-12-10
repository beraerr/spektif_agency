import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEMO_ADMIN, DEMO_BOARDS, DEMO_CLIENTS, DEMO_EMPLOYEES } from '../src/seed/demo-data';
import { accounts, call, organizationId, projectId, signInAs } from './helpers';

const db = getFirestore(initializeApp({ projectId }, 'chat-api-test'));
const channel = (id: string) => db.collection('organizations').doc(organizationId).collection('channels').doc(id);

const tokens = { admin: '', employee: '', client: '' };
const otherStaff = DEMO_EMPLOYEES.find(user => user.id !== accounts.employee.id && user.role === 'EMPLOYEE');

async function memberIdsOf(channelId: string): Promise<string[]> {
  const snapshot = await channel(channelId).get();
  expect(snapshot.exists, `channel ${channelId} exists`).toBe(true);
  return snapshot.data()?.memberIds as string[];
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Polls until the membership trigger has written what the test expects. */
async function waitForMembers(
  channelId: string,
  predicate: (members: string[]) => boolean,
  label: string
): Promise<string[]> {
  const deadline = Date.now() + 20_000;
  let last: string[] = [];
  for (;;) {
    const snapshot = await channel(channelId).get();
    last = snapshot.exists && Array.isArray(snapshot.data()?.memberIds)
      ? snapshot.data()?.memberIds as string[]
      : [];
    if (snapshot.exists && predicate(last)) return last;
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for ${label} on ${channelId}; members=${JSON.stringify(last)} exists=${snapshot.exists}`);
    }
    await sleep(250);
  }
}

beforeAll(async () => {
  expect(otherStaff).toBeTruthy();
  const seed = await call('seedDatabase', { method: 'POST', body: {} });
  expect(seed.status, seed.text).toBe(200);
  tokens.admin = (await signInAs(accounts.admin)).idToken;
  tokens.employee = (await signInAs(accounts.employee)).idToken;
  tokens.client = (await signInAs(accounts.client)).idToken;
});

describe('seeded channels', () => {
  it('has a general channel with all staff and no client', async () => {
    const members = await memberIdsOf('general');
    expect([...members].sort()).toEqual([DEMO_ADMIN, ...DEMO_EMPLOYEES].map(user => user.id).sort());
  });

  it('has one channel per board with the board members', async () => {
    for (const board of DEMO_BOARDS) {
      expect([...(await memberIdsOf(`board-${board.id}`))].sort()).toEqual([...board.memberIds].sort());
    }
  });

  it('has one channel per client with the client and the administrator', async () => {
    for (const client of DEMO_CLIENTS) {
      const members = await memberIdsOf(`client-${client.id}`);
      expect(members).toContain(client.id);
      expect(members).toContain(DEMO_ADMIN.id);
      expect(members.filter(id => DEMO_CLIENTS.some(other => other.id === id))).toEqual([client.id]);
    }
  });

  it('has messages and a lastMessage in every channel', async () => {
    const channels = await db.collection('organizations').doc(organizationId).collection('channels').get();
    expect(channels.size).toBe(1 + DEMO_BOARDS.length + DEMO_CLIENTS.length + 3);
    for (const doc of channels.docs) {
      expect(doc.data().lastMessage, doc.id).not.toBeNull();
      const messages = await doc.ref.collection('messages').count().get();
      expect(messages.data().count, doc.id).toBeGreaterThanOrEqual(8);
      expect(messages.data().count, doc.id).toBeLessThanOrEqual(25);
    }
  });
});

/**
 * The browser of the demo client signs in with a custom token (the public demo page) and then lists its channels
 * with the Firestore client SDK. This does the same against the emulator with that ID token, so the custom claims
 * and firestore.rules are evaluated for real.
 */
describe('client chat after a custom-token sign-in', () => {
  const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
  const parent = `projects/${projectId}/databases/(default)/documents/organizations/${organizationId}`;

  const fieldFilter = (field: string, value: string) => ({
    fieldFilter: { field: { fieldPath: field }, op: field === 'memberIds' ? 'ARRAY_CONTAINS' : 'EQUAL', value: { stringValue: value } }
  });

  async function listChannels(token: string, filters: ReturnType<typeof fieldFilter>[]) {
    const response = await fetch(`http://${firestoreHost}/v1/${parent}:runQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'channels' }],
          where: { compositeFilter: { op: 'AND', filters } }
        }
      })
    });
    const body: unknown = await response.json();
    // A denied query answers with an error object, an allowed one with an array of rows.
    const rows = Array.isArray(body) ? (body as { document?: { name: string } }[]) : [];
    return { status: response.status, ids: rows.flatMap(row => row.document ? [row.document.name.split('/').pop() ?? ''] : []) };
  }

  it('lists its client channel when the query asks for type "client" (what the web app sends)', async () => {
    expect(firestoreHost).toBeTruthy();
    const result = await listChannels(tokens.client, [fieldFilter('memberIds', accounts.client.id), fieldFilter('type', 'client')]);
    expect(result.status).toBe(200);
    expect(result.ids).toEqual([`client-${accounts.client.id}`]);
  });

  it('is denied when the query only filters by membership (the cause of "Chat could not be loaded")', async () => {
    const result = await listChannels(tokens.client, [fieldFilter('memberIds', accounts.client.id)]);
    expect(result.status).toBe(403);
  });

  it('still lists every kind of channel for staff with the membership query', async () => {
    const result = await listChannels(tokens.employee, [fieldFilter('memberIds', accounts.employee.id)]);
    expect(result.status).toBe(200);
    expect(result.ids).toContain('general');
  });

  it('reads the seeded history of its client channel', async () => {
    const response = await fetch(`http://${firestoreHost}/v1/${parent}/channels/client-${accounts.client.id}/messages?pageSize=50`, {
      headers: { Authorization: `Bearer ${tokens.client}` }
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { documents?: unknown[] };
    expect(body.documents?.length ?? 0).toBeGreaterThanOrEqual(8);
  });
});

describe('createDirectChannel', () => {
  it('creates the same channel whoever starts it', async () => {
    const first = await call('createDirectChannel', { token: tokens.employee, body: { userId: otherStaff?.id } });
    expect(first.status, first.text).toBe(200);
    const otherToken = (await signInAs({ id: otherStaff?.id ?? '' })).idToken;
    const second = await call('createDirectChannel', { token: otherToken, body: { userId: accounts.employee.id } });
    expect(second.status, second.text).toBe(200);
    expect((second.body as { id: string }).id).toBe((first.body as { id: string }).id);
    expect([...(await memberIdsOf((first.body as { id: string }).id))].sort())
      .toEqual([accounts.employee.id, otherStaff?.id].sort());
  });

  it('rejects clients, yourself and client targets', async () => {
    expect((await call('createDirectChannel', { token: tokens.client, body: { userId: accounts.employee.id } })).status).toBe(403);
    expect((await call('createDirectChannel', { token: tokens.employee, body: { userId: accounts.employee.id } })).status).toBe(400);
    expect((await call('createDirectChannel', { token: tokens.employee, body: { userId: accounts.client.id } })).status).toBe(400);
    expect((await call('createDirectChannel', { token: tokens.employee, body: {} })).status).toBe(400);
  });
});

describe('client channel members', () => {
  const clientId = DEMO_CLIENTS[1].id;

  it('is only for administrators', async () => {
    const result = await call('updateClientChannelMembers', { token: tokens.employee, body: { clientId, staffIds: [] } });
    expect(result.status).toBe(403);
  });

  it('replaces the staff and keeps the client and the administrator', async () => {
    const result = await call('updateClientChannelMembers', { token: tokens.admin, body: { clientId, staffIds: [accounts.employee.id] } });
    expect(result.status, result.text).toBe(200);
    expect([...(await memberIdsOf(`client-${clientId}`))].sort()).toEqual([accounts.admin.id, accounts.employee.id, clientId].sort());
  });

  it('rejects clients and unknown users as staff', async () => {
    const withClient = await call('updateClientChannelMembers', { token: tokens.admin, body: { clientId, staffIds: [DEMO_CLIENTS[2].id] } });
    expect(withClient.status).toBe(400);
    const unknown = await call('updateClientChannelMembers', { token: tokens.admin, body: { clientId, staffIds: ['nobody'] } });
    expect(unknown.status).toBe(400);
    const notAnArray = await call('updateClientChannelMembers', { token: tokens.admin, body: { clientId, staffIds: 'x' } });
    expect(notAnArray.status).toBe(400);
  });
});

describe('membership follows the data', () => {
  it('creates, updates and closes the channel of a board', async () => {
    const created = await call('createBoard', { token: tokens.admin, body: { title: 'Chat membership board' } });
    expect(created.status, created.text).toBe(200);
    const boardId = (created.body as { id: string }).id;
    await waitForMembers(`board-${boardId}`, members => members.includes(accounts.admin.id), 'board channel after create');

    const updated = await call('updateBoard', { token: tokens.admin, body: { id: boardId, members: [accounts.admin.id, accounts.employee.id] } });
    expect(updated.status, updated.text).toBe(200);
    expect([...(await waitForMembers(
      `board-${boardId}`,
      members => members.includes(accounts.admin.id) && members.includes(accounts.employee.id),
      'board channel after member update'
    ))].sort()).toEqual([accounts.admin.id, accounts.employee.id].sort());

    const removed = await call('updateBoard', { token: tokens.admin, body: { id: boardId, deleted: true } });
    expect(removed.status, removed.text).toBe(200);
    const deadline = Date.now() + 20_000;
    for (;;) {
      if ((await channel(`board-${boardId}`).get()).data()?.readOnly === true) break;
      if (Date.now() > deadline) throw new Error(`Timed out waiting for board-${boardId} to become read-only`);
      await sleep(250);
    }
  });

  it('adds a new employee to the general channel and removes a deleted one', async () => {
    const email = `chat-${Date.now()}@spektif.example`;
    const created = await call('createEmployee', {
      token: tokens.admin,
      body: { email, name: 'Chat', surname: 'Tester', position: 'Tester', phone: '', role: 'EMPLOYEE' }
    });
    expect(created.status, created.text).toBe(200);
    const { id } = created.body as { id: string };
    await waitForMembers('general', members => members.includes(id), 'general channel after createEmployee');

    const deleted = await call('deleteEmployee', { token: tokens.admin, body: { id } });
    expect(deleted.status, deleted.text).toBe(200);
    await waitForMembers('general', members => !members.includes(id), 'general channel after deleteEmployee');
  });

  it('creates the channel of a new client and closes it when the client is deleted', async () => {
    const created = await call('createClient', {
      token: tokens.admin,
      body: { name: 'Chat Test Client', email: `client-${Date.now()}@spektif.example` }
    });
    expect(created.status, created.text).toBe(201);
    const { id } = created.body as { id: string };
    const members = await waitForMembers(
      `client-${id}`,
      list => list.includes(id) && list.includes(accounts.admin.id),
      'client channel after createClient'
    );
    expect(members).toContain(id);
    expect(members).toContain(accounts.admin.id);

    const deleted = await call('deleteClient', { token: tokens.admin, body: { id } });
    expect(deleted.status, deleted.text).toBe(200);
    const deadline = Date.now() + 20_000;
    for (;;) {
      if ((await channel(`client-${id}`).get()).data()?.readOnly === true) break;
      if (Date.now() > deadline) throw new Error(`Timed out waiting for client-${id} to become read-only`);
      await sleep(250);
    }
  });
});
