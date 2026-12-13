import { readFileSync } from 'fs';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';
import { organizationId, projectId } from './helpers';

type Db = firebase.firestore.Firestore;
const Timestamp = firebase.firestore.Timestamp;

const [firestoreHost, firestorePort] = (process.env.FIRESTORE_EMULATOR_HOST ?? '').split(':');
let environment: RulesTestEnvironment;

// Users of the rules tests. Nothing here touches the seeded demo data.
const ADMIN = { uid: 'board-rules-admin' };
const MEMBER = { uid: 'board-rules-member' };
const NON_MEMBER = { uid: 'board-rules-non-member' };
const ACCOUNTANT = { uid: 'board-rules-accountant' };
const CLIENT = { uid: 'board-rules-client' };
const FOREIGN = { uid: 'board-rules-foreign' };
const FOREIGN_ORGANIZATION = 'board-rules-other-organization';

const BOARDS = {
  open: 'board-rules-open',
  deleted: 'board-rules-deleted',
  noFlag: 'board-rules-no-deleted-field',
  foreign: 'board-rules-foreign'
};
const LIST_ID = 'list-1';
const CARD_ID = 'card-1';
const COMMENT_ID = 'comment-1';
const ITEM_ID = 'item-1';

function contextOf(user: { uid: string }, role: string, organization = organizationId) {
  return environment.authenticatedContext(user.uid, { role, organizationId: organization, level: 'staff' }).firestore();
}
const admin = () => contextOf(ADMIN, 'admin');
const member = () => contextOf(MEMBER, 'employee');
const nonMember = () => contextOf(NON_MEMBER, 'employee');
const accountant = () => contextOf(ACCOUNTANT, 'accountant');
const client = () => contextOf(CLIENT, 'client');
const foreign = () => contextOf(FOREIGN, 'admin', FOREIGN_ORGANIZATION);

const boardRef = (db: Db, boardId: string) => db.doc(`boards/${boardId}`);
const listsOf = (db: Db, boardId: string) => db.collection(`boards/${boardId}/lists`);
const cardsOf = (db: Db, boardId: string) => db.collection(`boards/${boardId}/cards`);
const itemsOf = (db: Db, boardId: string) => db.collection(`boards/${boardId}/calendarItems`);
const commentsOf = (db: Db, boardId: string) => db.collection(`boards/${boardId}/cards/${CARD_ID}/comments`);

async function writeBoard(db: Db, boardId: string, board: Record<string, unknown>) {
  await db.doc(`boards/${boardId}`).set(board);
  await db.doc(`boards/${boardId}/lists/${LIST_ID}`).set({ title: 'To do', position: 0, isDone: false });
  await db.doc(`boards/${boardId}/cards/${CARD_ID}`).set({
    title: 'Card', listId: LIST_ID, position: 0, archived: false, memberIds: [], scopes: [], organizationId: board.organizationId
  });
  await db.doc(`boards/${boardId}/calendarItems/${ITEM_ID}`).set({
    title: 'Shoot day', date: '2026-03-14', type: 'event', completed: false, organizationId: board.organizationId, createdBy: MEMBER.uid
  });
  await db.doc(`boards/${boardId}/cards/${CARD_ID}/comments/${COMMENT_ID}`).set({
    text: 'Hello', authorId: MEMBER.uid, createdAt: Timestamp.now(), visibleToClient: false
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
    // The client is listed as a member on purpose: the role, not the list, must keep it out.
    const members = [MEMBER.uid, ACCOUNTANT.uid, CLIENT.uid];
    await writeBoard(db, BOARDS.open, { title: 'Open board', organizationId, members, deleted: false });
    await writeBoard(db, BOARDS.deleted, { title: 'Deleted board', organizationId, members, deleted: true });
    await writeBoard(db, BOARDS.noFlag, { title: 'Board without deleted field', organizationId, members });
    await writeBoard(db, BOARDS.foreign, {
      title: 'Board of another organization', organizationId: FOREIGN_ORGANIZATION, members: [MEMBER.uid]
    });
  });
});

afterAll(async () => {
  await environment.cleanup();
});

