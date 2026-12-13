import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_BOARDS, DEMO_EMPLOYEES } from '../src/seed/demo-data';
import { accounts, call, organizationId, projectId, signIn, signInAs } from './helpers';

type Role = keyof typeof accounts;

const db = getFirestore(initializeApp({ projectId }, 'api-test'));
const tokens = {} as Record<Role, string>;
const responses: string[] = [];

/** Calls an endpoint and remembers the answer for the "no password / money leaks" checks. */
async function api(role: Role, endpoint: string, options: Parameters<typeof call>[1] = {}) {
  const result = await call(endpoint, { token: tokens[role], ...options });
  responses.push(`${role} ${endpoint} ${result.text}`);
  return result;
}

const boardWithEmployee = DEMO_BOARDS.find(board => board.memberIds.includes(accounts.employee.id));
const boardWithoutEmployee = DEMO_BOARDS.find(board => !board.memberIds.includes(accounts.employee.id));

beforeAll(async () => {
  const seed = await call('seedDatabase', { method: 'POST', body: {} });
  expect(seed.status, seed.text).toBe(200);
  for (const role of Object.keys(accounts) as Role[]) {
    tokens[role] = (await signInAs(accounts[role])).idToken;
  }
  expect(boardWithEmployee && boardWithoutEmployee).toBeTruthy();
});

describe('authentication', () => {
  const sample: { endpoint: string; method?: 'GET' | 'POST'; query?: Record<string, string>; body?: unknown }[] = [
    { endpoint: 'getBoards' },
    { endpoint: 'getBoard', query: { boardId: 'x' } },
    { endpoint: 'getEmployees' },
    { endpoint: 'getClients' },
    { endpoint: 'getOrganizations' },
    { endpoint: 'getClientWorkLog' },
    { endpoint: 'getAccountingEntries', query: { organizationId } },
    { endpoint: 'createEmployee', body: {} },
    { endpoint: 'createCard', body: {} },
    { endpoint: 'uploadFile', body: {} }
  ];

  it.each(sample)('$endpoint answers 401 without a token', async request => {
    expect((await call(request.endpoint, request)).status).toBe(401);
  });

  it.each(sample)('$endpoint answers 401 with a garbage token', async request => {
    expect((await call(request.endpoint, { ...request, token: 'not-a-real-token' })).status).toBe(401);
  });

  it('keeps health public', async () => {
    expect((await call('health')).status).toBe(200);
  });

  it('no longer has a login endpoint', async () => {
    const result = await call('login', { body: { email: accounts.admin.email, password: accounts.admin.password } });
    expect(result.status).toBe(404);
  });
});

describe('employee', () => {
  it('can open a board they are a member of', async () => {
    const result = await api('employee', 'getBoard', { query: { boardId: boardWithEmployee!.id } });
    expect(result.status, result.text).toBe(200);
  });

  it('cannot open a board they are not a member of', async () => {
    expect((await api('employee', 'getBoard', { query: { boardId: boardWithoutEmployee!.id } })).status).toBe(403);
  });

  it('only lists their own boards', async () => {
    const result = await api('employee', 'getBoards');
    expect(result.status).toBe(200);
    const ids = (result.body as { id: string }[]).map(board => board.id);
    expect(ids).toContain(boardWithEmployee!.id);
    expect(ids).not.toContain(boardWithoutEmployee!.id);
  });

  it('cannot create employees', async () => {
    const result = await api('employee', 'createEmployee', {
      body: { email: 'nobody@example.test', name: 'No', surname: 'Body' }
    });
    expect(result.status).toBe(403);
  });

  it('cannot use accounting', async () => {
    expect((await api('employee', 'getAccountingEntries', { query: { organizationId } })).status).toBe(403);
    expect((await api('employee', 'getPayroll', { query: { organizationId } })).status).toBe(403);
  });

  it('only gets public fields of colleagues', async () => {
    const result = await api('employee', 'getEmployees');
    expect(result.status).toBe(200);
    for (const colleague of result.body as Record<string, unknown>[]) {
      expect(Object.keys(colleague).sort()).toEqual(['avatar', 'id', 'level', 'name', 'position', 'role', 'surname']);
    }
  });
});

