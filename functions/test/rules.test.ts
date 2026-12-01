import { readFileSync } from 'fs';
import path from 'path';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { assertFails, initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { accounts, organizationId, projectId } from './helpers';

const [firestoreHost, firestorePort] = (process.env.FIRESTORE_EMULATOR_HOST ?? '').split(':');
let environment: RulesTestEnvironment;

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
  await environment.withSecurityRulesDisabled(async context => {
    await context.firestore().doc('boards/x').set({ title: 'x', organizationId, members: [accounts.employee.id] });
    await context.firestore().doc('boards/not-mine').set({ title: 'not mine', organizationId, members: [] });
  });
});

afterAll(async () => {
  await environment.cleanup();
});

describe('firestore rules', () => {
  const employee = () => environment.authenticatedContext(accounts.employee.id, {
    role: 'employee',
    organizationId,
    level: 'staff'
  }).firestore();

  // Members may read their boards since Phase 5A (see board-rules.test.ts); other boards stay closed.
  it('deny a direct read of a board the signed-in employee is not a member of', async () => {
    await assertFails(employee().doc('boards/not-mine').get());
  });

  it('deny a direct write', async () => {
    await assertFails(employee().doc('boards/x').update({ title: 'changed' }));
  });

  it('deny reading user documents', async () => {
    await assertFails(employee().doc(`users/${accounts.admin.id}`).get());
  });

  it('deny anonymous reads', async () => {
    await assertFails(environment.unauthenticatedContext().firestore().doc('boards/x').get());
  });
});
