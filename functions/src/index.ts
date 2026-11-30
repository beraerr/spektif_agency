import { setGlobalOptions } from "firebase-functions";
import { onRequest } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import * as admin from "firebase-admin";
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { Request, Response } from "express";
import { randomUUID } from "crypto";
import { mondayOfWeek } from "./seed/dates";
import { renderMockPost } from "./seed/mock-image";
import { composeDescription, resolveDemoDate, resolveTitle, validateDemoData, weekStart } from "./seed/compose";
import { DEMO_ADMIN, DEMO_BOARDS, DEMO_CLIENTS, DEMO_EMPLOYEES, DEMO_MANUAL_ENTRIES, DEMO_ORGANIZATION, DEMO_TIME_ZONE, DemoMonthDay } from "./seed/demo-data";

// Initialize Firebase Admin.
// The project ID comes from the runtime: the emulator sets GCLOUD_PROJECT from
// the --project flag, and Cloud Functions provides it in production.
admin.initializeApp();

const isEmulator = process.env.FUNCTIONS_EMULATOR === 'true';
// Always use the default Firestore database.
const db = getFirestore(admin.app());
const storage = getStorage(admin.app());
console.log(isEmulator ? "🔥 DEV MODE: Using Firebase Emulators" : "🔥 PROD MODE: Using Firebase");

// Set global options for cost control and region
setGlobalOptions({ 
  maxInstances: 10,
  region: 'europe-west4'
});

// CORS middleware - Use the cors package that was working before
const cors = require('cors')({ origin: true });

// ============================================================================
// SHARED HELPERS
// ============================================================================

/** Error that carries the HTTP status the endpoint should answer with. */
class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

/** Sends the right response for an error thrown inside an endpoint handler. */
function respondWithError(res: Response, context: string, error: unknown) {
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message });
  }
  logger.error(`${context} error:`, error);
  return res.status(500).json({ error: 'Internal server error' });
}

/**
 * Normalizes a due date coming from a request into a Firestore Timestamp.
 * undefined = field not sent, null/'' = clear the due date.
 */
function parseDueDate(value: unknown): Timestamp | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value === 'string' || value instanceof Date) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return Timestamp.fromDate(date);
    }
  }
  throw new HttpError(400, 'dueDate must be a valid ISO date string or null');
}

/** Converts a stored card into its API shape (dueDate as ISO string). */
function serializeCard(id: string, data: FirebaseFirestore.DocumentData) {
  // Money lives in accountingEntries only; strip it even if an old document still carries it.
  const { dueDate, archivedAt, amount: _amount, currency: _currency, ...rest } = data;
  let isoDueDate: string | null = null;
  if (dueDate instanceof Timestamp) {
    isoDueDate = dueDate.toDate().toISOString();
  } else if (dueDate !== null && dueDate !== undefined) {
    logger.warn(`Card ${id} has a dueDate that is not a Timestamp; ignoring it`);
  }
  return {
    id,
    ...rest,
    dueDate: isoDueDate,
    archivedAt: toIsoString(archivedAt),
    memberIds: data.memberIds || [],
    scopes: cardScopes(data),
    checklist: Array.isArray(data.checklist) ? data.checklist : [],
    archived: data.archived === true
  };
}

/** Converts a Firestore Timestamp into an ISO string (null for missing values). */
function toIsoString(value: unknown): string | null {
  return value instanceof Timestamp ? value.toDate().toISOString() : null;
}

/** Finds a card; uses the direct path when boardId is known, scans boards otherwise. */
async function locateCard(cardId: string, boardId?: string) {
  if (boardId) {
    const cardDoc = await db.collection('boards').doc(boardId).collection('cards').doc(cardId).get();
    return cardDoc.exists
      ? { ref: cardDoc.ref, boardId, data: cardDoc.data() as FirebaseFirestore.DocumentData }
      : null;
  }
  const boardsSnapshot = await db.collection('boards').get();
  for (const boardDoc of boardsSnapshot.docs) {
    const cardDoc = await boardDoc.ref.collection('cards').doc(cardId).get();
    if (cardDoc.exists) {
      return { ref: cardDoc.ref, boardId: boardDoc.id, data: cardDoc.data() as FirebaseFirestore.DocumentData };
    }
  }
  return null;
}

/** Like locateCard, but answers 404 when the card does not exist. */
async function requireCard(cardId: unknown, boardId?: unknown) {
  if (typeof cardId !== 'string' || !cardId) {
    throw new HttpError(400, 'Card ID is required');
  }
  const located = await locateCard(cardId, typeof boardId === 'string' && boardId ? boardId : undefined);
  if (!located) {
    throw new HttpError(404, 'Card not found');
  }
  return { ...located, cardId };
}

/** Finds a list; uses the direct path when boardId is known, scans boards otherwise. */
async function locateList(listId: string, boardId?: string) {
  if (boardId) {
    const listDoc = await db.collection('boards').doc(boardId).collection('lists').doc(listId).get();
    return listDoc.exists
      ? { ref: listDoc.ref, boardId, data: listDoc.data() as FirebaseFirestore.DocumentData }
      : null;
  }
  const boardsSnapshot = await db.collection('boards').get();
  for (const boardDoc of boardsSnapshot.docs) {
    const listDoc = await boardDoc.ref.collection('lists').doc(listId).get();
    if (listDoc.exists) {
      return { ref: listDoc.ref, boardId: boardDoc.id, data: listDoc.data() as FirebaseFirestore.DocumentData };
    }
  }
  return null;
}

/** A list counts as "done" only when it is explicitly flagged isDone. */
function isDoneList(list: FirebaseFirestore.DocumentData | undefined): boolean {
  return list?.isDone === true;
}

// ============================================================================
// DOMAIN ENUMS AND VALIDATION
// ============================================================================

/** Card scopes. Mirrored in apps/web/src/types/board.ts. */
const SCOPES = ['administrative', 'accounting'] as const;
type Scope = typeof SCOPES[number];

const CARD_STATUSES = ['planned', 'in_progress', 'done'] as const;
type CardStatus = typeof CARD_STATUSES[number];

const CURRENCIES = ['EUR', 'TRY', 'PLN'] as const;
type Currency = typeof CURRENCIES[number];
const DEFAULT_CURRENCY: Currency = 'EUR';

const EMPLOYEE_LEVELS = ['director', 'manager', 'staff'] as const;
type EmployeeLevel = typeof EMPLOYEE_LEVELS[number];
const DEFAULT_EMPLOYEE_LEVEL: EmployeeLevel = 'staff';

function isOneOf<T extends string>(allowed: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value);
}

function parseScopes(value: unknown): Scope[] {
  if (!Array.isArray(value) || !value.every(item => isOneOf(SCOPES, item))) {
    throw new HttpError(400, `scopes must be an array containing only: ${SCOPES.join(', ')}`);
  }
  return Array.from(new Set(value as Scope[]));
}

function parseEmployeeLevel(value: unknown): EmployeeLevel {
  if (!isOneOf(EMPLOYEE_LEVELS, value)) {
    throw new HttpError(400, `level must be one of: ${EMPLOYEE_LEVELS.join(', ')}`);
  }
  return value;
}

interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

/** Validates a checklist sent by a client: [{ id, text, done }] with unique ids and non-empty text. */
function parseChecklist(value: unknown): ChecklistItem[] {
  if (!Array.isArray(value)) {
    throw new HttpError(400, 'checklist must be an array');
  }
  const ids = new Set<string>();
  return value.map((item: unknown) => {
    const candidate = item as Partial<Record<keyof ChecklistItem, unknown>> | null;
    if (!candidate || typeof candidate.id !== 'string' || !candidate.id
        || typeof candidate.text !== 'string' || !candidate.text.trim()
        || typeof candidate.done !== 'boolean') {
      throw new HttpError(400, 'checklist items must be { id: string, text: non-empty string, done: boolean }');
    }
    if (ids.has(candidate.id)) {
      throw new HttpError(400, 'checklist item ids must be unique');
    }
    ids.add(candidate.id);
    return { id: candidate.id, text: candidate.text.trim(), done: candidate.done };
  });
}

function cardScopes(card: FirebaseFirestore.DocumentData): Scope[] {
  return Array.isArray(card.scopes) ? card.scopes.filter((scope: unknown): scope is Scope => isOneOf(SCOPES, scope)) : [];
}

function isAdministrativeCard(card: FirebaseFirestore.DocumentData): boolean {
  return cardScopes(card).includes('administrative');
}

// ============================================================================
// ACTOR AND PERMISSIONS
// ============================================================================

interface Actor {
  id: string;
  role: string;
  level: EmployeeLevel;
  organizationId: string;
}

/**
 * Identifies who is calling. Until verified tokens are introduced (Phase 2) the
 * identity is the `actorId` the client sends. THIS IS THE ONLY FUNCTION that has
 * to change then: it should verify the bearer token and return the same Actor.
 */
async function resolveActor(req: Request): Promise<Actor> {
  const actorId = req.body?.actorId ?? req.query?.actorId;
  if (typeof actorId !== 'string' || !actorId) {
    throw new HttpError(401, 'actorId is required');
  }
  const userDoc = await db.collection('users').doc(actorId).get();
  if (!userDoc.exists) {
    throw new HttpError(401, 'Unknown user');
  }
  const user = userDoc.data() as FirebaseFirestore.DocumentData;
  return {
    id: userDoc.id,
    role: normalizeRole(user.role),
    level: isOneOf(EMPLOYEE_LEVELS, user.level) ? user.level : DEFAULT_EMPLOYEE_LEVEL,
    organizationId: user.organizationId || ''
  };
}

/** Same as resolveActor, but returns null instead of failing when no identity was sent. */
async function resolveOptionalActor(req: Request): Promise<Actor | null> {
  const actorId = req.body?.actorId ?? req.query?.actorId;
  return actorId === undefined ? null : resolveActor(req);
}

/** Administrative work may be managed by admins and by anyone with level 'director', whatever their role. */
function canManageAdministrative(actor: Actor): boolean {
  return actor.role === 'admin' || actor.level === 'director';
}

/**
 * The single place that decides whether an actor may modify a card. Every
 * card-mutating endpoint calls this with the card as it is stored.
 */
function assertCanEditCard(actor: Actor, card: FirebaseFirestore.DocumentData): void {
  if (actor.role === 'client') {
    throw new HttpError(403, 'Clients cannot modify cards');
  }
  if (card.organizationId !== actor.organizationId) {
    throw new HttpError(403, 'Card belongs to another organization');
  }
  if (isAdministrativeCard(card) && !canManageAdministrative(actor)) {
    throw new HttpError(403, 'This card is restricted to administrators and directors');
  }
}

/** Staff of the board's organization; clients are rejected. */
function assertStaffOfOrganization(actor: Actor, organizationId: string): void {
  if (!NON_CLIENT_ROLES.includes(actor.role)) {
    throw new HttpError(403, 'This action is only available to staff users');
  }
  if (actor.organizationId !== organizationId) {
    throw new HttpError(403, 'Resource belongs to another organization');
  }
}

/** Cards a request may see: archived cards never, administrative cards only for identified staff. */
function isCardVisible(card: FirebaseFirestore.DocumentData, seesAdministrative: boolean): boolean {
  if (card.archived === true) return false;
  return seesAdministrative || !isAdministrativeCard(card);
}

function seesAdministrativeCards(actor: Actor | null): boolean {
  return actor !== null && actor.role !== 'client';
}

// ============================================================================
// ACCOUNTING ENTRIES
// ============================================================================

const ACCOUNTING_TYPES = ['income', 'expense'] as const;
type AccountingType = typeof ACCOUNTING_TYPES[number];

const ACCOUNTING_STATUSES = ['pending', 'paid'] as const;
type AccountingStatus = typeof ACCOUNTING_STATUSES[number];

function accountingEntries(organizationId: string) {
  return db.collection('organizations').doc(organizationId).collection('accountingEntries');
}

