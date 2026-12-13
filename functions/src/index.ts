import { setGlobalOptions } from "firebase-functions";
import { onDocumentCreated, onDocumentUpdated, onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onRequest } from "firebase-functions/v2/https";
import { logger } from "./logger";
import * as admin from "firebase-admin";
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { Request, Response } from "express";
import { randomBytes, randomUUID } from "crypto";
import {
  addAccountantToOrganizationBoards, applyLastMessage, clearLastMessageText, closeBoardChannel, closeClientChannel,
  ensureDirectChannel, LAST_MESSAGE_PREVIEW_LENGTH, LastMessage, removeUserFromChannels, syncBoardChannel,
  syncClientChannel, syncStaffChannels
} from "./chat/channels";
import { canReadBoard, isActiveStaff, NON_CLIENT_ROLES, normalizeRole } from "./access";
import { isDoneList, isOpenDeadlineCard } from "./deadlines";
import { refreshBoardSummary } from "./board-summary";
import { notifyCardMembersAdded, notifyCommentCreated, sendDeadlineReminders } from "./notifications";
import { DAY_MS, DEMO_STORAGE_TOTAL_LIMIT_BYTES, DEFAULT_DEADLINE_DAYS, MAX_BOARD_BACKGROUND_BYTES, MAX_BOARDS, MAX_COMMENT_MENTIONS, MAX_CALENDAR_ITEM_DESCRIPTION_LENGTH, MAX_CALENDAR_ITEM_TITLE_LENGTH, MAX_DEADLINE_DAYS, BOARD_BACKGROUND_CONTENT_TYPES } from "./shared/limits";
import { isValidBoardBackgroundValue } from "./shared/board-backgrounds";
import { CALENDAR_ITEM_TYPES, CalendarItemType, isCalendarDay } from "./shared/calendar";
import { formatSeedSummary, seedOrganization } from "./seed/organization";
import { runDemoReset } from "./demo-reset";
import { ALLOWED_WEB_ORIGINS, DEMO_MODE, ORGANIZATION_TIME_ZONE } from "./params";
import { corsOptions, parseOriginList } from "./cors";
import { claimsFor, DEFAULT_EMPLOYEE_LEVEL, EMPLOYEE_LEVELS, EmployeeLevel, isOneOf } from "./users";
import { storageDownloadUrl } from "./storage-urls";
import { isValidUsername, normalizeUsername, USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH, USERNAMES_COLLECTION } from "./usernames";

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

// CORS: only the origins of the ALLOWED_WEB_ORIGINS param may call the functions from a browser
// (the emulators also accept localhost). The origin list is read per request: params resolve at runtime.
const cors = require('cors')(corsOptions(() => parseOriginList(ALLOWED_WEB_ORIGINS.value()), isEmulator));

// ============================================================================
// SHARED HELPERS
// ============================================================================

/**
 * Stable machine-readable identifier of an error. The web app maps the code to a translated text (`errors.<code>`);
 * the English `message` is for logs and API consumers only. Keep both in sync with apps/web/messages/*.json.
 */
type ErrorCode =
  | 'AUTH_REQUIRED' | 'AUTH_TOKEN_INVALID' | 'AUTH_UNKNOWN_USER'
  | 'ADMIN_ONLY' | 'STAFF_ONLY' | 'CLIENT_ONLY' | 'ACCOUNTING_FORBIDDEN' | 'BOARD_BACKGROUND_FORBIDDEN'
  | 'ORGANIZATION_MISMATCH' | 'BOARD_NOT_MEMBER' | 'CARD_NOT_MEMBER' | 'CARD_ARCHIVED'
  | 'CLIENT_CANNOT_MODIFY_CARDS' | 'CARD_ADMIN_ONLY'
  | 'ORGANIZATION_NOT_FOUND' | 'BOARD_NOT_FOUND' | 'CARD_NOT_FOUND' | 'LIST_NOT_FOUND' | 'ATTACHMENT_NOT_FOUND'
  | 'ATTACHMENT_BOARD_MISMATCH' | 'USER_NOT_FOUND' | 'CLIENT_NOT_FOUND' | 'EMPLOYEE_NOT_FOUND'
  | 'ACCOUNTING_ENTRY_NOT_FOUND' | 'CALENDAR_ITEM_NOT_FOUND' | 'CALENDAR_ITEM_FORBIDDEN'
  | 'USER_NOT_IN_ORGANIZATION' | 'CLIENT_NOT_IN_ORGANIZATION' | 'BOARD_MEMBERS_STAFF_ONLY'
  | 'EMAIL_ALREADY_EXISTS' | 'EMAIL_OR_PASSWORD_INVALID' | 'PASSWORD_TOO_SHORT' | 'USERNAME_TAKEN' | 'USERNAME_INVALID'
  | 'OWN_ADMIN_ROLE_REMOVAL' | 'OWN_ACCOUNT_DELETION'
  | 'ACCOUNTING_AMOUNT_REQUIRED' | 'ACCOUNTING_ENTRY_REMOVED' | 'ACCOUNTING_CARD_ENTRY_NOT_DELETABLE'
  | 'INVOICE_NOT_FOUND' | 'INVOICE_AMOUNT_MISSING'
  | 'DIRECT_MESSAGE_SELF' | 'DIRECT_MESSAGE_STAFF_ONLY' | 'CLIENT_CHANNEL_STAFF_ONLY'
  | 'SEED_EMULATOR_ONLY' | 'REMINDERS_EMULATOR_ONLY'
  | 'DEMO_ACCOUNT_CREDENTIALS_LOCKED' | 'DEMO_ACCOUNT_PROTECTED' | 'DEMO_ADMIN_ROLE_LOCKED' | 'DEMO_STORAGE_LIMIT_REACHED'
  | 'MENTION_DUPLICATE' | 'MENTION_NOT_ALLOWED'
  | 'COMMENT_NOT_FOUND' | 'COMMENT_DELETE_FORBIDDEN'
  | 'VALIDATION_REQUIRED_FIELD' | 'VALIDATION_INVALID_FIELD' | 'VALIDATION_UNSUPPORTED_FIELDS'
  | 'INTERNAL_ERROR';

type ErrorParams = Record<string, string | number>;

/** Error that carries the HTTP status and the error code the endpoint should answer with. */
class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly params?: ErrorParams
  ) {
    super(message);
  }
}

/** Writes the error body: `{ error: { code, message, params? } }`. */
function sendError(res: Response, status: number, code: ErrorCode, message: string, params?: ErrorParams) {
  return res.status(status).json({ error: { code, message, ...(params ? { params } : {}) } });
}

/** Sends the right response for an error thrown inside an endpoint handler. */
function respondWithError(res: Response, context: string, error: unknown) {
  if (error instanceof HttpError) {
    return sendError(res, error.status, error.code, error.message, error.params);
  }
  logger.error(`${context} error:`, error);
  return sendError(res, 500, 'INTERNAL_ERROR', 'Internal server error');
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
  throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'dueDate must be a valid ISO date string or null');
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

/**
 * Like locateCard, but answers 404 when the card does not exist and 403 when the
 * actor has no access to the card's board.
 */
async function requireCard(actor: Actor, cardId: unknown, boardId?: unknown) {
  if (typeof cardId !== 'string' || !cardId) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'Card ID is required');
  }
  const located = await locateCard(cardId, typeof boardId === 'string' && boardId ? boardId : undefined);
  if (!located) {
    throw new HttpError(404, 'CARD_NOT_FOUND', 'Card not found');
  }
  await requireBoard(actor, located.boardId);
  return { ...located, cardId };
}

/**
 * Loads a card for a client who is a member of it (non-administrative, non-archived).
 * Does not require board membership — clients are not board members.
 */
async function requireClientCard(actor: Actor, cardId: unknown, boardId: unknown) {
  if (actor.role !== 'client') {
    throw new HttpError(403, 'CLIENT_ONLY', 'Only clients can use this helper');
  }
  if (typeof cardId !== 'string' || !cardId || typeof boardId !== 'string' || !boardId) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'Card ID and Board ID are required');
  }
  const located = await locateCard(cardId, boardId);
  if (!located) {
    throw new HttpError(404, 'CARD_NOT_FOUND', 'Card not found');
  }
  assertCanCommentOnCard(actor, located.data);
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

function parseScopes(value: unknown): Scope[] {
  if (!Array.isArray(value) || !value.every(item => isOneOf(SCOPES, item))) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `scopes must be an array containing only: ${SCOPES.join(', ')}`);
  }
  return Array.from(new Set(value as Scope[]));
}

function parseEmployeeLevel(value: unknown): EmployeeLevel {
  if (!isOneOf(EMPLOYEE_LEVELS, value)) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `level must be one of: ${EMPLOYEE_LEVELS.join(', ')}`);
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
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'checklist must be an array');
  }
  const ids = new Set<string>();
  return value.map((item: unknown) => {
    const candidate = item as Partial<Record<keyof ChecklistItem, unknown>> | null;
    if (!candidate || typeof candidate.id !== 'string' || !candidate.id
        || typeof candidate.text !== 'string' || !candidate.text.trim()
        || typeof candidate.done !== 'boolean') {
      throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'checklist items must be { id: string, text: non-empty string, done: boolean }');
    }
    if (ids.has(candidate.id)) {
      throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'checklist item ids must be unique');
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
  name: string;
  role: string;
  level: EmployeeLevel;
  organizationId: string;
}

/** Reads the Bearer token of a request (401 when it is missing). */
function bearerToken(req: Request): string {
  const header = req.get('authorization') ?? '';
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match) {
    throw new HttpError(401, 'AUTH_REQUIRED', 'Authentication required');
  }
  return match[1];
}

/**
 * Identifies who is calling: verifies the Firebase ID token of the Authorization
 * header and loads the matching `users/{uid}` document. Every endpoint except
 * `health` and `seedDatabase` starts with this call.
 */
async function authenticate(req: Request): Promise<Actor> {
  const token = bearerToken(req);
  let uid: string;
  try {
    // checkRevoked also rejects disabled accounts.
    uid = (await admin.auth().verifyIdToken(token, true)).uid;
  } catch (error) {
    logger.warn('ID token verification failed', { code: (error as { code?: string }).code });
    throw new HttpError(401, 'AUTH_TOKEN_INVALID', 'Invalid or expired token');
  }
  const userDoc = await db.collection('users').doc(uid).get();
  if (!userDoc.exists || userDoc.data()?.deleted === true) {
    throw new HttpError(401, 'AUTH_UNKNOWN_USER', 'Unknown user');
  }
  const user = userDoc.data() as FirebaseFirestore.DocumentData;
  return {
    id: userDoc.id,
    name: [user.name, user.surname].filter((part): part is string => typeof part === 'string' && part !== '').join(' '),
    role: normalizeRole(user.role),
    level: isOneOf(EMPLOYEE_LEVELS, user.level) ? user.level : DEFAULT_EMPLOYEE_LEVEL,
    organizationId: typeof user.organizationId === 'string' ? user.organizationId : ''
  };
}

/**
 * Copies role, level and organization of `users/{uid}` into the custom claims of
 * the Firebase Auth user. Called whenever a user is created or one of these changes.
 */
async function syncUserClaims(uid: string): Promise<void> {
  const userDoc = await db.collection('users').doc(uid).get();
  if (!userDoc.exists) {
    throw new Error(`Cannot sync claims: users/${uid} does not exist`);
  }
  await admin.auth().setCustomUserClaims(uid, claimsFor(userDoc.data() as FirebaseFirestore.DocumentData));
}

function assertAdmin(actor: Actor): void {
  if (actor.role !== 'admin') {
    throw new HttpError(403, 'ADMIN_ONLY', 'This action is only available to administrators');
  }
}

/** The resource must belong to the actor's organization. */
function assertSameOrganization(actor: Actor, organizationId: unknown): void {
  if (typeof organizationId !== 'string' || organizationId === '' || actor.organizationId !== organizationId) {
    throw new HttpError(403, 'ORGANIZATION_MISMATCH', 'Resource belongs to another organization');
  }
}

/** Staff of the board's organization who may use the board: administrators, or members of the board. */
function assertBoardMember(actor: Actor, board: FirebaseFirestore.DocumentData): void {
  assertStaffOfOrganization(actor, board.organizationId);
  const members: unknown[] = Array.isArray(board.members) ? board.members : [];
  if (actor.role !== 'admin' && !members.includes(actor.id)) {
    throw new HttpError(403, 'BOARD_NOT_MEMBER', 'You are not a member of this board');
  }
}

/** Loads a board (404 when missing) and checks that the actor may use it. */
async function requireBoard(actor: Actor, boardId: unknown) {
  if (typeof boardId !== 'string' || !boardId) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'Board ID is required');
  }
  const ref = db.collection('boards').doc(boardId);
  const doc = await ref.get();
  if (!doc.exists) {
    throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found');
  }
  const data = doc.data() as FirebaseFirestore.DocumentData;
  assertBoardMember(actor, data);
  return { ref, id: doc.id, data };
}

/** Administrative work may be managed by admins and by anyone with level 'director', whatever their role. */
function canManageAdministrative(actor: Actor): boolean {
  return actor.role === 'admin' || actor.level === 'director';
}

/**
 * The single place that decides whether an actor may modify a card. Every
 * card-mutating endpoint (except commenting) calls this with the card as it is stored.
 * Clients cannot edit card fields; they may only comment (see assertCanCommentOnCard).
 */
