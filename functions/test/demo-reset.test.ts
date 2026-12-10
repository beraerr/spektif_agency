import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runDemoReset } from '../src/demo-reset';
import { DEMO_ADMIN, DEMO_BOARDS, DEMO_CLIENTS, DEMO_EMPLOYEES } from '../src/seed/demo-data';
import { OrganizationNotEmptyError, seedOrganization, wipeOrganization } from '../src/seed/organization';
import { organizationId, projectId } from './helpers';

// The chat helpers use the default app, so this is the default app.
const app = getApps().find(existing => existing.name === '[DEFAULT]') ?? initializeApp({ projectId, storageBucket: `${projectId}.appspot.com` });
const db = getFirestore(app);
const auth = getAuth(app);
const storage = getStorage(app);
const bucket = storage.bucket();

const TIME_ZONE = 'Europe/Warsaw';
const demoIds = [DEMO_ADMIN, ...DEMO_EMPLOYEES, ...DEMO_CLIENTS].map(user => user.id);
const board = DEMO_BOARDS[0];

/** Documents of the organization, counted over the whole tree below its boards, users, clients and organization document. */
async function countTree(ref: FirebaseFirestore.DocumentReference): Promise<number> {
  let total = 1;
  for (const collection of await ref.listCollections()) {
    for (const doc of await collection.listDocuments()) total += await countTree(doc);
  }
  return total;
}

async function organizationDocumentCount(): Promise<number> {
  const roots: FirebaseFirestore.DocumentReference[] = [db.collection('organizations').doc(organizationId)];
  for (const name of ['boards', 'users', 'clients']) {
    roots.push(...(await db.collection(name).where('organizationId', '==', organizationId).get()).docs.map(doc => doc.ref));
  }
  const counts = await Promise.all(roots.map(countTree));
  return counts.reduce((sum, count) => sum + count, 0);
}