/** Entries that belong to a card (a card may own several, e.g. a monthly retainer). */
async function loadCardEntries(organizationId: string, cardId: string) {
  const snapshot = await accountingEntries(organizationId).where('cardId', '==', cardId).get();
  return snapshot.docs.filter(doc => doc.data().source === 'card');
}

/** Reads the organization's base currency (documented default: EUR). */
async function loadBaseCurrency(organizationId: string): Promise<Currency> {
  const organizationDoc = await db.collection('organizations').doc(organizationId).get();
  if (!organizationDoc.exists) {
    throw new HttpError(404, 'Organization not found');
  }
  const baseCurrency = organizationDoc.data()?.baseCurrency;
  if (baseCurrency === undefined) return DEFAULT_CURRENCY;
  if (!isOneOf(CURRENCIES, baseCurrency)) {
    throw new Error(`Organization ${organizationId} has an invalid baseCurrency: ${String(baseCurrency)}`);
  }
  return baseCurrency;
}

/**
 * Hides the accounting entries of a card from the totals (history is kept).
 * Called when the card loses its scope, is archived or is deleted.
 */
async function removeCardAccountingEntries(organizationId: string, cardId: string): Promise<void> {
  const entries = (await loadCardEntries(organizationId, cardId)).filter(doc => doc.data().removed !== true);
  if (entries.length === 0) return;
  const batch = db.batch();
  entries.forEach(doc => batch.update(doc.ref, { removed: true, updatedAt: FieldValue.serverTimestamp() }));
  await batch.commit();
}

/**
 * Keeps the accounting entries of a card in line with the card. Money is never
 * stored on the card: this only creates an empty entry (no amount yet) when the
 * card gets the 'accounting' scope, keeps the title and board name current, and
 * un-removes the entries when the scope comes back or the card is restored.
 * Losing the scope, archiving or deleting the card marks the entries 'removed'.
 */
async function syncAccountingEntry(
  cardId: string,
  boardId: string,
  card: FirebaseFirestore.DocumentData,
  actorId: string,
  options: { cardInactive?: boolean } = {}
): Promise<void> {
  const organizationId: unknown = card.organizationId;
  if (typeof organizationId !== 'string' || !organizationId) return;

  const wantsEntries = !options.cardInactive && card.archived !== true && cardScopes(card).includes('accounting');
  if (!wantsEntries) {
    await removeCardAccountingEntries(organizationId, cardId);
    return;
  }

  const [existing, boardDoc] = await Promise.all([
    loadCardEntries(organizationId, cardId),
    db.collection('boards').doc(boardId).get()
  ]);
  const boardTitle: string = boardDoc.data()?.title ?? '';
  const common = { title: card.title, boardId, boardTitle, removed: false, updatedAt: FieldValue.serverTimestamp() };

  if (existing.length > 0) {
    const batch = db.batch();
    existing.forEach(doc => batch.update(doc.ref, common));
    await batch.commit();
    return;
  }

  await accountingEntries(organizationId).doc(cardId).set({
    ...common,
    source: 'card',
    cardId,
    type: 'income' satisfies AccountingType,
    currency: await loadBaseCurrency(organizationId),
    status: 'pending' satisfies AccountingStatus,
    date: card.dueDate instanceof Timestamp ? card.dueDate : Timestamp.now(),
    createdAt: FieldValue.serverTimestamp(),
    createdBy: actorId
  });
}

const NON_CLIENT_ROLES = ['admin', 'employee', 'accountant'];
/** Roles that may read the accounting history. */
const ACCOUNTING_ROLES = ['admin', 'accountant'];

/**
 * The single place that decides who may see or change money (entries, amounts,
 * salaries): administrators and accountants. Every accounting endpoint and
 * every response that could carry a salary goes through it.
 */
function assertCanAccessAccounting(actor: Actor): void {
  if (!ACCOUNTING_ROLES.includes(actor.role)) {
    throw new HttpError(403, 'Accounting is only available to administrators and accountants');
  }
}

function canAccessAccounting(actor: Actor | null, organizationId: string): boolean {
  return actor !== null && ACCOUNTING_ROLES.includes(actor.role) && actor.organizationId === organizationId;
}

/** Accounting access plus membership of the organization whose data is requested. */
function assertAccountingOrganization(actor: Actor, organizationId: string): void {
  assertCanAccessAccounting(actor);
  if (actor.organizationId !== organizationId) {
    throw new HttpError(403, 'Resource belongs to another organization');
  }
}

interface Salary {
  amount: number;
  currency: Currency;
}

/** Monthly gross salary of an employee, or null to clear it. */
function parseSalary(value: unknown): Salary | null {
  if (value === null) return null;
  const candidate = value as Partial<Record<keyof Salary, unknown>> | undefined;
  if (typeof value !== 'object' || !candidate || !isOneOf(CURRENCIES, candidate.currency)) {
    throw new HttpError(400, `salary must be null or { amount, currency } with currency one of: ${CURRENCIES.join(', ')}`);
  }
  return { amount: parseAmount(candidate.amount, 'salary.amount'), currency: candidate.currency };
}

/** Positive amount with at most 2 decimals. */
function parseAmount(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new HttpError(400, `${field} must be a number greater than 0`);
  }
  if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) {
    throw new HttpError(400, `${field} must have at most 2 decimals`);
  }
  return Math.round(value * 100) / 100;
}

/** A stored salary in its API shape; invalid data is reported, never invented. */
function readSalary(userId: string, value: unknown): Salary | null {
  if (value === undefined) return null;
  const salary = value as Partial<Record<keyof Salary, unknown>> | null;
  if (!salary || typeof salary.amount !== 'number' || !isOneOf(CURRENCIES, salary.currency)) {
    logger.error(`User ${userId} has an invalid salary`, { salary: value });
    throw new Error(`User ${userId} has an invalid salary`);
  }
  return { amount: salary.amount, currency: salary.currency };
}

/** User data for a response: never the password, and the salary only when the caller may see money. */
function toUserResponse(data: FirebaseFirestore.DocumentData, includeSalary: boolean) {
  const { password: _password, salary, ...rest } = data;
  return includeSalary && salary !== undefined ? { ...rest, salary } : rest;
}

/** Users are never returned with their password; only create endpoints hand out a one-time tempPassword. */
function withoutPassword<T extends { password?: unknown }>(user: T): Omit<T, 'password'> {
  const { password: _password, ...rest } = user;
  return rest;
}

function normalizeRole(role: unknown): string {
  return String(role || '').toLowerCase().trim();
}

/** Loads a user and verifies it belongs to the given organization. */
async function requireOrgUser(userId: string, organizationId: string) {
  const userDoc = await db.collection('users').doc(userId).get();
  if (!userDoc.exists) {
    throw new HttpError(400, 'User not found');
  }
  const user = userDoc.data() as FirebaseFirestore.DocumentData;
  if (user.organizationId !== organizationId) {
    throw new HttpError(400, 'User does not belong to this organization');
  }
  const result: FirebaseFirestore.DocumentData = { ...user, id: userDoc.id };
  return result;
}

/** Resolves board and list titles for a set of cards (one read per board / list). */
async function loadBoardAndListContext(cardDocs: FirebaseFirestore.QueryDocumentSnapshot[]) {
  const boardIds = Array.from(new Set(cardDocs.map(doc => doc.ref.parent.parent?.id as string)));
  const boards = new Map<string, FirebaseFirestore.DocumentData>();
  const lists = new Map<string, FirebaseFirestore.DocumentData>();

  const listRefs = Array.from(new Set(cardDocs.map(doc => `${doc.ref.parent.parent?.id}/${doc.data().listId}`)));
  const [boardDocs, listDocs] = await Promise.all([
    boardIds.length ? db.getAll(...boardIds.map(id => db.collection('boards').doc(id))) : Promise.resolve([]),
    listRefs.length
      ? db.getAll(...listRefs.map(key => {
          const [boardId, listId] = key.split('/');
          return db.collection('boards').doc(boardId).collection('lists').doc(listId);
        }))
      : Promise.resolve([])
  ]);
  boardDocs.forEach(doc => { if (doc.exists) boards.set(doc.id, doc.data() as FirebaseFirestore.DocumentData); });
  listDocs.forEach(doc => {
    if (doc.exists) lists.set(`${doc.ref.parent.parent?.id}/${doc.id}`, doc.data() as FirebaseFirestore.DocumentData);
  });
  return { boards, lists };
}

// ============================================================================
// AUTHENTICATION ENDPOINTS
// ============================================================================

export const login = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { email, password } = req.body;

      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      // Look the user up in Firestore
      const userDoc = await db.collection('users').where('email', '==', email).get();
      
      if (userDoc.empty) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      const user = userDoc.docs[0].data();
      
      // Simple password check (in production, use proper hashing)
      if (user.password !== password) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      // Generate a simple token
      const token = `firebase-token-${Date.now()}`;
      
      return res.json({
        token,
        user: {
          id: userDoc.docs[0].id,
          name: user.name,
          surname: user.surname || '',
          email: user.email,
          role: user.role,
          position: user.position || '',
          company: user.company || '',
          level: isOneOf(EMPLOYEE_LEVELS, user.level) ? user.level : DEFAULT_EMPLOYEE_LEVEL,
          organizationId: user.organizationId,
          backendToken: token
        }
      });
    } catch (error) {
      logger.error('Login error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

// ============================================================================
// BOARDS ENDPOINTS
// ============================================================================

export const getBoard = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const { boardId } = req.query;

        if (!boardId) {
          return res.status(400).json({ error: 'Board ID is required' });
        }

        // Administrative cards are only returned to an identified staff member.
        const actor = await resolveOptionalActor(req);

        // Get board data and all related data in parallel
        const [boardDoc, listsSnapshot, cardsSnapshot] = await Promise.all([
          db.collection('boards').doc(boardId as string).get(),
          db.collection('boards')
            .doc(boardId as string)
            .collection('lists')
            .orderBy('position', 'asc')
            .get(),
          db.collection('boards')
            .doc(boardId as string)
            .collection('cards')
            .get()
        ]);
        
        if (!boardDoc.exists) {
          return res.status(404).json({ error: 'Board not found' });
        }

        const boardData = boardDoc.data();
        
        // Group cards by listId for efficient processing
        const cardsByListId = new Map();
        const visibleCardDocs = cardsSnapshot.docs.filter(cardDoc => isCardVisible(cardDoc.data(), seesAdministrativeCards(actor)));
        visibleCardDocs.forEach(cardDoc => {
          const cardData = cardDoc.data();
          const listId = cardData.listId;
          if (!cardsByListId.has(listId)) {
            cardsByListId.set(listId, []);
          }
          cardsByListId.get(listId).push(serializeCard(cardDoc.id, cardData));
        });

        // Sort cards by position
        cardsByListId.forEach(cards => {
          cards.sort((a: any, b: any) => (a.position || 0) - (b.position || 0));
        });

        // Build lists with their cards
        const lists = listsSnapshot.docs.map(listDoc => {
          const listData = listDoc.data();
          const cards = cardsByListId.get(listDoc.id) || [];
          
          return {
            id: listDoc.id,
            ...listData,
            cards
          };
        });

        return res.json({
          id: boardDoc.id,
          ...boardData,
          lists
        });
      } catch (error) {
        return respondWithError(res, 'Get board', error);
      }
    });
  }
);