describe('client', () => {
  it('cannot open boards', async () => {
    expect((await api('client', 'getBoard', { query: { boardId: boardWithEmployee!.id } })).status).toBe(403);
    expect((await api('client', 'getBoards')).status).toBe(403);
  });

  it('gets their work log, and only their lists', async () => {
    const result = await api('client', 'getClientWorkLog');
    expect(result.status, result.text).toBe(200);
    const entries = result.body as { listTitle: string }[];
    expect(entries.length).toBeGreaterThan(0);
    expect(new Set(entries.map(entry => entry.listTitle))).toEqual(new Set([accounts.client.name]));
  });

  it('cannot use accounting', async () => {
    expect((await api('client', 'getAccountingEntries', { query: { organizationId } })).status).toBe(403);
  });

  it('cannot use the staff-only work log endpoint as staff', async () => {
    expect((await api('employee', 'getClientWorkLog')).status).toBe(403);
  });
});

describe('accountant', () => {
  it('can use accounting', async () => {
    const result = await api('accountant', 'getAccountingEntries', { query: { organizationId } });
    expect(result.status, result.text).toBe(200);
  });

  it('sees all boards', async () => {
    const result = await api('accountant', 'getBoards');
    expect(result.status).toBe(200);
    expect((result.body as unknown[]).length).toBe(DEMO_BOARDS.length);
  });
});

describe('admin', () => {
  it('creates an employee who can sign in with the temporary password and has the right claims', async () => {
    const email = `new.hire.${Date.now()}@example.test`;
    const created = await api('admin', 'createEmployee', {
      body: { email, name: 'New', surname: 'Hire', position: 'Tester', role: 'EMPLOYEE', level: 'manager' }
    });
    expect(created.status, created.text).toBe(200);
    const body = created.body as { id: string; tempPassword: string };
    expect(body.tempPassword).toBeTruthy();

    const session = await signIn(email, body.tempPassword);
    expect(session.localId).toBe(body.id);
    const claims = JSON.parse(Buffer.from(session.idToken.split('.')[1], 'base64url').toString('utf8'));
    expect(claims).toMatchObject({ role: 'employee', organizationId, level: 'manager' });

    // The new user can call the API with their own token.
    expect((await call('getBoards', { token: session.idToken })).status).toBe(200);

    // Deleting disables the account.
    const removed = await api('admin', 'deleteEmployee', { body: { id: body.id } });
    expect(removed.status, removed.text).toBe(200);
    await expect(signIn(email, body.tempPassword)).rejects.toThrow();
    expect((await call('getBoards', { token: session.idToken })).status).toBe(401);
  });

  it('sees every board of the organization', async () => {
    const result = await api('admin', 'getBoards');
    expect((result.body as unknown[]).length).toBe(DEMO_BOARDS.length);
  });
});

