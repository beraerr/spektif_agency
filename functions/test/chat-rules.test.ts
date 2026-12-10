import { readFileSync } from 'fs';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';
import { organizationId, projectId } from './helpers';

type Db = firebase.firestore.Firestore;
const Timestamp = firebase.firestore.Timestamp;
const serverTimestamp = () => firebase.firestore.FieldValue.serverTimestamp();

const [firestoreHost, firestorePort] = (process.env.FIRESTORE_EMULATOR_HOST ?? '').split(':');
let environment: RulesTestEnvironment;

// Users of the rules tests. Their documents are written below; nothing here touches the seeded demo data.
const STAFF_A = { uid: 'rules-staff-a', name: 'Alice', surname: 'Anders' };
const STAFF_B = { uid: 'rules-staff-b', name: 'Ben', surname: 'Baker' };
const OUTSIDER = { uid: 'rules-outsider', name: 'Olga', surname: 'Outsider' };
const CLIENT = { uid: 'rules-client', name: 'Client Company', surname: '' };

const CHANNELS = {
  general: 'rules-general',
  board: 'rules-board',
  client: 'rules-client-channel',
  readOnly: 'rules-readonly'
};

const channelPath = (channelId: string) => `organizations/${organizationId}/channels/${channelId}`;

function contextOf(user: { uid: string }, role: string, organization = organizationId) {
  return environment.authenticatedContext(user.uid, { role, organizationId: organization, level: 'staff' }).firestore();
}
const staffA = () => contextOf(STAFF_A, 'employee');
const staffB = () => contextOf(STAFF_B, 'employee');
const outsider = () => contextOf(OUTSIDER, 'employee');
const client = () => contextOf(CLIENT, 'client');

const messagesOf = (db: Db, channelId: string) =>
  db.collection(`${channelPath(channelId)}/messages`);

/** A valid message of the given sender; individual tests change one thing at a time. */
function validMessage(user: { uid: string; name: string; surname: string }, text = 'Hello team') {
  return {
    senderId: user.uid,
    senderName: user.surname ? `${user.name} ${user.surname}` : user.name,
    text,
    createdAt: serverTimestamp(),
    deleted: false
  };
}

async function seedMessage(id: string, data: Record<string, unknown>) {
  await environment.withSecurityRulesDisabled(async context => {
    await context.firestore().doc(`${channelPath(CHANNELS.board)}/messages/${id}`).set(data);
  });
}

beforeAll(async () => {
  if (!firestoreHost || !firestorePort) {
    throw new Error('FIRESTORE_EMULATOR_HOST is not set. Run the tests through "npm run test:functions".');
  }
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: firestoreHost,
      port: Number(firestorePort),
      rules: readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8')
    }
  });
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    for (const user of [STAFF_A, STAFF_B, OUTSIDER, CLIENT]) {
      await db.doc(`users/${user.uid}`).set({ name: user.name, ...(user.surname ? { surname: user.surname } : {}), organizationId });
    }
    const base = { createdAt: Timestamp.now(), lastMessage: null, readOnly: false, name: 'Channel' };
    await db.doc(channelPath(CHANNELS.general)).set({ ...base, type: 'general', memberIds: [STAFF_A.uid, STAFF_B.uid] });
    await db.doc(channelPath(CHANNELS.board)).set({ ...base, type: 'board', boardId: 'b1', memberIds: [STAFF_A.uid, STAFF_B.uid] });
    await db.doc(channelPath(CHANNELS.client)).set({ ...base, type: 'client', clientId: CLIENT.uid, memberIds: [STAFF_A.uid, CLIENT.uid] });
    await db.doc(channelPath(CHANNELS.readOnly)).set({ ...base, type: 'board', memberIds: [STAFF_A.uid], readOnly: true });
  });
});

afterAll(async () => {
  await environment.cleanup();
});