function assertCanEditCard(actor: Actor, card: FirebaseFirestore.DocumentData): void {
  if (actor.role === 'client') {
    throw new HttpError(403, 'CLIENT_CANNOT_MODIFY_CARDS', 'Clients cannot modify cards');
  }
  if (card.organizationId !== actor.organizationId) {
    throw new HttpError(403, 'ORGANIZATION_MISMATCH', 'Card belongs to another organization');
  }
  if (isAdministrativeCard(card) && !canManageAdministrative(actor)) {
    throw new HttpError(403, 'CARD_ADMIN_ONLY', 'This card is restricted to administrators and directors');
  }
}

/**
 * Whether the actor may post a comment on this card. Staff use the same rules as editing;
 * a client may comment only when they are a member of a non-administrative, non-archived card
 * in their organization.
 */
function assertCanCommentOnCard(actor: Actor, card: FirebaseFirestore.DocumentData): void {
  if (card.organizationId !== actor.organizationId) {
    throw new HttpError(403, 'ORGANIZATION_MISMATCH', 'Card belongs to another organization');
  }
  if (card.archived === true) {
    throw new HttpError(403, 'CARD_ARCHIVED', 'This card is archived');
  }
  if (actor.role === 'client') {
    if (isAdministrativeCard(card)) {
      throw new HttpError(403, 'CARD_ADMIN_ONLY', 'This card is restricted to administrators and directors');
    }
    const members: unknown[] = Array.isArray(card.memberIds) ? card.memberIds : [];
    if (!members.includes(actor.id)) {
      throw new HttpError(403, 'CARD_NOT_MEMBER', 'You are not a member of this card');
    }
    return;
  }
  assertCanEditCard(actor, card);
}

/** Staff of the board's organization; clients are rejected. */
function assertStaffOfOrganization(actor: Actor, organizationId: string): void {
  if (!NON_CLIENT_ROLES.includes(actor.role)) {
    throw new HttpError(403, 'STAFF_ONLY', 'This action is only available to staff users');
  }
  if (actor.organizationId !== organizationId) {
    throw new HttpError(403, 'ORGANIZATION_MISMATCH', 'Resource belongs to another organization');
  }
}

/** Cards a request may see: archived cards never, administrative cards only for identified staff. */
function isCardVisible(card: FirebaseFirestore.DocumentData, seesAdministrative: boolean): boolean {
  if (card.archived === true) return false;
  return seesAdministrative || !isAdministrativeCard(card);
}

function seesAdministrativeCards(actor: Actor): boolean {
  return actor.role !== 'client';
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
    throw new HttpError(404, 'ORGANIZATION_NOT_FOUND', 'Organization not found');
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
  userId: string,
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
    createdBy: userId
  });
}

/** Roles that may read the accounting history. */
const ACCOUNTING_ROLES = ['admin', 'accountant'];

/**
 * The single place that decides who may see or change money (entries, amounts,
 * salaries): administrators and accountants. Every accounting endpoint and
 * every response that could carry a salary goes through it.
 */
function assertCanAccessAccounting(actor: Actor): void {
  if (!ACCOUNTING_ROLES.includes(actor.role)) {
    throw new HttpError(403, 'ACCOUNTING_FORBIDDEN', 'Accounting is only available to administrators and accountants');
  }
}

function canAccessAccounting(actor: Actor, organizationId: string): boolean {
  return ACCOUNTING_ROLES.includes(actor.role) && actor.organizationId === organizationId;
}

/** Accounting access plus membership of the organization whose data is requested. */
function assertAccountingOrganization(actor: Actor, organizationId: string): void {
  assertCanAccessAccounting(actor);
  if (actor.organizationId !== organizationId) {
    throw new HttpError(403, 'ORGANIZATION_MISMATCH', 'Resource belongs to another organization');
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
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `salary must be null or { amount, currency } with currency one of: ${CURRENCIES.join(', ')}`);
  }
  return { amount: parseAmount(candidate.amount, 'salary.amount'), currency: candidate.currency };
}

/** Positive amount with at most 2 decimals. */
function parseAmount(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `${field} must be a number greater than 0`);
  }
  if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `${field} must have at most 2 decimals`);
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

/** Loads a user and verifies it belongs to the given organization. */
async function requireOrgUser(userId: string, organizationId: string) {
  const userDoc = await db.collection('users').doc(userId).get();
  if (!userDoc.exists) {
    throw new HttpError(400, 'USER_NOT_FOUND', 'User not found');
  }
  const user = userDoc.data() as FirebaseFirestore.DocumentData;
  if (user.organizationId !== organizationId) {
    throw new HttpError(400, 'USER_NOT_IN_ORGANIZATION', 'User does not belong to this organization');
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

/** An authenticated endpoint: identifies the caller first, answers errors with the right status. */
function endpoint(
  context: string,
  handler: (req: Request, res: Response, actor: Actor) => Promise<unknown>
) {
  return onRequest(
    { invoker: "public" },
    (req: Request, res: Response) => cors(req, res, async () => {
      try {
        const actor = await authenticate(req);
        await handler(req, res, actor);
      } catch (error) {
        respondWithError(res, context, error);
      }
    })
  );
}

// ============================================================================
// BOARDS ENDPOINTS
// ============================================================================

/** Board with its lists and the cards the actor may see. Staff never receive archived cards. */
function serializeBoard(
  boardId: string,
  boardData: FirebaseFirestore.DocumentData,
  listDocs: FirebaseFirestore.QueryDocumentSnapshot[],
  cardDocs: FirebaseFirestore.QueryDocumentSnapshot[],
  actor: Actor
) {
  const cardsByListId = new Map<string, FirebaseFirestore.QueryDocumentSnapshot[]>();
  cardDocs
    .filter(cardDoc => isCardVisible(cardDoc.data(), seesAdministrativeCards(actor)))
    .forEach(cardDoc => {
      const cards = cardsByListId.get(cardDoc.data().listId) ?? [];
      cards.push(cardDoc);
      cardsByListId.set(cardDoc.data().listId, cards);
    });

  return {
    id: boardId,
    ...boardData,
    lists: listDocs.map(listDoc => ({
      id: listDoc.id,
      ...listDoc.data(),
      cards: (cardsByListId.get(listDoc.id) ?? [])
        .sort((a, b) => (a.data().position || 0) - (b.data().position || 0))
        .map(cardDoc => serializeCard(cardDoc.id, cardDoc.data()))
    }))
  };
}

export const getBoard = endpoint('Get board', async (req, res, actor) => {
  const board = await requireBoard(actor, req.query.boardId);
  const [listsSnapshot, cardsSnapshot] = await Promise.all([
    board.ref.collection('lists').orderBy('position', 'asc').get(),
    board.ref.collection('cards').get()
  ]);
  res.json(serializeBoard(board.id, board.data, listsSnapshot.docs, cardsSnapshot.docs, actor));
});

/** Boards of the actor: administrators see every board of their organization, other staff their own boards. */
export const getBoards = endpoint('Get boards', async (_req, res, actor) => {
  assertStaffOfOrganization(actor, actor.organizationId);
  const boardsCollection = db.collection('boards');
  const snapshot = actor.role === 'admin'
    ? await boardsCollection.where('organizationId', '==', actor.organizationId).get()
    : await boardsCollection.where('members', 'array-contains', actor.id).get();

  const createdAtMillis = (data: FirebaseFirestore.DocumentData) =>
    data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : 0;
  const boardDocs = snapshot.docs
    .filter(doc => doc.data().organizationId === actor.organizationId && doc.data().deleted !== true)
    .sort((a, b) => {
      const pinned = Number(b.data().pinned === true) - Number(a.data().pinned === true);
      return pinned !== 0 ? pinned : createdAtMillis(b.data()) - createdAtMillis(a.data());
    })
    .slice(0, MAX_BOARDS);

  const boards = await Promise.all(boardDocs.map(async doc => {
    const [listsSnapshot, cardsSnapshot] = await Promise.all([
      doc.ref.collection('lists').orderBy('position', 'asc').get(),
      doc.ref.collection('cards').get()
    ]);
    return serializeBoard(doc.id, doc.data(), listsSnapshot.docs, cardsSnapshot.docs, actor);
  }));
  res.json(boards);
});

export const createBoard = endpoint('Create board', async (req, res, actor) => {
  assertStaffOfOrganization(actor, actor.organizationId);
  const { title, description, color } = req.body;
  if (typeof title !== 'string' || !title.trim()) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'Title is required');
  }

  // Accountants work on every board like employees, so new boards stay visible to them.
  const orgUsers = await db.collection('users').where('organizationId', '==', actor.organizationId).get();
  const accountantIds = orgUsers.docs
    .filter(doc => normalizeRole(doc.data().role) === 'accountant' && doc.data().deleted !== true)
    .map(doc => doc.id);

  const boardData = {
    title: title.trim(),
    description: typeof description === 'string' ? description : '',
    organizationId: actor.organizationId,
    color: typeof color === 'string' && color ? color : '#3B82F6',
    members: Array.from(new Set([actor.id, ...accountantIds])),
    // The live boards list queries `deleted == false`, so the flag is always written.
    deleted: false,
    // Tile progress (kept in sync by card/list triggers — see board-summary.ts).
    cardCount: 0,
    doneCount: 0,
    nextDueAt: null as Timestamp | null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  };
  // The board and its activity are written together or not at all.
  const docRef = db.collection('boards').doc();
  const batch = db.batch();
  batch.set(docRef, boardData);
  addActivityToBatch(batch, actor, 'project_created', {
    userName: actor.name,
    projectName: boardData.title,
    boardId: docRef.id
  });
  await batch.commit();
  // Board channel membership is synced by onBoardWritten after this commit.
  res.json({ id: docRef.id, ...boardData });
});

const UPDATABLE_BOARD_FIELDS = ['title', 'description', 'color', 'members', 'pinned', 'deleted'];

export const updateBoard = endpoint('Update board', async (req, res, actor) => {
  const { id, ...updateData } = req.body;
  const board = await requireBoard(actor, id);

  const unknownFields = Object.keys(updateData).filter(key => !UPDATABLE_BOARD_FIELDS.includes(key));
  if (unknownFields.length > 0) {
    throw new HttpError(400, 'VALIDATION_UNSUPPORTED_FIELDS', `Unsupported board field(s): ${unknownFields.join(', ')}`);
  }

  // Deleting a board deletes its cards and lists too.
  if (updateData.deleted === true) {
    const cardsSnapshot = await board.ref.collection('cards').get();
    // Accounting history is kept: the entries of the deleted cards are only hidden.
    for (const cardDoc of cardsSnapshot.docs) {
      const organizationId: unknown = cardDoc.data().organizationId;
      if (typeof organizationId === 'string' && organizationId) {
        await removeCardAccountingEntries(organizationId, cardDoc.id);
      }
    }
    await db.recursiveDelete(board.ref);
    // The conversation stays readable, but nobody can write to it any more.
    await closeBoardChannel(actor.organizationId, board.id);
    logger.info(`Board ${board.id} and all nested data deleted successfully`);
    res.json({ success: true, message: 'Board and all nested data deleted' });
    return;
  }

  const changes: Record<string, unknown> = {};
  if (updateData.title !== undefined) {
    if (typeof updateData.title !== 'string' || !updateData.title.trim()) {
      throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'title must be a non-empty string');
    }
    changes.title = updateData.title.trim();
  }
  for (const field of ['description', 'color'] as const) {
    if (updateData[field] !== undefined) {
      if (typeof updateData[field] !== 'string') {
        throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `${field} must be a string`);
      }
      changes[field] = updateData[field];
    }
  }
  if (updateData.pinned !== undefined) {
    if (typeof updateData.pinned !== 'boolean') {
      throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'pinned must be a boolean');
    }
    changes.pinned = updateData.pinned;
  }
  if (updateData.members !== undefined) {
    if (!Array.isArray(updateData.members) || !updateData.members.every((member: unknown) => typeof member === 'string')) {
      throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'members must be an array of user IDs');
    }
    const memberIds: string[] = Array.from(new Set<string>(updateData.members));
    for (const memberId of memberIds) {
      const member = await requireOrgUser(memberId, actor.organizationId);
      if (!NON_CLIENT_ROLES.includes(normalizeRole(member.role))) {
        throw new HttpError(400, 'BOARD_MEMBERS_STAFF_ONLY', 'Only staff users can be board members');
      }
    }
    changes.members = memberIds;
  }

  await board.ref.update({ ...changes, updatedAt: FieldValue.serverTimestamp() });
  // Channel name/members follow the board via onBoardWritten.
  const updatedDoc = await board.ref.get();
  res.json({ id: updatedDoc.id, ...updatedDoc.data() });
});

// ============================================================================
// LISTS ENDPOINTS
// ============================================================================

export const createList = onRequest(
  { 
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const actor = await authenticate(req);
      const { boardId, title, position } = req.body;

      if (!boardId || typeof title !== 'string' || !title.trim()) {
        return sendError(res, 400, 'VALIDATION_REQUIRED_FIELD', 'Board ID and title are required');
      }
      await requireBoard(actor, boardId);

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
      return respondWithError(res, 'Create list', error);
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
    throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found');
  }
  const client = clientDoc.data();
  if (!clientDoc.exists || client?.deleted === true || client?.organizationId !== boardDoc.data()?.organizationId) {
    throw new HttpError(400, 'CLIENT_NOT_IN_ORGANIZATION', 'Client does not belong to this board\'s organization');
  }
}

