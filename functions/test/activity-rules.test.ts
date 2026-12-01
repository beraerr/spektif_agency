import { readFileSync } from 'fs';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';
import { organizationId, projectId } from './helpers';

type Db = firebase.firestore.Firestore;

const [firestoreHost, firestorePort] = (process.env.FIRESTORE_EMULATOR_HOST ?? '').split(':');
let environment: RulesTestEnvironment;

const OTHER_ORGANIZATION = 'activity-rules-other-organization';
const ACTIVITY_ID = 'activity-1';

function contextOf(uid: string, role: string, organization = organizationId): Db {
  return environment.authenticatedContext(uid, { role, organizationId: organization, level: 'staff' }).firestore();
}
const activities = (db: Db, organization = organizationId) => db.collection(`organizations/${organization}/activities`);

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
    for (const organization of [organizationId, OTHER_ORGANIZATION]) {
      await db.doc(`organizations/${organization}/activities/${ACTIVITY_ID}`).set({
        type: 'project_created',
        userName: 'Someone',
        projectName: 'A board',
        metadata: {},
        createdBy: 'someone',
        timestamp: firebase.firestore.Timestamp.now()
      });
    }
  });
});

afterAll(async () => {
  await environment.cleanup();
});

describe('activity rules: reading', () => {
  for (const role of ['admin', 'employee', 'accountant']) {
    it(`lets ${role} staff of the organization read the feed, newest first`, async () => {
      const db = contextOf(`activity-${role}`, role);
      const snapshot = await assertSucceeds(activities(db).orderBy('timestamp', 'desc').limit(10).get());
      expect(snapshot.docs.map(doc => doc.id)).toEqual([ACTIVITY_ID]);
      await assertSucceeds(activities(db).doc(ACTIVITY_ID).get());
    });
  }

  it('denies a client', async () => {
    const db = contextOf('activity-client', 'client');
    await assertFails(activities(db).orderBy('timestamp', 'desc').limit(10).get());
    await assertFails(activities(db).doc(ACTIVITY_ID).get());
  });

  it('denies staff of another organization', async () => {
    const db = contextOf('activity-foreign', 'admin', OTHER_ORGANIZATION);
    await assertFails(activities(db).orderBy('timestamp', 'desc').limit(10).get());
    await assertFails(activities(db).doc(ACTIVITY_ID).get());
    // ... but they read their own organization's feed.
    await assertSucceeds(activities(db, OTHER_ORGANIZATION).orderBy('timestamp', 'desc').limit(10).get());
  });

  it('denies anonymous users and users without a role', async () => {
    await assertFails(activities(environment.unauthenticatedContext().firestore()).get());
    const unknownRole = environment.authenticatedContext('activity-norole', { organizationId }).firestore();
    await assertFails(activities(unknownRole).get());
  });
});

describe('activity rules: writing', () => {
  for (const role of ['admin', 'employee', 'client']) {
    it(`denies every write for ${role}`, async () => {
      const db = contextOf(`activity-writer-${role}`, role);
      const entry = { type: 'project_created', userName: 'Me', projectName: 'Mine', metadata: {}, timestamp: firebase.firestore.Timestamp.now() };
      await assertFails(activities(db).add(entry));
      await assertFails(activities(db).doc('activity-new').set(entry));
      await assertFails(activities(db).doc(ACTIVITY_ID).update({ userName: 'Changed' }));
      await assertFails(activities(db).doc(ACTIVITY_ID).delete());
    });
  }
});
