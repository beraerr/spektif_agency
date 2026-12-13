/**
 * The one implementation of the demo seed. It is a plain function over the Admin SDK services, so the
 * emulator endpoint (`seedDatabase`), the production CLI (`scripts/seed-production.mjs`) and the nightly
 * `resetDemo` all share it. It never reads params or the environment.
 */
import { randomBytes, randomUUID } from 'crypto';
import { Auth } from 'firebase-admin/auth';
import { FieldValue, Firestore, Timestamp } from 'firebase-admin/firestore';
import { Storage } from 'firebase-admin/storage';
import { claimsFor } from '../users';
import { refreshBoardSummary } from '../board-summary';
import { storageDownloadUrl } from '../storage-urls';
import { writeDemoChat } from './chat';
import { composeDescription, resolveDemoCalendarDay, resolveDemoDate, resolveTitle, validateDemoData, weekStart } from './compose';
import { calendarDayIn, mondayOfWeek } from './dates';
import {
  DEMO_ADMIN, DEMO_BOARDS, DEMO_CLIENTS, DEMO_EMPLOYEES, DEMO_MANUAL_ENTRIES, DEMO_NOTIFICATIONS, DEMO_ORGANIZATION,
  DEMO_TIME_ZONE, DemoMonthDay, DemoScope, DemoStatus
} from './demo-data';
import { renderMockPost } from './mock-image';
import { SeededCard, SeededComment, writeSeededNotifications } from './notifications';

export interface SeedOptions {
  /** Time zone in which the daily reminder run decides what "tomorrow" is (the `ORGANIZATION_TIME_ZONE` param). */
  reminderTimeZone: string;
  /** Wipe the organization first when it already has data. Without it, existing data stops the seed. */
  reset: boolean;
}

/** A demo account the seed created. Its password is random and nobody (not even this result) knows it. */
export interface SeedLogin {
  role: string;
  name: string;
  email: string;
}

export interface SeedResult {
  counts: Record<string, number>;
  logins: SeedLogin[];
}

/** The organization already has data and the caller did not ask for a reset. */
export class OrganizationNotEmptyError extends Error {
  constructor(public readonly organizationId: string) {
    super(`Organization "${organizationId}" already has data; pass reset to wipe and reseed it`);
  }
}

/** A fresh random password for a demo account. It is handed to Firebase Auth and then dropped: never logged or stored. */
function randomDemoPassword(): string {
  return randomBytes(24).toString('base64url');
}

function accountingEntries(db: Firestore, organizationId: string) {
  return db.collection('organizations').doc(organizationId).collection('accountingEntries');
}

/** Whether anything of the organization exists: its document, users, clients, boards or the demo Auth users. */
export async function organizationHasData(
  db: Firestore,
  auth: Auth,
  organizationId: string,
  authUserIds: string[]
): Promise<boolean> {
  const [organization, users, clients, boards] = await Promise.all([
    db.collection('organizations').doc(organizationId).get(),
    db.collection('users').where('organizationId', '==', organizationId).limit(1).get(),
    db.collection('clients').where('organizationId', '==', organizationId).limit(1).get(),
    db.collection('boards').where('organizationId', '==', organizationId).limit(1).get()
  ]);
  if (organization.exists || !users.empty || !clients.empty || !boards.empty) return true;
  const authUsers = await auth.getUsers(authUserIds.map(uid => ({ uid })));
  return authUsers.users.length > 0;
}

/**
 * Deletes everything that belongs to the organization and nothing else: its boards (with lists, cards,
 * comments, calendar items), the file records and Storage objects of those boards, users, clients, the
 * organization document (activities, accounting entries, channels, messages), the Auth users of its members
 * and the seeded mock images.
 */