export const updateList = onRequest(
  { 
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const actor = await authenticate(req);
      const { id: listId, boardId: requestedBoardId, ...updateData } = req.body;

      if (!listId) {
        return sendError(res, 400, 'VALIDATION_REQUIRED_FIELD', 'List ID is required');
      }

      const unknownFields = Object.keys(updateData).filter(key => !UPDATABLE_LIST_FIELDS.includes(key));
      if (unknownFields.length > 0) {
        throw new HttpError(400, 'VALIDATION_UNSUPPORTED_FIELDS', `Unsupported list field(s): ${unknownFields.join(', ')}`);
      }

      const located = await locateList(listId, typeof requestedBoardId === 'string' ? requestedBoardId : undefined);
      if (!located) {
        throw new HttpError(404, 'LIST_NOT_FOUND', 'List not found');
      }
      await requireBoard(actor, located.boardId);

      const changes: Record<string, unknown> = {};

      if (updateData.title !== undefined) {
        if (typeof updateData.title !== 'string' || !updateData.title.trim()) {
          throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'title must be a non-empty string');
        }
        changes.title = updateData.title.trim();
      }
      if (updateData.position !== undefined) {
        if (typeof updateData.position !== 'number' || !Number.isFinite(updateData.position)) {
          throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'position must be a number');
        }
        changes.position = updateData.position;
      }
      if (updateData.isDone !== undefined) {
        if (typeof updateData.isDone !== 'boolean') {
          throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'isDone must be a boolean');
        }
        changes.isDone = updateData.isDone;
      }
      if (updateData.clientId !== undefined) {
        if (updateData.clientId === null) {
          changes.clientId = null;
        } else {
          if (typeof updateData.clientId !== 'string' || !updateData.clientId) {
            throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'clientId must be a client ID or null');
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
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const actor = await authenticate(req);
      const { boardId, listId, title, description, dueDate, position } = req.body;

      if (!boardId || !listId || !title) {
        return sendError(res, 400, 'VALIDATION_REQUIRED_FIELD', 'Board ID, List ID, and title are required');
      }

      if (actor.role === 'client') {
        throw new HttpError(403, 'CLIENT_CANNOT_MODIFY_CARDS', 'Clients cannot modify cards');
      }
      const board = await requireBoard(actor, boardId);
      if (!await locateList(listId, board.id)) {
        throw new HttpError(404, 'LIST_NOT_FOUND', 'List not found on this board');
      }

      const cardData = {
        title,
        description: description || '',
        dueDate: parseDueDate(dueDate) ?? null,
        listId,
        boardId,
        organizationId: board.data.organizationId,
        position: position || 0,
        memberIds: [] as string[],
        scopes: [] as Scope[],
        checklist: [] as ChecklistItem[],
        archived: false,
        attachments: [],
        comments: [],
        lastModifiedBy: actor.id,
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
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const actor = await authenticate(req);
      const { id, boardId: requestedBoardId, ...updateData } = req.body;
      const located = await requireCard(actor, id, requestedBoardId);
      assertCanEditCard(actor, located.data);

      // Membership (addCardMember / removeCardMember), archiving (archiveCard /
      // restoreCard) and the denormalized ids have their own endpoints and are
      // never writable through here.
      const unknownFields = Object.keys(updateData).filter(key => !UPDATABLE_CARD_FIELDS.includes(key));
      if (unknownFields.length > 0) {
        throw new HttpError(400, 'VALIDATION_UNSUPPORTED_FIELDS', `Unsupported card field(s): ${unknownFields.join(', ')}`);
      }

      const changes: Record<string, unknown> = {};

      if (updateData.title !== undefined) {
        if (typeof updateData.title !== 'string' || !updateData.title.trim()) {
          throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'title must be a non-empty string');
        }
        changes.title = updateData.title.trim();
      }
      if (updateData.description !== undefined) {
        if (typeof updateData.description !== 'string') {
          throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'description must be a string');
        }
        changes.description = updateData.description;
      }
      const dueDate = parseDueDate(updateData.dueDate);
      if (dueDate !== undefined) {
        changes.dueDate = dueDate;
      }
      if (updateData.listId !== undefined) {
        if (typeof updateData.listId !== 'string' || !updateData.listId) {
          throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'listId must be a string');
        }
        changes.listId = updateData.listId;
      }
      if (updateData.position !== undefined) {
        if (typeof updateData.position !== 'number' || !Number.isFinite(updateData.position)) {
          throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'position must be a number');
        }
        changes.position = updateData.position;
      }
      if (updateData.attachments !== undefined) {
        if (!Array.isArray(updateData.attachments)) {
          throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'attachments must be an array');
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
          throw new HttpError(403, 'CARD_ADMIN_ONLY', 'Only administrators and directors can mark a card as administrative');
        }
        changes.scopes = scopes;
      }
      if (updateData.status !== undefined) {
        if (updateData.status !== null && !isOneOf(CARD_STATUSES, updateData.status)) {
          throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `status must be null or one of: ${CARD_STATUSES.join(', ')}`);
        }
        changes.status = updateData.status === null ? FieldValue.delete() : updateData.status;
      }
      await located.ref.update({
        ...changes,
        lastModifiedBy: actor.id,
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

/**
 * Demo mode only: refuses an upload that would take the files of the organization's boards over
 * DEMO_STORAGE_TOTAL_LIMIT_BYTES. The size of every file is recorded in `files` when it is uploaded.
 * (Two uploads at the very same moment may both pass; the nightly reset clears the files anyway.)
 */
async function assertDemoStorageHasRoom(organizationId: string, incomingBytes: number): Promise<void> {
  const boards = await db.collection('boards').where('organizationId', '==', organizationId).get();
  const usage = await Promise.all(boards.docs.map(async board => {
    const files = await db.collection('files').where('boardId', '==', board.id).get();
    return files.docs.reduce((sum, file) => sum + (typeof file.data().size === 'number' ? file.data().size : 0), 0);
  }));
  const used = usage.reduce((sum, bytes) => sum + bytes, 0);
  if (used + incomingBytes > DEMO_STORAGE_TOTAL_LIMIT_BYTES) {
    throw new HttpError(
      413,
      'DEMO_STORAGE_LIMIT_REACHED',
      'The demo has reached its storage limit; files are cleared every night',
      { maxMb: Math.round(DEMO_STORAGE_TOTAL_LIMIT_BYTES / (1024 * 1024)) }
    );
  }
}

/** Writes a file to Storage with a download token, so it can be read without signing in. */
export const uploadFile = endpoint('Upload file', async (req, res, actor) => {
  const { boardId, cardId, fileName, fileType, fileData } = req.body;
  if (!boardId || typeof fileName !== 'string' || !fileName || typeof fileData !== 'string' || !fileData) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'Board ID, file name, and file data are required');
  }

  // Uploading to a card is a card modification.
  if (cardId) {
    assertCanEditCard(actor, (await requireCard(actor, cardId, boardId)).data);
  } else {
    await requireBoard(actor, boardId);
  }

  const fileBuffer = Buffer.from(fileData, 'base64');
  if (DEMO_MODE.value()) {
    await assertDemoStorageHasRoom(actor.organizationId, fileBuffer.length);
  }
  const mimeType = typeof fileType === 'string' && fileType ? fileType : 'application/octet-stream';
  const bucket = storage.bucket();
  const filePath = `boards/${boardId}/cards/${cardId || 'general'}/${fileName}`;
  const downloadToken = randomUUID();
  await bucket.file(filePath).save(fileBuffer, {
    metadata: { contentType: mimeType, metadata: { firebaseStorageDownloadTokens: downloadToken } }
  });

  const url = storageDownloadUrl(bucket.name, filePath, downloadToken);

  const fileDoc = await db.collection('files').add({
    fileName,
    originalName: fileName,
    url,
    size: fileBuffer.length,
    mimeType,
    boardId,
    cardId: cardId || null,
    uploadedBy: actor.id,
    uploadedAt: FieldValue.serverTimestamp()
  });

  res.json({ id: fileDoc.id, fileName, url, size: fileBuffer.length, mimeType });
});

// ============================================================================
// CARDS ENDPOINTS
// ============================================================================

export const getCards = endpoint('Get cards', async (req, res, actor) => {
  if (typeof req.query.boardId !== 'string' || !req.query.boardId) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'Board ID is required');
  }
  const board = await requireBoard(actor, req.query.boardId);
  // Archived cards are never listed; staff see administrative cards.
  const cardsSnapshot = await board.ref.collection('cards').get();
  res.json(cardsSnapshot.docs
    .filter(doc => isCardVisible(doc.data(), seesAdministrativeCards(actor)))
    .map(doc => serializeCard(doc.id, doc.data())));
});

// ============================================================================
// COMMENTS ENDPOINTS
// ============================================================================

/** A comment in its API shape (timestamps as ISO strings). */
function serializeComment(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    cardId: data.cardId,
    authorId: data.authorId,
    text: data.text,
    mentionIds: Array.isArray(data.mentionIds) ? data.mentionIds : [],
    visibleToClient: data.visibleToClient === true,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
    author: data.author ?? { id: data.authorId, name: '' }
  };
}

/**
 * Validates the `mentionIds` of a new comment: a list of unique ids of active staff who can read the
 * card's board. A missing field means no mentions.
 */
async function parseMentionIds(value: unknown, boardId: string, board: FirebaseFirestore.DocumentData): Promise<string[]> {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every((id: unknown) => typeof id === 'string' && id !== '') || value.length > MAX_COMMENT_MENTIONS) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `mentionIds must be an array of at most ${MAX_COMMENT_MENTIONS} user IDs`);
  }
  const mentionIds = value as string[];
  if (new Set(mentionIds).size !== mentionIds.length) {
    throw new HttpError(400, 'MENTION_DUPLICATE', 'mentionIds must not contain the same user twice');
  }
  for (const userId of mentionIds) {
    const userDoc = await db.collection('users').doc(userId).get();
    if (!userDoc.exists || !isActiveStaff(userDoc.data() as FirebaseFirestore.DocumentData)
        || !canReadBoard(userDoc.data() as FirebaseFirestore.DocumentData, userId, board)) {
      logger.info('Rejected a mention of a user who cannot read the board', { userId, boardId });
      throw new HttpError(400, 'MENTION_NOT_ALLOWED', 'Only staff who can read this board can be mentioned', { userId });
    }
  }
  return mentionIds;
}

export const createComment = endpoint('Create comment', async (req, res, actor) => {
  const { cardId, boardId, text } = req.body;
  if (!cardId || !boardId || typeof text !== 'string' || !text.trim()) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'Card ID, Board ID and text are required');
  }
  const located = actor.role === 'client'
    ? await requireClientCard(actor, cardId, boardId)
    : await requireCard(actor, cardId, boardId);
  assertCanCommentOnCard(actor, located.data);

  let mentionIds: string[] = [];
  let visibleToClient: boolean;
  if (actor.role === 'client') {
    // Clients cannot mention staff; any mentionIds in the body are ignored.
    visibleToClient = true;
  } else {
    const board = await requireBoard(actor, boardId);
    mentionIds = await parseMentionIds(req.body.mentionIds, board.id, board.data);
    visibleToClient = req.body.visibleToClient === true;
  }

  const commentRef = await located.ref.collection('comments').add({
    cardId,
    boardId,
    authorId: actor.id,
    text: text.trim(),
    mentionIds,
    visibleToClient,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    author: { id: actor.id, name: actor.name }
  });
  await located.ref.update({ lastModifiedBy: actor.id, updatedAt: FieldValue.serverTimestamp() });

  res.json(serializeComment(commentRef.id, (await commentRef.get()).data() as FirebaseFirestore.DocumentData));
});

export const getComments = endpoint('Get comments', async (req, res, actor) => {
  const { cardId, boardId } = req.query;
  if (!cardId || !boardId) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'Card ID and Board ID are required');
  }
  // Comments are internal: staff members of the card's board only (requireCard checks it).
  const located = await requireCard(actor, cardId, boardId);
  const commentsSnapshot = await located.ref.collection('comments').orderBy('createdAt', 'asc').get();
  res.json(commentsSnapshot.docs.map(doc => serializeComment(doc.id, doc.data())));
});

export const deleteComment = endpoint('Delete comment', async (req, res, actor) => {
  const { commentId, cardId, boardId } = req.body;
  if (!commentId || !cardId || !boardId) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'Comment ID, Card ID, and Board ID are required');
  }
  const located = await requireCard(actor, cardId, boardId);
  assertCanEditCard(actor, located.data);

  const commentRef = located.ref.collection('comments').doc(commentId);
  const commentDoc = await commentRef.get();
  if (!commentDoc.exists) {
    throw new HttpError(404, 'COMMENT_NOT_FOUND', 'Comment not found');
  }
  const authorId = commentDoc.data()?.authorId;
  const isAuthor = typeof authorId === 'string' && authorId === actor.id;
  // Seeded comments have authorId null: only administrators and directors may delete them.
  if (!isAuthor && !canManageAdministrative(actor)) {
    throw new HttpError(403, 'COMMENT_DELETE_FORBIDDEN', 'Only the author, an administrator or a director can delete this comment');
  }

  await commentRef.delete();
  await located.ref.update({ lastModifiedBy: actor.id, updatedAt: FieldValue.serverTimestamp() });
  res.json({ success: true, message: 'Comment deleted successfully' });
});

// ============================================================================
// CALENDAR ITEMS ENDPOINTS
// ============================================================================