export const getBoards = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { userId, role, clientId } = req.query;

      if (!userId) {
        return res.status(400).json({ error: 'User ID is required' });
      }

      let boardsSnapshot;

      // Filter based on role
      if (role === 'client' && clientId) {
        // Clients can see boards assigned to them via clientId OR boards where they are members
        // Get boards where clientId matches
        const clientIdBoardsSnapshot = await db.collection('boards')
          .where('clientId', '==', clientId)
          .get();
        
        // Get boards where client is a member
        const memberBoardsSnapshot = await db.collection('boards')
          .where('members', 'array-contains', clientId)
          .get();
        
        // Combine and deduplicate
        const allBoardDocs = new Map();
        clientIdBoardsSnapshot.docs.forEach(doc => {
          allBoardDocs.set(doc.id, doc);
        });
        memberBoardsSnapshot.docs.forEach(doc => {
          allBoardDocs.set(doc.id, doc);
        });
        
        // Convert to array and sort
        boardsSnapshot = {
          docs: Array.from(allBoardDocs.values()).sort((a, b) => {
            const aTime = a.data()?.createdAt?.seconds || 0;
            const bTime = b.data()?.createdAt?.seconds || 0;
            return bTime - aTime;
          }).slice(0, 50)
        } as any;
      } else if (role === 'employee') {
        // Employees can see the boards they are members of
        const memberBoardsSnapshot = await db.collection('boards')
          .where('members', 'array-contains', userId)
          .get();

        // Convert to array and sort
        boardsSnapshot = {
          docs: memberBoardsSnapshot.docs.sort((a, b) => {
            const aTime = a.data()?.createdAt?.seconds || 0;
            const bTime = b.data()?.createdAt?.seconds || 0;
            return bTime - aTime;
          }).slice(0, 50)
        } as any;
      } else {
        // Admin can see all boards (or boards they are members of)
        boardsSnapshot = await db.collection('boards')
          .where('members', 'array-contains', userId)
          .orderBy('createdAt', 'desc')
          .limit(50)
          .get();
      }

      // Clients never receive administrative cards; archived cards are hidden for everyone.
      const seesAdministrative = normalizeRole(role) !== 'client';

      // Use Promise.all for parallel processing
      const boardPromises = boardsSnapshot.docs.map(async (doc) => {
        const boardData = doc.data();
        
        // Get lists and cards in parallel
        const [listsSnapshot, cardsSnapshot] = await Promise.all([
          db.collection('boards')
            .doc(doc.id)
            .collection('lists')
            .orderBy('position', 'asc')
            .get(),
          db.collection('boards')
            .doc(doc.id)
            .collection('cards')
            .get()
        ]);

        // Group cards by listId for efficient processing
        const cardsByListId = new Map();
        cardsSnapshot.docs
          .filter(cardDoc => isCardVisible(cardDoc.data(), seesAdministrative))
          .forEach(cardDoc => {
            const cardData = cardDoc.data();
            const listId = cardData.listId;
            if (!cardsByListId.has(listId)) {
              cardsByListId.set(listId, []);
            }
            cardsByListId.get(listId).push(serializeCard(cardDoc.id, cardData));
          });

        // Sort cards by position
        cardsByListId.forEach(cards => {
          cards.sort((a: any, b: any) => (a.position || 0) - (b.position || 0));
        });

        // Build lists with their cards
        const lists = listsSnapshot.docs.map(listDoc => {
          const listData = listDoc.data();
          const cards = cardsByListId.get(listDoc.id) || [];
          
          return {
            id: listDoc.id,
            ...listData,
            cards
          };
        });

        return {
          id: doc.id,
          ...boardData,
          lists
        };
      });

      const boardsResult = await Promise.all(boardPromises);
      
      // Filter out deleted boards
      const activeBoards = boardsResult.filter((board: any) => !board.deleted);
      
      // Sort boards: pinned first, then by creation date
      activeBoards.sort((a: any, b: any) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        const aTime = a.createdAt?.seconds || 0;
        const bTime = b.createdAt?.seconds || 0;
        return bTime - aTime; // Newest first
      });
      
      return res.json(activeBoards);
    } catch (error) {
      logger.error('Get boards error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

export const createBoard = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { title, description, organizationId, userId, color } = req.body;

      if (!title || !userId) {
        return res.status(400).json({ error: 'Title and user ID are required' });
      }
      if (typeof organizationId !== 'string' || !organizationId) {
        return res.status(400).json({ error: 'Organization ID is required' });
      }

      // Accountants work on every board like employees, so new boards stay visible to them.
      const orgUsers = await db.collection('users').where('organizationId', '==', organizationId).get();
      const accountantIds = orgUsers.docs
        .filter(doc => normalizeRole(doc.data().role) === 'accountant')
        .map(doc => doc.id);

      const boardData = {
        title,
        description: description || '',
        organizationId,
        color: color || '#3B82F6',
        members: Array.from(new Set([userId, ...accountantIds])),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      };

      const docRef = await db.collection('boards').add(boardData);

      return res.json({
        id: docRef.id,
        ...boardData
      });
    } catch (error) {
      logger.error('Create board error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

export const updateBoard = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { id, ...updateData } = req.body;

      if (!id) {
        return res.status(400).json({ error: 'Board ID is required' });
      }

      // If deleted flag is set, delete the board and all its nested collections
      if (updateData.deleted) {
        const boardRef = db.collection('boards').doc(id);
        
        try {
          // Delete all cards (cards are directly under board)
          const cardsSnapshot = await boardRef.collection('cards').get();
          // Accounting history is kept: the entries of the deleted cards are only hidden.
          for (const cardDoc of cardsSnapshot.docs) {
            const organizationId: unknown = cardDoc.data().organizationId;
            if (typeof organizationId === 'string' && organizationId) {
              await removeCardAccountingEntries(organizationId, cardDoc.id);
            }
          }
          const cardDeletePromises = cardsSnapshot.docs.map(cardDoc => cardDoc.ref.delete());
          await Promise.all(cardDeletePromises);
          
          // Delete all lists
          const listsSnapshot = await boardRef.collection('lists').get();
          const listDeletePromises = listsSnapshot.docs.map(listDoc => listDoc.ref.delete());
          await Promise.all(listDeletePromises);
          
          // Finally delete the board document
          await boardRef.delete();
          
          logger.info(`Board ${id} and all nested data deleted successfully`);
          return res.json({ success: true, message: 'Board and all nested data deleted' });
        } catch (error) {
          logger.error(`Error deleting board ${id}:`, error);
          return res.status(500).json({ error: 'Failed to delete board and nested data' });
        }
      }

      await db.collection('boards').doc(id).update({
        ...updateData,
        updatedAt: FieldValue.serverTimestamp()
      });

      const updatedDoc = await db.collection('boards').doc(id).get();
      
      return res.json({
        id: updatedDoc.id,
        ...updatedDoc.data()
      });
    } catch (error) {
      logger.error('Update board error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

// ============================================================================
// LISTS ENDPOINTS
// ============================================================================

export const createList = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { boardId, title, position } = req.body;

      if (!boardId || !title) {
        return res.status(400).json({ error: 'Board ID and title are required' });
      }

      const now = new Date().toISOString();
      const listData = {
        title,
        position: position || 0,
        boardId,
        isDone: false,
        clientId: null as string | null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      };

      const docRef = await db.collection('boards')
        .doc(boardId)
        .collection('lists')
        .add(listData);

      return res.json({
        id: docRef.id,
        title,
        position: position || 0,
        boardId,
        isDone: false,
        clientId: null,
        cards: [],
        createdAt: now,
        updatedAt: now
      });
    } catch (error) {
      logger.error('Create list error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

const UPDATABLE_LIST_FIELDS = ['title', 'position', 'isDone', 'clientId'];

/** A list may only be assigned to a (non-deleted) client of the board's own organization. */
async function assertClientBelongsToBoard(clientId: string, boardId: string): Promise<void> {
  const [boardDoc, clientDoc] = await Promise.all([
    db.collection('boards').doc(boardId).get(),
    db.collection('clients').doc(clientId).get()
  ]);
  if (!boardDoc.exists) {
    throw new HttpError(404, 'Board not found');
  }
  const client = clientDoc.data();
  if (!clientDoc.exists || client?.deleted === true || client?.organizationId !== boardDoc.data()?.organizationId) {
    throw new HttpError(400, 'Client does not belong to this board\'s organization');
  }
}

export const updateList = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { id: listId, boardId: requestedBoardId, ...updateData } = req.body;

      if (!listId) {
        return res.status(400).json({ error: 'List ID is required' });
      }

      const unknownFields = Object.keys(updateData).filter(key => !UPDATABLE_LIST_FIELDS.includes(key));
      if (unknownFields.length > 0) {
        throw new HttpError(400, `Unsupported list field(s): ${unknownFields.join(', ')}`);
      }

      const located = await locateList(listId, typeof requestedBoardId === 'string' ? requestedBoardId : undefined);
      if (!located) {
        throw new HttpError(404, 'List not found');
      }

      const changes: Record<string, unknown> = {};

      if (updateData.title !== undefined) {
        if (typeof updateData.title !== 'string' || !updateData.title.trim()) {
          throw new HttpError(400, 'title must be a non-empty string');
        }
        changes.title = updateData.title.trim();
      }
      if (updateData.position !== undefined) {
        if (typeof updateData.position !== 'number' || !Number.isFinite(updateData.position)) {
          throw new HttpError(400, 'position must be a number');
        }
        changes.position = updateData.position;
      }
      if (updateData.isDone !== undefined) {
        if (typeof updateData.isDone !== 'boolean') {
          throw new HttpError(400, 'isDone must be a boolean');
        }
        changes.isDone = updateData.isDone;
      }
      if (updateData.clientId !== undefined) {
        if (updateData.clientId === null) {
          changes.clientId = null;
        } else {
          if (typeof updateData.clientId !== 'string' || !updateData.clientId) {
            throw new HttpError(400, 'clientId must be a client ID or null');
          }
          await assertClientBelongsToBoard(updateData.clientId, located.boardId);
          changes.clientId = updateData.clientId;
        }
      }

      await located.ref.update({
        ...changes,
        updatedAt: FieldValue.serverTimestamp()
      });

      const updatedDoc = await located.ref.get();

      return res.json({
        id: updatedDoc.id,
        ...updatedDoc.data()
      });
    } catch (error) {
      return respondWithError(res, 'Update list', error);
    }
  });
});

// ============================================================================
// CARDS ENDPOINTS
// ============================================================================

export const createCard = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { boardId, listId, title, description, dueDate, position } = req.body;

      if (!boardId || !listId || !title) {
        return res.status(400).json({ error: 'Board ID, List ID, and title are required' });
      }

      const boardDoc = await db.collection('boards').doc(boardId).get();
      if (!boardDoc.exists) {
        throw new HttpError(404, 'Board not found');
      }

      const cardData = {
        title,
        description: description || '',
        dueDate: parseDueDate(dueDate) ?? null,
        listId,
        boardId,
        organizationId: boardDoc.data()?.organizationId || '',
        position: position || 0,
        memberIds: [] as string[],
        scopes: [] as Scope[],
        checklist: [] as ChecklistItem[],
        archived: false,
        attachments: [],
        comments: [],
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      };

      const docRef = await db.collection('boards')
        .doc(boardId)
        .collection('cards')
        .add(cardData);

      const created = await docRef.get();
      return res.json(serializeCard(docRef.id, created.data() as FirebaseFirestore.DocumentData));
    } catch (error) {
      return respondWithError(res, 'Create card', error);
    }
  });
});

const UPDATABLE_CARD_FIELDS = [
  'title', 'description', 'dueDate', 'listId', 'position', 'attachments',
  'scopes', 'status', 'checklist'
];