describe('chat rules: reading', () => {
  it('lets a member read the channel and list their channels', async () => {
    await assertSucceeds(staffA().doc(channelPath(CHANNELS.board)).get());
    await assertSucceeds(staffA().collection(`organizations/${organizationId}/channels`)
      .where('memberIds', 'array-contains', STAFF_A.uid).get());
  });

  it('denies a channel list query that does not filter by the caller', async () => {
    await assertFails(staffA().collection(`organizations/${organizationId}/channels`).get());
  });

  it('denies a non-member the channel and its messages', async () => {
    await assertFails(outsider().doc(channelPath(CHANNELS.board)).get());
    await assertFails(messagesOf(outsider(), CHANNELS.board).get());
  });

  it('denies a member of another organization', async () => {
    const foreign = contextOf(STAFF_A, 'employee', 'another-organization');
    await assertFails(foreign.doc(channelPath(CHANNELS.board)).get());
    await assertFails(messagesOf(foreign, CHANNELS.board).get());
  });

  it('denies a client the board and the general channel', async () => {
    await assertFails(client().doc(channelPath(CHANNELS.board)).get());
    await assertFails(client().doc(channelPath(CHANNELS.general)).get());
    await assertFails(messagesOf(client(), CHANNELS.board).get());
    await assertFails(messagesOf(client(), CHANNELS.general).get());
  });

  it('denies a client a board channel even when the client is listed as a member', async () => {
    await environment.withSecurityRulesDisabled(async context => {
      await context.firestore().doc(channelPath('rules-tampered')).set({
        type: 'board', name: 'Tampered', memberIds: [CLIENT.uid], readOnly: false, lastMessage: null, createdAt: Timestamp.now()
      });
    });
    await assertFails(client().doc(channelPath('rules-tampered')).get());
  });

  it('lets a client read its own client channel', async () => {
    await assertSucceeds(client().doc(channelPath(CHANNELS.client)).get());
    await assertSucceeds(messagesOf(client(), CHANNELS.client).get());
  });

  describe('a client listing its channels (the demo client sign-in via custom token)', () => {
    const channels = () => client().collection(`organizations/${organizationId}/channels`);

    it('is denied when the query only filters by membership: the rules cannot prove every result is a client channel', async () => {
      await assertFails(channels().where('memberIds', 'array-contains', CLIENT.uid).get());
    });

    it('is allowed when the query also filters by type "client", and returns exactly the client channel', async () => {
      const snapshot = await assertSucceeds(
        channels().where('memberIds', 'array-contains', CLIENT.uid).where('type', '==', 'client').get()
      );
      expect(snapshot.docs.map(doc => doc.id)).toEqual([CHANNELS.client]);
    });

    it('does not let a client list channels of another type', async () => {
      await assertFails(channels().where('memberIds', 'array-contains', CLIENT.uid).where('type', '==', 'board').get());
    });
  });

  it('denies every channel write from the browser', async () => {
    await assertFails(staffA().doc(channelPath(CHANNELS.board)).update({ memberIds: [STAFF_A.uid, OUTSIDER.uid] }));
    await assertFails(staffA().doc(channelPath('rules-new')).set({ type: 'general', memberIds: [STAFF_A.uid], readOnly: false }));
    await assertFails(staffA().doc(channelPath(CHANNELS.board)).delete());
  });
});

