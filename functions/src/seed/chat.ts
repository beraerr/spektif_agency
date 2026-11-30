import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import {
  applyLastMessage, channelsCollection, clientChannelId, directChannelId, ensureDirectChannel, generalChannelId,
  boardChannelId, LAST_MESSAGE_PREVIEW_LENGTH, syncBoardChannel, syncClientChannel, syncGeneralChannel
} from '../chat/channels';
import { ChatSender, DEMO_BOARD_CHATS, DEMO_CLIENT_CHATS, DEMO_DIRECT_CHATS, DEMO_GENERAL_CHAT, DemoChatConversation } from './demo-chat';
import { DEMO_ADMIN, DEMO_BOARDS, DEMO_CLIENTS, DEMO_EMPLOYEES, STAFF_IDS } from './demo-data';

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const BATCH_SIZE = 400;

/** Staff who work on the cards or lists of a client (the seed members of its channel besides the administrators). */
function staffOfClient(clientId: string): string[] {
  const staffIds = new Set<string>(Object.values(STAFF_IDS));
  const result = new Set<string>();
  for (const board of DEMO_BOARDS) {
    for (const list of board.lists) {
      for (const card of list.cards) {
        if (card.memberIds.some(id => id === clientId) || list.clientId === clientId) {
          card.memberIds.filter(id => staffIds.has(id)).forEach(id => result.add(id));
        }
      }
    }
  }
  return Array.from(result);
}

/**
 * Creates the demo channels through the same helpers the endpoints use, then
 * writes the conversations of seed/demo-chat.ts with timestamps relative to `now`.
 */
export async function writeDemoChat(organizationId: string, now: number): Promise<{ channels: number; messages: number }> {
  const db = getFirestore();
  const senderNames = new Map<string, string>([
    ...[DEMO_ADMIN, ...DEMO_EMPLOYEES].map((user): [string, string] => [user.id, `${user.name} ${user.surname}`]),
    ...DEMO_CLIENTS.map((client): [string, string] => [client.id, client.name])
  ]);

  const conversations: { channelId: string; conversation: DemoChatConversation }[] = [];

  await syncGeneralChannel(organizationId);
  conversations.push({ channelId: generalChannelId(), conversation: DEMO_GENERAL_CHAT });

  for (const board of DEMO_BOARDS) {
    await syncBoardChannel(organizationId, board.id);
    const conversation = DEMO_BOARD_CHATS[board.id];
    if (!conversation) throw new Error(`Demo board ${board.id} has no demo conversation`);
    conversations.push({ channelId: boardChannelId(board.id), conversation });
  }

  for (const client of DEMO_CLIENTS) {
    await syncClientChannel(organizationId, { id: client.id, name: client.name }, staffOfClient(client.id));
    conversations.push({ channelId: clientChannelId(client.id), conversation: DEMO_CLIENT_CHATS[client.id] });
  }

  for (const direct of DEMO_DIRECT_CHATS) {
    await ensureDirectChannel(organizationId, direct.between[0], direct.between[1]);
    conversations.push({ channelId: directChannelId(direct.between[0], direct.between[1]), conversation: direct });
  }

  let messageCount = 0;
  for (const { channelId, conversation } of conversations) {
    const channelRef = channelsCollection(organizationId).doc(channelId);
    const channel = await channelRef.get();
    const memberIds: string[] = channel.data()?.memberIds ?? [];

    const messages: { senderId: ChatSender; text: string; at: number; state?: 'edited' | 'deleted' }[] = [];
    for (const burst of conversation.bursts) {
      burst.lines.forEach(([senderId, text, state], index) => {
        if (!memberIds.includes(senderId)) {
          throw new Error(`Demo chat: ${senderId} writes in ${channelId} but is not a member of it`);
        }
        // Lines of a burst follow each other a few minutes apart.
        messages.push({ senderId, text, state, at: now - burst.hoursAgo * HOUR_MS + (index * 2 + (index % 2)) * MINUTE_MS });
      });
    }
    messages.sort((a, b) => a.at - b.at);
    if (messages.length === 0 || messages[messages.length - 1].at >= now) {
      throw new Error(`Demo chat ${channelId} must have messages and none in the future`);
    }

    for (let start = 0; start < messages.length; start += BATCH_SIZE) {
      const batch = db.batch();
      messages.slice(start, start + BATCH_SIZE).forEach((message, offset) => {
        const senderName = senderNames.get(message.senderId);
        if (!senderName) throw new Error(`Demo chat: unknown sender ${message.senderId}`);
        const id = `msg-${String(start + offset + 1).padStart(4, '0')}`;
        batch.set(channelRef.collection('messages').doc(id), {
          senderId: message.senderId,
          senderName,
          text: message.text,
          createdAt: Timestamp.fromMillis(message.at),
          deleted: message.state === 'deleted',
          ...(message.state === 'edited' ? { editedAt: Timestamp.fromMillis(message.at + 4 * MINUTE_MS) } : {})
        });
      });
      await batch.commit();
    }
    messageCount += messages.length;

    const last = messages[messages.length - 1];
    await applyLastMessage(organizationId, channelId, {
      text: last.state === 'deleted' ? '' : last.text.slice(0, LAST_MESSAGE_PREVIEW_LENGTH),
      senderId: last.senderId,
      senderName: senderNames.get(last.senderId) ?? last.senderId,
      createdAt: Timestamp.fromMillis(last.at)
    });

    // Everyone has read everything, except the members listed in `unreadSince`.
    const readsBatch = db.batch();
    for (const memberId of memberIds) {
      const hoursAgo = conversation.unreadSince?.[memberId as ChatSender];
      readsBatch.set(channelRef.collection('reads').doc(memberId), {
        lastReadAt: hoursAgo === undefined ? FieldValue.serverTimestamp() : Timestamp.fromMillis(now - hoursAgo * HOUR_MS)
      });
    }
    await readsBatch.commit();
  }

  return { channels: conversations.length, messages: messageCount };
}