export const updateCard = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const actor = await resolveActor(req);
      const { id, boardId: requestedBoardId, actorId: _actorId, ...updateData } = req.body;
      const located = await requireCard(id, requestedBoardId);
      assertCanEditCard(actor, located.data);

      // Membership (addCardMember / removeCardMember), archiving (archiveCard /
      // restoreCard) and the denormalized ids have their own endpoints and are
      // never writable through here.
      const unknownFields = Object.keys(updateData).filter(key => !UPDATABLE_CARD_FIELDS.includes(key));
      if (unknownFields.length > 0) {
        throw new HttpError(400, `Unsupported card field(s): ${unknownFields.join(', ')}`);
      }

      const changes: Record<string, unknown> = {};

      if (updateData.title !== undefined) {
        if (typeof updateData.title !== 'string' || !updateData.title.trim()) {
          throw new HttpError(400, 'title must be a non-empty string');
        }
        changes.title = updateData.title.trim();
      }
      if (updateData.description !== undefined) {
        if (typeof updateData.description !== 'string') {
          throw new HttpError(400, 'description must be a string');
        }
        changes.description = updateData.description;
      }
      const dueDate = parseDueDate(updateData.dueDate);
      if (dueDate !== undefined) {
        changes.dueDate = dueDate;
      }
      if (updateData.listId !== undefined) {
        if (typeof updateData.listId !== 'string' || !updateData.listId) {
          throw new HttpError(400, 'listId must be a string');
        }
        changes.listId = updateData.listId;
      }
      if (updateData.position !== undefined) {
        if (typeof updateData.position !== 'number' || !Number.isFinite(updateData.position)) {
          throw new HttpError(400, 'position must be a number');
        }
        changes.position = updateData.position;
      }
      if (updateData.attachments !== undefined) {
        if (!Array.isArray(updateData.attachments)) {
          throw new HttpError(400, 'attachments must be an array');
        }
        changes.attachments = updateData.attachments;
      }
      if (updateData.checklist !== undefined) {
        changes.checklist = parseChecklist(updateData.checklist);
      }
      if (updateData.scopes !== undefined) {
        const scopes = parseScopes(updateData.scopes);
        const addsAdministrative = scopes.includes('administrative') && !isAdministrativeCard(located.data);
        if (addsAdministrative && !canManageAdministrative(actor)) {
          throw new HttpError(403, 'Only administrators and directors can mark a card as administrative');
        }
        changes.scopes = scopes;
      }
      if (updateData.status !== undefined) {
        if (updateData.status !== null && !isOneOf(CARD_STATUSES, updateData.status)) {
          throw new HttpError(400, `status must be null or one of: ${CARD_STATUSES.join(', ')}`);
        }
        changes.status = updateData.status === null ? FieldValue.delete() : updateData.status;
      }
      await located.ref.update({
        ...changes,
        updatedAt: FieldValue.serverTimestamp()
      });

      const updatedDoc = await located.ref.get();
      const updated = updatedDoc.data() as FirebaseFirestore.DocumentData;
      await syncAccountingEntry(located.cardId, located.boardId, updated, actor.id);
      return res.json(serializeCard(updatedDoc.id, updated));
    } catch (error) {
      return respondWithError(res, 'Update card', error);
    }
  });
});

// ============================================================================
// FILE UPLOAD ENDPOINTS
// ============================================================================

export const uploadFile = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { boardId, cardId, fileName, fileType, fileData } = req.body;

      if (!boardId || !fileName || !fileData) {
        return res.status(400).json({ error: 'Board ID, file name, and file data are required' });
      }

      // Uploading to a card is a card modification.
      if (cardId) {
        const actor = await resolveActor(req);
        const card = await requireCard(cardId, boardId);
        assertCanEditCard(actor, card.data);
      }

      // Convert base64 to buffer
      const fileBuffer = Buffer.from(fileData, 'base64');
      
      // Upload to Firebase Storage
      const bucket = storage.bucket();
      const filePath = `boards/${boardId}/cards/${cardId || 'general'}/${fileName}`;
      const file = bucket.file(filePath);

      await file.save(fileBuffer, {
        metadata: {
          contentType: fileType || 'application/octet-stream'
        }
      });

      // Get download URL - use public URL for emulator, signed URL for production
      let url: string;
      if (process.env.FUNCTIONS_EMULATOR === 'true') {
        // In emulator, use a direct storage URL
        url = `http://localhost:9199/v0/b/${bucket.name}/o/${encodeURIComponent(filePath)}?alt=media`;
      } else {
        const [signedUrl] = await file.getSignedUrl({
          action: 'read',
          expires: '03-01-2500'
        });
        url = signedUrl;
      }

      // Save file metadata to Firestore
      const fileDoc = await db.collection('files').add({
        fileName,
        originalName: fileName,
        url,
        size: fileBuffer.length,
        mimeType: fileType || 'application/octet-stream',
        boardId,
        cardId: cardId || null,
        uploadedAt: FieldValue.serverTimestamp()
      });

      return res.json({
        id: fileDoc.id,
        fileName,
        url,
        size: fileBuffer.length,
        mimeType: fileType || 'application/octet-stream'
      });
    } catch (error) {
      return respondWithError(res, 'Upload file', error);
    }
  });
});

// ============================================================================
// CARDS ENDPOINTS
// ============================================================================

export const getCards = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { listId, boardId } = req.query;

      if (boardId) {
        const actor = await resolveOptionalActor(req);
        const seesAdministrative = seesAdministrativeCards(actor);

        // Get all visible cards for a board (no archived cards, administrative cards for staff only)
        const cardsSnapshot = await db.collection('boards')
          .doc(boardId as string)
          .collection('cards')
          .get();

        const cards = cardsSnapshot.docs
          .filter((doc) => isCardVisible(doc.data(), seesAdministrative))
          .map((doc) => serializeCard(doc.id, doc.data()));

        return res.json(cards);
      } else if (listId) {
        // Get cards for a specific list - need to find boardId first
        // This is complex, so we'll require boardId for now
        return res.status(400).json({ error: 'Board ID is required when filtering by list ID' });
      } else {
        return res.status(400).json({ error: 'Board ID is required' });
      }
    } catch (error) {
      return respondWithError(res, 'Get cards', error);
    }
  });
});

// ============================================================================
// COMMENTS ENDPOINTS
// ============================================================================

export const createComment = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { cardId, boardId, text, authorId, authorName } = req.body;

      if (!cardId || !boardId || !text || !authorId || !authorName) {
        return res.status(400).json({ error: 'Card ID, Board ID, text, author ID, and author name are required' });
      }

      const actor = await resolveActor(req);
      const located = await requireCard(cardId, boardId);
      assertCanEditCard(actor, located.data);
      const cardRef = located.ref;

      // Create comment document
      const commentData = {
        cardId,
        boardId,
        authorId,
        text,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        author: {
          id: authorId,
          name: authorName
        }
      };

      const commentRef = await db.collection('boards')
        .doc(boardId)
        .collection('cards')
        .doc(cardId)
        .collection('comments')
        .add(commentData);

      // Update card's updatedAt timestamp
      await cardRef.update({
        updatedAt: FieldValue.serverTimestamp()
      });

      const commentDoc = await commentRef.get();
      const commentDataWithId = commentDoc.data();
      
      // Convert timestamp to ISO string for response
      const createdAt = commentDataWithId?.createdAt 
        ? (commentDataWithId.createdAt as any).toDate().toISOString()
        : new Date().toISOString();
      const updatedAt = commentDataWithId?.updatedAt
        ? (commentDataWithId.updatedAt as any).toDate().toISOString()
        : new Date().toISOString();

      return res.json({
        id: commentRef.id,
        cardId,
        authorId,
        text,
        createdAt,
        updatedAt,
        author: {
          id: authorId,
          name: authorName
        }
      });
    } catch (error) {
      return respondWithError(res, 'Create comment', error);
    }
  });
});

export const getComments = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { cardId, boardId } = req.query;

      if (!cardId || !boardId) {
        return res.status(400).json({ error: 'Card ID and Board ID are required' });
      }

      // Comments are internal: staff of the card's organization only, and the
      // comments of an administrative card only for members of its board.
      const actor = await resolveActor(req);
      const located = await requireCard(cardId, boardId);
      assertStaffOfOrganization(actor, located.data.organizationId);
      if (isAdministrativeCard(located.data)) {
        const boardDoc = await db.collection('boards').doc(located.boardId).get();
        const boardMembers: unknown[] = boardDoc.data()?.members ?? [];
        if (!boardMembers.includes(actor.id)) {
          throw new HttpError(403, 'Comments of administrative cards are only visible to board members');
        }
      }

      // Get all comments for the card
      const commentsSnapshot = await db.collection('boards')
        .doc(boardId as string)
        .collection('cards')
        .doc(cardId as string)
        .collection('comments')
        .orderBy('createdAt', 'asc')
        .get();

      const comments = commentsSnapshot.docs.map((doc: any) => {
        const data = doc.data();
        const createdAt = data.createdAt 
          ? (data.createdAt as any).toDate().toISOString()
          : new Date().toISOString();
        const updatedAt = data.updatedAt
          ? (data.updatedAt as any).toDate().toISOString()
          : new Date().toISOString();

        return {
          id: doc.id,
          cardId: data.cardId,
          authorId: data.authorId,
          text: data.text,
          createdAt,
          updatedAt,
          author: data.author || {
            id: data.authorId,
            name: data.authorName || 'Unknown'
          }
        };
      });

      return res.json(comments);
    } catch (error) {
      return respondWithError(res, 'Get comments', error);
    }
  });
});

export const deleteComment = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { commentId, cardId, boardId } = req.body;

      if (!commentId || !cardId || !boardId) {
        return res.status(400).json({ error: 'Comment ID, Card ID, and Board ID are required' });
      }

      const actor = await resolveActor(req);
      const located = await requireCard(cardId, boardId);
      assertCanEditCard(actor, located.data);

      // Delete comment
      await located.ref.collection('comments').doc(commentId).delete();

      // Update card's updatedAt timestamp
      await located.ref.update({
        updatedAt: FieldValue.serverTimestamp()
      });

      return res.json({ success: true, message: 'Comment deleted successfully' });
    } catch (error) {
      return respondWithError(res, 'Delete comment', error);
    }
  });
});

// ============================================================================
// ORGANIZATIONS ENDPOINTS
// ============================================================================

export const getOrganizations = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { userId } = req.query;

      if (!userId) {
        return res.status(400).json({ error: 'User ID is required' });
      }

      const orgsSnapshot = await db.collection('organizations')
        .where('members', 'array-contains', userId)
        .get();

      const organizations = orgsSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      return res.json(organizations);
    } catch (error) {
      logger.error('Get organizations error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

export const getEmployees = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { organizationId } = req.query;

      if (!organizationId) {
        return res.status(400).json({ error: 'Organization ID is required' });
      }

      // Salaries are part of the response only for administrators and accountants.
      const actor = await resolveOptionalActor(req);
      const includeSalary = canAccessAccounting(actor, String(organizationId));

      // Get all users from organization
      const usersSnapshot = await db.collection('users')
        .where('organizationId', '==', organizationId)
        .get();

      // STRICT FILTER: Only return employees, accountants, admins - ABSOLUTELY NO CLIENTS
      const employees = usersSnapshot.docs
        .map(doc => {
          const data = doc.data();
          return {
            id: doc.id,
            ...toUserResponse(data, includeSalary),
            level: isOneOf(EMPLOYEE_LEVELS, data.level) ? data.level : DEFAULT_EMPLOYEE_LEVEL
          };
        })
        .filter((user: any) => {
          const role = String(user.role || '').toLowerCase().trim();
          // STRICTLY EXCLUDE clients
          if (role === 'client') {
            logger.info(`Filtered out client user: ${user.id} with role: ${role}`);
            return false;
          }
          // Only include: employee, accountant, admin
          const allowedRoles = ['employee', 'accountant', 'admin'];
          const isAllowed = allowedRoles.includes(role);
          if (!isAllowed) {
            logger.info(`Filtered out user: ${user.id} with role: ${role} (not in allowed roles)`);
          }
          return isAllowed;
        });
      
      logger.info(`getEmployees: Returning ${employees.length} employees (filtered from ${usersSnapshot.docs.length} total users)`);

      return res.json(employees);
    } catch (error) {
      return respondWithError(res, 'Get employees', error);
    }
  });
});