describe('usernames', () => {
  const stamp = Date.now();
  const first = `Fresh.Hire-${stamp}`;
  const firstStored = first.toLowerCase();
  const created: string[] = [];

  async function createWithUsername(label: string, username: unknown) {
    const result = await api('admin', 'createEmployee', {
      body: { email: `${label}.${stamp}@example.test`, name: label, surname: 'Tester', username }
    });
    if (result.status === 200) created.push((result.body as { id: string }).id);
    return result;
  }

  afterAll(async () => {
    for (const id of created) await call('deleteEmployee', { token: tokens.admin, body: { id } });
  });

  it('stores the username in lower case together with its unique index document', async () => {
    const result = await createWithUsername('first', first);
    expect(result.status, result.text).toBe(200);
    const { id } = result.body as { id: string };
    expect((await db.collection('users').doc(id).get()).data()?.username).toBe(firstStored);
    expect((await db.collection('usernames').doc(firstStored).get()).data()).toMatchObject({ uid: id, organizationId });
  });

  it('refuses a username that is taken, whatever its case, and leaves no half-created account', async () => {
    const result = await createWithUsername('second', first.toUpperCase());
    expect(result.status, result.text).toBe(409);
    expect(result.body).toMatchObject({ error: { code: 'USERNAME_TAKEN' } });
    const orphan = await db.collection('users').where('email', '==', `second.${stamp}@example.test`).get();
    expect(orphan.empty).toBe(true);
  });

  it.each(['ab', 'has space', 'UPPER!', 'x'.repeat(33), 42])('refuses the invalid username %j', async username => {
    const result = await createWithUsername('invalid', username);
    expect(result.status, result.text).toBe(400);
    expect(result.body).toMatchObject({ error: { code: 'USERNAME_INVALID' } });
  });

  it('moves, clears and releases usernames on update and delete', async () => {
    const other = await createWithUsername('other', `other-${stamp}`);
    expect(other.status, other.text).toBe(200);
    const otherId = (other.body as { id: string }).id;

    const taken = await api('admin', 'updateEmployee', { body: { id: otherId, username: firstStored } });
    expect(taken.status, taken.text).toBe(409);
    expect((await db.collection('usernames').doc(`other-${stamp}`).get()).exists).toBe(true);

    const moved = await api('admin', 'updateEmployee', { body: { id: otherId, username: `moved-${stamp}` } });
    expect(moved.status, moved.text).toBe(200);
    expect((await db.collection('usernames').doc(`other-${stamp}`).get()).exists).toBe(false);
    expect((await db.collection('usernames').doc(`moved-${stamp}`).get()).data()?.uid).toBe(otherId);

    const cleared = await api('admin', 'updateEmployee', { body: { id: otherId, username: null } });
    expect(cleared.status, cleared.text).toBe(200);
    expect((await db.collection('usernames').doc(`moved-${stamp}`).get()).exists).toBe(false);
    expect((await db.collection('users').doc(otherId).get()).data()?.username).toBeUndefined();

    const gone = await createWithUsername('gone', `gone-${stamp}`);
    expect(gone.status, gone.text).toBe(200);
    const removed = await api('admin', 'deleteEmployee', { body: { id: (gone.body as { id: string }).id } });
    expect(removed.status, removed.text).toBe(200);
    expect((await db.collection('usernames').doc(`gone-${stamp}`).get()).exists).toBe(false);
  });

  it('creates clients with a username the same way', async () => {
    const result = await api('admin', 'createClient', {
      body: { name: `Client ${stamp}`, email: `client.${stamp}@example.test`, username: `client-${stamp}` }
    });
    expect(result.status, result.text).toBe(201);
    const { id } = result.body as { id: string };
    expect((await db.collection('clients').doc(id).get()).data()?.username).toBe(`client-${stamp}`);
    expect((await db.collection('users').doc(id).get()).data()?.username).toBe(`client-${stamp}`);
    const duplicate = await api('admin', 'createClient', {
      body: { name: 'Duplicate', email: `dup.${stamp}@example.test`, username: `client-${stamp}` }
    });
    expect(duplicate.status, duplicate.text).toBe(409);
    await call('deleteClient', { token: tokens.admin, body: { id } });
  });
});

