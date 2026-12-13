import { readFileSync } from 'fs';
import path from 'path';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { DEMO_EMPLOYEES } from '../src/seed/demo-data';
import { accounts, organizationId, projectId } from './helpers';

const [storageHost, storagePort] = (process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? '').split(':');
let environment: RulesTestEnvironment;

const PATH = `organizations/${organizationId}/board-backgrounds/board-1/cover.webp`;
const OTHER_ORG_PATH = 'organizations/other-org/board-backgrounds/board-1/cover.webp';

function contextOf(uid: string, role: string, level = 'staff', organization = organizationId) {
  return environment.authenticatedContext(uid, { role, organizationId: organization, level });
}

const pngBytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

beforeAll(async () => {
  if (!storageHost || !storagePort) {
    throw new Error('FIREBASE_STORAGE_EMULATOR_HOST is not set. Run the tests through "npm run test:functions".');
  }
  environment = await initializeTestEnvironment({
    projectId,
    storage: {
      host: storageHost,
      port: Number(storagePort),
      rules: readFileSync(path.resolve(__dirname, '../../storage.rules'), 'utf8')
    }
  });
});

afterAll(async () => {
  await environment.cleanup();
});

describe('storage rules: board backgrounds', () => {
  const admin = () => contextOf(accounts.admin.id, 'admin').storage().ref(PATH);
  const employee = () => contextOf(accounts.employee.id, 'employee').storage().ref(PATH);
  const accountant = () => contextOf(accounts.accountant.id, 'accountant').storage().ref(PATH);
  const client = () => contextOf(accounts.client.id, 'client').storage().ref(PATH);
  const director = () => {
    const user = DEMO_EMPLOYEES.find(candidate => candidate.level === 'director' && candidate.role === 'EMPLOYEE');
    if (!user) throw new Error('No director employee in the demo seed');
    return contextOf(user.id, 'employee', 'director').storage().ref(PATH);
  };

  it('lets an administrator upload a webp under the organization prefix', async () => {
    await assertSucceeds(admin().put(pngBytes, { contentType: 'image/webp' }));
  });

  it('denies an employee, a director, an accountant and a client', async () => {
    await assertFails(employee().put(pngBytes, { contentType: 'image/webp' }));
    await assertFails(director().put(pngBytes, { contentType: 'image/webp' }));
    await assertFails(accountant().put(pngBytes, { contentType: 'image/webp' }));
    await assertFails(client().put(pngBytes, { contentType: 'image/webp' }));
  });

  it('denies a non-image content type and an oversized file for the administrator', async () => {
    await assertFails(admin().put(pngBytes, { contentType: 'application/pdf' }));
    const tooBig = new Uint8Array(10 * 1024 * 1024 + 1);
    await assertFails(admin().put(tooBig, { contentType: 'image/jpeg' }));
  });

  it('lets staff of the organization read, and denies another organization', async () => {
    await environment.withSecurityRulesDisabled(async context => {
      await context.storage().ref(PATH).put(pngBytes, { contentType: 'image/webp' });
    });
    await assertSucceeds(employee().getDownloadURL());
    await assertSucceeds(admin().getDownloadURL());
    await assertFails(
      contextOf(accounts.admin.id, 'admin', 'staff', 'other-org').storage().ref(PATH).getDownloadURL()
    );
    await assertFails(
      contextOf(accounts.admin.id, 'admin').storage().ref(OTHER_ORG_PATH).put(pngBytes, { contentType: 'image/webp' })
    );
  });
});