export const createEmployee = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { organizationId, email, name, surname, position, phone, role, password, level, salary } = req.body;

      if (!organizationId || !email || !name || !surname) {
        return res.status(400).json({ error: 'Missing required fields' });
      }
      const employeeLevel = level === undefined ? DEFAULT_EMPLOYEE_LEVEL : parseEmployeeLevel(level);

      // Setting a salary is only for administrators and accountants.
      let employeeSalary: Salary | null = null;
      let includeSalary = false;
      if (salary !== undefined && salary !== null) {
        const actor = await resolveActor(req);
        assertAccountingOrganization(actor, organizationId);
        employeeSalary = parseSalary(salary);
        includeSalary = true;
      }

      // Generate a random password if not provided
      const generatedPassword = password || `emp${Math.random().toString(36).substring(2, 8)}`;

      const employeeData = {
        email,
        name,
        surname,
        password: generatedPassword,
        position: position || '',
        phone: phone || '',
        role: role || 'employee',
        level: employeeLevel,
        organizationId,
        ...(employeeSalary ? { salary: employeeSalary } : {}),
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const employeeRef = await db.collection('users').add(employeeData);

      return res.json({
        id: employeeRef.id,
        tempPassword: generatedPassword, // Return password so admin can share it
        ...toUserResponse(employeeData, includeSalary)
      });
    } catch (error) {
      return respondWithError(res, 'Create employee', error);
    }
  });
});

export const updateEmployee = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { id, actorId: _actorId, ...updateData } = req.body;
      
      if (!id) {
        return res.status(400).json({ error: 'Employee ID is required' });
      }

      const { salary, ...otherChanges } = updateData;
      const changes: Record<string, unknown> = { ...otherChanges };
      if (changes.level !== undefined) {
        changes.level = parseEmployeeLevel(changes.level);
      }

      const employeeRef = db.collection('users').doc(id);
      if (salary !== undefined) {
        // Salaries are only for administrators and accountants of the employee's organization.
        const actor = await resolveActor(req);
        const employeeDoc = await employeeRef.get();
        if (!employeeDoc.exists) {
          throw new HttpError(404, 'Employee not found');
        }
        assertAccountingOrganization(actor, employeeDoc.data()?.organizationId);
        const parsedSalary = parseSalary(salary);
        changes.salary = parsedSalary === null ? FieldValue.delete() : parsedSalary;
      }
      await employeeRef.update({
        ...changes,
        updatedAt: new Date()
      });

      logger.info(`Employee ${id} updated successfully`);
      return res.json({ success: true, message: 'Employee updated successfully' });
    } catch (error) {
      return respondWithError(res, 'Update employee', error);
    }
  });
});

export const deleteEmployee = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { id, organizationId } = req.body;
      
      logger.info(`Delete employee request:`, { id, organizationId, method: req.method });
      
      if (!id) {
        logger.warn('Employee ID is missing in delete request');
        return res.status(400).json({ error: 'Employee ID is required' });
      }

      // Check if employee exists before deleting
      const employeeRef = db.collection('users').doc(id);
      const employeeDoc = await employeeRef.get();
      
      if (!employeeDoc.exists) {
        logger.warn(`Employee ${id} not found in users collection`);
        return res.status(404).json({ error: 'Employee not found' });
      }

      const employeeData = employeeDoc.data();
      // Make sure we're not deleting a client
      if (employeeData?.role?.toLowerCase() === 'client') {
        logger.warn(`Attempted to delete client ${id} using deleteEmployee endpoint`);
        return res.status(400).json({ error: 'Cannot delete client using deleteEmployee endpoint. Use deleteClient instead.' });
      }

      // Delete from users collection
      await employeeRef.delete();

      logger.info(`Employee ${id} deleted successfully`);
      return res.status(200).json({ success: true, message: 'Employee deleted successfully' });
    } catch (error: any) {
      logger.error('Error deleting employee:', error);
      const errorMessage = error?.message || 'Failed to delete employee';
      return res.status(500).json({ error: errorMessage });
    }
  });
});

// ============================================================================
// CLIENT MANAGEMENT
// ============================================================================

export const getClients = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { organizationId } = req.query;
      
      if (!organizationId) {
        return res.status(400).json({ error: 'organizationId is required' });
      }

      const clientsSnapshot = await db.collection('clients')
        .where('organizationId', '==', organizationId)
        .get();

      // Filter out deleted clients in memory
      const clients = clientsSnapshot.docs
        .map(doc => ({ id: doc.id, ...withoutPassword(doc.data()) }))
        .filter((client: any) => !client.deleted);

      return res.json(clients);
    } catch (error) {
      console.error('Error fetching clients:', error);
      return res.status(500).json({ error: 'Failed to fetch clients' });
    }
  });
});

export const createClient = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { organizationId, name, email, phone, company, address, notes, password } = req.body;
      
      if (!organizationId || !name || !email) {
        return res.status(400).json({ error: 'organizationId, name, and email are required' });
      }

      // Generate a random password if not provided
      const generatedPassword = password || `client${Math.random().toString(36).substring(2, 8)}`;

      const clientData = {
        organizationId,
        name,
        email,
        password: generatedPassword,
        phone: phone || '',
        company: company || name,
        address: address || '',
        notes: notes || '',
        role: 'client',
        status: 'active',
        projects: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        deleted: false
      };

      const docRef = await db.collection('clients').add(clientData);
      
      // Also add to users collection for login
      await db.collection('users').doc(docRef.id).set(clientData);
      
      return res.status(201).json({
        id: docRef.id,
        tempPassword: generatedPassword, // Return password so admin can share it
        ...withoutPassword(clientData)
      });
    } catch (error) {
      console.error('Error creating client:', error);
      return res.status(500).json({ error: 'Failed to create client' });
    }
  });
});

export const updateClient = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { id, ...updateData } = req.body;
      
      if (!id) {
        return res.status(400).json({ error: 'Client ID is required' });
      }

      const clientRef = db.collection('clients').doc(id);
      await clientRef.update({
        ...updateData,
        updatedAt: new Date().toISOString()
      });

      // Also update in users collection if exists
      const userRef = db.collection('users').doc(id);
      const userDoc = await userRef.get();
      if (userDoc.exists) {
        await userRef.update({
          ...updateData,
          updatedAt: new Date().toISOString()
        });
      }

      return res.json({ success: true, message: 'Client updated successfully' });
    } catch (error) {
      console.error('Error updating client:', error);
      return res.status(500).json({ error: 'Failed to update client' });
    }
  });
});

export const deleteClient = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { id, organizationId } = req.body;
      
      logger.info(`Delete client request:`, { id, organizationId, method: req.method });
      
      if (!id) {
        logger.warn('Client ID is missing in delete request');
        return res.status(400).json({ error: 'Client ID is required' });
      }

      // Check if client exists before deleting
      const clientRef = db.collection('clients').doc(id);
      const clientDoc = await clientRef.get();
      
      if (!clientDoc.exists) {
        logger.warn(`Client ${id} not found in clients collection`);
        // Still try to delete from users collection
        const userRef = db.collection('users').doc(id);
        const userDoc = await userRef.get();
        if (userDoc.exists) {
          await userRef.delete();
          logger.info(`Client ${id} deleted from users collection only`);
          return res.status(200).json({ success: true, message: 'Client deleted from users collection' });
        }
        return res.status(404).json({ error: 'Client not found' });
      }

      // Delete from clients collection
      await clientRef.delete();
      logger.info(`Client ${id} deleted from clients collection`);

      // Also delete from users collection if exists
      const userRef = db.collection('users').doc(id);
      const userDoc = await userRef.get();
      if (userDoc.exists) {
        await userRef.delete();
        logger.info(`Client ${id} deleted from users collection`);
      }

      logger.info(`Client ${id} deleted successfully`);
      return res.status(200).json({ success: true, message: 'Client deleted successfully' });
    } catch (error: any) {
      logger.error('Error deleting client:', error);
      const errorMessage = error?.message || 'Failed to delete client';
      return res.status(500).json({ error: errorMessage });
    }
  });
});

// HEALTH CHECK
// ============================================================================

export const health = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    return res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'spektif-agency-firebase-functions'
    });
  });
});

export const testFirestore = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      console.log('Testing Firestore connection...');
      console.log('Database instance configured');
      
      // Try to create a test document first
      await db.collection('test').doc('connection').set({
        timestamp: new Date(),
        status: 'connected'
      });
      
      const testDoc = await db.collection('test').doc('connection').get();
      console.log('✅ Firestore connection successful');
      
      return res.json({
        success: true,
        message: 'Firestore connection successful',
        exists: testDoc.exists,
        data: testDoc.data(),
        projectId: admin.app().options.projectId ?? process.env.GCLOUD_PROJECT,
        databaseId: '(default)'
      });
    } catch (error) {
      console.error('❌ Firestore connection failed:', error);
      return res.status(500).json({
        success: false,
        error: 'Firestore connection failed',
        details: error.message,
        projectId: admin.app().options.projectId ?? process.env.GCLOUD_PROJECT,
        databaseId: '(default)'
      });
    }
  });
});

// ============================================================================
// SEED DATABASE
// ============================================================================

/**
 * Deletes everything that belongs to the organization: boards (with lists, cards,
 * comments), their file records, users, clients, the organization document
 * (with its accountingEntries) and the uploaded mock images.
 */
async function deleteOrganizationData(organizationId: string): Promise<void> {
  const boards = await db.collection('boards').where('organizationId', '==', organizationId).get();
  for (const board of boards.docs) {
    const files = await db.collection('files').where('boardId', '==', board.id).get();
    await Promise.all(files.docs.map(file => file.ref.delete()));
    await db.recursiveDelete(board.ref);
  }
  for (const collectionName of ['users', 'clients']) {
    const snapshot = await db.collection(collectionName).where('organizationId', '==', organizationId).get();
    await Promise.all(snapshot.docs.map(doc => doc.ref.delete()));
  }
  await db.recursiveDelete(db.collection('organizations').doc(organizationId));
  await storage.bucket().deleteFiles({ prefix: `orgs/${organizationId}/`, force: true });
}