describe('chat rules: sending', () => {
  it('lets a member send a message', async () => {
    await assertSucceeds(messagesOf(staffA(), CHANNELS.board).add(validMessage(STAFF_A)));
  });

  it('lets a client send in its client channel', async () => {
    await assertSucceeds(messagesOf(client(), CHANNELS.client).add(validMessage(CLIENT)));
  });

  it('denies a non-member', async () => {
    await assertFails(messagesOf(outsider(), CHANNELS.board).add(validMessage(OUTSIDER)));
  });

  it('denies a client in a board or general channel', async () => {
    await assertFails(messagesOf(client(), CHANNELS.board).add(validMessage(CLIENT)));
    await assertFails(messagesOf(client(), CHANNELS.general).add(validMessage(CLIENT)));
  });

  it('denies a spoofed senderId', async () => {
    await assertFails(messagesOf(staffA(), CHANNELS.board).add({ ...validMessage(STAFF_A), senderId: STAFF_B.uid }));
  });

  it('denies a spoofed senderName', async () => {
    await assertFails(messagesOf(staffA(), CHANNELS.board).add({ ...validMessage(STAFF_A), senderName: 'Ben Baker' }));
  });

  it('denies extra fields', async () => {
    await assertFails(messagesOf(staffA(), CHANNELS.board).add({ ...validMessage(STAFF_A), pinned: true }));
    await assertFails(messagesOf(staffA(), CHANNELS.board).add({ ...validMessage(STAFF_A), editedAt: serverTimestamp() }));
  });

  it('denies missing fields', async () => {
    const { deleted: _deleted, ...withoutDeleted } = validMessage(STAFF_A);
    await assertFails(messagesOf(staffA(), CHANNELS.board).add(withoutDeleted));
  });

  it('denies a client-chosen timestamp', async () => {
    await assertFails(messagesOf(staffA(), CHANNELS.board).add({ ...validMessage(STAFF_A), createdAt: Timestamp.fromMillis(Date.now() - 3_600_000) }));
  });

  it('denies empty, untrimmed, too long and non-string texts', async () => {
    for (const text of ['', '   ', ' padded ', 'x'.repeat(4001), 42]) {
      await assertFails(messagesOf(staffA(), CHANNELS.board).add({ ...validMessage(STAFF_A), text }));
    }
    await assertSucceeds(messagesOf(staffA(), CHANNELS.board).add(validMessage(STAFF_A, 'x'.repeat(4000))));
  });

  it('denies a message that is already deleted', async () => {
    await assertFails(messagesOf(staffA(), CHANNELS.board).add({ ...validMessage(STAFF_A), deleted: true }));
  });

  it('denies sending to a read-only channel', async () => {
    await assertFails(messagesOf(staffA(), CHANNELS.readOnly).add(validMessage(STAFF_A)));
  });
});

describe('chat rules: editing and deleting', () => {
  const recent = () => Timestamp.fromMillis(Date.now() - 60_000);
  const old = () => Timestamp.fromMillis(Date.now() - 16 * 60_000);

  it('lets the sender edit the text within 15 minutes', async () => {
    await seedMessage('edit-ok', { ...validMessage(STAFF_A), createdAt: recent() });
    await assertSucceeds(staffA().doc(`${channelPath(CHANNELS.board)}/messages/edit-ok`).update({ text: 'Fixed', editedAt: serverTimestamp() }));
  });

  it('lets the sender soft-delete within 15 minutes', async () => {
    await seedMessage('delete-ok', { ...validMessage(STAFF_A), createdAt: recent() });
    await assertSucceeds(staffA().doc(`${channelPath(CHANNELS.board)}/messages/delete-ok`).update({ deleted: true }));
  });

  it("denies editing someone else's message", async () => {
    await seedMessage('foreign', { ...validMessage(STAFF_A), createdAt: recent() });
    await assertFails(staffB().doc(`${channelPath(CHANNELS.board)}/messages/foreign`).update({ text: 'Hijacked', editedAt: serverTimestamp() }));
    await assertFails(staffB().doc(`${channelPath(CHANNELS.board)}/messages/foreign`).update({ deleted: true }));
  });

  it('denies editing after 15 minutes', async () => {
    await seedMessage('too-late', { ...validMessage(STAFF_A), createdAt: old() });
    await assertFails(staffA().doc(`${channelPath(CHANNELS.board)}/messages/too-late`).update({ text: 'Late', editedAt: serverTimestamp() }));
  });

  it('denies changing the sender, the timestamp or the name', async () => {
    await seedMessage('immutable', { ...validMessage(STAFF_A), createdAt: recent() });
    const ref = staffA().doc(`${channelPath(CHANNELS.board)}/messages/immutable`);
    await assertFails(ref.update({ senderId: STAFF_B.uid }));
    await assertFails(ref.update({ senderName: 'Ben Baker' }));
    await assertFails(ref.update({ createdAt: serverTimestamp() }));
  });

  it('denies an edit that does not stamp editedAt or changes extra fields', async () => {
    await seedMessage('stamp', { ...validMessage(STAFF_A), createdAt: recent() });
    const ref = staffA().doc(`${channelPath(CHANNELS.board)}/messages/stamp`);
    await assertFails(ref.update({ text: 'No stamp' }));
    await assertFails(ref.update({ text: 'Extra', editedAt: serverTimestamp(), pinned: true }));
  });

  it('denies editing or restoring a deleted message', async () => {
    await seedMessage('gone', { ...validMessage(STAFF_A), createdAt: recent(), deleted: true });
    const ref = staffA().doc(`${channelPath(CHANNELS.board)}/messages/gone`);
    await assertFails(ref.update({ text: 'Back', editedAt: serverTimestamp() }));
    await assertFails(ref.update({ deleted: false }));
  });

  it('denies deleting a message document', async () => {
    await seedMessage('hard-delete', { ...validMessage(STAFF_A), createdAt: recent() });
    await assertFails(staffA().doc(`${channelPath(CHANNELS.board)}/messages/hard-delete`).delete());
  });
});

