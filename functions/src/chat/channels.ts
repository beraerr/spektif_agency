import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { logger } from '../logger';

/**
 * Chat channels live in `organizations/{orgId}/channels`. Only this module (and
 * the seed) writes them, through the Admin SDK; the browser may read a channel
 * it is a member of (see firestore.rules).
 *
 * Channel ids are deterministic, so creating a channel twice is harmless.
 */

export const CHANNEL_TYPES = ['general', 'board', 'client', 'dm'] as const;
export type ChannelType = typeof CHANNEL_TYPES[number];

export interface LastMessage {
  text: string;
  senderId: string;
  senderName: string;
  createdAt: Timestamp;
}

const STAFF_ROLES = ['admin', 'employee', 'accountant'];
const GENERAL_CHANNEL_ID = 'general';
const GENERAL_CHANNEL_NAME = 'General';

export const boardChannelId = (boardId: string) => `board-${boardId}`;
export const clientChannelId = (clientId: string) => `client-${clientId}`;
export const generalChannelId = () => GENERAL_CHANNEL_ID;

/** The same two users always get the same direct channel, whoever starts it. */
export function directChannelId(userA: string, userB: string): string {
  const [first, second] = [userA, userB].sort();
  return `dm-${first}_${second}`;
}

export function channelsCollection(organizationId: string) {
  return getFirestore().collection('organizations').doc(organizationId).collection('channels');
}

function normalizedRole(role: unknown): string {
  return String(role ?? '').toLowerCase().trim();
}

interface StaffMember {
  id: string;
  role: string;
}

/** Active (not deleted) staff of the organization. */
async function loadStaff(organizationId: string): Promise<StaffMember[]> {
  const users = await getFirestore().collection('users').where('organizationId', '==', organizationId).get();
  return users.docs
    .filter(doc => doc.data().deleted !== true && STAFF_ROLES.includes(normalizedRole(doc.data().role)))
    .map(doc => ({ id: doc.id, role: normalizedRole(doc.data().role) }));
}

interface ChannelFields {
  type: ChannelType;
  name: string | null;
  boardId?: string;
  clientId?: string;
  /** The members, or a function that derives them from the stored ones (evaluated inside the transaction). */
  memberIds: string[] | ((current: string[]) => string[]);
}

/**
 * Creates the channel or, when it exists, updates its name and members (and
 * re-opens it). `createdAt`, `lastMessage` and the messages are never touched.
 */
async function upsertChannel(organizationId: string, channelId: string, fields: ChannelFields): Promise<string[]> {
  const ref = channelsCollection(organizationId).doc(channelId);
  return getFirestore().runTransaction(async transaction => {
    const existing = await transaction.get(ref);
    const stored: unknown[] = Array.isArray(existing.data()?.memberIds) ? existing.data()?.memberIds : [];
    const requested = typeof fields.memberIds === 'function'
      ? fields.memberIds(stored.filter((id): id is string => typeof id === 'string'))
      : fields.memberIds;
    const memberIds = Array.from(new Set(requested));
    if (existing.exists) {
      transaction.update(ref, { name: fields.name, memberIds, readOnly: false });
    } else {
      transaction.set(ref, {
        ...fields,
        memberIds,
        createdAt: FieldValue.serverTimestamp(),
        lastMessage: null,
        readOnly: false
      });
    }
    return memberIds;
  });
}

/** Makes an existing channel read-only (deleted board or client). A missing channel is not an error. */
async function closeChannel(organizationId: string, channelId: string): Promise<void> {
  const ref = channelsCollection(organizationId).doc(channelId);
  await getFirestore().runTransaction(async transaction => {
    const existing = await transaction.get(ref);
    if (existing.exists) {
      transaction.update(ref, { readOnly: true });
    }
  });
}

/** General channel: all active staff of the organization. */
export async function syncGeneralChannel(organizationId: string): Promise<void> {
  const staff = await loadStaff(organizationId);
  await upsertChannel(organizationId, generalChannelId(), {
    type: 'general',
    name: GENERAL_CHANNEL_NAME,
    memberIds: staff.map(member => member.id)
  });
}

/**
 * Board channel: members = the staff members of the board. Call it after
 * every change of `board.members` or of the title; a deleted board closes it.
 */
export async function syncBoardChannel(organizationId: string, boardId: string): Promise<void> {
  const boardDoc = await getFirestore().collection('boards').doc(boardId).get();
  const board = boardDoc.data();
  if (!board || board.deleted === true) {
    await closeBoardChannel(organizationId, boardId);
    return;
  }
  const members: unknown[] = Array.isArray(board.members) ? board.members : [];
  await upsertChannel(organizationId, boardChannelId(boardId), {
    type: 'board',
    name: typeof board.title === 'string' ? board.title : boardId,
    boardId,
    memberIds: members.filter((member): member is string => typeof member === 'string')
  });
}