export async function wipeOrganization(
  db: Firestore,
  auth: Auth,
  storage: Storage,
  organizationId: string,
  extraAuthUserIds: string[] = []
): Promise<void> {
  const bucket = storage.bucket();
  const boards = await db.collection('boards').where('organizationId', '==', organizationId).get();
  for (const board of boards.docs) {
    const files = await db.collection('files').where('boardId', '==', board.id).get();
    await Promise.all(files.docs.map(file => file.ref.delete()));
    // Files uploaded through `uploadFile` live under the board.
    await bucket.deleteFiles({ prefix: `boards/${board.id}/`, force: true });
    await db.recursiveDelete(board.ref);
  }
  const users = await db.collection('users').where('organizationId', '==', organizationId).get();
  // Auth users are deleted in chunks of at most 1000 (the Admin SDK limit).
  const authIds = [...new Set([...users.docs.map(doc => doc.id), ...extraAuthUserIds])];
  for (let start = 0; start < authIds.length; start += 1000) {
    const result = await auth.deleteUsers(authIds.slice(start, start + 1000));
    if (result.failureCount > 0) {
      throw new Error(`Could not delete ${result.failureCount} Auth user(s): ${result.errors.map(e => e.error.message).join('; ')}`);
    }
  }
  // Usernames of the organization's accounts are released with them.
  const usernames = await db.collection('usernames').where('organizationId', '==', organizationId).get();
  await Promise.all(usernames.docs.map(doc => doc.ref.delete()));
  for (const collectionName of ['users', 'clients']) {
    const snapshot = await db.collection(collectionName).where('organizationId', '==', organizationId).get();
    // recursiveDelete also removes the notifications under users/{uid}.
    await Promise.all(snapshot.docs.map(doc => db.recursiveDelete(doc.ref)));
  }
  // Drop chat messages before the channel docs so in-flight lastMessage triggers finish against a
  // still-present channel (or no-op with a warning once the channel is gone). Then remove the org.
  const orgRef = db.collection('organizations').doc(organizationId);
  const channels = await orgRef.collection('channels').get();
  for (const channel of channels.docs) {
    await db.recursiveDelete(channel.ref);
  }
  await db.recursiveDelete(orgRef);
  await bucket.deleteFiles({ prefix: `orgs/${organizationId}/`, force: true });
  const stillThere = await orgRef.get();
  if (stillThere.exists) {
    throw new Error(`Organization ${organizationId} still exists after delete; refusing to seed`);
  }
}

