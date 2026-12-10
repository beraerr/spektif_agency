/**
 * End-to-end smoke test of the realtime chat against the Firebase emulators.
 *
 *   node test/chat-smoke.ts        (emulators running; seeds the demo organization first)
 *
 * It signs in as two seeded staff members and one seeded client with the
 * Firebase client SDK, then checks:
 *   1. a message sent by A reaches B's onSnapshot listener within 2 seconds,
 *   2. the lastMessage trigger updates the channel,
 *   3. a client's listener on a board channel is rejected (permission-denied),
 *   4. the client can still read its own client channel.
 *
 * Emulator addresses come from the emulator hub when the script runs inside
 * `firebase emulators:exec`; otherwise the defaults of firebase.json are used.
 */
import { deleteApp, initializeApp } from 'firebase/app';
import type { FirebaseApp } from 'firebase/app';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { connectAuthEmulator, getAuth, signInWithCustomToken } from 'firebase/auth';
import {
  addDoc, collection, connectFirestoreEmulator, doc, getDoc, getFirestore, limit, onSnapshot, orderBy, query,
  serverTimestamp, terminate
} from 'firebase/firestore';
import { DEMO_CLIENTS, DEMO_EMPLOYEES, DEMO_ORGANIZATION } from '../src/seed/demo-data.ts';

const REGION = 'europe-west4';
const DELIVERY_DEADLINE_MS = 2000;
const TRIGGER_DEADLINE_MS = 10000;
const PROJECT_ID = process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT ?? 'demo-spektif';

interface Hosts { auth: string; firestore: string; functions: string }

async function resolveHosts(): Promise<Hosts> {
  const hub = process.env.FIREBASE_EMULATOR_HUB;
  if (!hub) {
    return { auth: 'localhost:9099', firestore: 'localhost:8080', functions: 'localhost:5001' };
  }
  const response = await fetch(`http://${hub}/emulators`);
  if (!response.ok) throw new Error(`Emulator hub answered ${response.status}`);
  const emulators = await response.json() as Record<string, { host: string; port: number } | undefined>;
  const address = (name: string) => {
    const emulator = emulators[name];
    if (!emulator) throw new Error(`The ${name} emulator is not running`);
    return `${emulator.host}:${emulator.port}`;
  };
  return { auth: address('auth'), firestore: address('firestore'), functions: address('functions') };
}

let failures = 0;
function check(condition: boolean, description: string, details = ''): void {
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${description}${details ? ` (${details})` : ''}`);
  if (!condition) failures++;
}

function findStaff(position: string) {
  const staff = DEMO_EMPLOYEES.find(user => user.position === position);
  if (!staff) throw new Error(`Demo staff not found: ${position}`);
  return staff;
}

const hosts = await resolveHosts();
const apps: FirebaseApp[] = [];

// The seeded accounts have random passwords nobody knows; like the demo page, the script signs in with a custom token.
process.env.FIREBASE_AUTH_EMULATOR_HOST = hosts.auth;
const adminAuth = getAdminAuth(initializeAdminApp({ projectId: PROJECT_ID }, 'chat-smoke-admin'));

async function signedInSession(name: string, uid: string) {
  const app = initializeApp({ apiKey: 'demo-api-key', projectId: PROJECT_ID, appId: 'demo-app-id' }, name);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${hosts.auth}`, { disableWarnings: true });
  const db = getFirestore(app);
  const [host, port] = hosts.firestore.split(':');
  connectFirestoreEmulator(db, host, Number(port));
  const credential = await signInWithCustomToken(auth, await adminAuth.createCustomToken(uid));
  return { db, uid: credential.user.uid };
}

const seed = await fetch(`http://${hosts.functions}/${PROJECT_ID}/${REGION}/seedDatabase`);
if (!seed.ok) throw new Error(`seedDatabase answered ${seed.status}: ${await seed.text()}`);

const organizationId = DEMO_ORGANIZATION.id;
const sender = findStaff('Senior Graphic Designer');
const receiver = findStaff('Lead Videographer');
const client = DEMO_CLIENTS[0];
// The board both staff members belong to (the Creative Studio board of the demo data).
const boardChannel = `organizations/${organizationId}/channels/board-creative-studio`;
const clientChannel = `organizations/${organizationId}/channels/client-${client.id}`;

try {
  const sessionA = await signedInSession('sender', sender.id);
  const sessionB = await signedInSession('receiver', receiver.id);
  const clientSession = await signedInSession('client', client.id);
  check(sessionA.uid === sender.id && sessionB.uid === receiver.id, 'seeded users signed in', `${sender.id}, ${receiver.id}`);

  // 1. B listens to the board channel; A sends; B must see it quickly.
  const text = `Smoke test message ${Date.now()}`;
  let receivedAt: number | null = null;
  let sentAt = 0;
  let initialSnapshot!: () => void;
  const ready = new Promise<void>(resolve => { initialSnapshot = resolve; });
  const delivered = new Promise<void>((resolve, reject) => {
    const unsubscribe = onSnapshot(
      query(collection(sessionB.db, `${boardChannel}/messages`), orderBy('createdAt', 'desc'), limit(50)),
      snapshot => {
        initialSnapshot();
        if (receivedAt === null && snapshot.docs.some(message => message.data().text === text && !message.metadata.hasPendingWrites)) {
          receivedAt = Date.now();
          unsubscribe();
          resolve();
        }
      },
      error => reject(error)
    );
  });
  await ready;
  sentAt = Date.now();
  await addDoc(collection(sessionA.db, `${boardChannel}/messages`), {
    senderId: sessionA.uid,
    senderName: `${sender.name} ${sender.surname}`,
    text,
    createdAt: serverTimestamp(),
    deleted: false
  });
  await Promise.race([delivered, new Promise<void>(resolve => setTimeout(resolve, DELIVERY_DEADLINE_MS + 1000))]);
  const elapsed = receivedAt === null ? null : receivedAt - sentAt;
  check(elapsed !== null && elapsed <= DELIVERY_DEADLINE_MS, `B receives A's message within ${DELIVERY_DEADLINE_MS} ms`, elapsed === null ? 'not received' : `${elapsed} ms`);

  // 2. The trigger copies the message into the channel's lastMessage.
  const triggerStart = Date.now();
  let lastText: string | null = null;
  while (Date.now() - triggerStart < TRIGGER_DEADLINE_MS) {
    const channel = await getDoc(doc(sessionB.db, boardChannel));
    lastText = channel.data()?.lastMessage?.text ?? null;
    if (lastText === text) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  check(lastText === text, 'trigger updated lastMessage of the channel', `${Date.now() - triggerStart} ms`);

  // 3. The client's listener on a board channel is rejected.
  const rejection = await new Promise<string>(resolve => {
    const unsubscribe = onSnapshot(
      query(collection(clientSession.db, `${boardChannel}/messages`), orderBy('createdAt', 'desc'), limit(50)),
      () => { unsubscribe(); resolve('listener was accepted'); },
      error => resolve((error as { code?: string }).code ?? String(error))
    );
  });
  check(rejection === 'permission-denied', "client's listener on a board channel is rejected", rejection);

  // 4. The client can read its own channel.
  const ownChannel = await getDoc(doc(clientSession.db, clientChannel)).then(snapshot => snapshot.exists(), () => false);
  check(ownChannel, 'client can read its own client channel');
} finally {
  await Promise.all(apps.map(async app => {
    await terminate(getFirestore(app));
    await deleteApp(app);
  }));
}

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('Chat smoke test passed');