/** A calendar item in its API shape (timestamps as ISO strings, `date` stays a `YYYY-MM-DD` day). */
function serializeCalendarItem(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    title: data.title,
    description: typeof data.description === 'string' ? data.description : '',
    date: data.date,
    type: data.type,
    completed: data.completed === true,
    organizationId: data.organizationId,
    createdBy: data.createdBy,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt)
  };
}

function parseCalendarItemTitle(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'Title is required');
  }
  const title = value.trim();
  if (title.length > MAX_CALENDAR_ITEM_TITLE_LENGTH) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `title must be at most ${MAX_CALENDAR_ITEM_TITLE_LENGTH} characters`);
  }
  return title;
}

function parseCalendarItemDescription(value: unknown): string {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'description must be a string');
  }
  if (value.length > MAX_CALENDAR_ITEM_DESCRIPTION_LENGTH) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `description must be at most ${MAX_CALENDAR_ITEM_DESCRIPTION_LENGTH} characters`);
  }
  return value;
}

function parseCalendarItemDate(value: unknown): string {
  if (!isCalendarDay(value)) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'date must be a real calendar day written as YYYY-MM-DD');
  }
  return value;
}

function parseCalendarItemType(value: unknown): CalendarItemType {
  if (!isOneOf(CALENDAR_ITEM_TYPES, value)) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `type must be one of: ${CALENDAR_ITEM_TYPES.join(', ')}`);
  }
  return value;
}

function parseCalendarItemCompleted(value: unknown): boolean {
  if (typeof value !== 'boolean') {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'completed must be a boolean');
  }
  return value;
}

/** Creator, administrators and staff with level 'director' may change or remove an item. */
function assertCanEditCalendarItem(actor: Actor, item: FirebaseFirestore.DocumentData): void {
  if (actor.role !== 'admin' && actor.level !== 'director' && item.createdBy !== actor.id) {
    throw new HttpError(403, 'CALENDAR_ITEM_FORBIDDEN', 'Only the creator, an administrator or a director can change this calendar item');
  }
}

/** Loads an item of a board the actor may use (404 when missing). */
async function requireCalendarItem(actor: Actor, boardId: unknown, itemId: unknown) {
  const board = await requireBoard(actor, boardId);
  if (typeof itemId !== 'string' || !itemId) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'Calendar item ID is required');
  }
  const ref = board.ref.collection('calendarItems').doc(itemId);
  const doc = await ref.get();
  if (!doc.exists) {
    throw new HttpError(404, 'CALENDAR_ITEM_NOT_FOUND', 'Calendar item not found');
  }
  return { board, ref, data: doc.data() as FirebaseFirestore.DocumentData };
}

export const createCalendarItem = endpoint('Create calendar item', async (req, res, actor) => {
  const { boardId, title, description, date, type, completed } = req.body;
  const board = await requireBoard(actor, boardId);

  const itemType = parseCalendarItemType(type);
  const itemData = {
    title: parseCalendarItemTitle(title),
    description: description === undefined ? '' : parseCalendarItemDescription(description),
    date: parseCalendarItemDate(date),
    type: itemType,
    // Only tasks can be completed.
    completed: itemType === 'task' && completed !== undefined ? parseCalendarItemCompleted(completed) : false,
    organizationId: board.data.organizationId,
    createdBy: actor.id,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  };
  const ref = board.ref.collection('calendarItems').doc();
  await ref.set(itemData);
  res.json(serializeCalendarItem(ref.id, (await ref.get()).data() as FirebaseFirestore.DocumentData));
});

const UPDATABLE_CALENDAR_ITEM_FIELDS = ['title', 'description', 'date', 'type', 'completed'];

export const updateCalendarItem = endpoint('Update calendar item', async (req, res, actor) => {
  const { boardId, itemId, ...updateData } = req.body;
  const item = await requireCalendarItem(actor, boardId, itemId);
  assertCanEditCalendarItem(actor, item.data);

  const unknownFields = Object.keys(updateData).filter(key => !UPDATABLE_CALENDAR_ITEM_FIELDS.includes(key));
  if (unknownFields.length > 0) {
    throw new HttpError(400, 'VALIDATION_UNSUPPORTED_FIELDS', `Unsupported calendar item field(s): ${unknownFields.join(', ')}`);
  }

  const changes: Record<string, unknown> = {};
  if (updateData.title !== undefined) changes.title = parseCalendarItemTitle(updateData.title);
  if (updateData.description !== undefined) changes.description = parseCalendarItemDescription(updateData.description);
  if (updateData.date !== undefined) changes.date = parseCalendarItemDate(updateData.date);
  if (updateData.type !== undefined) changes.type = parseCalendarItemType(updateData.type);
  if (updateData.completed !== undefined) changes.completed = parseCalendarItemCompleted(updateData.completed);

  // `completed` only means something for tasks: it is cleared when the item stops being one.
  const resultingType = changes.type ?? item.data.type;
  if (resultingType !== 'task') {
    changes.completed = false;
  }

  await item.ref.update({ ...changes, updatedAt: FieldValue.serverTimestamp() });
  res.json(serializeCalendarItem(item.ref.id, (await item.ref.get()).data() as FirebaseFirestore.DocumentData));
});

export const deleteCalendarItem = endpoint('Delete calendar item', async (req, res, actor) => {
  const { boardId, itemId } = req.body;
  const item = await requireCalendarItem(actor, boardId, itemId);
  assertCanEditCalendarItem(actor, item.data);

  await item.ref.delete();
  res.json({ success: true, message: 'Calendar item deleted successfully' });
});

// ============================================================================
// ORGANIZATIONS ENDPOINTS
// ============================================================================

export const getOrganizations = endpoint('Get organizations', async (_req, res, actor) => {
  const organizationDoc = await db.collection('organizations').doc(actor.organizationId).get();
  res.json(organizationDoc.exists ? [{ id: organizationDoc.id, ...organizationDoc.data() }] : []);
});

// ============================================================================
// USER ACCOUNTS (Firebase Auth + users/{uid})
// ============================================================================

const STAFF_ROLES = ['admin', 'employee', 'accountant'] as const;
const MIN_PASSWORD_LENGTH = 6;

function parseStaffRole(value: unknown): string {
  const role = normalizeRole(value);
  if (!isOneOf(STAFF_ROLES, role)) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `role must be one of: ${STAFF_ROLES.join(', ')}`);
  }
  return role.toUpperCase();
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `${field} must be a non-empty string`);
  }
  return value.trim();
}

function optionalString(value: unknown, field: string): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `${field} must be a string`);
  }
  return value.trim();
}

function parsePassword(value: unknown): string {
  if (typeof value !== 'string' || value.length < MIN_PASSWORD_LENGTH) {
    throw new HttpError(400, 'PASSWORD_TOO_SHORT', `password must be at least ${MIN_PASSWORD_LENGTH} characters`, { min: MIN_PASSWORD_LENGTH });
  }
  return value;
}

function generateTempPassword(): string {
  return randomBytes(9).toString('base64url');
}

// ----------------------------------------------------------------------------
// Usernames: `usernames/{username}` -> { uid, organizationId } is the uniqueness index. It is written in the
// same batch/transaction as the user document, so a username is never half-assigned.
// ----------------------------------------------------------------------------

/** What a request says about the username: null clears it (or leaves it empty when creating). */
function parseUsernameInput(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') {
    throw new HttpError(400, 'USERNAME_INVALID', 'username must be a string');
  }
  const username = normalizeUsername(value);
  if (username === '') return null;
  if (!isValidUsername(username)) {
    throw new HttpError(400, 'USERNAME_INVALID', `username must be ${USERNAME_MIN_LENGTH}-${USERNAME_MAX_LENGTH} characters of a-z, 0-9, ".", "_" or "-"`, {
      min: USERNAME_MIN_LENGTH,
      max: USERNAME_MAX_LENGTH
    });
  }
  return username;
}

function usernameRef(username: string): FirebaseFirestore.DocumentReference {
  return db.collection(USERNAMES_COLLECTION).doc(username);
}

function usernameTakenError(): HttpError {
  return new HttpError(409, 'USERNAME_TAKEN', 'This username is already taken');
}

/** Firestore reports "document already exists" as gRPC code 6. */
function isAlreadyExists(error: unknown): boolean {
  const code = (error as { code?: unknown }).code;
  return code === 6 || code === 'already-exists';
}

/** Adds the index document of a new user's username to `batch`; committing fails with ALREADY_EXISTS when it is taken. */
function addUsernameToBatch(batch: FirebaseFirestore.WriteBatch, username: string, uid: string, organizationId: string): void {
  batch.create(usernameRef(username), { uid, organizationId, createdAt: new Date() });
}

/** Commits a batch that may create a username index; a taken username becomes a 409. */
async function commitUserBatch(batch: FirebaseFirestore.WriteBatch, username: string | null): Promise<void> {
  try {
    await batch.commit();
  } catch (error) {
    if (username !== null && isAlreadyExists(error)) throw usernameTakenError();
    throw error;
  }
}

/** Fails early (409) when somebody else already owns the username. */
async function assertUsernameAvailable(username: string, ownerUid: string): Promise<void> {
  const existing = await usernameRef(username).get();
  if (existing.exists && existing.data()?.uid !== ownerUid) throw usernameTakenError();
}

interface UsernameChange {
  uid: string;
  organizationId: string;
  oldUsername: string | null;
  newUsername: string | null;
}

/**
 * Writes `fields` to every document in `refs` and, when `usernameChange` is given, moves the username index in
 * the same transaction (the old index document is released, the new one must not exist).
 */
async function commitUserChanges(
  refs: FirebaseFirestore.DocumentReference[],
  fields: Record<string, unknown>,
  usernameChange: UsernameChange | null
): Promise<void> {
  await db.runTransaction(async tx => {
    if (usernameChange?.newUsername) {
      const existing = await tx.get(usernameRef(usernameChange.newUsername));
      if (existing.exists && existing.data()?.uid !== usernameChange.uid) throw usernameTakenError();
    }
    const usernameField = usernameChange
      ? { username: usernameChange.newUsername ?? FieldValue.delete() }
      : {};
    for (const ref of refs) {
      tx.set(ref, { ...fields, ...usernameField }, { merge: true });
    }
    if (usernameChange) {
      if (usernameChange.oldUsername) tx.delete(usernameRef(usernameChange.oldUsername));
      if (usernameChange.newUsername) {
        tx.set(usernameRef(usernameChange.newUsername), {
          uid: usernameChange.uid,
          organizationId: usernameChange.organizationId,
          createdAt: new Date()
        });
      }
    }
  });
}

/** The change a request asks for, or null when the username stays as it is. */
async function planUsernameChange(
  requested: unknown,
  user: { ref: FirebaseFirestore.DocumentReference; data: FirebaseFirestore.DocumentData },
  organizationId: string
): Promise<UsernameChange | null> {
  if (requested === undefined) return null;
  const newUsername = parseUsernameInput(requested);
  const oldUsername = typeof user.data.username === 'string' ? user.data.username : null;
  if (newUsername === oldUsername) return null;
  if (newUsername !== null) await assertUsernameAvailable(newUsername, user.ref.id);
  return { uid: user.ref.id, organizationId, oldUsername, newUsername };
}

/** Maps Firebase Auth failures of account changes to HTTP errors; anything else is returned unchanged. */
function toAuthHttpError(error: unknown): unknown {
  const code = (error as { code?: string }).code;
  if (code === 'auth/email-already-exists') return new HttpError(409, 'EMAIL_ALREADY_EXISTS', 'A user with this email already exists');
  if (code === 'auth/invalid-email' || code === 'auth/invalid-password') return new HttpError(400, 'EMAIL_OR_PASSWORD_INVALID', 'Invalid email or password');
  if (code === 'auth/user-not-found') return new HttpError(404, 'USER_NOT_FOUND', 'User not found');
  return error;
}

/**
 * Creates the Firebase Auth user, then lets `writeDocs` create the Firestore
 * documents under the same uid, then sets the custom claims. When a step after
 * the Auth user fails, everything created so far is removed again.
 */
async function provisionUser(
  account: { email: string; displayName: string; password: string },
  writeDocs: (uid: string) => Promise<void>
): Promise<string> {
  let uid: string;
  try {
    uid = (await admin.auth().createUser(account)).uid;
  } catch (error) {
    throw toAuthHttpError(error);
  }
  try {
    await writeDocs(uid);
    await syncUserClaims(uid);
  } catch (error) {
    logger.error('Provisioning a user failed; rolling back', { uid, error });
    await Promise.all([
      admin.auth().deleteUser(uid),
      db.collection('users').doc(uid).delete(),
      db.collection('clients').doc(uid).delete()
    ]);
    throw error;
  }
  return uid;
}

/** Loads a user of the actor's organization of the given kind ('client' or 'staff'); 404 otherwise. */
async function requireManagedUser(actor: Actor, userId: unknown, kind: 'client' | 'staff') {
  if (typeof userId !== 'string' || !userId) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'ID is required');
  }
  const ref = db.collection('users').doc(userId);
  const doc = await ref.get();
  const data = doc.data();
  const isClient = normalizeRole(data?.role) === 'client';
  if (!data || data.deleted === true || data.organizationId !== actor.organizationId || isClient !== (kind === 'client')) {
    throw new HttpError(404, kind === 'client' ? 'CLIENT_NOT_FOUND' : 'EMPLOYEE_NOT_FOUND', kind === 'client' ? 'Client not found' : 'Employee not found');
  }
  return { ref, data };
}