/** Reads the board, its lists and cards (plain and filtered queries), and the comments of its card. */
async function assertReadsEverything(db: Db, boardId: string) {
  await assertSucceeds(boardRef(db, boardId).get());
  await assertSucceeds(listsOf(db, boardId).orderBy('position').get());
  await assertSucceeds(listsOf(db, boardId).doc(LIST_ID).get());
  await assertSucceeds(cardsOf(db, boardId).get());
  await assertSucceeds(cardsOf(db, boardId).where('archived', '==', false).get());
  await assertSucceeds(cardsOf(db, boardId).doc(CARD_ID).get());
  await assertSucceeds(commentsOf(db, boardId).orderBy('createdAt').get());
  await assertSucceeds(commentsOf(db, boardId).doc(COMMENT_ID).get());
  await assertSucceeds(itemsOf(db, boardId).get());
  await assertSucceeds(itemsOf(db, boardId).orderBy('date').get());
  await assertSucceeds(itemsOf(db, boardId).doc(ITEM_ID).get());
}

async function assertReadsNothing(db: Db, boardId: string) {
  await assertFails(boardRef(db, boardId).get());
  await assertFails(listsOf(db, boardId).orderBy('position').get());
  await assertFails(listsOf(db, boardId).doc(LIST_ID).get());
  await assertFails(cardsOf(db, boardId).get());
  await assertFails(cardsOf(db, boardId).where('archived', '==', false).get());
  await assertFails(cardsOf(db, boardId).doc(CARD_ID).get());
  await assertFails(commentsOf(db, boardId).orderBy('createdAt').get());
  await assertFails(commentsOf(db, boardId).doc(COMMENT_ID).get());
  await assertFails(itemsOf(db, boardId).get());
  await assertFails(itemsOf(db, boardId).orderBy('date').get());
  await assertFails(itemsOf(db, boardId).doc(ITEM_ID).get());
}

describe('board rules: reading', () => {
  it('lets an admin of the organization read a board they are not listed on', async () => {
    await assertReadsEverything(admin(), BOARDS.open);
  });

  it('lets a staff member in members read the board, lists, cards and comments', async () => {
    await assertReadsEverything(member(), BOARDS.open);
  });

  it('lets an accountant in members read the board', async () => {
    await assertReadsEverything(accountant(), BOARDS.open);
  });

  it('treats a board without a deleted field as not deleted', async () => {
    await assertReadsEverything(admin(), BOARDS.noFlag);
    await assertReadsEverything(member(), BOARDS.noFlag);
  });

  it('denies a staff member who is not in members', async () => {
    await assertReadsNothing(nonMember(), BOARDS.open);
  });

  it('denies a client, even one listed in members', async () => {
    await assertReadsNothing(client(), BOARDS.open);
  });

  it('denies staff of another organization, even an admin or a listed member', async () => {
    await assertReadsNothing(foreign(), BOARDS.open);
    await assertReadsNothing(contextOf(MEMBER, 'employee', FOREIGN_ORGANIZATION), BOARDS.open);
  });

  it('denies the board of another organization to its own-organization admin', async () => {
    await assertReadsNothing(admin(), BOARDS.foreign);
    await assertReadsNothing(member(), BOARDS.foreign);
  });

  it('denies a deleted board to an admin and to a member', async () => {
    await assertReadsNothing(admin(), BOARDS.deleted);
    await assertReadsNothing(member(), BOARDS.deleted);
  });

  it('denies a user without a known role and anonymous users', async () => {
    const unknownRole = environment.authenticatedContext(MEMBER.uid, { organizationId }).firestore();
    await assertReadsNothing(unknownRole, BOARDS.open);
    await assertReadsNothing(environment.unauthenticatedContext().firestore(), BOARDS.open);
  });

  it('denies a board that does not exist', async () => {
    await assertFails(boardRef(admin(), 'board-rules-missing').get());
    await assertFails(listsOf(admin(), 'board-rules-missing').get());
  });
});

