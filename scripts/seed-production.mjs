/**
 * Seeds the demo organization into a REAL Firebase project (never the emulators).
 *
 *   node scripts/seed-production.mjs --project <projectId> [--reset] [--yes] [--bucket <name>]
 *
 * Credentials: Application Default Credentials (GOOGLE_APPLICATION_CREDENTIALS pointing at a service account
 * key, or `gcloud auth application-default login`). The project of the credentials must equal --project.
 *
 *  - Without --reset the script stops when the organization already has data (Firestore, Auth users).
 *  - With --reset the existing data of the organization is wiped first (Firestore, Storage files of its boards,
 *    the Auth users of its members). Nothing outside the organization is touched.
 *  - It prints what it is going to do and asks you to type the project id; --yes skips the question.
 *
 * Uses the built functions (`npm --prefix functions run build`): the seed code is the same as the emulator
 * endpoint and the nightly reset use.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs, parseEnv } from 'node:util';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const functionsRoot = join(repoRoot, 'functions');
// Resolve packages the way the functions code does.
const require = createRequire(join(functionsRoot, 'package.json'));

function fail(message) {
  console.error(`seed-production: ${message}`);
  process.exit(1);
}

const { values: args } = parseArgs({
  options: {
    project: { type: 'string' },
    reset: { type: 'boolean', default: false },
    yes: { type: 'boolean', default: false },
    bucket: { type: 'string' }
  },
  strict: true
});

if (!args.project) {
  fail('--project <projectId> is required (the Firebase project to seed)');
}
const projectId = args.project;

const emulatorVariables = Object.keys(process.env).filter(name => name.endsWith('_EMULATOR_HOST') && process.env[name]);
if (emulatorVariables.length > 0) {
  fail(`${emulatorVariables.join(', ')} is set: this script is for real projects only. Unset it (the emulators seed themselves).`);
}

// ORGANIZATION_TIME_ZONE decides what "tomorrow" means for the seeded reminders; use the value the functions run with.
function resolveTimeZone() {
  if (process.env.ORGANIZATION_TIME_ZONE) return process.env.ORGANIZATION_TIME_ZONE;
  const envFile = join(functionsRoot, `.env.${projectId}`);
  if (existsSync(envFile)) {
    const fromFile = parseEnv(readFileSync(envFile, 'utf8')).ORGANIZATION_TIME_ZONE;
    if (fromFile) return fromFile;
  }
  return fail(`ORGANIZATION_TIME_ZONE is not set: put it into functions/.env.${projectId} (see functions/.env.example) or the environment`);
}

async function credentialsProject() {
  // google-auth-library is a dependency of firebase-admin; resolve it from there.
  const { GoogleAuth } = createRequire(require.resolve('firebase-admin'))('google-auth-library');
  try {
    return await new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] }).getProjectId();
  } catch (error) {
    return fail(
      `could not determine the project of the credentials (${error instanceof Error ? error.message : error}). ` +
        'Set GOOGLE_APPLICATION_CREDENTIALS to a service account key of the project.'
    );
  }
}

const libEntry = join(functionsRoot, 'lib', 'seed', 'organization.js');
if (!existsSync(libEntry)) {
  fail('functions/lib is missing. Run: npm --prefix functions run build');
}

const credentialProjectId = await credentialsProject();
if (credentialProjectId !== projectId) {
  fail(`--project is "${projectId}" but the credentials belong to project "${credentialProjectId}". Refusing to continue.`);
}

const reminderTimeZone = resolveTimeZone();

const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { formatSeedSummary, organizationHasData, seedOrganization } = require(libEntry);
const { DEMO_ADMIN, DEMO_CLIENTS, DEMO_EMPLOYEES, DEMO_ORGANIZATION } = require(join(functionsRoot, 'lib', 'seed', 'demo-data.js'));

async function resolveBucket(storage) {
  const candidates = args.bucket ? [args.bucket] : [`${projectId}.firebasestorage.app`, `${projectId}.appspot.com`];
  for (const name of candidates) {
    const [exists] = await storage.bucket(name).exists();
    if (exists) return name;
  }
  return fail(`no Storage bucket found (tried ${candidates.join(', ')}). Enable Storage in the Firebase console or pass --bucket <name>.`);
}

async function main() {
  // A throwaway app finds the bucket; the default app (the one the chat helpers use) is then created with it.
  const probe = initializeApp({ credential: applicationDefault(), projectId }, 'bucket-probe');
  const bucketName = await resolveBucket(getStorage(probe));
  await deleteApp(probe);
  const app = initializeApp({ credential: applicationDefault(), projectId, storageBucket: bucketName });
  const db = getFirestore(app);
  const auth = getAuth(app);
  const seedStorage = getStorage(app);

  const organizationId = DEMO_ORGANIZATION.id;
  const accounts = [DEMO_ADMIN, ...DEMO_EMPLOYEES, ...DEMO_CLIENTS];
  const hasData = await organizationHasData(db, auth, organizationId, accounts.map(account => account.id));

  console.log('');
  console.log(`Project:        ${projectId}`);
  console.log(`Storage bucket: ${bucketName}`);
  console.log(`Organization:   ${organizationId} (${DEMO_ORGANIZATION.name})`);
  console.log(`Time zone:      ${reminderTimeZone}`);
  if (hasData && !args.reset) {
    console.error('');
    fail(`organization "${organizationId}" already has data in ${projectId}. Nothing was changed. Run again with --reset to wipe and reseed it.`);
  }
  if (hasData) {
    console.log('');
    console.log('WARNING: --reset will DELETE the existing data of this organization first:');
    console.log('  its Firestore documents (boards, cards, chat, accounting, notifications, users, clients),');
    console.log('  the files of its boards in Storage, and the Auth users of its members.');
    console.log('  Data of other organizations and of other Auth users is not touched.');
  }
  console.log('');
  console.log(`Then it will create ${accounts.length} Auth users with random passwords (nobody knows them; the demo page signs in with custom tokens) and write the demo data:`);
  for (const account of accounts) {
    console.log(`  ${account.email}`);
  }
  console.log('');

  if (!args.yes) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(`Type the project id "${projectId}" to continue: `);
    rl.close();
    if (answer.trim() !== projectId) {
      fail('confirmation did not match; nothing was changed');
    }
  }

  const { counts, logins } = await seedOrganization(db, auth, seedStorage, Date.now(), { reminderTimeZone, reset: args.reset });
  console.log('');
  console.log(formatSeedSummary(counts, logins));
}

main().catch(error => {
  console.error('seed-production failed:', error instanceof Error ? error.stack ?? error.message : error);
  process.exit(1);
});