/** Archived or deleted board: its channel stays readable but accepts no new messages. */
export async function closeBoardChannel(organizationId: string, boardId: string): Promise<void> {
  await closeChannel(organizationId, boardChannelId(boardId));
}

/**
 * Client channel: the client, every administrator and the staff the
 * administrator picked (`staffIds`; the current ones are kept when omitted).
 */
export async function syncClientChannel(
  organizationId: string,
  client: { id: string; name: string },
  staffIds?: string[]
): Promise<string[]> {
  const channelId = clientChannelId(client.id);
  const staff = await loadStaff(organizationId);
  const activeStaffIds = new Set(staff.map(member => member.id));
  const adminIds = staff.filter(member => member.role === 'admin').map(member => member.id);

  // The stored members are read inside the transaction: a trigger syncing the name must not overwrite
  // staff that an explicit sync (or the seed) has just added.
  return upsertChannel(organizationId, channelId, {
    type: 'client',
    name: client.name,
    clientId: client.id,
    memberIds: current => [client.id, ...adminIds, ...(staffIds ?? current).filter(id => activeStaffIds.has(id))]
  });
}

export async function closeClientChannel(organizationId: string, clientId: string): Promise<void> {
  await closeChannel(organizationId, clientChannelId(clientId));
}

/** After staff changes: general channel membership, and administrators in every client channel. */
export async function syncStaffChannels(organizationId: string): Promise<void> {
  await syncGeneralChannel(organizationId);
  const staff = await loadStaff(organizationId);
  const adminIds = staff.filter(member => member.role === 'admin').map(member => member.id);
  if (adminIds.length === 0) return;
  const clientChannels = await channelsCollection(organizationId).where('type', '==', 'client').get();
  await Promise.all(clientChannels.docs.map(channel => channel.ref.update({
    memberIds: FieldValue.arrayUnion(...adminIds)
  })));
}

/**
 * Adds an accountant to every board of the organization (accountants work on all boards).
 * Idempotent: `arrayUnion` and `syncBoardChannel` are safe to run again.
 */
export async function addAccountantToOrganizationBoards(uid: string, organizationId: string): Promise<void> {
  const boards = await getFirestore().collection('boards').where('organizationId', '==', organizationId).get();
  for (let start = 0; start < boards.docs.length; start += 400) {
    const batch = getFirestore().batch();
    boards.docs.slice(start, start + 400).forEach(board =>
      batch.update(board.ref, { members: FieldValue.arrayUnion(uid) }));
    await batch.commit();
  }
  await Promise.all(boards.docs.map(board => syncBoardChannel(organizationId, board.id)));
}

/** A deleted staff member leaves every channel of the organization. */
export async function removeUserFromChannels(organizationId: string, userId: string): Promise<void> {
  const channels = await channelsCollection(organizationId).where('memberIds', 'array-contains', userId).get();
  await Promise.all(channels.docs.map(channel => channel.ref.update({ memberIds: FieldValue.arrayRemove(userId) })));
}

/** Direct channel between two staff members; created on first use. */
export async function ensureDirectChannel(organizationId: string, userA: string, userB: string): Promise<string> {
  const channelId = directChannelId(userA, userB);
  await upsertChannel(organizationId, channelId, { type: 'dm', name: null, memberIds: [userA, userB] });
  return channelId;
}

/** Keeps `lastMessage` pointing at the newest message (older writes never overwrite a newer one). */
export async function applyLastMessage(organizationId: string, channelId: string, message: LastMessage): Promise<void> {
  const ref = channelsCollection(organizationId).doc(channelId);
  await getFirestore().runTransaction(async transaction => {
    const channel = await transaction.get(ref);
    if (!channel.exists) {
      // Expected during a seed reset: messages from a previous run can still trigger after channels are deleted.
      logger.warn('Channel missing while applying lastMessage; skipped', { path: ref.path });
      return;
    }
    const current = channel.data()?.lastMessage as LastMessage | null | undefined;
    if (current && current.createdAt.toMillis() > message.createdAt.toMillis()) {
      return;
    }
    transaction.update(ref, { lastMessage: message });
  });
}

/** A deleted message must not stay visible as the channel preview. */
export async function clearLastMessageText(organizationId: string, channelId: string, createdAt: Timestamp): Promise<void> {
  const ref = channelsCollection(organizationId).doc(channelId);
  await getFirestore().runTransaction(async transaction => {
    const channel = await transaction.get(ref);
    const current = channel.data()?.lastMessage as LastMessage | null | undefined;
    if (current && current.createdAt.isEqual(createdAt)) {
      transaction.update(ref, { 'lastMessage.text': '' });
    }
  });
}

export const LAST_MESSAGE_PREVIEW_LENGTH = 120;
