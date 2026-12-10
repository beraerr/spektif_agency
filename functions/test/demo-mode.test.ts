/**
 * Backend protections that only apply with DEMO_MODE=true. This suite runs in its own emulator session
 * (`bun run test:functions:demo`), because the other suites change and delete the demo accounts.
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEMO_STORAGE_TOTAL_LIMIT_BYTES } from '../src/shared/limits';
import { DEMO_BOARDS } from '../src/seed/demo-data';
import { accounts, call, projectId, signIn, signInAs } from './helpers';

const db = getFirestore(initializeApp({ projectId }, 'demo-mode-test'));
const board = DEMO_BOARDS[0];

let adminToken: string;
let secondAdminToken: string;
let secondAdminId: string;

function errorCode(result: { body: unknown }): string | undefined {
  return (result.body as { error?: { code?: string } }).error?.code;
}

beforeAll(async () => {
  expect(process.env.DEMO_MODE, 'This suite needs DEMO_MODE=true').toBe('true');
  const seed = await call('seedDatabase', { method: 'POST', body: {} });
  expect(seed.status, seed.text).toBe(200);
  adminToken = (await signInAs(accounts.admin)).idToken;

  // A second administrator (an ordinary, non-demo account) to try things the demo admin cannot do to itself.
  const created = await call('createEmployee', {
    token: adminToken,
    body: { email: 'second.admin@example.test', name: 'Second', surname: 'Admin', role: 'ADMIN' }
  });
  expect(created.status, created.text).toBe(200);
  const body = created.body as { id: string; tempPassword: string };
  secondAdminId = body.id;
  secondAdminToken = (await signIn('second.admin@example.test', body.tempPassword)).idToken;
});

describe('demo accounts are protected', () => {
  it('cannot change their e-mail', async () => {
    const result = await call('updateEmployee', { token: adminToken, body: { id: accounts.employee.id, email: 'hijacked@example.test' } });
    expect(result.status).toBe(403);
    expect(errorCode(result)).toBe('DEMO_ACCOUNT_CREDENTIALS_LOCKED');
  });

  it('cannot change their password', async () => {
    const result = await call('updateEmployee', { token: adminToken, body: { id: accounts.employee.id, password: 'new-password-1' } });
    expect(result.status).toBe(403);
    expect(errorCode(result)).toBe('DEMO_ACCOUNT_CREDENTIALS_LOCKED');
    // The account still works: the demo page signs in with a custom token.
    await expect(signInAs(accounts.employee)).resolves.toBeTruthy();
  });

  it('cannot get a username (they only sign in through the demo page)', async () => {
    const result = await call('updateEmployee', { token: adminToken, body: { id: accounts.employee.id, username: 'lena.fischer' } });
    expect(result.status).toBe(403);
    expect(errorCode(result)).toBe('DEMO_ACCOUNT_CREDENTIALS_LOCKED');
  });

  it('can still be edited in other ways (the e-mail is allowed when it is unchanged)', async () => {
    const result = await call('updateEmployee', {
      token: adminToken,
      body: { id: accounts.employee.id, email: accounts.employee.email, position: 'Lead Designer' }
    });
    expect(result.status, result.text).toBe(200);
  });

  it('client accounts cannot change e-mail or password either', async () => {
    const email = await call('updateClient', { token: adminToken, body: { id: accounts.client.id, email: 'hijacked@example.test' } });
    expect(email.status).toBe(403);
    expect(errorCode(email)).toBe('DEMO_ACCOUNT_CREDENTIALS_LOCKED');
    const password = await call('updateClient', { token: adminToken, body: { id: accounts.client.id, password: 'new-password-1' } });
    expect(errorCode(password)).toBe('DEMO_ACCOUNT_CREDENTIALS_LOCKED');
  });

  it('cannot be deleted or disabled', async () => {
    const employee = await call('deleteEmployee', { token: adminToken, body: { id: accounts.employee.id } });
    expect(employee.status).toBe(403);
    expect(errorCode(employee)).toBe('DEMO_ACCOUNT_PROTECTED');
    const client = await call('deleteClient', { token: adminToken, body: { id: accounts.client.id } });
    expect(client.status).toBe(403);
    expect(errorCode(client)).toBe('DEMO_ACCOUNT_PROTECTED');
    // Still able to sign in.
    await expect(signInAs(accounts.client)).resolves.toBeTruthy();
  });

  it('keeps the demo administrator an administrator, even for another administrator', async () => {
    const result = await call('updateEmployee', { token: secondAdminToken, body: { id: accounts.admin.id, role: 'EMPLOYEE' } });
    expect(result.status).toBe(403);
    expect(errorCode(result)).toBe('DEMO_ADMIN_ROLE_LOCKED');
  });
});

describe('demo accounts have no usable password', () => {
  // The public passwords of earlier versions, plus a few obvious guesses: none of them may work any more.
  const retired = ['admin', 'employee', 'client'].map(word => `${word}123`);

  it.each([accounts.admin, accounts.employee, accounts.accountant, accounts.client])(
    'rejects every password for $email',
    async account => {
      for (const password of [...retired, 'password', 'demo']) {
        await expect(signIn(account.email, password), password).rejects.toThrow();
      }
    }
  );
});

describe('accounts created during the demo are ordinary accounts', () => {
  it('can be changed and deleted', async () => {
    const update = await call('updateEmployee', { token: adminToken, body: { id: secondAdminId, email: 'second.admin.renamed@example.test', password: 'another-pass-1' } });
    expect(update.status, update.text).toBe(200);
    const removal = await call('deleteEmployee', { token: adminToken, body: { id: secondAdminId } });
    expect(removal.status, removal.text).toBe(200);
  });
});

describe('storage cap of the demo', () => {
  function upload(sizeInBytes: number, name: string) {
    return call('uploadFile', {
      token: adminToken,
      body: { boardId: board.id, fileName: name, fileType: 'text/plain', fileData: Buffer.alloc(sizeInBytes, 'a').toString('base64') }
    });
  }

  it('rejects an upload that would exceed the total, and accepts one that fits', async () => {
    // Pretend the organization's boards already hold all but 50 bytes of the cap (the seeded images count too).
    const existing = await db.collection('files').get();
    const usedBytes = existing.docs.reduce((sum, file) => sum + (file.data().size as number), 0);
    await db.collection('files').doc('demo-cap-filler').set({
      boardId: board.id,
      size: DEMO_STORAGE_TOTAL_LIMIT_BYTES - usedBytes - 50,
      fileName: 'filler.bin'
    });

    const fits = await upload(20, 'fits.txt');
    expect(fits.status, fits.text).toBe(200);

    const tooLarge = await upload(100, 'too-large.txt');
    expect(tooLarge.status).toBe(413);
    expect(errorCode(tooLarge)).toBe('DEMO_STORAGE_LIMIT_REACHED');
    expect((tooLarge.body as { error: { params: { maxMb: number } } }).error.params.maxMb).toBe(DEMO_STORAGE_TOTAL_LIMIT_BYTES / (1024 * 1024));
  });
});
