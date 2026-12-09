import { Auth } from 'firebase-admin/auth';
import { Firestore } from 'firebase-admin/firestore';
import { Storage } from 'firebase-admin/storage';
import { logger } from './logger';
import { DEMO_CLIENTS, DEMO_ADMIN, DEMO_EMPLOYEES, DEMO_ORGANIZATION } from './seed/demo-data';
import { seedOrganization } from './seed/organization';

export interface DemoResetDeps {
  db: Firestore;
  auth: Auth;
  storage: Storage;
  now: number;
  reminderTimeZone: string;
}

export interface DemoResetResult {
  /** False when nothing was done because DEMO_MODE is off. */
  ran: boolean;
  counts?: Record<string, number>;
}

/**
 * The nightly reset of the public demo. Does nothing unless `demoMode` is true.
 *
 * It wipes the demo organization (Firestore data, the Storage files of its boards and the Auth users of its
 * members) and writes the seed again; nothing outside the organization is touched. Afterwards the refresh
 * tokens of the demo accounts are revoked: the accounts are recreated under the same uid, so ID tokens and
 * refresh tokens issued to the previous visitors must not work any longer.
 */
export async function runDemoReset(demoMode: boolean, deps: DemoResetDeps): Promise<DemoResetResult> {
  if (!demoMode) {
    logger.info('resetDemo skipped: DEMO_MODE is not true');
    return { ran: false };
  }

  logger.info(`resetDemo: resetting organization "${DEMO_ORGANIZATION.id}"`);
  const { counts } = await seedOrganization(deps.db, deps.auth, deps.storage, deps.now, {
    reminderTimeZone: deps.reminderTimeZone,
    reset: true
  });

  const demoUserIds = [DEMO_ADMIN, ...DEMO_EMPLOYEES, ...DEMO_CLIENTS].map(user => user.id);
  await Promise.all(demoUserIds.map(uid => deps.auth.revokeRefreshTokens(uid)));

  logger.info('resetDemo: done', counts);
  return { ran: true, counts };
}