/** Download URL of a seeded object. The token makes it readable without signing in. */
function seededFileUrl(bucketName: string, objectPath: string, token: string): string {
  const emulatorHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
  if (!emulatorHost) {
    throw new Error('FIREBASE_STORAGE_EMULATOR_HOST is not set: the seed only runs against the emulators');
  }
  return `http://${emulatorHost}/v0/b/${bucketName}/o/${encodeURIComponent(objectPath)}?alt=media&token=${token}`;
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

/** Writes the demo dataset (seed/demo-data.ts) and returns what was written. */
async function writeDemoData() {
  const organizationId = DEMO_ORGANIZATION.id;
  const staff = [DEMO_ADMIN, ...DEMO_EMPLOYEES];
  validateDemoData(DEMO_BOARDS, staff, DEMO_CLIENTS);

  const now = Date.now();
  const thisMonday = mondayOfWeek(new Date(now), DEMO_TIME_ZONE);
  const bucket = storage.bucket();
  const userNames = new Map(staff.map(user => [user.id, `${user.name} ${user.surname}`]));
  const clientsById = new Map(DEMO_CLIENTS.map(client => [client.id, client]));

  await deleteOrganizationData(organizationId);

  const counts = { users: 0, clients: 0, organizations: 1, boards: 0, lists: 0, cards: 0, comments: 0, files: 0, accountingEntries: 0 };

  await db.collection('organizations').doc(organizationId).set({
    id: organizationId,
    name: DEMO_ORGANIZATION.name,
    baseCurrency: DEMO_ORGANIZATION.baseCurrency,
    members: staff.map(user => user.id),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });

  for (const user of staff) {
    const { level, team, monthlySalaryEur, ...rest } = user;
    await db.collection('users').doc(user.id).set({
      ...rest,
      salary: { amount: monthlySalaryEur, currency: DEMO_ORGANIZATION.baseCurrency },
      ...(level ? { level } : {}),
      ...(team ? { team } : {}),
      organizationId,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });
    counts.users++;
  }

  for (const client of DEMO_CLIENTS) {
    const clientDoc = {
      id: client.id,
      name: client.name,
      company: client.name,
      email: client.email,
      password: client.password,
      notes: client.industry,
      industry: client.industry,
      website: client.website,
      brandColor: client.brandColor,
      status: 'active',
      role: 'client',
      deleted: false,
      organizationId,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    };
    // Clients live in both collections: `clients` for management, `users` for login.
    await db.collection('clients').doc(client.id).set(clientDoc);
    await db.collection('users').doc(client.id).set(clientDoc);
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
      // Boards are listed newest first; keep the declared order.
      createdAt: Timestamp.fromMillis(now - boardIndex * 1000),
      updatedAt: FieldValue.serverTimestamp()
    });
    counts.boards++;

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
        const scopes: Scope[] = card.scopes ?? [];
        const status: CardStatus | undefined = card.status;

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
          const url = seededFileUrl(bucket.name, objectPath, token);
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
          dueDate: card.due ? Timestamp.fromDate(resolveDemoDate(card.due, thisMonday)) : null,
          archived: false,
          attachments,
          comments: [],
          createdAt: Timestamp.fromMillis(createdAtMs),
          updatedAt: FieldValue.serverTimestamp()
        };
        if (status) cardData.status = status;
        await cardRef.set(cardData);
        counts.cards++;

        if (scopes.includes('accounting')) {
          // Same helper the card endpoints use; it creates the (still empty) entry of the card.
          await syncAccountingEntry(card.id, board.id, cardData, DEMO_ADMIN.id);
          const cardEntries = card.accounting ?? [];
          for (const [entryIndex, entry] of cardEntries.entries()) {
            // The first entry is the one the sync created; further ones (e.g. months of a retainer) are linked copies.
            const entryRef = entryIndex === 0
              ? accountingEntries(organizationId).doc(card.id)
              : accountingEntries(organizationId).doc(`${card.id}-${entryIndex + 1}`);
            const entryData = {
              type: entry.type,
              amount: entry.amount,
              currency: entry.currency ?? DEMO_ORGANIZATION.baseCurrency,
              status: entry.status,
              date: Timestamp.fromDate(monthDayToDate(thisMonday, entry)),
              updatedAt: FieldValue.serverTimestamp()
            };
            if (entryIndex === 0) {
              await entryRef.update(entryData);
            } else {
              await entryRef.set({
                ...entryData,
                source: 'card',
                cardId: card.id,
                boardId: board.id,
                boardTitle: board.title,
                title: cardData.title,
                removed: false,
                createdAt: FieldValue.serverTimestamp(),
                createdBy: DEMO_ADMIN.id
              });
            }
          }
          counts.accountingEntries += Math.max(cardEntries.length, 1);
        }

        const comments = card.comments ?? [];
        for (const [commentIndex, comment] of comments.entries()) {
          const authorName = userNames.get(comment.by);
          if (!authorName) {
            throw new Error(`Comment on card ${card.id} has unknown author ${comment.by}`);
          }
          // Oldest first, a couple of hours apart, the newest one two hours ago.
          const createdAt = Timestamp.fromMillis(now - (comments.length - commentIndex) * 2 * HOUR_MS);
          await cardRef.collection('comments').doc(`comment-${commentIndex + 1}`).set({
            cardId: card.id,
            boardId: board.id,
            authorId: comment.by,
            text: comment.text,
            createdAt,
            updatedAt: createdAt,
            author: { id: comment.by, name: authorName }
          });
          counts.comments++;
        }
      }
    }
  }

  for (const entry of DEMO_MANUAL_ENTRIES) {
    const { monthsAgo: _monthsAgo, day: _day, id, ...fields } = entry;
    await accountingEntries(organizationId).doc(id).set({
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

  const logins = [
    ...staff.map(user => ({ role: user.role, name: `${user.name} ${user.surname}`, email: user.email, password: user.password })),
    ...DEMO_CLIENTS.map(client => ({ role: 'client', name: client.name, email: client.email, password: client.password }))
  ];
  return { counts, logins };
}

function formatSeedSummary(
  counts: Record<string, number>,
  logins: { role: string; name: string; email: string; password: string }[]
): string {
  const countLines = Object.entries(counts).map(([name, value]) => `  ${name.padEnd(18)} ${value}`);
  const loginLines = logins.map(login =>
    `  ${login.role.padEnd(11)} ${login.name.padEnd(32)} ${login.email.padEnd(34)} ${login.password}`);
  return [
    'Seed summary',
    '',
    'Documents written:',
    ...countLines,
    '',
    'Logins:',
    `  ${'role'.padEnd(11)} ${'name'.padEnd(32)} ${'email'.padEnd(34)} password`,
    ...loginLines
  ].join('\n');
}

export const seedDatabase = onRequest(
  {
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      // The seed deletes the organization's data first: never allow that outside the emulators.
      if (!isEmulator) {
        throw new HttpError(403, 'seedDatabase only runs in the Firebase emulators');
      }
      logger.info('Seeding the demo organization...');
      const { counts, logins } = await writeDemoData();
      const summary = formatSeedSummary(counts, logins);
      console.log(`\n${summary}\n`);
      return res.json({ success: true, message: 'Database seeded successfully!', data: counts, logins });
    } catch (error) {
      if (error instanceof HttpError) {
        return respondWithError(res, 'Seed database', error);
      }
      logger.error('Seed database error:', error);
      const details = error instanceof Error ? error.message : String(error);
      return res.status(500).json({ success: false, error: 'Failed to seed database', details });
    }
  });
});

// ============================================================================
// MISSING ENDPOINTS
// ============================================================================

export const deleteList = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const { listId, boardId } = req.body;

        if (!listId) {
          return res.status(400).json({ error: 'List ID is required' });
        }

        const actor = await resolveActor(req);
        const list = await locateList(listId, typeof boardId === 'string' ? boardId : undefined);
        if (!list) {
          throw new HttpError(404, 'List not found');
        }

        const cardsSnapshot = await db.collection('boards')
          .doc(list.boardId)
          .collection('cards')
          .where('listId', '==', listId)
          .get();

        // Deleting the list deletes its cards, so the actor must be allowed to edit every one of them.
        cardsSnapshot.docs.forEach(doc => assertCanEditCard(actor, doc.data()));

        for (const cardDoc of cardsSnapshot.docs) {
          await syncAccountingEntry(cardDoc.id, list.boardId, cardDoc.data(), actor.id, { cardInactive: true });
        }

        // Firestore batches are limited to 500 operations.
        const refs = [...cardsSnapshot.docs.map(doc => doc.ref), list.ref];
        for (let start = 0; start < refs.length; start += 400) {
          const batch = db.batch();
          refs.slice(start, start + 400).forEach(ref => batch.delete(ref));
          await batch.commit();
        }

        return res.json({ success: true });
      } catch (error) {
        return respondWithError(res, 'Delete list', error);
      }
    });
  }
);

export const deleteCard = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const actor = await resolveActor(req);
        const located = await requireCard(req.body.cardId, req.body.boardId);
        assertCanEditCard(actor, located.data);

        // Accounting history is never deleted, the entry is only marked as removed.
        await syncAccountingEntry(located.cardId, located.boardId, located.data, actor.id, { cardInactive: true });
        await located.ref.delete();

        return res.json({ success: true });
      } catch (error) {
        return respondWithError(res, 'Delete card', error);
      }
    });
  }
);

export const archiveCard = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const actor = await resolveActor(req);
        const located = await requireCard(req.body.cardId, req.body.boardId);
        assertCanEditCard(actor, located.data);

        await located.ref.update({
          archived: true,
          archivedAt: FieldValue.serverTimestamp(),
          archivedBy: actor.id,
          updatedAt: FieldValue.serverTimestamp()
        });
        await syncAccountingEntry(located.cardId, located.boardId, located.data, actor.id, { cardInactive: true });

        return res.json({ success: true });
      } catch (error) {
        return respondWithError(res, 'Archive card', error);
      }
    });
  }
);

export const restoreCard = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const actor = await resolveActor(req);
        const located = await requireCard(req.body.cardId, req.body.boardId);
        assertCanEditCard(actor, located.data);

        await located.ref.update({
          archived: false,
          archivedAt: FieldValue.delete(),
          archivedBy: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp()
        });
        await syncAccountingEntry(located.cardId, located.boardId, { ...located.data, archived: false }, actor.id);

        return res.json({ success: true });
      } catch (error) {
        return respondWithError(res, 'Restore card', error);
      }
    });
  }
);

export const getArchivedCards = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const { boardId } = req.query;
        if (typeof boardId !== 'string' || !boardId) {
          throw new HttpError(400, 'Board ID is required');
        }

        const actor = await resolveActor(req);
        const boardDoc = await db.collection('boards').doc(boardId).get();
        if (!boardDoc.exists) {
          throw new HttpError(404, 'Board not found');
        }
        assertStaffOfOrganization(actor, boardDoc.data()?.organizationId);

        const cardsSnapshot = await boardDoc.ref.collection('cards')
          .where('archived', '==', true)
          .get();

        const cards = cardsSnapshot.docs
          .map(doc => serializeCard(doc.id, doc.data()))
          .sort((a, b) => String(b.archivedAt || '').localeCompare(String(a.archivedAt || '')));

        return res.json(cards);
      } catch (error) {
        return respondWithError(res, 'Get archived cards', error);
      }
    });
  }
);

export const moveCard = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const { listId, position, boardId: requestedBoardId } = req.body;
        // The web client sends cardId; id is accepted for older callers.
        const cardId = req.body.cardId ?? req.body.id;

        if (!cardId || !listId || position === undefined) {
          return res.status(400).json({ error: 'Card ID, List ID, and position are required' });
        }

        const actor = await resolveActor(req);
        const located = await requireCard(cardId, requestedBoardId);
        assertCanEditCard(actor, located.data);

        const targetList = await locateList(listId, located.boardId);
        if (!targetList) {
          throw new HttpError(404, 'Target list not found on this board');
        }

        const boardDoc = await db.collection('boards').doc(located.boardId).get();

        await located.ref.update({
          listId,
          position,
          boardId: located.boardId,
          organizationId: boardDoc.data()?.organizationId || '',
          updatedAt: FieldValue.serverTimestamp()
        });

        return res.json({ success: true });
      } catch (error) {
        return respondWithError(res, 'Move card', error);
      }
    });
  }
);

export const reorderLists = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const { boardId, listOrders } = req.body;

        if (!boardId || !listOrders || !Array.isArray(listOrders)) {
          return res.status(400).json({ error: 'Board ID and list orders are required' });
        }

        const batch = db.batch();
        
        for (const { id, position } of listOrders) {
          const listRef = db.collection('boards').doc(boardId).collection('lists').doc(id);
          batch.update(listRef, {
            position,
            updatedAt: FieldValue.serverTimestamp()
          });
        }

        await batch.commit();

        return res.json({ success: true });
      } catch (error) {
        console.error('Reorder lists error:', error);
        return res.status(500).json({ error: 'Internal server error' });
      }
    });
  }
);