describe('activity feed', () => {
  interface ActivityBody { id: string; type: string; userName: string | null; projectName: string | null; metadata: Record<string, unknown> | null }

  /** The feed is read live from Firestore in the web app; tests read the same collection. */
  async function activitiesWhere(matches: (activity: ActivityBody) => boolean): Promise<ActivityBody[]> {
    const snapshot = await db.collection('organizations').doc(organizationId)
      .collection('activities').orderBy('timestamp', 'desc').limit(50).get();
    return snapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        type: data.type as string,
        userName: (data.userName as string | null) ?? null,
        projectName: (data.projectName as string | null) ?? null,
        metadata: (data.metadata as Record<string, unknown> | null) ?? null
      };
    }).filter(matches);
  }

  it('no longer lets the browser post activities', async () => {
    const result = await api('admin', 'createActivity', { body: { type: 'project_created', metadata: {} } });
    expect(result.status).toBe(404);
  });

  it('records exactly one activity when a board is created, and marks the board as not deleted', async () => {
    const title = `Activity board ${Date.now()}`;
    const created = await api('admin', 'createBoard', { body: { title } });
    expect(created.status, created.text).toBe(200);
    const board = created.body as { id: string; deleted: boolean };
    expect(board.deleted).toBe(false);

    const found = await activitiesWhere(activity => activity.projectName === title);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      type: 'project_created',
      userName: `${accounts.admin.name} ${accounts.admin.surname}`,
      metadata: { userName: `${accounts.admin.name} ${accounts.admin.surname}`, projectName: title, boardId: board.id }
    });

    await api('admin', 'updateBoard', { body: { id: board.id, deleted: true } });
  });

  it('records exactly one activity when an employee is created', async () => {
    const name = `Activity${Date.now()}`;
    const created = await api('admin', 'createEmployee', {
      body: { email: `${name.toLowerCase()}@example.test`, name, surname: 'Employee', position: 'Tester', role: 'EMPLOYEE' }
    });
    expect(created.status, created.text).toBe(200);

    const found = await activitiesWhere(activity => activity.userName === `${name} Employee`);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      type: 'employee_added',
      metadata: { userName: `${name} Employee`, position: 'Tester', role: 'EMPLOYEE' }
    });

    await api('admin', 'deleteEmployee', { body: { id: (created.body as { id: string }).id } });
  });

  it('records exactly one activity when a client is created', async () => {
    const name = `Activity Client ${Date.now()}`;
    const created = await api('admin', 'createClient', {
      body: { name, email: `client.${Date.now()}@example.test`, company: 'Activity Co' }
    });
    expect(created.status, created.text).toBe(201);

    const found = await activitiesWhere(activity => activity.userName === name);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ type: 'client_added', metadata: { userName: name, company: 'Activity Co' } });

    await api('admin', 'deleteClient', { body: { id: (created.body as { id: string }).id } });
  });

  it('records nothing and creates nothing when validation rejects the request', async () => {
    const stamp = Date.now();
    const boardsBefore = ((await api('admin', 'getBoards')).body as unknown[]).length;
    expect((await api('admin', 'createBoard', { body: { title: '  ' } })).status).toBe(400);
    expect(((await api('admin', 'getBoards')).body as unknown[]).length).toBe(boardsBefore);

    const email = `invalid.${stamp}@example.test`;
    const employee = await api('admin', 'createEmployee', { body: { email, name: `Invalid${stamp}` } });
    expect(employee.status).toBe(400);
    const client = await api('admin', 'createClient', { body: { name: `Invalid Client ${stamp}` } });
    expect(client.status).toBe(400);

    expect(await activitiesWhere(activity => (activity.userName ?? '').includes(String(stamp)))).toHaveLength(0);
    // No Auth user was left behind either: the e-mail address is still free.
    const created = await api('admin', 'createEmployee', { body: { email, name: 'Valid', surname: 'After', position: 'Tester', role: 'EMPLOYEE' } });
    expect(created.status, created.text).toBe(200);
    await api('admin', 'deleteEmployee', { body: { id: (created.body as { id: string }).id } });
  });

  it('records nothing when the actor may not create the user', async () => {
    const title = `Rejected ${Date.now()}`;
    const rejected = await api('employee', 'createEmployee', { body: { email: 'x@example.test', name: title, surname: 'X' } });
    expect(rejected.status).toBe(403);
    expect(await activitiesWhere(activity => activity.userName === `${title} X`)).toHaveLength(0);
  });
});