/** What other staff may see of a colleague (member pickers); no email, phone or salary. */
function toPublicStaff(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    name: data.name,
    surname: data.surname,
    role: data.role,
    position: data.position ?? '',
    avatar: data.avatar ?? null,
    level: isOneOf(EMPLOYEE_LEVELS, data.level) ? data.level : DEFAULT_EMPLOYEE_LEVEL
  };
}

export const getEmployees = endpoint('Get employees', async (_req, res, actor) => {
  assertStaffOfOrganization(actor, actor.organizationId);
  // Salaries are part of the response only for administrators and accountants.
  const includeSalary = canAccessAccounting(actor, actor.organizationId);
  const fullDetails = actor.role === 'admin' || includeSalary;

  const usersSnapshot = await db.collection('users').where('organizationId', '==', actor.organizationId).get();
  const employees = usersSnapshot.docs
    .filter(doc => doc.data().deleted !== true && isOneOf(STAFF_ROLES, normalizeRole(doc.data().role)))
    .map(doc => fullDetails
      ? {
          id: doc.id,
          ...toUserResponse(doc.data(), includeSalary),
          level: isOneOf(EMPLOYEE_LEVELS, doc.data().level) ? doc.data().level : DEFAULT_EMPLOYEE_LEVEL
        }
      : toPublicStaff(doc.id, doc.data()));
  res.json(employees);
});

export const createEmployee = endpoint('Create employee', async (req, res, actor) => {
  assertAdmin(actor);
  const { email, name, surname, position, phone, role, level, salary, username: requestedUsername } = req.body;
  const username = parseUsernameInput(requestedUsername);
  const employee = {
    email: requiredString(email, 'email'),
    name: requiredString(name, 'name'),
    surname: requiredString(surname, 'surname'),
    position: optionalString(position, 'position'),
    phone: optionalString(phone, 'phone'),
    role: role === undefined ? 'EMPLOYEE' : parseStaffRole(role),
    level: level === undefined ? DEFAULT_EMPLOYEE_LEVEL : parseEmployeeLevel(level),
    organizationId: actor.organizationId,
    ...(username !== null ? { username } : {}),
    ...(salary !== undefined && salary !== null ? { salary: parseSalary(salary) } : {})
  };

  const tempPassword = generateTempPassword();
  const uid = await provisionUser(
    { email: employee.email, displayName: `${employee.name} ${employee.surname}`, password: tempPassword },
    async uidToUse => {
      // The user document and its activity are written together or not at all.
      const batch = db.batch();
      batch.set(db.collection('users').doc(uidToUse), { ...employee, createdAt: new Date(), updatedAt: new Date() });
      if (username !== null) addUsernameToBatch(batch, username, uidToUse, actor.organizationId);
      addActivityToBatch(batch, actor, 'employee_added', {
        userName: `${employee.name} ${employee.surname}`,
        position: employee.position,
        role: employee.role
      });
      await commitUserBatch(batch, username);
    }
  );
  // Staff channels and accountant board membership are synced by onUserWritten after this commit.

  // The temporary password is returned this once; it is not stored anywhere else.
  res.json({ id: uid, tempPassword, ...toUserResponse(employee, true) });
});

// ----------------------------------------------------------------------------
// Demo mode (DEMO_MODE=true): the demo accounts are public, so they must not be taken over or removed.
// Accounts written by the seed carry `isDemo: true`; accounts an admin creates later are ordinary.
// ----------------------------------------------------------------------------

function isDemoAccount(user: FirebaseFirestore.DocumentData): boolean {
  return user.isDemo === true;
}

/** Demo accounts keep their e-mail, username and password: the public demo depends on them. */
function assertDemoCredentialsUnchanged(
  user: FirebaseFirestore.DocumentData,
  changes: { email?: unknown; password?: unknown; username?: unknown }
): void {
  if (!DEMO_MODE.value() || !isDemoAccount(user)) return;
  const emailChanged = typeof changes.email === 'string' && changes.email.toLowerCase() !== String(user.email).toLowerCase();
  // Sending the current username (or none, for an account without one) is not a change.
  const requestedUsername = typeof changes.username === 'string' ? normalizeUsername(changes.username) : changes.username === null ? '' : undefined;
  const usernameChanged = requestedUsername !== undefined && requestedUsername !== (typeof user.username === 'string' ? user.username : '');
  if (emailChanged || changes.password !== undefined || usernameChanged) {
    throw new HttpError(403, 'DEMO_ACCOUNT_CREDENTIALS_LOCKED', 'The e-mail, username and password of demo accounts cannot be changed');
  }
}

/** Demo accounts are neither deleted nor disabled. */
function assertDemoAccountRemovable(user: FirebaseFirestore.DocumentData): void {
  if (DEMO_MODE.value() && isDemoAccount(user)) {
    throw new HttpError(403, 'DEMO_ACCOUNT_PROTECTED', 'Demo accounts cannot be deleted or disabled');
  }
}

/** The demo administrator stays an administrator. */
function assertDemoAdminKeepsRole(user: FirebaseFirestore.DocumentData, newRole: string): void {
  if (DEMO_MODE.value() && isDemoAccount(user) && normalizeRole(user.role) === 'admin' && normalizeRole(newRole) !== 'admin') {
    throw new HttpError(403, 'DEMO_ADMIN_ROLE_LOCKED', 'The role of the demo administrator cannot be changed');
  }
}

const UPDATABLE_EMPLOYEE_FIELDS = ['name', 'surname', 'email', 'username', 'position', 'phone', 'role', 'level', 'password', 'salary'];

export const updateEmployee = endpoint('Update employee', async (req, res, actor) => {
  assertAdmin(actor);
  const { id, ...updateData } = req.body;
  const employee = await requireManagedUser(actor, id, 'staff');

  const unknownFields = Object.keys(updateData).filter(key => !UPDATABLE_EMPLOYEE_FIELDS.includes(key));
  if (unknownFields.length > 0) {
    throw new HttpError(400, 'VALIDATION_UNSUPPORTED_FIELDS', `Unsupported employee field(s): ${unknownFields.join(', ')}`);
  }
  assertDemoCredentialsUnchanged(employee.data, updateData);
  const usernameChange = await planUsernameChange(updateData.username, employee, actor.organizationId);

  const changes: Record<string, unknown> = {};
  for (const field of ['name', 'surname', 'email'] as const) {
    if (updateData[field] !== undefined) changes[field] = requiredString(updateData[field], field);
  }
  for (const field of ['position', 'phone'] as const) {
    if (updateData[field] !== undefined) changes[field] = optionalString(updateData[field], field);
  }
  if (updateData.role !== undefined) {
    const role = parseStaffRole(updateData.role);
    if (employee.ref.id === actor.id && normalizeRole(role) !== 'admin') {
      throw new HttpError(400, 'OWN_ADMIN_ROLE_REMOVAL', 'You cannot remove your own administrator role');
    }
    assertDemoAdminKeepsRole(employee.data, role);
    changes.role = role;
  }
  if (updateData.level !== undefined) changes.level = parseEmployeeLevel(updateData.level);
  if (updateData.salary !== undefined) {
    const salary = parseSalary(updateData.salary);
    changes.salary = salary === null ? FieldValue.delete() : salary;
  }

  // Credentials live in Firebase Auth only.
  const authChanges: admin.auth.UpdateRequest = {};
  if (typeof changes.email === 'string') authChanges.email = changes.email;
  if (updateData.password !== undefined) authChanges.password = parsePassword(updateData.password);
  if (changes.name !== undefined || changes.surname !== undefined) {
    authChanges.displayName = `${changes.name ?? employee.data.name} ${changes.surname ?? employee.data.surname}`;
  }
  if (Object.keys(authChanges).length > 0) {
    try {
      await admin.auth().updateUser(employee.ref.id, authChanges);
    } catch (error) {
      throw toAuthHttpError(error);
    }
  }

  await commitUserChanges([employee.ref], { ...changes, updatedAt: new Date() }, usernameChange);
  if (changes.role !== undefined || changes.level !== undefined) {
    await syncUserClaims(employee.ref.id);
  }
  // Role changes (accountant boards, admin in client channels) are synced by onUserWritten.

  logger.info(`Employee ${employee.ref.id} updated by ${actor.id}`);
  res.json({ success: true, message: 'Employee updated successfully' });
});

/** Disables the Auth user (so it can no longer sign in) and marks the documents deleted. */
async function disableUser(ref: FirebaseFirestore.DocumentReference, extraRefs: FirebaseFirestore.DocumentReference[] = []) {
  try {
    await admin.auth().updateUser(ref.id, { disabled: true });
  } catch (error) {
    throw toAuthHttpError(error);
  }
  // A deleted account gives its username back.
  const username = (await ref.get()).data()?.username;
  const marker = {
    deleted: true,
    deletedAt: new Date(),
    updatedAt: new Date(),
    ...(typeof username === 'string' ? { username: FieldValue.delete() } : {})
  };
  const batch = db.batch();
  for (const docRef of [ref, ...extraRefs]) batch.set(docRef, marker, { merge: true });
  if (typeof username === 'string') batch.delete(usernameRef(username));
  await batch.commit();
}

export const deleteEmployee = endpoint('Delete employee', async (req, res, actor) => {
  assertAdmin(actor);
  const employee = await requireManagedUser(actor, req.body.id, 'staff');
  if (employee.ref.id === actor.id) {
    throw new HttpError(400, 'OWN_ACCOUNT_DELETION', 'You cannot delete your own account');
  }
  assertDemoAccountRemovable(employee.data);
  await disableUser(employee.ref);
  await removeUserFromChannels(actor.organizationId, employee.ref.id);
  logger.info(`Employee ${employee.ref.id} deleted by ${actor.id}`);
  res.status(200).json({ success: true, message: 'Employee deleted successfully' });
});

// ============================================================================
// CLIENT MANAGEMENT
// ============================================================================

export const getClients = endpoint('Get clients', async (_req, res, actor) => {
  assertStaffOfOrganization(actor, actor.organizationId);
  const clientsSnapshot = await db.collection('clients').where('organizationId', '==', actor.organizationId).get();
  const clients = clientsSnapshot.docs.filter(doc => doc.data().deleted !== true);
  // Admins manage clients; other staff only need to recognize them (assigning lists, card members).
  res.json(actor.role === 'admin'
    ? clients.map(doc => ({ id: doc.id, ...withoutPassword(doc.data()) }))
    : clients.map(doc => ({
        id: doc.id,
        name: doc.data().name,
        company: doc.data().company ?? doc.data().name,
        brandColor: doc.data().brandColor ?? null,
        role: 'client'
      })));
});

export const createClient = endpoint('Create client', async (req, res, actor) => {
  assertAdmin(actor);
  const { name, email, phone, company, address, notes, username: requestedUsername } = req.body;
  const clientName = requiredString(name, 'name');
  const username = parseUsernameInput(requestedUsername);
  const clientData = {
    organizationId: actor.organizationId,
    name: clientName,
    email: requiredString(email, 'email'),
    phone: optionalString(phone, 'phone'),
    company: optionalString(company, 'company') || clientName,
    address: optionalString(address, 'address'),
    notes: optionalString(notes, 'notes'),
    ...(username !== null ? { username } : {}),
    role: 'client',
    status: 'active',
    projects: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    deleted: false
  };

  const tempPassword = generateTempPassword();
  const uid = await provisionUser(
    { email: clientData.email, displayName: clientName, password: tempPassword },
    async uidToUse => {
      // Clients live in both collections: `clients` for management, `users` for login.
      // Both documents and the activity are written together or not at all.
      const batch = db.batch();
      batch.set(db.collection('clients').doc(uidToUse), { id: uidToUse, ...clientData });
      batch.set(db.collection('users').doc(uidToUse), { id: uidToUse, ...clientData });
      if (username !== null) addUsernameToBatch(batch, username, uidToUse, actor.organizationId);
      addActivityToBatch(batch, actor, 'client_added', { userName: clientName, company: clientData.company });
      await commitUserBatch(batch, username);
    }
  );
  // Client channel is created by onUserWritten after the users/{uid} document is written.
  res.status(201).json({ id: uid, tempPassword, ...clientData });
});

const UPDATABLE_CLIENT_FIELDS = ['name', 'email', 'username', 'phone', 'company', 'address', 'notes', 'status', 'password'];
const CLIENT_STATUSES = ['active', 'inactive'];

export const updateClient = endpoint('Update client', async (req, res, actor) => {
  assertAdmin(actor);
  const { id, ...updateData } = req.body;
  const client = await requireManagedUser(actor, id, 'client');

  const unknownFields = Object.keys(updateData).filter(key => !UPDATABLE_CLIENT_FIELDS.includes(key));
  if (unknownFields.length > 0) {
    throw new HttpError(400, 'VALIDATION_UNSUPPORTED_FIELDS', `Unsupported client field(s): ${unknownFields.join(', ')}`);
  }
  assertDemoCredentialsUnchanged(client.data, updateData);
  const usernameChange = await planUsernameChange(updateData.username, client, actor.organizationId);

  const changes: Record<string, string> = {};
  for (const field of ['name', 'email'] as const) {
    if (updateData[field] !== undefined) changes[field] = requiredString(updateData[field], field);
  }
  for (const field of ['phone', 'company', 'address', 'notes'] as const) {
    if (updateData[field] !== undefined) changes[field] = optionalString(updateData[field], field);
  }
  if (updateData.status !== undefined) {
    if (!CLIENT_STATUSES.includes(updateData.status)) {
      throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `status must be one of: ${CLIENT_STATUSES.join(', ')}`);
    }
    changes.status = updateData.status;
  }

  const authChanges: admin.auth.UpdateRequest = {};
  if (changes.email) authChanges.email = changes.email;
  if (changes.name) authChanges.displayName = changes.name;
  if (updateData.password !== undefined) authChanges.password = parsePassword(updateData.password);
  if (Object.keys(authChanges).length > 0) {
    try {
      await admin.auth().updateUser(client.ref.id, authChanges);
    } catch (error) {
      throw toAuthHttpError(error);
    }
  }

  const fields = { ...changes, updatedAt: new Date().toISOString() };
  await commitUserChanges([client.ref, db.collection('clients').doc(client.ref.id)], fields, usernameChange);
  // Client channel name follows the users/{uid} write via onUserWritten.
  res.json({ success: true, message: 'Client updated successfully' });
});