function fileNameSlug(caption: string): string {
  return caption.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
/** Weekly work-log and report cards are created on Monday morning of their week. */
const WEEK_CARD_CREATED_HOUR = 9;

/** Noon (UTC) on the given day of the month `monthsAgo` months before the current month. */
function monthDayToDate(thisMonday: { year: number; month: number }, entry: DemoMonthDay): Date {
  return new Date(Date.UTC(thisMonday.year, thisMonday.month - 1 - entry.monthsAgo, entry.day, 12));
}

/**
 * Writes the demo dataset (seed/demo-data.ts) and returns what was written. This is the one seed implementation:
 * the emulator endpoint, `scripts/seed-production.mjs` and the nightly `resetDemo` all call it.
 *
 * Refuses to run when the organization already has data, unless `options.reset` is set: then the existing
 * data (Firestore, Storage files, Auth users) is wiped first.
 *
 * Note: the chat helpers (`writeDemoChat`) use the default Firestore of the process; pass that one as `db`.
 */
export async function seedOrganization(
  db: Firestore,
  auth: Auth,
  storage: Storage,
  now: number,
  options: SeedOptions
): Promise<SeedResult> {
  const organizationId = DEMO_ORGANIZATION.id;
  const staff = [DEMO_ADMIN, ...DEMO_EMPLOYEES];
  validateDemoData(DEMO_BOARDS, staff, DEMO_CLIENTS, DEMO_NOTIFICATIONS);

  const thisMonday = mondayOfWeek(new Date(now), DEMO_TIME_ZONE);
  const today = calendarDayIn(new Date(now), DEMO_TIME_ZONE);
  const seededCards = new Map<string, SeededCard>();
  const bucket = storage.bucket();
  const userNames = new Map([
    ...staff.map(user => [user.id, `${user.name} ${user.surname}`] as const),
    ...DEMO_CLIENTS.map(client => [client.id, client.name] as const),
  ]);
  const clientsById = new Map(DEMO_CLIENTS.map(client => [client.id, client]));

  const demoAuthIds = [...staff, ...DEMO_CLIENTS].map(user => user.id);
  if (await organizationHasData(db, auth, organizationId, demoAuthIds)) {
    if (!options.reset) {
      throw new OrganizationNotEmptyError(organizationId);
    }
    // Auth users of the demo accounts are removed too, even when no Firestore document points to them anymore.
    await wipeOrganization(db, auth, storage, organizationId, demoAuthIds);
  }

  const counts = { users: 0, clients: 0, organizations: 1, boards: 0, lists: 0, cards: 0, calendarItems: 0, comments: 0, files: 0, accountingEntries: 0, notifications: 0, channels: 0, messages: 0 };

  await db.collection('organizations').doc(organizationId).set({
    id: organizationId,
    name: DEMO_ORGANIZATION.name,
    baseCurrency: DEMO_ORGANIZATION.baseCurrency,
    members: staff.map(user => user.id),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });

  for (const user of staff) {
    const { level, team, monthlySalaryEur, demoEntry, ...rest } = user;
    // Passwords live in Firebase Auth only; the uid is the document id.
    await auth.createUser({
      uid: user.id,
      email: user.email,
      password: randomDemoPassword(),
      displayName: `${user.name} ${user.surname}`
    });
    const userDoc = {
      ...rest,
      salary: { amount: monthlySalaryEur, currency: DEMO_ORGANIZATION.baseCurrency },
      ...(level ? { level } : {}),
      ...(team ? { team } : {}),
      organizationId,
      // Marks the account as part of the public demo: with DEMO_MODE on, the backend protects it, and the
      // sign-in form never accepts it (its password is random; the demo page signs in with a custom token).
      isDemo: true,
      ...(demoEntry ? { demoEntry } : {}),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    };
    await db.collection('users').doc(user.id).set(userDoc);
    await auth.setCustomUserClaims(user.id, claimsFor(userDoc));
    counts.users++;
  }

  for (const client of DEMO_CLIENTS) {
    const { demoEntry, ...clientFields } = client;
    await auth.createUser({
      uid: client.id,
      email: client.email,
      password: randomDemoPassword(),
      displayName: client.name
    });
    const clientDoc = {
      id: client.id,
      name: client.name,
      company: client.name,
      email: clientFields.email,
      notes: client.industry,
      industry: client.industry,
      website: client.website,
      brandColor: client.brandColor,
      status: 'active',
      role: 'client',
      deleted: false,
      organizationId,
      isDemo: true,
      ...(demoEntry ? { demoEntry } : {}),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    };
    // Clients live in both collections: `clients` for management, `users` for login.
    await db.collection('clients').doc(client.id).set(clientDoc);
    await db.collection('users').doc(client.id).set(clientDoc);
    await auth.setCustomUserClaims(client.id, claimsFor(clientDoc));
    counts.clients++;
    counts.users++;
  }

  for (const [boardIndex, board] of DEMO_BOARDS.entries()) {
    const boardRef = db.collection('boards').doc(board.id);
    await boardRef.set({
      title: board.title,
      description: board.description,
      organizationId,
      color: board.color,
      members: board.memberIds,
      deleted: false,
      ...(board.background ? { backgroundUrl: board.background } : {}),
      // Boards are listed newest first; keep the declared order.
      createdAt: Timestamp.fromMillis(now - boardIndex * 1000),
      updatedAt: FieldValue.serverTimestamp()
    });
    counts.boards++;

    for (const item of board.calendarItems) {
      await boardRef.collection('calendarItems').doc(item.id).set({
        title: item.title,
        description: item.description ?? '',
        date: resolveDemoCalendarDay(item.on, thisMonday),
        type: item.type,
        completed: item.completed === true,
        organizationId,
        createdBy: item.by,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
      counts.calendarItems++;
    }

    for (const [listIndex, list] of board.lists.entries()) {
      await boardRef.collection('lists').doc(list.id).set({
        title: list.title,
        position: listIndex,
        boardId: board.id,
        isDone: list.isDone === true,
        clientId: list.clientId ?? null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
      counts.lists++;

      for (const [cardIndex, card] of list.cards.entries()) {
        const cardRef = boardRef.collection('cards').doc(card.id);
        const scopes: DemoScope[] = card.scopes ?? [];
        const status: DemoStatus | undefined = card.status;

        // Mock post images: generated here, uploaded, then attached like any other file.
        const attachments: Record<string, unknown>[] = [];
        const brandClient = clientsById.get(card.brandClientId ?? list.clientId ?? '');
        for (const [imageIndex, caption] of (card.images ?? []).entries()) {
          if (!brandClient) {
            throw new Error(`Card ${card.id} has images but no brand client`);
          }
          const fileName = `post-${imageIndex + 1}-${fileNameSlug(caption)}.svg`;
          const objectPath = `orgs/${organizationId}/cards/${card.id}/${fileName}`;
          const svg = Buffer.from(renderMockPost({
            clientName: brandClient.name,
            brandColor: brandClient.brandColor,
            caption
          }), 'utf8');
          const token = randomUUID();
          await bucket.file(objectPath).save(svg, {
            metadata: { contentType: 'image/svg+xml', metadata: { firebaseStorageDownloadTokens: token } }
          });
          const fileId = `${card.id}-post-${imageIndex + 1}`;
          const url = storageDownloadUrl(bucket.name, objectPath, token);
          await db.collection('files').doc(fileId).set({
            fileName,
            originalName: fileName,
            url,
            size: svg.length,
            mimeType: 'image/svg+xml',
            boardId: board.id,
            cardId: card.id,
            uploadedAt: FieldValue.serverTimestamp()
          });
          counts.files++;
          attachments.push({
            id: fileId,
            name: fileName,
            url,
            size: svg.length,
            mimeType: 'image/svg+xml',
            uploadedAt: new Date(now).toISOString()
          });
        }

        // Weekly cards look like they were created on Monday of their week (never in the future).
        const createdAtMs = card.week === undefined
          ? now
          : Math.min(
              weekStart(thisMonday, card.week).getTime() + WEEK_CARD_CREATED_HOUR * HOUR_MS,
              now - (2 - card.week) * MINUTE_MS
            );

        const cardData: FirebaseFirestore.DocumentData = {
          title: resolveTitle(card, thisMonday),
          description: composeDescription(card),
          listId: list.id,
          boardId: board.id,
          organizationId,
          position: cardIndex,
          memberIds: card.memberIds,
          scopes,
          checklist: (card.checklist ?? []).map((text, index) => ({ id: `${card.id}-item-${index + 1}`, text, done: false })),
          dueDate: card.due ? Timestamp.fromDate(resolveDemoDate(card.due, thisMonday, today)) : null,
          archived: false,
          attachments,
          comments: [],
          // A system write: the notification triggers ignore it.
          lastModifiedBy: null,
          createdAt: Timestamp.fromMillis(createdAtMs),
          updatedAt: FieldValue.serverTimestamp()
        };
        if (status) cardData.status = status;
        await cardRef.set(cardData);
        counts.cards++;

        if (scopes.includes('accounting')) {
          // Same shape as the entry the card endpoints create when a card gains the 'accounting' scope
          // (an entry without an amount yet); the declared entries then fill it in.
          const cardEntries = card.accounting ?? [];
          const baseEntry = {
            title: cardData.title,
            boardId: board.id,
            boardTitle: board.title,
            removed: false,
            source: 'card',
            cardId: card.id,
            type: 'income',
            currency: DEMO_ORGANIZATION.baseCurrency,
            status: 'pending',
            date: cardData.dueDate instanceof Timestamp ? cardData.dueDate : Timestamp.now(),
            createdAt: FieldValue.serverTimestamp(),
            createdBy: DEMO_ADMIN.id,
            updatedAt: FieldValue.serverTimestamp()
          };
          if (cardEntries.length === 0) {
            await accountingEntries(db, organizationId).doc(card.id).set(baseEntry);
          }
          for (const [entryIndex, entry] of cardEntries.entries()) {
            // The first entry carries the id of the card; further ones (e.g. months of a retainer) are linked copies.
            const entryDate = Timestamp.fromDate(monthDayToDate(thisMonday, entry));
            const entryRef = entryIndex === 0
              ? accountingEntries(db, organizationId).doc(card.id)
              : accountingEntries(db, organizationId).doc(`${card.id}-${entryIndex + 1}`);
            await entryRef.set({
              ...baseEntry,
              type: entry.type,
              ...(entry.amount !== undefined ? { amount: entry.amount } : {}),
              currency: entry.currency ?? DEMO_ORGANIZATION.baseCurrency,
              status: entry.status,
              date: entryDate,
              ...(entry.paidWith
                ? { paidAt: entryDate, paymentMethod: 'card_demo', last4: entry.paidWith.last4, brand: entry.paidWith.brand }
                : {})
            });
          }
          counts.accountingEntries += Math.max(cardEntries.length, 1);
        }

        const comments = card.comments ?? [];
        const seededComments: SeededComment[] = [];
        for (const [commentIndex, comment] of comments.entries()) {
          const authorName = userNames.get(comment.by);
          if (!authorName) {
            throw new Error(`Comment on card ${card.id} has unknown author ${comment.by}`);
          }
          // Oldest first, a couple of hours apart, the newest one two hours ago.
          const createdAt = Timestamp.fromMillis(now - (comments.length - commentIndex) * 2 * HOUR_MS);
          const authorIsClient = DEMO_CLIENTS.some(client => client.id === comment.by);
          // Client comments are always visible; staff comments use the seed flag (default false).
          const visibleToClient = authorIsClient || comment.visibleToClient === true;
          await cardRef.collection('comments').doc(`comment-${commentIndex + 1}`).set({
            cardId: card.id,
            boardId: board.id,
            // A system write (the notification triggers ignore it); `author` still says who wrote it.
            authorId: null,
            text: comment.text,
            mentionIds: comment.mentions ?? [],
            visibleToClient,
            createdAt,
            updatedAt: createdAt,
            author: { id: comment.by, name: authorName }
          });
          counts.comments++;
          seededComments.push({ id: `comment-${commentIndex + 1}`, text: comment.text, authorId: comment.by });
        }
        seededCards.set(card.id, {
          boardId: board.id,
          boardTitle: board.title,
          title: cardData.title,
          dueDate: cardData.dueDate,
          comments: seededComments
        });
      }
    }

    // Triggers ignore seed writes, so tile progress is written here explicitly.
    await refreshBoardSummary(db, board.id, new Date(now));
  }

  for (const entry of DEMO_MANUAL_ENTRIES) {
    const { monthsAgo: _monthsAgo, day: _day, id, ...fields } = entry;
    await accountingEntries(db, organizationId).doc(id).set({
      ...fields,
      date: Timestamp.fromDate(monthDayToDate(thisMonday, entry)),
      source: 'manual',
      removed: false,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: DEMO_ADMIN.id,
      updatedAt: FieldValue.serverTimestamp()
    });
    counts.accountingEntries++;
  }

  // The cards and comments above are system writes, so the triggers wrote nothing: this is the whole inbox.
  counts.notifications = await writeSeededNotifications({
    db,
    organizationId,
    now,
    reminderTimeZone: options.reminderTimeZone,
    userNames,
    cards: seededCards
  }, DEMO_NOTIFICATIONS);

  const chat = await writeDemoChat(organizationId, now);
  counts.channels = chat.channels;
  counts.messages = chat.messages;

  const logins = [
    ...staff.map(user => ({ role: user.role, name: `${user.name} ${user.surname}`, email: user.email })),
    ...DEMO_CLIENTS.map(client => ({ role: 'client', name: client.name, email: client.email }))
  ];
  return { counts, logins };
}


/** Human-readable summary of a seed run (counts and the demo accounts; they have no known passwords). */
export function formatSeedSummary(counts: Record<string, number>, logins: SeedLogin[]): string {
  const countLines = Object.entries(counts).map(([name, value]) => `  ${name.padEnd(18)} ${value}`);
  const loginLines = logins.map(login =>
    `  ${login.role.padEnd(11)} ${login.name.padEnd(32)} ${login.email}`);
  return [
    'Seed summary',
    '',
    'Documents written:',
    ...countLines,
    '',
    'Demo accounts (random passwords, sign in through /demo):',
    `  ${'role'.padEnd(11)} ${'name'.padEnd(32)} email`,
    ...loginLines
  ].join('\n');
}

