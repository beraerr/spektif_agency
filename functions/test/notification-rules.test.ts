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

// Users of the rules tests. Nothing here touches the seeded demo data.
const OWNER = { uid: 'notification-rules-owner' };
const OTHER = { uid: 'notification-rules-other' };
const ADMIN = { uid: 'notification-rules-admin' };
const CLIENT = { uid: 'notification-rules-client' };

const UNREAD = 'notification-unread';
const READ = 'notification-read';

function contextOf(user: { uid: string }, role: string) {
  return environment.authenticatedContext(user.uid, { role, organizationId, level: 'staff' }).firestore();
}
const owner = () => contextOf(OWNER, 'employee');
const other = () => contextOf(OTHER, 'employee');
const admin = () => contextOf(ADMIN, 'admin');
const client = () => contextOf(CLIENT, 'client');

const notificationsOf = (db: Db, userId = OWNER.uid) => db.collection(`users/${userId}/notifications`);
const notification = (db: Db, id = UNREAD) => notificationsOf(db).doc(id);

function validNotification(): Record<string, unknown> {
  return {
    type: 'card_comment',
    organizationId,
    boardId: 'board-1',
    boardTitle: 'Board',
    cardId: 'card-1',
    cardTitle: 'Card',
    actorId: OTHER.uid,
    actorName: 'Other Person',
    commentId: 'comment-1',
    commentPreview: 'Looks good',
    dueDate: null,
    createdAt: Timestamp.now(),
    readAt: null
  };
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
    await db.doc(`users/${OWNER.uid}/notifications/${UNREAD}`).set(validNotification());
    await db.doc(`users/${OWNER.uid}/notifications/${READ}`).set({ ...validNotification(), readAt: Timestamp.now() });
  });
});

afterAll(async () => {
  await environment.cleanup();
});

describe('notification rules: reading', () => {
  it('lets the owner get a notification and list their own', async () => {
    await assertSucceeds(notification(owner()).get());
    await assertSucceeds(notificationsOf(owner()).orderBy('createdAt', 'desc').limit(30).get());
  });

  it('lets the owner list only their unread notifications (the badge query)', async () => {
    const unread = await assertSucceeds(notificationsOf(owner()).where('readAt', '==', null).limit(10).get());
    expect(unread.docs.map(doc => doc.id)).toEqual([UNREAD]);
  });

  it('denies another staff member', async () => {
    await assertFails(notification(other()).get());
    await assertFails(notificationsOf(other()).orderBy('createdAt', 'desc').limit(30).get());
    await assertFails(notificationsOf(other()).where('readAt', '==', null).limit(10).get());
  });

  it('denies an administrator', async () => {
    await assertFails(notification(admin()).get());
    await assertFails(notificationsOf(admin()).get());
  });

  it('denies a client', async () => {
    await assertFails(notification(client()).get());
    await assertFails(notificationsOf(client()).get());
  });

  it('denies anonymous users', async () => {
    const anonymous = environment.unauthenticatedContext().firestore();
    await assertFails(notification(anonymous).get());
    await assertFails(notificationsOf(anonymous).get());
  });
});

describe('notification rules: marking as read', () => {
  it('lets the owner set readAt to the server time', async () => {
    await assertSucceeds(notification(owner()).update({ readAt: serverTimestamp() }));
  });

  it('denies setting readAt to any other value', async () => {
    await assertFails(notification(owner(), READ).update({ readAt: Timestamp.fromMillis(0) }));
    await assertFails(notification(owner(), READ).update({ readAt: Timestamp.now() }));
    await assertFails(notification(owner(), READ).update({ readAt: null }));
  });

  it('denies changing any field other than readAt', async () => {
    await assertFails(notification(owner(), READ).update({ cardTitle: 'Changed' }));
    await assertFails(notification(owner(), READ).update({ type: 'comment_mention' }));
    await assertFails(notification(owner(), READ).update({ createdAt: serverTimestamp() }));
    await assertFails(notification(owner(), READ).update({ readAt: serverTimestamp(), cardTitle: 'Changed' }));
    await assertFails(notification(owner(), READ).update({ extra: 'field' }));
  });

  it('denies everybody else, including administrators and clients', async () => {
    await assertFails(notification(other(), READ).update({ readAt: serverTimestamp() }));
    await assertFails(notification(admin(), READ).update({ readAt: serverTimestamp() }));
    await assertFails(notification(client(), READ).update({ readAt: serverTimestamp() }));
  });
});

describe('notification rules: creating and deleting', () => {
  it('denies creating a notification, for the owner and for others', async () => {
    await assertFails(notificationsOf(owner()).doc('forged').set(validNotification()));
    await assertFails(notificationsOf(owner()).add(validNotification()));
    await assertFails(notificationsOf(other(), OWNER.uid).doc('forged').set(validNotification()));
    await assertFails(notificationsOf(admin(), OWNER.uid).doc('forged').set(validNotification()));
  });

  it('denies deleting a notification', async () => {
    await assertFails(notification(owner(), READ).delete());
    await assertFails(notification(admin(), READ).delete());
  });
});