export const deleteClient = endpoint('Delete client', async (req, res, actor) => {
  assertAdmin(actor);
  const client = await requireManagedUser(actor, req.body.id, 'client');
  assertDemoAccountRemovable(client.data);
  await disableUser(client.ref, [db.collection('clients').doc(client.ref.id)]);
  await closeClientChannel(actor.organizationId, client.ref.id);
  logger.info(`Client ${client.ref.id} deleted by ${actor.id}`);
  res.status(200).json({ success: true, message: 'Client deleted successfully' });
});

// ============================================================================
// ACTIVITY LOG
// ============================================================================

type ActivityType = 'project_created' | 'employee_added' | 'client_added' | 'card_moved' | 'payment_received' | 'payment_overdue';

/**
 * Adds one entry of the organization's activity feed (Admin SDK; the browser only reads the feed) to
 * `batch`, so it is committed atomically with the change it describes.
 */
function addActivityToBatch(batch: FirebaseFirestore.WriteBatch | FirebaseFirestore.Transaction, actor: Actor, type: ActivityType, metadata: Record<string, string>): void {
  batch.create(db.collection('organizations').doc(actor.organizationId).collection('activities').doc(), {
    type,
    userName: metadata.userName ?? null,
    projectName: metadata.projectName ?? null,
    metadata,
    createdBy: actor.id,
    timestamp: Timestamp.now()
  });
}

// ============================================================================
// HEALTH CHECK
// ============================================================================

export const health = onRequest(
  { 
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

// ============================================================================
// SEED DATABASE
// ============================================================================

export const seedDatabase = onRequest(
  {
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      // The seed deletes the organization's data first: never allow that outside the emulators.
      if (!isEmulator) {
        throw new HttpError(403, 'SEED_EMULATOR_ONLY', 'seedDatabase only runs in the Firebase emulators');
      }
      logger.info('Seeding the demo organization...');
      // The endpoint has always rewritten the demo organization from scratch: it is a reset.
      const { counts, logins } = await seedOrganization(db, admin.auth(), storage, Date.now(), {
        reminderTimeZone: ORGANIZATION_TIME_ZONE.value(),
        reset: true
      });
      const summary = formatSeedSummary(counts, logins);
      console.log(`\n${summary}\n`);
      return res.json({ success: true, message: 'Database seeded successfully!', data: counts, logins });
    } catch (error) {
      if (error instanceof HttpError) {
        return respondWithError(res, 'Seed database', error);
      }
      logger.error('Seed database error:', error);
      const details = error instanceof Error ? error.message : String(error);
      return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Failed to seed database' }, details });
    }
  });
});

// ============================================================================
// MISSING ENDPOINTS
// ============================================================================

export const deleteList = onRequest(
  { 
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const { listId, boardId } = req.body;

        if (!listId) {
          return sendError(res, 400, 'VALIDATION_REQUIRED_FIELD', 'List ID is required');
        }

        const actor = await authenticate(req);
        const list = await locateList(listId, typeof boardId === 'string' ? boardId : undefined);
        if (!list) {
          throw new HttpError(404, 'LIST_NOT_FOUND', 'List not found');
        }
        await requireBoard(actor, list.boardId);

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
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const actor = await authenticate(req);
        const located = await requireCard(actor, req.body.cardId, req.body.boardId);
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
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const actor = await authenticate(req);
        const located = await requireCard(actor, req.body.cardId, req.body.boardId);
        assertCanEditCard(actor, located.data);

        await located.ref.update({
          archived: true,
          archivedAt: FieldValue.serverTimestamp(),
          archivedBy: actor.id,
          lastModifiedBy: actor.id,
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
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const actor = await authenticate(req);
        const located = await requireCard(actor, req.body.cardId, req.body.boardId);
        assertCanEditCard(actor, located.data);

        await located.ref.update({
          archived: false,
          archivedAt: FieldValue.delete(),
          archivedBy: FieldValue.delete(),
          lastModifiedBy: actor.id,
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

export const getArchivedCards = endpoint('Get archived cards', async (req, res, actor) => {
  const board = await requireBoard(actor, req.query.boardId);
  const cardsSnapshot = await board.ref.collection('cards').where('archived', '==', true).get();
  res.json(cardsSnapshot.docs
    .map(doc => serializeCard(doc.id, doc.data()))
    .sort((a, b) => String(b.archivedAt || '').localeCompare(String(a.archivedAt || ''))));
});

export const moveCard = onRequest(
  { 
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const { listId, position, boardId: requestedBoardId } = req.body;
        // The web client sends cardId; id is accepted for older callers.
        const cardId = req.body.cardId ?? req.body.id;

        if (!cardId || !listId || position === undefined) {
          return sendError(res, 400, 'VALIDATION_REQUIRED_FIELD', 'Card ID, List ID, and position are required');
        }

        if (typeof position !== 'number' || !Number.isFinite(position)) {
          return sendError(res, 400, 'VALIDATION_INVALID_FIELD', 'position must be a finite number');
        }

        const actor = await authenticate(req);
        const located = await requireCard(actor, cardId, requestedBoardId);
        assertCanEditCard(actor, located.data);

        const targetList = await locateList(listId, located.boardId);
        if (!targetList) {
          throw new HttpError(404, 'LIST_NOT_FOUND', 'Target list not found on this board');
        }

        const boardDoc = await db.collection('boards').doc(located.boardId).get();

        await located.ref.update({
          listId,
          position,
          boardId: located.boardId,
          organizationId: boardDoc.data()?.organizationId || '',
          lastModifiedBy: actor.id,
          updatedAt: FieldValue.serverTimestamp()
        });

        return res.json({ success: true });
      } catch (error) {
        return respondWithError(res, 'Move card', error);
      }
    });
  }
);

export const reorderLists = endpoint('Reorder lists', async (req, res, actor) => {
  const { boardId, listOrders } = req.body;
  if (!Array.isArray(listOrders)) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'Board ID and list orders are required');
  }
  const board = await requireBoard(actor, boardId);

  const batch = db.batch();
  for (const order of listOrders) {
    if (typeof order?.id !== 'string' || !order.id || typeof order.position !== 'number' || !Number.isFinite(order.position)) {
      throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'listOrders must be an array of { id: string, position: number }');
    }
    batch.update(board.ref.collection('lists').doc(order.id), {
      position: order.position,
      updatedAt: FieldValue.serverTimestamp()
    });
  }
  await batch.commit();
  res.json({ success: true });
});

export const updateBoardBackground = endpoint('Update board background', async (req, res, actor) => {
  // Only administrators may change a board cover; directors, accountants and employees are refused.
  if (actor.role !== 'admin') {
    throw new HttpError(403, 'BOARD_BACKGROUND_FORBIDDEN', 'Only administrators can change a board background');
  }
  const { boardId, backgroundUrl } = req.body;
  if (typeof boardId !== 'string' || !boardId) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'Board ID is required');
  }
  // null removes the background; a preset, a palette gradient or an https URL sets it.
  if (!isValidBoardBackgroundValue(backgroundUrl)) {
    throw new HttpError(
      400,
      'VALIDATION_INVALID_FIELD',
      'backgroundUrl must be null, preset:<id>, gradient:<id>, or an http(s) URL'
    );
  }
  const board = await requireBoard(actor, boardId);
  await board.ref.update({
    backgroundUrl: backgroundUrl === null ? FieldValue.delete() : backgroundUrl,
    updatedAt: FieldValue.serverTimestamp()
  });
  res.json({ success: true });
});

/**
 * Confirms that the calling administrator may upload a board-background image of `size` bytes
 * (demo storage cap). The browser uploads to Storage itself afterwards.
 */
export const prepareBoardBackgroundUpload = endpoint('Prepare board background upload', async (req, res, actor) => {
  if (actor.role !== 'admin') {
    throw new HttpError(403, 'BOARD_BACKGROUND_FORBIDDEN', 'Only administrators can change a board background');
  }
  const { boardId, size, contentType } = req.body;
  if (typeof boardId !== 'string' || !boardId) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'Board ID is required');
  }
  if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'size must be a positive number of bytes');
  }
  if (size > MAX_BOARD_BACKGROUND_BYTES) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `File must be at most ${MAX_BOARD_BACKGROUND_BYTES} bytes`, {
      maxBytes: MAX_BOARD_BACKGROUND_BYTES
    });
  }
  if (typeof contentType !== 'string' || !(BOARD_BACKGROUND_CONTENT_TYPES as readonly string[]).includes(contentType)) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `contentType must be one of: ${BOARD_BACKGROUND_CONTENT_TYPES.join(', ')}`);
  }
  await requireBoard(actor, boardId);
  if (DEMO_MODE.value()) {
    await assertDemoStorageHasRoom(actor.organizationId, size);
  }
  const objectPath = `organizations/${actor.organizationId}/board-backgrounds/${boardId}/${randomUUID()}`;
  res.json({ objectPath, maxBytes: MAX_BOARD_BACKGROUND_BYTES });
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
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'boardId, cardId and userId are required');
  }

  const board = await requireBoard(actor, boardId);
  const cardRef = board.ref.collection('cards').doc(cardId);
  const cardDoc = await cardRef.get();
  if (!cardDoc.exists) {
    throw new HttpError(404, 'CARD_NOT_FOUND', 'Card not found');
  }
  assertCanEditCard(actor, cardDoc.data() as FirebaseFirestore.DocumentData);

  const user = await requireOrgUser(userId, board.data.organizationId);
  return { boardRef: board.ref, cardRef, user };
}

export const addCardMember = onRequest(
  { 
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const actor = await authenticate(req);
      const { boardId, cardId, userId } = req.body;
      const { boardRef, cardRef, user } = await loadCardMembershipContext(actor, boardId, cardId, userId);

      // Card and board are written together: the notification trigger fires on the card write and
      // must already see the new member on the board.
      const batch = db.batch();
      batch.update(cardRef, {
        memberIds: FieldValue.arrayUnion(userId),
        lastModifiedBy: actor.id,
        updatedAt: FieldValue.serverTimestamp()
      });
      // Employees get access to the board; clients only see the cards they are on.
      const givesBoardAccess = NON_CLIENT_ROLES.includes(normalizeRole(user.role));
      if (givesBoardAccess) {
        batch.update(boardRef, {
          members: FieldValue.arrayUnion(userId),
          updatedAt: FieldValue.serverTimestamp()
        });
      }
      await batch.commit();
      // Board channel membership follows board.members via onBoardWritten.

      const updated = await cardRef.get();
      return res.json({ success: true, memberIds: updated.data()?.memberIds || [] });
    } catch (error) {
      return respondWithError(res, 'Add card member', error);
    }
  });
});

