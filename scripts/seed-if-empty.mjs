/**
 * Starts with `dev:all`. Waits for the Functions emulator, checks whether the
 * demo organization already exists (Admin SDK against the Firestore emulator),
 * and calls `seedDatabase` only when it is missing.
 *
 * Refuses to run unless the Firestore emulator host is local — never against production.
 */
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

// Resolve packages the way the functions code does (honours package "exports").
const require = createRequire(new URL('../functions/package.json', import.meta.url));

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-spektif';
const REGION = 'europe-west4';
const FUNCTIONS_BASE = `http://127.0.0.1:5001/${PROJECT_ID}/${REGION}`;
const DEFAULT_FIRESTORE_HOST = '127.0.0.1:8080';

function assertLocalEmulatorHost(value, name) {
  const host = value.split(':')[0];
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error(`${name}=${value} is not a local emulator; seed-if-empty refuses to run`);
  }
}

const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST || DEFAULT_FIRESTORE_HOST;
assertLocalEmulatorHost(firestoreHost, 'FIRESTORE_EMULATOR_HOST');
process.env.FIRESTORE_EMULATOR_HOST = firestoreHost;
process.env.GCLOUD_PROJECT = PROJECT_ID;
process.env.GOOGLE_CLOUD_PROJECT = PROJECT_ID;

const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { DEMO_ORGANIZATION } = require('./lib/seed/demo-data.js');

if (getApps().length === 0) {
  initializeApp({ projectId: PROJECT_ID });
}
const db = getFirestore();

async function waitForFunctions() {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${FUNCTIONS_BASE}/health`);
      if (response.ok) return;
    } catch {
      // Emulator not up yet.
    }
    await sleep(1000);
  }
  throw new Error(`Functions emulator did not answer at ${FUNCTIONS_BASE}/health`);
}

async function organizationExists() {
  const snap = await db.collection('organizations').doc(DEMO_ORGANIZATION.id).get();
  return snap.exists;
}

async function seed() {
  const response = await fetch(`${FUNCTIONS_BASE}/seedDatabase`, { method: 'POST' });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`seedDatabase answered ${response.status}: ${text}`);
  }
  console.log('seed-if-empty: seeded the demo organization');
}

async function main() {
  console.log('seed-if-empty: waiting for the Functions emulator…');
  await waitForFunctions();
  if (await organizationExists()) {
    console.log(`seed-if-empty: organization "${DEMO_ORGANIZATION.id}" already present; skipping seed`);
    return;
  }
  console.log('seed-if-empty: organization missing; calling seedDatabase…');
  await seed();
}

main().catch(error => {
  console.error('seed-if-empty failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