describe('board rules: list queries of the live boards list', () => {
  const boardsOf = (db: Db) => db.collection('boards');
  // The exact queries of apps/web/src/lib/board-realtime.ts.
  const adminQuery = (db: Db, organization = organizationId) =>
    boardsOf(db).where('organizationId', '==', organization).where('deleted', '==', false);
  const memberQuery = (db: Db, uid: string, organization = organizationId) =>
    boardsOf(db)
      .where('members', 'array-contains', uid)
      .where('organizationId', '==', organization)
      .where('deleted', '==', false);

  it('lets an admin list the boards of the organization', async () => {
    const snapshot = await assertSucceeds(adminQuery(admin()).get());
    expect(snapshot.docs.map(doc => doc.id)).toEqual([BOARDS.open]);
  });

  it('lets staff list the boards they are a member of', async () => {
    const snapshot = await assertSucceeds(memberQuery(member(), MEMBER.uid).get());
    expect(snapshot.docs.map(doc => doc.id)).toEqual([BOARDS.open]);
    await assertSucceeds(memberQuery(accountant(), ACCOUNTANT.uid).get());
  });

  it('answers a member query of staff without boards with an empty list', async () => {
    const snapshot = await assertSucceeds(memberQuery(nonMember(), NON_MEMBER.uid).get());
    expect(snapshot.empty).toBe(true);
  });

  it('denies a member query that does not filter on the own user id', async () => {
    await assertFails(memberQuery(nonMember(), MEMBER.uid).get());
    await assertFails(boardsOf(nonMember()).where('organizationId', '==', organizationId).where('deleted', '==', false).get());
  });

  it('denies a list query without the organization filter', async () => {
    await assertFails(boardsOf(admin()).where('deleted', '==', false).get());
    await assertFails(boardsOf(admin()).get());
  });

  it('denies list queries to clients, other organizations and anonymous users', async () => {
    await assertFails(memberQuery(client(), CLIENT.uid).get());
    await assertFails(adminQuery(client()).get());
    await assertFails(adminQuery(foreign(), organizationId).get());
    await assertFails(adminQuery(admin(), FOREIGN_ORGANIZATION).get());
    await assertFails(adminQuery(environment.unauthenticatedContext().firestore()).get());
  });
});

describe('board rules: writing', () => {
  const users: [string, () => Db][] = [
    ['admin', admin],
    ['member', member],
    ['client', client]
  ];

  for (const [name, db] of users) {
    it(`denies every write to the board, lists, cards and comments for a ${name}`, async () => {
      const listPath = `boards/${BOARDS.open}/lists`;
      const cardPath = `boards/${BOARDS.open}/cards`;
      const commentPath = `${cardPath}/${CARD_ID}/comments`;

      await assertFails(db().doc('boards/board-rules-new').set({ title: 'New', organizationId, members: [] }));
      await assertFails(boardRef(db(), BOARDS.open).update({ title: 'Changed' }));
      await assertFails(boardRef(db(), BOARDS.open).delete());

      await assertFails(db().doc(`${listPath}/list-new`).set({ title: 'New', position: 1 }));
      await assertFails(db().doc(`${listPath}/${LIST_ID}`).update({ title: 'Changed' }));
      await assertFails(db().doc(`${listPath}/${LIST_ID}`).delete());

      await assertFails(db().doc(`${cardPath}/card-new`).set({ title: 'New', listId: LIST_ID, archived: false }));
      await assertFails(db().doc(`${cardPath}/${CARD_ID}`).update({ title: 'Changed' }));
      await assertFails(db().doc(`${cardPath}/${CARD_ID}`).update({ amount: 100, currency: 'EUR' }));
      await assertFails(db().doc(`${cardPath}/${CARD_ID}`).delete());

      await assertFails(db().doc(`${commentPath}/comment-new`).set({ text: 'New', authorId: 'someone' }));
      await assertFails(db().doc(`${commentPath}/${COMMENT_ID}`).update({ text: 'Changed' }));
      await assertFails(db().doc(`${commentPath}/${COMMENT_ID}`).delete());

      const itemPath = `boards/${BOARDS.open}/calendarItems`;
      await assertFails(db().doc(`${itemPath}/item-new`).set({ title: 'New', date: '2026-03-15', type: 'note', createdBy: 'someone' }));
      await assertFails(db().doc(`${itemPath}/${ITEM_ID}`).update({ title: 'Changed' }));
      await assertFails(db().doc(`${itemPath}/${ITEM_ID}`).delete());
    });
  }
});