export const removeCardMember = onRequest(
  { 
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const actor = await authenticate(req);
      const { boardId, cardId, userId } = req.body;
      const { cardRef } = await loadCardMembershipContext(actor, boardId, cardId, userId);

      // Board access is intentionally kept when someone is removed from a card.
      await cardRef.update({
        memberIds: FieldValue.arrayRemove(userId),
        lastModifiedBy: actor.id,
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


export const getUpcomingDeadlines = onRequest(
  { 
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const actor = await authenticate(req);
      const { id: userId, organizationId } = actor;

      let days = DEFAULT_DEADLINE_DAYS;
      if (req.query.days !== undefined) {
        days = Number(req.query.days);
        if (!Number.isInteger(days) || days < 1 || days > MAX_DEADLINE_DAYS) {
          throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `days must be an integer between 1 and ${MAX_DEADLINE_DAYS}`);
        }
      }

      const role = actor.role;
      assertStaffOfOrganization(actor, organizationId);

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
        if (!isOpenDeadlineCard(data, list)) return [];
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
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const actor = await authenticate(req);
      if (actor.role !== 'client') {
        throw new HttpError(403, 'CLIENT_ONLY', 'Only clients can use this endpoint');
      }
      const { id: clientId, organizationId } = actor;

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
          boardId,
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

/**
 * Client-safe view of one card the client is a member of: title, description, status/list,
 * due date, checklist progress counts, attachments, member display names. No accounting fields.
 */
export const getClientCard = endpoint('Get client card', async (req, res, actor) => {
  assertClient(actor);
  const cardId = req.query.cardId;
  const boardId = req.query.boardId;
  const located = await requireClientCard(actor, cardId, boardId);
  const data = located.data;
  const boardDoc = await db.collection('boards').doc(located.boardId).get();
  const listDoc = await db.collection('boards').doc(located.boardId).collection('lists').doc(String(data.listId)).get();
  const memberIds: string[] = Array.isArray(data.memberIds)
    ? data.memberIds.filter((id: unknown): id is string => typeof id === 'string')
    : [];
  const memberDocs = await Promise.all(memberIds.map(id => db.collection('users').doc(id).get()));
  const members = memberDocs.map((doc, index) => {
    const user = doc.data();
    const name = user
      ? [user.name, user.surname].filter((part): part is string => typeof part === 'string' && part !== '').join(' ').trim()
      : '';
    return { id: memberIds[index], name: name || memberIds[index] };
  });
  const checklist = Array.isArray(data.checklist) ? data.checklist : [];
  const checklistTotal = checklist.length;
  const checklistDone = checklist.filter(
    (item: unknown) => typeof item === 'object' && item !== null && (item as { done?: unknown }).done === true
  ).length;

  res.json({
    cardId: located.cardId,
    boardId: located.boardId,
    title: typeof data.title === 'string' ? data.title : '',
    description: typeof data.description === 'string' ? data.description : '',
    status: isOneOf(CARD_STATUSES, data.status) ? data.status : null,
    boardTitle: typeof boardDoc.data()?.title === 'string' ? boardDoc.data()?.title : '',
    listTitle: typeof listDoc.data()?.title === 'string' ? listDoc.data()?.title : '',
    listIsDone: isDoneList(listDoc.data()),
    dueDate: serializeCard(located.cardId, data).dueDate,
    checklistDone,
    checklistTotal,
    attachments: toClientAttachments(data.attachments),
    members,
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
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const actor = await authenticate(req);
      if (actor.role !== 'client') {
        throw new HttpError(403, 'CLIENT_ONLY', 'Only clients can use this endpoint');
      }
      const { id: clientId, organizationId } = actor;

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
// CLIENT INVOICES AND DEMO PAYMENTS (client role only, own invoices only)
// ============================================================================

/** The only payment method there is: a demo card payment. No money moves and no card data reaches the backend. */
const PAYMENT_METHODS = ['card_demo'] as const;
type PaymentMethod = typeof PAYMENT_METHODS[number];
const CARD_BRANDS = ['visa', 'mastercard', 'amex'] as const;
type CardBrand = typeof CARD_BRANDS[number];
const CLIENT_INVOICE_LOOKUP_CHUNK = 30;

function assertClient(actor: Actor): void {
  if (actor.role !== 'client') {
    throw new HttpError(403, 'CLIENT_ONLY', 'Only clients can use this endpoint');
  }
}

/**
 * Ids of the cards that belong to a client, derived like the rest of the client portal does it: the client is a
 * member of the card, or the card sits in a list assigned to the client. Archived and administrative cards never count.
 */
async function loadClientCardIds(clientId: string, organizationId: string): Promise<Set<string>> {
  const [memberCards, boards] = await Promise.all([
    db.collectionGroup('cards')
      .where('organizationId', '==', organizationId)
      .where('memberIds', 'array-contains', clientId)
      .get(),
    db.collection('boards').where('organizationId', '==', organizationId).get()
  ]);
  const cardIds = new Set<string>();
  memberCards.docs.filter(doc => isCardVisible(doc.data(), false)).forEach(doc => cardIds.add(doc.id));

  await Promise.all(boards.docs.map(async board => {
    const lists = await board.ref.collection('lists').where('clientId', '==', clientId).get();
    await Promise.all(lists.docs.map(async list => {
      const cards = await board.ref.collection('cards').where('listId', '==', list.id).get();
      cards.docs.filter(doc => isCardVisible(doc.data(), false)).forEach(doc => cardIds.add(doc.id));
    }));
  }));
  return cardIds;
}

/** An income entry of a card that belongs to the client; manual entries and removed entries are never invoices. */
function isClientInvoice(data: FirebaseFirestore.DocumentData | undefined, clientCardIds: Set<string>): data is FirebaseFirestore.DocumentData {
  return data !== undefined
    && data.source === 'card'
    && data.type === 'income'
    && data.removed !== true
    && typeof data.cardId === 'string'
    && clientCardIds.has(data.cardId);
}

/** What a client may see of an invoice: no board, card, creator or internal ids. */
function serializeClientInvoice(id: string, data: FirebaseFirestore.DocumentData) {
  if (!isOneOf(ACCOUNTING_STATUSES, data.status) || !isOneOf(CURRENCIES, data.currency)) {
    logger.error(`Invoice ${id} has an invalid status or currency`, { status: data.status, currency: data.currency });
    throw new Error(`Invoice ${id} is invalid`);
  }
  return {
    id,
    title: String(data.title ?? ''),
    date: toIsoString(data.date),
    amount: typeof data.amount === 'number' ? data.amount : null,
    currency: data.currency as Currency,
    status: data.status as AccountingStatus,
    paidAt: toIsoString(data.paidAt),
    paymentMethod: isOneOf(PAYMENT_METHODS, data.paymentMethod) ? data.paymentMethod as PaymentMethod : null,
    last4: typeof data.last4 === 'string' ? data.last4 : null,
    brand: isOneOf(CARD_BRANDS, data.brand) ? data.brand as CardBrand : null
  };
}

/** The invoices of the calling client, newest first. */
export const getClientInvoices = endpoint('Get client invoices', async (req, res, actor) => {
  assertClient(actor);
  const cardIds = Array.from(await loadClientCardIds(actor.id, actor.organizationId));
  const chunks: string[][] = [];
  for (let start = 0; start < cardIds.length; start += CLIENT_INVOICE_LOOKUP_CHUNK) {
    chunks.push(cardIds.slice(start, start + CLIENT_INVOICE_LOOKUP_CHUNK));
  }
  const snapshots = await Promise.all(chunks.map(chunk =>
    accountingEntries(actor.organizationId).where('cardId', 'in', chunk).get()));
  const clientCardIds = new Set(cardIds);

  const invoices = snapshots
    .flatMap(snapshot => snapshot.docs)
    .filter(doc => isClientInvoice(doc.data(), clientCardIds))
    .map(doc => serializeClientInvoice(doc.id, doc.data()))
    .sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
  res.status(200).json(invoices);
});

const PAY_INVOICE_FIELDS = ['invoiceId', 'last4', 'brand'];

/**
 * Demo payment of an invoice. Only the last four digits and the card brand are accepted: the request is
 * rejected if it carries anything else, so a card number, expiry or CVC can never be stored or logged here.
 */
export const payClientInvoiceDemo = endpoint('Pay client invoice (demo)', async (req, res, actor) => {
  assertClient(actor);
  const body: unknown = req.body;
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'A JSON body is required');
  }
  const unknownFields = Object.keys(body).filter(key => !PAY_INVOICE_FIELDS.includes(key));
  if (unknownFields.length > 0) {
    throw new HttpError(400, 'VALIDATION_UNSUPPORTED_FIELDS', `Unsupported field(s): ${unknownFields.join(', ')}`);
  }
  const { invoiceId, last4, brand } = body as Record<string, unknown>;
  if (typeof invoiceId !== 'string' || invoiceId === '') {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'invoiceId is required');
  }
  if (typeof last4 !== 'string' || !/^\d{4}$/.test(last4)) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'last4 must be exactly four digits');
  }
  if (!isOneOf(CARD_BRANDS, brand)) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `brand must be one of: ${CARD_BRANDS.join(', ')}`);
  }

  const clientCardIds = await loadClientCardIds(actor.id, actor.organizationId);
  const ref = accountingEntries(actor.organizationId).doc(invoiceId);

  const paid = await db.runTransaction(async transaction => {
    const snapshot = await transaction.get(ref);
    const data = snapshot.data();
    // Another client's invoice looks exactly like one that does not exist.
    if (!isClientInvoice(data, clientCardIds)) {
      throw new HttpError(404, 'INVOICE_NOT_FOUND', 'Invoice not found');
    }
    // Paying twice changes nothing.
    if (data.status === 'paid') return data;
    if (typeof data.amount !== 'number') {
      throw new HttpError(409, 'INVOICE_AMOUNT_MISSING', 'This invoice has no amount yet and cannot be paid');
    }
    const changes = {
      status: 'paid' satisfies AccountingStatus,
      paidAt: Timestamp.now(),
      paymentMethod: 'card_demo' satisfies PaymentMethod,
      last4,
      brand,
      updatedAt: FieldValue.serverTimestamp()
    };
    transaction.update(ref, changes);
    addActivityToBatch(transaction, actor, 'payment_received', {
      userName: actor.name,
      projectName: String(data.title ?? ''),
      invoiceId
    });
    return { ...data, ...changes };
  });

  logger.info(`Client ${actor.id} paid invoice ${invoiceId} (demo payment)`);
  res.status(200).json(serializeClientInvoice(invoiceId, paid));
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
    removed: data.removed === true,
    paidAt: toIsoString(data.paidAt),
    paymentMethod: isOneOf(PAYMENT_METHODS, data.paymentMethod) ? data.paymentMethod : null,
    last4: typeof data.last4 === 'string' ? data.last4 : null,
    brand: isOneOf(CARD_BRANDS, data.brand) ? data.brand : null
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
    throw new HttpError(400, 'VALIDATION_UNSUPPORTED_FIELDS', `Unsupported accounting field(s): ${unknown.join(', ')}`);
  }
  if (mode === 'create') {
    const missing = REQUIRED_MANUAL_ENTRY_FIELDS.filter(field => input[field] === undefined);
    if (missing.length > 0) {
      throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', `Missing required field(s): ${missing.join(', ')}`);
    }
  }

  const changes: Record<string, unknown> = {};
  if (input.title !== undefined) {
    if (typeof input.title !== 'string' || !input.title.trim()) {
      throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'title must be a non-empty string');
    }
    changes.title = input.title.trim();
  }
  if (input.type !== undefined) {
    if (!isOneOf(ACCOUNTING_TYPES, input.type)) {
      throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `type must be one of: ${ACCOUNTING_TYPES.join(', ')}`);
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
      throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `currency must be one of: ${CURRENCIES.join(', ')}`);
    }
    changes.currency = input.currency;
  }
  if (input.date !== undefined) {
    const date = parseDueDate(input.date);
    if (!date) {
      throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'date must be a valid ISO date string');
    }
    changes.date = date;
  }
  if (input.status !== undefined) {
    if (!isOneOf(ACCOUNTING_STATUSES, input.status)) {
      throw new HttpError(400, 'VALIDATION_INVALID_FIELD', `status must be one of: ${ACCOUNTING_STATUSES.join(', ')}`);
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
      throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'note must be a string or null');
    }
  }
  return changes;
}

/**
 * An entry can only be paid when it has an amount. The check looks at the entry as it will be stored
 * (stored document plus changes), so it also catches "clear the amount of a paid entry".
 */
function assertPaidEntryHasAmount(stored: FirebaseFirestore.DocumentData | null, changes: Record<string, unknown>): void {
  const status = changes.status !== undefined ? changes.status : stored?.status;
  let amount: unknown = stored?.amount;
  if (changes.amount !== undefined) {
    amount = changes.amount instanceof FieldValue ? null : changes.amount;
  }
  if (status === 'paid' && typeof amount !== 'number') {
    throw new HttpError(400, 'ACCOUNTING_AMOUNT_REQUIRED', 'An entry without an amount cannot be marked as paid');
  }
}

/** Body of an entry request without the fields that identify the call. */
function entryFieldsOf(body: Record<string, unknown>): Record<string, unknown> {
  const { organizationId: _organizationId, id: _id, ...fields } = body;
  return fields;
}

/** Loads an entry of the actor's organization (404 when it does not exist). */
async function requireAccountingEntry(actor: Actor, organizationId: unknown, entryId: unknown) {
  if (typeof organizationId !== 'string' || !organizationId || typeof entryId !== 'string' || !entryId) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'organizationId and id are required');
  }
  assertAccountingOrganization(actor, organizationId);
  const ref = accountingEntries(organizationId).doc(entryId);
  const doc = await ref.get();
  if (!doc.exists) {
    throw new HttpError(404, 'ACCOUNTING_ENTRY_NOT_FOUND', 'Accounting entry not found');
  }
  return { ref, data: doc.data() as FirebaseFirestore.DocumentData };
}

/** An accounting endpoint: identifies the caller and rejects everyone but administrators and accountants. */
function accountingEndpoint(
  context: string,
  handler: (req: Request, res: Response, actor: Actor) => Promise<unknown>
) {
  return onRequest(
    { invoker: "public" },
    (req: Request, res: Response) => cors(req, res, async () => {
      try {
        const actor = await authenticate(req);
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
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'organizationId is required');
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
  const located = await requireCard(actor, req.query.cardId, req.query.boardId);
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
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'organizationId is required');
  }
  assertAccountingOrganization(actor, organizationId);

  const changes = parseEntryChanges(entryFieldsOf(req.body), 'manual', 'create');
  assertPaidEntryHasAmount(null, changes);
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
    throw new HttpError(409, 'ACCOUNTING_ENTRY_REMOVED', 'Removed entries cannot be changed');
  }
  const source = entry.data.source === 'card' ? 'card' : 'manual';
  const changes = parseEntryChanges(entryFieldsOf(req.body), source, 'update');
  assertPaidEntryHasAmount(entry.data, changes);
  // An entry that is no longer paid has no payment details either.
  const clearedPayment = changes.status === 'pending'
    ? { paidAt: FieldValue.delete(), paymentMethod: FieldValue.delete(), last4: FieldValue.delete(), brand: FieldValue.delete() }
    : {};
  await entry.ref.update({ ...changes, ...clearedPayment, updatedAt: FieldValue.serverTimestamp() });
  res.json(serializeAccountingEntry(entry.ref.id, (await entry.ref.get()).data() as FirebaseFirestore.DocumentData));
});