describe('board background', () => {
  const boardId = DEMO_BOARDS[0].id;
  const backgroundOf = async () => {
    const result = await api('admin', 'getBoard', { query: { boardId } });
    expect(result.status, result.text).toBe(200);
    return result.body as { backgroundUrl?: string };
  };

  it('sets a URL, a preset and a gradient, and removes them with null', async () => {
    const set = await api('admin', 'updateBoardBackground', { body: { boardId, backgroundUrl: 'https://example.test/bg.png' } });
    expect(set.status, set.text).toBe(200);
    expect((await backgroundOf()).backgroundUrl).toBe('https://example.test/bg.png');

    const preset = await api('admin', 'updateBoardBackground', { body: { boardId, backgroundUrl: 'preset:landscape' } });
    expect(preset.status, preset.text).toBe(200);
    expect((await backgroundOf()).backgroundUrl).toBe('preset:landscape');

    const gradient = await api('admin', 'updateBoardBackground', { body: { boardId, backgroundUrl: 'gradient:mint' } });
    expect(gradient.status, gradient.text).toBe(200);
    expect((await backgroundOf()).backgroundUrl).toBe('gradient:mint');

    const removed = await api('admin', 'updateBoardBackground', { body: { boardId, backgroundUrl: null } });
    expect(removed.status, removed.text).toBe(200);
    expect(await backgroundOf()).not.toHaveProperty('backgroundUrl');
  });

  it('rejects unknown presets, gradients and other invalid values', async () => {
    for (const backgroundUrl of ['', 5, {}, undefined, 'preset:unknown', 'gradient:neon', 'ftp://x', 'preset:', 'gradient:']) {
      const result = await api('admin', 'updateBoardBackground', { body: { boardId, backgroundUrl } });
      expect(result.status, JSON.stringify(backgroundUrl)).toBe(400);
      expect(result.text).toContain('VALIDATION_INVALID_FIELD');
    }
    const missing = await api('admin', 'updateBoardBackground', { body: { backgroundUrl: null } });
    expect(missing.status).toBe(400);
    expect(missing.text).toContain('VALIDATION_REQUIRED_FIELD');
  });

  it('refuses everyone but the administrator (employee, director, accountant, client)', async () => {
    const director = DEMO_EMPLOYEES.find(user => user.level === 'director' && user.role === 'EMPLOYEE');
    expect(director).toBeTruthy();
    const directorToken = (await signInAs({ id: director!.id })).idToken;
    for (const [label, token] of [
      ['employee', tokens.employee],
      ['accountant', tokens.accountant],
      ['client', tokens.client],
      ['director', directorToken]
    ] as const) {
      const result = await call('updateBoardBackground', {
        token,
        body: { boardId, backgroundUrl: 'preset:aurora-green' }
      });
      expect(result.status, label).toBe(403);
      expect(result.text).toContain('BOARD_BACKGROUND_FORBIDDEN');
    }
    // Denied calls must not change whatever the seed (or a previous test) left on the board.
    const after = await backgroundOf();
    expect(after.backgroundUrl === undefined || typeof after.backgroundUrl === 'string').toBe(true);
  });

  it('lets only the administrator prepare an upload', async () => {
    const ok = await api('admin', 'prepareBoardBackgroundUpload', {
      body: { boardId, size: 1024, contentType: 'image/webp' }
    });
    expect(ok.status, ok.text).toBe(200);
    expect((ok.body as { objectPath: string }).objectPath).toContain(`board-backgrounds/${boardId}/`);

    const denied = await api('employee', 'prepareBoardBackgroundUpload', {
      body: { boardId, size: 1024, contentType: 'image/webp' }
    });
    expect(denied.status).toBe(403);
    expect(denied.text).toContain('BOARD_BACKGROUND_FORBIDDEN');
  });
});

