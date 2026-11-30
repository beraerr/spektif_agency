import { beforeAll, describe, expect, it } from 'vitest';
import { DEMO_BOARDS } from '../src/seed/demo-data';
import { accounts, call, organizationId, signIn } from './helpers';

type Role = keyof typeof accounts;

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
    tokens[role] = (await signIn(accounts[role].email, accounts[role].password)).idToken;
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