describe('board rules: client-visible comments', () => {
  const CLIENT_CARD = 'client-member-card';
  const FOREIGN_CARD = 'other-client-card';
  const ADMIN_CARD = 'admin-card';
  const VISIBLE = 'visible-comment';
  const HIDDEN = 'hidden-comment';
  const FOREIGN_COMMENT = 'foreign-visible';
  const ADMIN_COMMENT = 'admin-visible';

  beforeAll(async () => {
    await environment.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      const boardPath = `boards/${BOARDS.open}`;
      await db.doc(`${boardPath}/cards/${CLIENT_CARD}`).set({
        title: 'Client card',
        listId: LIST_ID,
        position: 1,
        archived: false,
        memberIds: [CLIENT.uid, MEMBER.uid],
        scopes: [],
        organizationId
      });
      await db.doc(`${boardPath}/cards/${CLIENT_CARD}/comments/${VISIBLE}`).set({
        text: 'Client may see this',
        authorId: MEMBER.uid,
        createdAt: Timestamp.now(),
        visibleToClient: true
      });
      await db.doc(`${boardPath}/cards/${CLIENT_CARD}/comments/${HIDDEN}`).set({
        text: 'Internal only',
        authorId: MEMBER.uid,
        createdAt: Timestamp.now(),
        visibleToClient: false
      });
      await db.doc(`${boardPath}/cards/${FOREIGN_CARD}`).set({
        title: 'Someone else',
        listId: LIST_ID,
        position: 2,
        archived: false,
        memberIds: [MEMBER.uid],
        scopes: [],
        organizationId
      });
      await db.doc(`${boardPath}/cards/${FOREIGN_CARD}/comments/${FOREIGN_COMMENT}`).set({
        text: 'Visible but not your card',
        authorId: MEMBER.uid,
        createdAt: Timestamp.now(),
        visibleToClient: true
      });
      await db.doc(`${boardPath}/cards/${ADMIN_CARD}`).set({
        title: 'Administrative',
        listId: LIST_ID,
        position: 3,
        archived: false,
        memberIds: [CLIENT.uid, MEMBER.uid],
        scopes: ['administrative'],
        organizationId
      });
      await db.doc(`${boardPath}/cards/${ADMIN_CARD}/comments/${ADMIN_COMMENT}`).set({
        text: 'Should stay hidden',
        authorId: MEMBER.uid,
        createdAt: Timestamp.now(),
        visibleToClient: true
      });
    });
  });

  const clientComments = (cardId: string) =>
    client().collection(`boards/${BOARDS.open}/cards/${cardId}/comments`);

  it('lets a client list and get visible comments on a card they belong to', async () => {
    const snapshot = await assertSucceeds(
      clientComments(CLIENT_CARD).where('visibleToClient', '==', true).get()
    );
    expect(snapshot.docs.map(doc => doc.id)).toEqual([VISIBLE]);
    await assertSucceeds(clientComments(CLIENT_CARD).doc(VISIBLE).get());
  });

  it('denies a client an internal comment and an unfiltered comments query', async () => {
    await assertFails(clientComments(CLIENT_CARD).doc(HIDDEN).get());
    await assertFails(clientComments(CLIENT_CARD).orderBy('createdAt').get());
  });

  it('denies a client comments on a card they are not a member of', async () => {
    await assertFails(clientComments(FOREIGN_CARD).where('visibleToClient', '==', true).get());
    await assertFails(clientComments(FOREIGN_CARD).doc(FOREIGN_COMMENT).get());
  });

  it('denies a client comments on an administrative card even when listed as a member', async () => {
    await assertFails(clientComments(ADMIN_CARD).where('visibleToClient', '==', true).get());
    await assertFails(clientComments(ADMIN_CARD).doc(ADMIN_COMMENT).get());
  });

  it('still lets staff read every comment without the client filter', async () => {
    await assertSucceeds(
      member().collection(`boards/${BOARDS.open}/cards/${CLIENT_CARD}/comments`).orderBy('createdAt').get()
    );
    await assertSucceeds(
      member().collection(`boards/${BOARDS.open}/cards/${CLIENT_CARD}/comments`).doc(HIDDEN).get()
    );
  });
});