describe('chat rules: read markers and typing', () => {
  const readsOf = (db: Db, channelId: string, uid: string) =>
    db.doc(`${channelPath(channelId)}/reads/${uid}`);
  const typingOf = (db: Db, channelId: string, uid: string) =>
    db.doc(`${channelPath(channelId)}/typing/${uid}`);

  it('lets a member write and read their own read marker', async () => {
    await assertSucceeds(readsOf(staffA(), CHANNELS.board, STAFF_A.uid).set({ lastReadAt: serverTimestamp() }));
    await assertSucceeds(readsOf(staffA(), CHANNELS.board, STAFF_A.uid).get());
  });

  it("denies writing or reading someone else's read marker", async () => {
    await assertFails(readsOf(staffA(), CHANNELS.board, STAFF_B.uid).set({ lastReadAt: serverTimestamp() }));
    await assertFails(readsOf(staffA(), CHANNELS.board, STAFF_B.uid).get());
  });

  it('denies a read marker with a client-chosen time or extra fields', async () => {
    await assertFails(readsOf(staffA(), CHANNELS.board, STAFF_A.uid).set({ lastReadAt: Timestamp.fromMillis(0) }));
    await assertFails(readsOf(staffA(), CHANNELS.board, STAFF_A.uid).set({ lastReadAt: serverTimestamp(), extra: 1 }));
  });

  it('denies a read marker in a channel the user is not a member of', async () => {
    await assertFails(readsOf(outsider(), CHANNELS.board, OUTSIDER.uid).set({ lastReadAt: serverTimestamp() }));
    await assertFails(readsOf(client(), CHANNELS.board, CLIENT.uid).set({ lastReadAt: serverTimestamp() }));
  });

  it('lets a member write their own typing marker and read the others', async () => {
    const until = () => Timestamp.fromMillis(Date.now() + 5000);
    await assertSucceeds(typingOf(staffA(), CHANNELS.board, STAFF_A.uid).set({ until: until(), name: 'Alice Anders' }));
    await assertSucceeds(staffB().collection(`${channelPath(CHANNELS.board)}/typing`).get());
  });

  it("denies someone else's typing marker, a far-future one and a wrong name", async () => {
    const until = () => Timestamp.fromMillis(Date.now() + 5000);
    await assertFails(typingOf(staffA(), CHANNELS.board, STAFF_B.uid).set({ until: until(), name: 'Ben Baker' }));
    await assertFails(typingOf(staffA(), CHANNELS.board, STAFF_A.uid).set({ until: Timestamp.fromMillis(Date.now() + 3_600_000), name: 'Alice Anders' }));
    await assertFails(typingOf(staffA(), CHANNELS.board, STAFF_A.uid).set({ until: until(), name: 'Ben Baker' }));
  });

  it('denies typing and reading typing by non-members', async () => {
    await assertFails(typingOf(outsider(), CHANNELS.board, OUTSIDER.uid).set({ until: Timestamp.fromMillis(Date.now() + 5000), name: 'Olga Outsider' }));
    await assertFails(outsider().collection(`${channelPath(CHANNELS.board)}/typing`).get());
  });
});