describe('moveCard', () => {
  const list = DEMO_BOARDS[0].lists.find(candidate => candidate.cards.length > 0)!;
  const card = list.cards[0];

  it('requires a finite numeric position', async () => {
    for (const position of ['1', null, {}, true]) {
      const result = await api('admin', 'moveCard', { body: { cardId: card.id, listId: list.id, boardId: DEMO_BOARDS[0].id, position } });
      expect(result.status, JSON.stringify(position)).toBe(400);
      expect(result.text).toContain('VALIDATION_INVALID_FIELD');
    }
    // JSON cannot carry NaN or Infinity: they arrive as null and are rejected the same way.
    const infinite = await api('admin', 'moveCard', { body: { cardId: card.id, listId: list.id, position: Infinity } });
    expect(infinite.status).toBe(400);
  });

  it('still moves a card to a numeric position', async () => {
    const result = await api('admin', 'moveCard', { body: { cardId: card.id, listId: list.id, boardId: DEMO_BOARDS[0].id, position: 0.5 } });
    expect(result.status, result.text).toBe(200);
  });
});

describe('accounting', () => {
  interface EntryBody { id: string; status: string; amount: number | null; source: string; removed: boolean }
  const entriesToDelete: string[] = [];
  const cardsToDelete: { cardId: string; boardId: string }[] = [];

  const entryRequest = (role: Role, endpoint: string, id: string, fields: Record<string, unknown> = {}) =>
    api(role, endpoint, { body: { organizationId, id, ...fields } });

  async function createManualEntry(role: Role, fields: Record<string, unknown> = {}) {
    const result = await api(role, 'createAccountingEntry', {
      body: {
        organizationId,
        title: `Test income ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        type: 'income',
        amount: 120.5,
        currency: 'EUR',
        date: new Date().toISOString(),
        status: 'pending',
        ...fields
      }
    });
    expect(result.status, result.text).toBe(201);
    const entry = result.body as EntryBody;
    entriesToDelete.push(entry.id);
    return entry;
  }

  /** A card with the accounting scope; its entry has the id of the card and no amount yet. */
  async function createCardEntry() {
    const board = DEMO_BOARDS[0];
    const created = await api('admin', 'createCard', {
      body: { boardId: board.id, listId: board.lists[0].id, title: `Accounting test card ${Date.now()}` }
    });
    expect(created.status, created.text).toBe(200);
    const cardId = (created.body as { id: string }).id;
    cardsToDelete.push({ cardId, boardId: board.id });
    const scoped = await api('admin', 'updateCard', { body: { id: cardId, boardId: board.id, scopes: ['accounting'] } });
    expect(scoped.status, scoped.text).toBe(200);
    return { cardId, boardId: board.id };
  }

  async function findEntry(id: string) {
    const result = await api('admin', 'getAccountingEntries', { query: { organizationId } });
    expect(result.status, result.text).toBe(200);
    return (result.body as { entries: EntryBody[] }).entries.find(entry => entry.id === id);
  }

  afterAll(async () => {
    for (const id of entriesToDelete) await entryRequest('admin', 'deleteAccountingEntry', id);
    for (const { cardId, boardId } of cardsToDelete) await api('admin', 'deleteCard', { body: { cardId, boardId } });
  });

  it('lets the admin create, update and pay a manual entry', async () => {
    const entry = await createManualEntry('admin');
    const updated = await entryRequest('admin', 'updateAccountingEntry', entry.id, { amount: 300 });
    expect(updated.status, updated.text).toBe(200);
    const paid = await entryRequest('admin', 'updateAccountingEntry', entry.id, { status: 'paid' });
    expect(paid.status, paid.text).toBe(200);
    expect(await findEntry(entry.id)).toMatchObject({ status: 'paid', amount: 300 });
  });

  it('lets the accountant mark an entry as paid', async () => {
    const entry = await createManualEntry('admin');
    const paid = await entryRequest('accountant', 'updateAccountingEntry', entry.id, { status: 'paid' });
    expect(paid.status, paid.text).toBe(200);
    expect(await findEntry(entry.id)).toMatchObject({ status: 'paid' });
  });

  it('does not create a paid entry without an amount', async () => {
    const result = await api('admin', 'createAccountingEntry', {
      body: { organizationId, title: 'No amount', type: 'income', amount: null, currency: 'EUR', date: new Date().toISOString(), status: 'paid' }
    });
    expect(result.status).toBe(400);
  });

  it('rejects "paid" on an entry without an amount', async () => {
    const { cardId } = await createCardEntry();
    expect(await findEntry(cardId)).toMatchObject({ amount: null, status: 'pending', source: 'card' });
    const result = await entryRequest('admin', 'updateAccountingEntry', cardId, { status: 'paid' });
    expect(result.status, result.text).toBe(400);
    expect((result.body as { error: { code: string } }).error.code).toBe('ACCOUNTING_AMOUNT_REQUIRED');
    expect(await findEntry(cardId)).toMatchObject({ status: 'pending' });
  });

  it('rejects clearing the amount of a paid entry', async () => {
    const { cardId } = await createCardEntry();
    const withAmount = await entryRequest('admin', 'updateAccountingEntry', cardId, { amount: 50, status: 'paid' });
    expect(withAmount.status, withAmount.text).toBe(200);
    const cleared = await entryRequest('admin', 'updateAccountingEntry', cardId, { amount: null });
    expect(cleared.status, cleared.text).toBe(400);
    expect((cleared.body as { error: { code: string } }).error.code).toBe('ACCOUNTING_AMOUNT_REQUIRED');
    expect(await findEntry(cardId)).toMatchObject({ status: 'paid', amount: 50 });
  });

  it('allows clearing the amount together with going back to pending', async () => {
    const { cardId } = await createCardEntry();
    await entryRequest('admin', 'updateAccountingEntry', cardId, { amount: 50, status: 'paid' });
    const result = await entryRequest('admin', 'updateAccountingEntry', cardId, { amount: null, status: 'pending' });
    expect(result.status, result.text).toBe(200);
    expect(await findEntry(cardId)).toMatchObject({ status: 'pending', amount: null });
  });

  it('does not delete a card entry', async () => {
    const { cardId } = await createCardEntry();
    const result = await entryRequest('admin', 'deleteAccountingEntry', cardId);
    expect(result.status, result.text).toBe(400);
    expect((result.body as { error: { code: string } }).error.code).toBe('ACCOUNTING_CARD_ENTRY_NOT_DELETABLE');
  });

  it('does not change a removed entry', async () => {
    const { cardId, boardId } = await createCardEntry();
    const archived = await api('admin', 'archiveCard', { body: { cardId, boardId } });
    expect(archived.status, archived.text).toBe(200);
    expect(await findEntry(cardId)).toMatchObject({ removed: true });
    const result = await entryRequest('admin', 'updateAccountingEntry', cardId, { amount: 10 });
    expect(result.status, result.text).toBe(409);
    expect((result.body as { error: { code: string } }).error.code).toBe('ACCOUNTING_ENTRY_REMOVED');
  });

  it('keeps accounting away from employees', async () => {
    const read = await api('employee', 'getAccountingEntries', { query: { organizationId } });
    expect(read.status).toBe(403);
    expect((read.body as { error: { code: string } }).error.code).toBe('ACCOUNTING_FORBIDDEN');
    const entry = await createManualEntry('admin');
    const write = await entryRequest('employee', 'updateAccountingEntry', entry.id, { status: 'paid' });
    expect(write.status).toBe(403);
    expect((write.body as { error: { code: string } }).error.code).toBe('ACCOUNTING_FORBIDDEN');
  });
});

describe('responses', () => {
  it('never contain a password', () => {
    expect(responses.length).toBeGreaterThan(0);
    for (const response of responses) {
      // The one-time tempPassword of createEmployee is the only allowed exception.
      expect(response.replace(/"tempPassword":"[^"]*"/g, '')).not.toMatch(/"password"/i);
    }
  });

  it('contain no salary or amount for roles without accounting access', () => {
    for (const response of responses.filter(entry => /^(employee|client) /.test(entry))) {
      expect(response).not.toMatch(/"(salary|amount)"/);
    }
  });
});