export const updateBoardBackground = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { boardId, backgroundUrl } = req.body;

      if (!boardId || !backgroundUrl) {
        return res.status(400).json({ error: 'Board ID and background URL are required' });
      }

      await db.collection('boards').doc(boardId).update({
        backgroundUrl,
        updatedAt: FieldValue.serverTimestamp()
      });

      return res.json({ success: true });
    } catch (error) {
      logger.error('Update board background error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

export const getCalendarEvents = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { boardId, startDate, endDate } = req.query;

      if (!boardId) {
        return res.status(400).json({ error: 'Board ID is required' });
      }

      const actor = await resolveOptionalActor(req);
      const seesAdministrative = seesAdministrativeCards(actor);

      // Get all cards with due dates (archived cards are hidden, administrative cards are for staff only)
      const cardsSnapshot = await db.collection('boards')
        .doc(boardId as string)
        .collection('cards')
        .where('dueDate', '!=', null)
        .get();

      const events = cardsSnapshot.docs.filter(doc => isCardVisible(doc.data(), seesAdministrative)).map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          title: data.title,
          description: data.description,
          dueDate: serializeCard(doc.id, data).dueDate,
          listId: data.listId,
          boardId: boardId,
          memberIds: data.memberIds || [],
          priority: data.priority || 'medium'
        };
      });

      return res.json(events);
    } catch (error) {
      return respondWithError(res, 'Get calendar events', error);
    }
  });
});

// ============================================================================
// CARD MEMBER MANAGEMENT ENDPOINTS
// ============================================================================

/**
 * Shared validation for add/remove member: card is looked up directly under the
 * board, and the user must exist in the same organization as the board.
 */
async function loadCardMembershipContext(actor: Actor, boardId: unknown, cardId: unknown, userId: unknown) {
  if (typeof boardId !== 'string' || typeof cardId !== 'string' || typeof userId !== 'string'
      || !boardId || !cardId || !userId) {
    throw new HttpError(400, 'boardId, cardId and userId are required');
  }

  const boardRef = db.collection('boards').doc(boardId);
  const cardRef = boardRef.collection('cards').doc(cardId);
  const [boardDoc, cardDoc] = await Promise.all([boardRef.get(), cardRef.get()]);

  if (!boardDoc.exists) {
    throw new HttpError(404, 'Board not found');
  }
  if (!cardDoc.exists) {
    throw new HttpError(404, 'Card not found');
  }
  assertCanEditCard(actor, cardDoc.data() as FirebaseFirestore.DocumentData);

  const user = await requireOrgUser(userId, boardDoc.data()?.organizationId);
  return { boardRef, cardRef, user };
}

export const addCardMember = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const actor = await resolveActor(req);
      const { boardId, cardId, userId } = req.body;
      const { boardRef, cardRef, user } = await loadCardMembershipContext(actor, boardId, cardId, userId);

      await cardRef.update({
        memberIds: FieldValue.arrayUnion(userId),
        updatedAt: FieldValue.serverTimestamp()
      });

      // Employees get access to the board; clients only see the cards they are on.
      if (NON_CLIENT_ROLES.includes(normalizeRole(user.role))) {
        await boardRef.update({
          members: FieldValue.arrayUnion(userId),
          updatedAt: FieldValue.serverTimestamp()
        });
      }

      const updated = await cardRef.get();
      return res.json({ success: true, memberIds: updated.data()?.memberIds || [] });
    } catch (error) {
      return respondWithError(res, 'Add card member', error);
    }
  });
});

export const removeCardMember = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const actor = await resolveActor(req);
      const { boardId, cardId, userId } = req.body;
      const { cardRef } = await loadCardMembershipContext(actor, boardId, cardId, userId);

      // Board access is intentionally kept when someone is removed from a card.
      await cardRef.update({
        memberIds: FieldValue.arrayRemove(userId),
        updatedAt: FieldValue.serverTimestamp()
      });

      const updated = await cardRef.get();
      return res.json({ success: true, memberIds: updated.data()?.memberIds || [] });
    } catch (error) {
      return respondWithError(res, 'Remove card member', error);
    }
  });
});

// ============================================================================
// DEADLINES AND CLIENT CARDS
// ============================================================================

const DEFAULT_DEADLINE_DAYS = 14;
const MAX_DEADLINE_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export const getUpcomingDeadlines = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { organizationId, userId } = req.query;
      if (typeof organizationId !== 'string' || typeof userId !== 'string' || !organizationId || !userId) {
        throw new HttpError(400, 'organizationId and userId are required');
      }

      let days = DEFAULT_DEADLINE_DAYS;
      if (req.query.days !== undefined) {
        days = Number(req.query.days);
        if (!Number.isInteger(days) || days < 1 || days > MAX_DEADLINE_DAYS) {
          throw new HttpError(400, `days must be an integer between 1 and ${MAX_DEADLINE_DAYS}`);
        }
      }

      const user = await requireOrgUser(userId, organizationId);
      const role = normalizeRole(user.role);
      if (!NON_CLIENT_ROLES.includes(role)) {
        throw new HttpError(403, 'Deadlines are only available to staff users');
      }

      const now = Date.now();
      const windowEnd = Timestamp.fromMillis(now + days * DAY_MS);

      // Everything due up to the end of the window (this includes overdue cards).
      const cardsSnapshot = await db.collectionGroup('cards')
        .where('organizationId', '==', organizationId)
        .where('dueDate', '<=', windowEnd)
        .get();

      const { boards, lists } = await loadBoardAndListContext(cardsSnapshot.docs);

      const deadlines = cardsSnapshot.docs.flatMap(doc => {
        const data = doc.data();
        const boardId = doc.ref.parent.parent?.id as string;
        const list = lists.get(`${boardId}/${data.listId}`);
        const dueDate = (data.dueDate as Timestamp).toDate();
        const overdue = dueDate.getTime() < now;

        // Archived cards, cards in a done list and cards marked done are never deadlines.
        if (data.archived === true || isDoneList(list) || data.status === 'done') return [];
        if (role !== 'admin' && !(data.memberIds || []).includes(userId)) return [];

        return [{
          cardId: doc.id,
          title: data.title,
          boardId,
          boardTitle: boards.get(boardId)?.title || '',
          listTitle: list?.title || '',
          dueDate: dueDate.toISOString(),
          memberIds: data.memberIds || [],
          overdue
        }];
      });

      deadlines.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      return res.json(deadlines);
    } catch (error) {
      return respondWithError(res, 'Get upcoming deadlines', error);
    }
  });
});

export const getClientCards = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { organizationId, clientId } = req.query;
      if (typeof organizationId !== 'string' || typeof clientId !== 'string' || !organizationId || !clientId) {
        throw new HttpError(400, 'organizationId and clientId are required');
      }

      const client = await requireOrgUser(clientId, organizationId);
      if (normalizeRole(client.role) !== 'client') {
        throw new HttpError(403, 'Only clients can use this endpoint');
      }

      const cardsSnapshot = await db.collectionGroup('cards')
        .where('organizationId', '==', organizationId)
        .where('memberIds', 'array-contains', clientId)
        .get();

      // Clients never see archived or administrative cards.
      const visibleDocs = cardsSnapshot.docs.filter(doc => isCardVisible(doc.data(), false));
      const { boards, lists } = await loadBoardAndListContext(visibleDocs);

      // Internal data (comments, member list, scopes) is deliberately not returned.
      const cards = visibleDocs.map(doc => {
        const data = doc.data();
        const boardId = doc.ref.parent.parent?.id as string;
        const list = lists.get(`${boardId}/${data.listId}`);
        return {
          cardId: doc.id,
          title: data.title,
          description: data.description || '',
          status: isOneOf(CARD_STATUSES, data.status) ? data.status : null,
          boardTitle: boards.get(boardId)?.title || '',
          listTitle: list?.title || '',
          listIsDone: isDoneList(list),
          dueDate: serializeCard(doc.id, data).dueDate,
          attachmentCount: Array.isArray(data.attachments) ? data.attachments.length : 0
        };
      });

      return res.json(cards);
    } catch (error) {
      return respondWithError(res, 'Get client cards', error);
    }
  });
});

/** Attachment fields a client may see (no uploader or internal ids). */
function toClientAttachments(attachments: unknown) {
  if (!Array.isArray(attachments)) return [];
  return attachments.map((attachment: FirebaseFirestore.DocumentData) => ({
    id: String(attachment.id ?? ''),
    name: String(attachment.name ?? ''),
    url: String(attachment.url ?? ''),
    mimeType: String(attachment.mimeType ?? ''),
    size: typeof attachment.size === 'number' ? attachment.size : 0
  }));
}

/**
 * Work log of a client: every card in every list assigned to the client (across
 * all boards of the organization), newest first. Read-only and deliberately
 * limited: no comments, checklists, members, archived or administrative cards.
 */
export const getClientWorkLog = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { organizationId, clientId } = req.query;
      if (typeof organizationId !== 'string' || typeof clientId !== 'string' || !organizationId || !clientId) {
        throw new HttpError(400, 'organizationId and clientId are required');
      }

      const client = await requireOrgUser(clientId, organizationId);
      if (normalizeRole(client.role) !== 'client') {
        throw new HttpError(403, 'Only clients can use this endpoint');
      }

      const boardsSnapshot = await db.collection('boards')
        .where('organizationId', '==', organizationId)
        .get();

      const entriesPerBoard = await Promise.all(boardsSnapshot.docs.map(async boardDoc => {
        const listsSnapshot = await boardDoc.ref.collection('lists')
          .where('clientId', '==', clientId)
          .get();

        return Promise.all(listsSnapshot.docs.map(async listDoc => {
          const cardsSnapshot = await boardDoc.ref.collection('cards')
            .where('listId', '==', listDoc.id)
            .get();

          return cardsSnapshot.docs
            .filter(cardDoc => isCardVisible(cardDoc.data(), false))
            .map(cardDoc => {
              const data = cardDoc.data();
              return {
                cardId: cardDoc.id,
                title: data.title,
                description: data.description || '',
                status: isOneOf(CARD_STATUSES, data.status) ? data.status : null,
                boardTitle: boardDoc.data().title || '',
                listTitle: listDoc.data().title || '',
                listIsDone: isDoneList(listDoc.data()),
                dueDate: serializeCard(cardDoc.id, data).dueDate,
                createdAt: toIsoString(data.createdAt),
                attachments: toClientAttachments(data.attachments)
              };
            });
        }));
      }));

      const workLog = entriesPerBoard.flat(2)
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

      return res.json(workLog);
    } catch (error) {
      return respondWithError(res, 'Get client work log', error);
    }
  });
});

// ============================================================================
// ACCOUNTING ENDPOINTS (administrators and accountants only)
// ============================================================================

/** An entry in its API shape (dates as ISO strings, missing amount as null). */
function serializeAccountingEntry(id: string, data: FirebaseFirestore.DocumentData) {
  if (!isOneOf(ACCOUNTING_TYPES, data.type) || !isOneOf(ACCOUNTING_STATUSES, data.status)
      || !isOneOf(CURRENCIES, data.currency)) {
    logger.error(`Accounting entry ${id} has invalid type, status or currency`, { data });
    throw new Error(`Accounting entry ${id} is invalid`);
  }
  return {
    id,
    type: data.type as AccountingType,
    title: String(data.title ?? ''),
    amount: typeof data.amount === 'number' ? data.amount : null,
    currency: data.currency as Currency,
    date: toIsoString(data.date),
    status: data.status as AccountingStatus,
    source: data.source === 'card' ? 'card' as const : 'manual' as const,
    cardId: typeof data.cardId === 'string' ? data.cardId : null,
    boardId: typeof data.boardId === 'string' ? data.boardId : null,
    boardTitle: typeof data.boardTitle === 'string' ? data.boardTitle : null,
    note: typeof data.note === 'string' ? data.note : null,
    createdAt: toIsoString(data.createdAt),
    createdBy: String(data.createdBy ?? ''),
    updatedAt: toIsoString(data.updatedAt),
    removed: data.removed === true
  };
}

const MANUAL_ENTRY_FIELDS = ['title', 'type', 'amount', 'currency', 'date', 'status', 'note'];
/** The title of a card entry follows its card. */
const CARD_ENTRY_FIELDS = MANUAL_ENTRY_FIELDS.filter(field => field !== 'title');
const REQUIRED_MANUAL_ENTRY_FIELDS = ['title', 'type', 'amount', 'currency', 'date', 'status'];