/** The Firestore triggers keep writing (channels, memberships) for a moment after a seed; wait until the count settles. */
async function settledDocumentCount(): Promise<number> {
  let previous = -1;
  let stableSince = Date.now();
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const current = await organizationDocumentCount();
    if (current !== previous) {
      previous = current;
      stableSince = Date.now();
    } else if (Date.now() - stableSince >= 3000) {
      return current;
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error('The document count of the organization did not settle');
}

const options = { reminderTimeZone: TIME_ZONE, reset: true };
const deps = () => ({ db, auth, storage, now: Date.now(), reminderTimeZone: TIME_ZONE });

async function addJunkInsideTheOrganization() {
  await db.collection('users').doc('junk-user').set({ organizationId, role: 'EMPLOYEE', name: 'Junk', surname: 'User' });
  await auth.createUser({ uid: 'junk-user', email: 'junk.user@example.test', password: 'junk-password' });
  await db.collection('boards').doc(board.id).collection('cards').doc('junk-card').set({ title: 'junk', organizationId });
  await db.collection('organizations').doc(organizationId).collection('activities').doc('junk-activity').set({ type: 'junk' });
  await db.collection('files').doc('junk-file').set({ boardId: board.id, size: 3, fileName: 'junk.txt' });
  await bucket.file(`boards/${board.id}/cards/junk-card/junk.txt`).save('junk');
}

async function addDataOutsideTheOrganization() {
  await db.collection('organizations').doc('other-org').set({ name: 'Other' });
  await db.collection('users').doc('outsider').set({ organizationId: 'other-org', role: 'EMPLOYEE' });
  await db.collection('boards').doc('outsider-board').set({ organizationId: 'other-org', members: [] });
  await db.collection('files').doc('outsider-file').set({ boardId: 'outsider-board', size: 1 });
  await auth.createUser({ uid: 'outsider', email: 'outsider@example.test', password: 'outsider-password' });
  await bucket.file('boards/outsider-board/cards/x/keep.txt').save('keep');
  await bucket.file('other/keep.txt').save('keep');
}

async function outsiderStillExists() {
  return {
    organization: (await db.collection('organizations').doc('other-org').get()).exists,
    user: (await db.collection('users').doc('outsider').get()).exists,
    board: (await db.collection('boards').doc('outsider-board').get()).exists,
    file: (await db.collection('files').doc('outsider-file').get()).exists,
    authUser: await auth.getUser('outsider').then(() => true, () => false),
    boardObject: (await bucket.file('boards/outsider-board/cards/x/keep.txt').exists())[0],
    otherObject: (await bucket.file('other/keep.txt').exists())[0]
  };
}

let seededCount: number;

beforeAll(async () => {
  await seedOrganization(db, auth, storage, Date.now(), options);
  seededCount = await settledDocumentCount();
});

// Let the Firestore triggers of the last seed finish: the next suite seeds again and must not race them.
afterAll(async () => {
  await settledDocumentCount();
});

describe('seedOrganization', () => {
  it('refuses to run on an organization that already has data unless reset is set', async () => {
    await db.collection('users').doc('guard-marker').set({ organizationId, role: 'EMPLOYEE' });
    try {
      await expect(seedOrganization(db, auth, storage, Date.now(), { ...options, reset: false }))
        .rejects.toBeInstanceOf(OrganizationNotEmptyError);
      // Nothing was wiped or rewritten.
      expect((await db.collection('users').doc('guard-marker').get()).exists).toBe(true);
    } finally {
      await db.collection('users').doc('guard-marker').delete();
    }
  });

  it('refuses when only the demo Auth users are left over', async () => {
    await wipeOrganization(db, auth, storage, organizationId, []);
    await auth.createUser({ uid: DEMO_ADMIN.id, email: DEMO_ADMIN.email, password: 'a-throwaway-test-password' });
    await expect(seedOrganization(db, auth, storage, Date.now(), { ...options, reset: false }))
      .rejects.toBeInstanceOf(OrganizationNotEmptyError);
  });

  it('seeds an empty organization without reset, and with reset replaces what is there', async () => {
    await wipeOrganization(db, auth, storage, organizationId, demoIds);
    expect((await db.collection('organizations').doc(organizationId).get()).exists).toBe(false);

    const first = await seedOrganization(db, auth, storage, Date.now(), { ...options, reset: false });
    expect(first.counts.boards).toBe(DEMO_BOARDS.length);

    await db.collection('users').doc('junk-user').set({ organizationId, role: 'EMPLOYEE' });
    await seedOrganization(db, auth, storage, Date.now(), options);
    expect((await db.collection('users').doc('junk-user').get()).exists).toBe(false);
    expect(await settledDocumentCount()).toBe(seededCount);
  });

  it('marks the seeded accounts as demo accounts', async () => {
    const users = await db.collection('users').where('organizationId', '==', organizationId).get();
    expect(users.size).toBe(demoIds.length);
    expect(users.docs.every(doc => doc.data().isDemo === true)).toBe(true);
  });

  it('marks exactly one entry account per demo role and puts isDemo into the custom claims', async () => {
    for (const role of ['admin', 'employee', 'accountant', 'client']) {
      const entries = await db.collection('users').where('isDemo', '==', true).where('demoEntry', '==', role).get();
      expect(entries.size, role).toBe(1);
    }
    const claims = (await auth.getUser(DEMO_ADMIN.id)).customClaims;
    expect(claims).toMatchObject({ role: 'admin', organizationId, isDemo: true });
  });
});

describe('runDemoReset', () => {
  it('does nothing when DEMO_MODE is not true', async () => {
    await addJunkInsideTheOrganization();
    await addDataOutsideTheOrganization();
    const before = await organizationDocumentCount();

    const result = await runDemoReset(false, deps());

    expect(result).toEqual({ ran: false });
    expect(await organizationDocumentCount()).toBe(before);
    expect((await db.collection('users').doc('junk-user').get()).exists).toBe(true);
    expect((await bucket.file(`boards/${board.id}/cards/junk-card/junk.txt`).exists())[0]).toBe(true);
    await expect(auth.getUser('junk-user')).resolves.toBeTruthy();
  });

  it('leaves exactly the seeded data when DEMO_MODE is true, and nothing outside the organization changes', async () => {
    const result = await runDemoReset(true, deps());

    expect(result.ran).toBe(true);
    expect(result.counts?.boards).toBe(DEMO_BOARDS.length);
    expect(await settledDocumentCount()).toBe(seededCount);

    // Everything the junk consisted of is gone ...
    expect((await db.collection('users').doc('junk-user').get()).exists).toBe(false);
    expect((await db.collection('boards').doc(board.id).collection('cards').doc('junk-card').get()).exists).toBe(false);
    expect((await db.collection('organizations').doc(organizationId).collection('activities').doc('junk-activity').get()).exists).toBe(false);
    expect((await db.collection('files').doc('junk-file').get()).exists).toBe(false);
    expect((await bucket.file(`boards/${board.id}/cards/junk-card/junk.txt`).exists())[0]).toBe(false);
    await expect(auth.getUser('junk-user')).rejects.toMatchObject({ code: 'auth/user-not-found' });

    // ... the demo accounts exist again ...
    for (const id of demoIds) {
      await expect(auth.getUser(id)).resolves.toMatchObject({ uid: id });
    }

    // ... and the data of another organization was not touched.
    expect(await outsiderStillExists()).toEqual({
      organization: true, user: true, board: true, file: true, authUser: true, boardObject: true, otherObject: true
    });
  });

  it('revokes the sessions of the demo accounts', async () => {
    const before = Date.now() - 5000;
    await runDemoReset(true, deps());
    const user = await auth.getUser(DEMO_ADMIN.id);
    expect(new Date(user.tokensValidAfterTime ?? 0).getTime()).toBeGreaterThan(before);
  });
});