/** Only manual entries can be deleted; card entries follow their card. */
export const deleteAccountingEntry = accountingEndpoint('Delete accounting entry', async (req, res, actor) => {
  const entry = await requireAccountingEntry(actor, req.body.organizationId, req.body.id);
  if (entry.data.source === 'card') {
    throw new HttpError(400, 'ACCOUNTING_CARD_ENTRY_NOT_DELETABLE', 'Card entries cannot be deleted; remove the accounting scope from the card instead');
  }
  await entry.ref.delete();
  res.json({ success: true });
});

/** Current monthly salaries of the active employees. Payroll rows are derived from them, never stored. */
export const getPayroll = accountingEndpoint('Get payroll', async (req, res, actor) => {
  const { organizationId } = req.query;
  if (typeof organizationId !== 'string' || !organizationId) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'organizationId is required');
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
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const actor = await authenticate(req);
      const { cardId, boardId } = req.query;

      if (!cardId || !boardId) {
        return sendError(res, 400, 'VALIDATION_REQUIRED_FIELD', 'Card ID and Board ID are required');
      }
      await requireCard(actor, cardId, boardId);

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
      return respondWithError(res, 'Get card attachments', error);
    }
  });
});

export const updateCardAttachments = onRequest(
  { 
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { cardId, boardId, attachmentId } = req.body;

      if (!cardId || !boardId || !attachmentId) {
        return sendError(res, 400, 'VALIDATION_REQUIRED_FIELD', 'Card ID, Board ID, and attachment ID are required');
      }

      const actor = await authenticate(req);
      const located = await requireCard(actor, cardId, boardId);
      assertCanEditCard(actor, located.data);
      const cardRef = located.ref;

      // Get attachment info
      const attachmentDoc = await db.collection('files').doc(attachmentId).get();
      if (!attachmentDoc.exists) {
        return sendError(res, 404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found');
      }

      const attachmentData = attachmentDoc.data();
      if (attachmentData?.boardId !== located.boardId) {
        throw new HttpError(403, 'ATTACHMENT_BOARD_MISMATCH', 'Attachment belongs to another board');
      }
      const cardData = (await cardRef.get()).data();
      const currentAttachments: Array<{ id?: string }> = Array.isArray(cardData?.attachments) ? cardData.attachments : [];

      // Add attachment to card if not already present
      const attachmentExists = currentAttachments.some(att => att.id === attachmentId);
      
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
          lastModifiedBy: actor.id,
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
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { cardId, boardId, attachmentId } = req.body;

      if (!cardId || !boardId || !attachmentId) {
        return sendError(res, 400, 'VALIDATION_REQUIRED_FIELD', 'Card ID, Board ID, and attachment ID are required');
      }

      const actor = await authenticate(req);
      const located = await requireCard(actor, cardId, boardId);
      assertCanEditCard(actor, located.data);
      const cardRef = located.ref;

      const currentAttachments: Array<{ id?: string }> = Array.isArray(located.data.attachments) ? located.data.attachments : [];

      // Remove attachment
      const updatedAttachments = currentAttachments.filter(att => att.id !== attachmentId);

      await cardRef.update({
        attachments: updatedAttachments,
        lastModifiedBy: actor.id,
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

// ============================================================================
// CHAT
// ============================================================================
// Channels are created and changed here (Admin SDK). The browser only reads
// channels and writes messages, read markers and typing markers (firestore.rules).

/** Opens (or returns) the direct channel between the caller and another staff member. */
export const createDirectChannel = endpoint('Create direct channel', async (req, res, actor) => {
  assertStaffOfOrganization(actor, actor.organizationId);
  const { userId } = req.body;
  if (typeof userId !== 'string' || !userId) {
    throw new HttpError(400, 'VALIDATION_REQUIRED_FIELD', 'userId is required');
  }
  if (userId === actor.id) {
    throw new HttpError(400, 'DIRECT_MESSAGE_SELF', 'You cannot start a direct message with yourself');
  }
  const other = await requireOrgUser(userId, actor.organizationId);
  if (other.deleted === true || !NON_CLIENT_ROLES.includes(normalizeRole(other.role))) {
    throw new HttpError(400, 'DIRECT_MESSAGE_STAFF_ONLY', 'Direct messages are only possible between staff members');
  }
  const channelId = await ensureDirectChannel(actor.organizationId, actor.id, userId);
  res.json({ id: channelId });
});

/** Creates the channel of a client that has none yet (new clients get theirs automatically). */
export const createClientChannel = endpoint('Create client channel', async (req, res, actor) => {
  assertAdmin(actor);
  const client = await requireManagedUser(actor, req.body.clientId, 'client');
  const memberIds = await syncClientChannel(actor.organizationId, { id: client.ref.id, name: String(client.data.name) });
  res.json({ id: `client-${client.ref.id}`, memberIds });
});

/** Replaces the staff of a client channel. The client and the administrators always stay in it. */
export const updateClientChannelMembers = endpoint('Update client channel members', async (req, res, actor) => {
  assertAdmin(actor);
  const client = await requireManagedUser(actor, req.body.clientId, 'client');
  const { staffIds } = req.body;
  if (!Array.isArray(staffIds) || !staffIds.every((id: unknown) => typeof id === 'string' && id !== '')) {
    throw new HttpError(400, 'VALIDATION_INVALID_FIELD', 'staffIds must be an array of user IDs');
  }
  for (const staffId of new Set<string>(staffIds)) {
    const member = await requireOrgUser(staffId, actor.organizationId);
    if (member.deleted === true || !NON_CLIENT_ROLES.includes(normalizeRole(member.role))) {
      throw new HttpError(400, 'CLIENT_CHANNEL_STAFF_ONLY', 'Only staff members can join a client channel');
    }
  }
  const memberIds = await syncClientChannel(
    actor.organizationId,
    { id: client.ref.id, name: String(client.data.name) },
    Array.from(new Set<string>(staffIds))
  );
  logger.info(`Client channel of ${client.ref.id} updated by ${actor.id}`, { memberIds });
  res.json({ id: `client-${client.ref.id}`, memberIds });
});

const CHAT_MESSAGE_PATH = 'organizations/{organizationId}/channels/{channelId}/messages/{messageId}';

/** Keeps the channel's `lastMessage` (the preview in the channel list) current. */
export const onChatMessageCreated = onDocumentCreated(CHAT_MESSAGE_PATH, async event => {
  const { organizationId, channelId, messageId } = event.params;
  const data = event.data?.data();
  if (!data || typeof data.text !== 'string' || typeof data.senderId !== 'string'
      || typeof data.senderName !== 'string' || !(data.createdAt instanceof Timestamp)) {
    logger.error('Chat message has an unexpected shape; lastMessage not updated', { organizationId, channelId, messageId });
    return;
  }
  const lastMessage: LastMessage = {
    text: data.text.slice(0, LAST_MESSAGE_PREVIEW_LENGTH),
    senderId: data.senderId,
    senderName: data.senderName,
    createdAt: data.createdAt
  };
  await applyLastMessage(organizationId, channelId, lastMessage);
});

/** A deleted message is not shown as the channel preview any more. */
export const onChatMessageUpdated = onDocumentUpdated(CHAT_MESSAGE_PATH, async event => {
  const { organizationId, channelId } = event.params;
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (before?.deleted !== true && after?.deleted === true && after.createdAt instanceof Timestamp) {
    await clearLastMessageText(organizationId, channelId, after.createdAt);
  }
});

// ============================================================================
// NOTIFICATIONS
// ============================================================================
// In-app notifications live in users/{uid}/notifications (see notifications.ts). The browser reads
// them and marks them read (firestore.rules); only the code below creates and deletes them.

/** A card gained members: tell the new members. Writes that do not change `memberIds` return early. */
export const onCardWritten = onDocumentWritten('boards/{boardId}/cards/{cardId}', async event => {
  await notifyCardMembersAdded(db, {
    id: event.id,
    boardId: event.params.boardId,
    cardId: event.params.cardId,
    before: event.data?.before.data(),
    after: event.data?.after.data()
  });
  // Tile progress on the board document (dashboard + Boards page share these fields).
  await refreshBoardSummary(db, event.params.boardId);
});

/**
 * A list’s `isDone` (or its presence) changed: recompute board tile progress.
 * Title/position-only updates still recompute; the work is a single board query and is idempotent.
 */
export const onListWritten = onDocumentWritten('boards/{boardId}/lists/{listId}', async event => {
  await refreshBoardSummary(db, event.params.boardId);
});

/** A comment was written: tell the mentioned users and the members of the card. */
export const onCommentCreated = onDocumentCreated('boards/{boardId}/cards/{cardId}/comments/{commentId}', async event => {
  await notifyCommentCreated(db, {
    id: event.id,
    boardId: event.params.boardId,
    cardId: event.params.cardId,
    commentId: event.params.commentId,
    comment: event.data?.data()
  });
});

// ============================================================================
// CHAT / MEMBERSHIP SIDE EFFECTS
// ============================================================================
// Creating a user or board must succeed once the main batch is committed. Channel membership and
// accountant board access are applied by these triggers (retried by the platform if they fail).

function sameStringArray(before: unknown, after: unknown): boolean {
  const left = Array.isArray(before) ? before.filter((value): value is string => typeof value === 'string') : [];
  const right = Array.isArray(after) ? after.filter((value): value is string => typeof value === 'string') : [];
  if (left.length !== right.length) return false;
  const sortedLeft = [...left].sort();
  const sortedRight = [...right].sort();
  return sortedLeft.every((value, index) => value === sortedRight[index]);
}

/** After a user document is written: staff channels, accountant boards, or the client channel. */
export const onUserWritten = onDocumentWritten('users/{uid}', async event => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!after || after.deleted === true) return;

  const organizationId = after.organizationId;
  if (typeof organizationId !== 'string' || !organizationId) return;

  const role = normalizeRole(after.role);
  const previousRole = before ? normalizeRole(before.role) : null;
  const created = !before;
  const roleChanged = previousRole !== null && previousRole !== role;
  const uid = event.params.uid;

  if (role === 'client') {
    const name = typeof after.name === 'string' ? after.name : uid;
    const nameChanged = created || before?.name !== after.name;
    if (nameChanged) {
      await syncClientChannel(organizationId, { id: uid, name });
    }
    return;
  }

  if (!NON_CLIENT_ROLES.includes(role)) return;

  if (created || roleChanged) {
    await syncStaffChannels(organizationId);
  }
  if (role === 'accountant' && (created || previousRole !== 'accountant')) {
    await addAccountantToOrganizationBoards(uid, organizationId);
  }
});

/** After a board is written: keep its channel in sync with title/members (or close it when deleted). */
export const onBoardWritten = onDocumentWritten('boards/{boardId}', async event => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  const boardId = event.params.boardId;

  if (!after) {
    const organizationId = before?.organizationId;
    if (typeof organizationId === 'string' && organizationId) {
      await closeBoardChannel(organizationId, boardId);
    }
    return;
  }

  const organizationId = after.organizationId;
  if (typeof organizationId !== 'string' || !organizationId) return;

  const created = !before;
  const titleChanged = before?.title !== after.title;
  const membersChanged = !sameStringArray(before?.members, after.members);
  const deletedChanged = before?.deleted !== after.deleted;
  if (created || titleChanged || membersChanged || deletedChanged || after.deleted === true) {
    await syncBoardChannel(organizationId, boardId);
  }
});

/** Every day at 08:00 (organization time zone): deadline reminders for tomorrow, and cleanup of old notifications. */
export const sendDailyDeadlineReminders = onSchedule(
  { schedule: '0 8 * * *', timeZone: ORGANIZATION_TIME_ZONE },
  async () => {
    await sendDeadlineReminders(new Date(), { db, timeZone: ORGANIZATION_TIME_ZONE.value() });
  }
);

/** The emulators do not run schedules; this endpoint runs the same job on demand. Emulator only, like seedDatabase. */
export const runDeadlineReminders = onRequest(
  { invoker: "public" },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      if (!isEmulator) {
        throw new HttpError(403, 'REMINDERS_EMULATOR_ONLY', 'runDeadlineReminders only runs in the Firebase emulators');
      }
      const result = await sendDeadlineReminders(new Date(), { db, timeZone: ORGANIZATION_TIME_ZONE.value() });
      return res.json({ success: true, ...result });
    } catch (error) {
      return respondWithError(res, 'Run deadline reminders', error);
    }
  });
});

// ============================================================================
// NIGHTLY DEMO RESET
// ============================================================================

/**
 * Every night at 03:00 (organization time zone): rewrites the demo organization from the seed. It only does
 * anything when the DEMO_MODE param is true; a real installation never loses data to it. The emulators do not
 * run schedules; the logic lives in demo-reset.ts and is tested there.
 */
export const resetDemo = onSchedule(
  { schedule: '0 3 * * *', timeZone: ORGANIZATION_TIME_ZONE, timeoutSeconds: 540, memory: '512MiB' },
  async () => {
    await runDemoReset(DEMO_MODE.value(), {
      db,
      auth: admin.auth(),
      storage,
      now: Date.now(),
      reminderTimeZone: ORGANIZATION_TIME_ZONE.value()
    });
  }
);