/**
 * Validates the fields of an entry and returns the Firestore changes.
 * Manual entries need every required field on create; card entries may have no
 * amount yet (it can be sent as null to clear it).
 */
function parseEntryChanges(
  input: Record<string, unknown>,
  source: 'manual' | 'card',
  mode: 'create' | 'update'
): Record<string, unknown> {
  const allowed = source === 'manual' ? MANUAL_ENTRY_FIELDS : CARD_ENTRY_FIELDS;
  const unknown = Object.keys(input).filter(key => !allowed.includes(key));
  if (unknown.length > 0) {
    throw new HttpError(400, `Unsupported accounting field(s): ${unknown.join(', ')}`);
  }
  if (mode === 'create') {
    const missing = REQUIRED_MANUAL_ENTRY_FIELDS.filter(field => input[field] === undefined);
    if (missing.length > 0) {
      throw new HttpError(400, `Missing required field(s): ${missing.join(', ')}`);
    }
  }

  const changes: Record<string, unknown> = {};
  if (input.title !== undefined) {
    if (typeof input.title !== 'string' || !input.title.trim()) {
      throw new HttpError(400, 'title must be a non-empty string');
    }
    changes.title = input.title.trim();
  }
  if (input.type !== undefined) {
    if (!isOneOf(ACCOUNTING_TYPES, input.type)) {
      throw new HttpError(400, `type must be one of: ${ACCOUNTING_TYPES.join(', ')}`);
    }
    changes.type = input.type;
  }
  if (input.amount !== undefined) {
    if (input.amount === null && source === 'card') {
      changes.amount = FieldValue.delete();
    } else {
      changes.amount = parseAmount(input.amount, 'amount');
    }
  }
  if (input.currency !== undefined) {
    if (!isOneOf(CURRENCIES, input.currency)) {
      throw new HttpError(400, `currency must be one of: ${CURRENCIES.join(', ')}`);
    }
    changes.currency = input.currency;
  }
  if (input.date !== undefined) {
    const date = parseDueDate(input.date);
    if (!date) {
      throw new HttpError(400, 'date must be a valid ISO date string');
    }
    changes.date = date;
  }
  if (input.status !== undefined) {
    if (!isOneOf(ACCOUNTING_STATUSES, input.status)) {
      throw new HttpError(400, `status must be one of: ${ACCOUNTING_STATUSES.join(', ')}`);
    }
    changes.status = input.status;
  }
  if (input.note !== undefined) {
    const note = input.note;
    if (note === null) {
      changes.note = FieldValue.delete();
    } else if (typeof note === 'string') {
      changes.note = note.trim() === '' ? FieldValue.delete() : note.trim();
    } else {
      throw new HttpError(400, 'note must be a string or null');
    }
  }
  return changes;
}

/** Body of an entry request without the fields that identify the call. */
function entryFieldsOf(body: Record<string, unknown>): Record<string, unknown> {
  const { actorId: _actorId, organizationId: _organizationId, id: _id, ...fields } = body;
  return fields;
}

/** Loads an entry of the actor's organization (404 when it does not exist). */
async function requireAccountingEntry(actor: Actor, organizationId: unknown, entryId: unknown) {
  if (typeof organizationId !== 'string' || !organizationId || typeof entryId !== 'string' || !entryId) {
    throw new HttpError(400, 'organizationId and id are required');
  }
  assertAccountingOrganization(actor, organizationId);
  const ref = accountingEntries(organizationId).doc(entryId);
  const doc = await ref.get();
  if (!doc.exists) {
    throw new HttpError(404, 'Accounting entry not found');
  }
  return { ref, data: doc.data() as FirebaseFirestore.DocumentData };
}

/** An accounting endpoint: identifies the caller and rejects everyone but administrators and accountants. */
function accountingEndpoint(
  context: string,
  handler: (req: Request, res: Response, actor: Actor) => Promise<unknown>
) {
  return onRequest(
    { cors: true, invoker: "public" },
    (req: Request, res: Response) => cors(req, res, async () => {
      try {
        const actor = await resolveActor(req);
        assertCanAccessAccounting(actor);
        await handler(req, res, actor);
      } catch (error) {
        respondWithError(res, context, error);
      }
    })
  );
}

export const getAccountingEntries = accountingEndpoint('Get accounting entries', async (req, res, actor) => {
  const { organizationId } = req.query;
  if (typeof organizationId !== 'string' || !organizationId) {
    throw new HttpError(400, 'organizationId is required');
  }
  assertAccountingOrganization(actor, organizationId);

  const [baseCurrency, snapshot] = await Promise.all([
    loadBaseCurrency(organizationId),
    accountingEntries(organizationId).orderBy('date', 'desc').get()
  ]);
  res.json({
    baseCurrency,
    entries: snapshot.docs.map(doc => serializeAccountingEntry(doc.id, doc.data()))
  });
});

/** The entries of one card, for the accounting box of the card modal. */
export const getCardAccounting = accountingEndpoint('Get card accounting', async (req, res, actor) => {
  const located = await requireCard(req.query.cardId, req.query.boardId);
  assertAccountingOrganization(actor, located.data.organizationId);

  const [baseCurrency, entries] = await Promise.all([
    loadBaseCurrency(located.data.organizationId),
    loadCardEntries(located.data.organizationId, located.cardId)
  ]);
  res.json({
    baseCurrency,
    entries: entries
      .filter(doc => doc.data().removed !== true)
      .map(doc => serializeAccountingEntry(doc.id, doc.data()))
  });
});

export const createAccountingEntry = accountingEndpoint('Create accounting entry', async (req, res, actor) => {
  const { organizationId } = req.body;
  if (typeof organizationId !== 'string' || !organizationId) {
    throw new HttpError(400, 'organizationId is required');
  }
  assertAccountingOrganization(actor, organizationId);

  const changes = parseEntryChanges(entryFieldsOf(req.body), 'manual', 'create');
  const ref = accountingEntries(organizationId).doc();
  await ref.set({
    ...changes,
    source: 'manual',
    removed: false,
    createdAt: FieldValue.serverTimestamp(),
    createdBy: actor.id,
    updatedAt: FieldValue.serverTimestamp()
  });
  res.status(201).json(serializeAccountingEntry(ref.id, (await ref.get()).data() as FirebaseFirestore.DocumentData));
});

/** Manual entries are fully editable; card entries keep their title and link, everything else may change. */
export const updateAccountingEntry = accountingEndpoint('Update accounting entry', async (req, res, actor) => {
  const entry = await requireAccountingEntry(actor, req.body.organizationId, req.body.id);
  if (entry.data.removed === true) {
    throw new HttpError(409, 'Removed entries cannot be changed');
  }
  const source = entry.data.source === 'card' ? 'card' : 'manual';
  const changes = parseEntryChanges(entryFieldsOf(req.body), source, 'update');
  await entry.ref.update({ ...changes, updatedAt: FieldValue.serverTimestamp() });
  res.json(serializeAccountingEntry(entry.ref.id, (await entry.ref.get()).data() as FirebaseFirestore.DocumentData));
});

/** Only manual entries can be deleted; card entries follow their card. */
export const deleteAccountingEntry = accountingEndpoint('Delete accounting entry', async (req, res, actor) => {
  const entry = await requireAccountingEntry(actor, req.body.organizationId, req.body.id);
  if (entry.data.source === 'card') {
    throw new HttpError(400, 'Card entries cannot be deleted; remove the accounting scope from the card instead');
  }
  await entry.ref.delete();
  res.json({ success: true });
});

/** Current monthly salaries of the active employees. Payroll rows are derived from them, never stored. */
export const getPayroll = accountingEndpoint('Get payroll', async (req, res, actor) => {
  const { organizationId } = req.query;
  if (typeof organizationId !== 'string' || !organizationId) {
    throw new HttpError(400, 'organizationId is required');
  }
  assertAccountingOrganization(actor, organizationId);

  const [baseCurrency, usersSnapshot] = await Promise.all([
    loadBaseCurrency(organizationId),
    db.collection('users').where('organizationId', '==', organizationId).get()
  ]);
  const employees = usersSnapshot.docs.flatMap(doc => {
    const data = doc.data();
    if (!NON_CLIENT_ROLES.includes(normalizeRole(data.role)) || data.deleted === true) return [];
    const salary = readSalary(doc.id, data.salary);
    if (!salary) return [];
    return [{
      id: doc.id,
      name: String(data.name ?? ''),
      surname: String(data.surname ?? ''),
      position: String(data.position ?? ''),
      salary
    }];
  });
  employees.sort((a, b) => `${a.name} ${a.surname}`.localeCompare(`${b.name} ${b.surname}`));
  res.json({ baseCurrency, employees });
});

// ============================================================================
// CARD ATTACHMENT MANAGEMENT ENDPOINTS
// ============================================================================

export const getCardAttachments = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { cardId, boardId } = req.query;

      if (!cardId || !boardId) {
        return res.status(400).json({ error: 'Card ID and Board ID are required' });
      }

      // Get attachments for the specific card
      const attachmentsSnapshot = await db.collection('files')
        .where('cardId', '==', cardId)
        .where('boardId', '==', boardId)
        .orderBy('uploadedAt', 'desc')
        .get();

      const attachments = attachmentsSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      return res.json(attachments);
    } catch (error) {
      logger.error('Get card attachments error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

export const updateCardAttachments = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { cardId, boardId, attachmentId } = req.body;

      if (!cardId || !boardId || !attachmentId) {
        return res.status(400).json({ error: 'Card ID, Board ID, and attachment ID are required' });
      }

      const actor = await resolveActor(req);
      const located = await requireCard(cardId, boardId);
      assertCanEditCard(actor, located.data);
      const cardRef = located.ref;

      // Get attachment info
      const attachmentDoc = await db.collection('files').doc(attachmentId).get();
      if (!attachmentDoc.exists) {
        return res.status(404).json({ error: 'Attachment not found' });
      }

      const attachmentData = attachmentDoc.data();
      const cardData = (await cardRef.get()).data();
      const currentAttachments = cardData?.attachments || [];

      // Add attachment to card if not already present
      const attachmentExists = currentAttachments.some((att: any) => att.id === attachmentId);
      
      if (!attachmentExists) {
        const newAttachment = {
          id: attachmentId,
          name: attachmentData?.fileName,
          url: attachmentData?.url,
          size: attachmentData?.size,
          mimeType: attachmentData?.mimeType,
          uploadedAt: attachmentData?.uploadedAt
        };

        const updatedAttachments = [...currentAttachments, newAttachment];

        await cardRef.update({
          attachments: updatedAttachments,
          updatedAt: FieldValue.serverTimestamp()
        });

        return res.json({ 
          success: true, 
          attachment: newAttachment,
          totalAttachments: updatedAttachments.length
        });
      } else {
        return res.json({ 
          success: true, 
          message: 'Attachment already exists on card',
          totalAttachments: currentAttachments.length
        });
      }
    } catch (error) {
      return respondWithError(res, 'Update card attachments', error);
    }
  });
});

export const removeCardAttachment = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { cardId, boardId, attachmentId } = req.body;

      if (!cardId || !boardId || !attachmentId) {
        return res.status(400).json({ error: 'Card ID, Board ID, and attachment ID are required' });
      }

      const actor = await resolveActor(req);
      const located = await requireCard(cardId, boardId);
      assertCanEditCard(actor, located.data);
      const cardRef = located.ref;

      const currentAttachments = located.data.attachments || [];
      
      // Remove attachment
      const updatedAttachments = currentAttachments.filter((att: any) => att.id !== attachmentId);

      await cardRef.update({
        attachments: updatedAttachments,
        updatedAt: FieldValue.serverTimestamp()
      });

      return res.json({ 
        success: true, 
        totalAttachments: updatedAttachments.length
      });
    } catch (error) {
      return respondWithError(res, 'Remove card attachment', error);
    }
  });
});
