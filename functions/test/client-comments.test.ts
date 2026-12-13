import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEMO_BOARDS, DEMO_CLIENTS } from '../src/seed/demo-data';
import { accounts, call, projectId, signInAs } from './helpers';

const db = getFirestore(initializeApp({ projectId }, 'client-comments-test'));

const tokens = { admin: '', client: '', otherClient: '', employee: '' };
const otherClient = DEMO_CLIENTS[1];

/** First creative-studio card that includes the demo client as a member. */
function clientCard() {
  for (const board of DEMO_BOARDS) {
    for (const list of board.lists) {
      for (const card of list.cards) {
        if (card.memberIds?.includes(accounts.client.id) && !(card.scopes ?? []).includes('administrative')) {
          return { boardId: board.id, cardId: card.id };
        }
      }
    }
  }
  throw new Error('No non-administrative client card in the demo seed');
}

function administrativeCardWithClient() {
  for (const board of DEMO_BOARDS) {
    for (const list of board.lists) {
      for (const card of list.cards) {
        if (card.memberIds?.includes(accounts.client.id) && (card.scopes ?? []).includes('administrative')) {
          return { boardId: board.id, cardId: card.id };
        }
      }
    }
  }
  return null;
}

beforeAll(async () => {
  const seed = await call('seedDatabase', { method: 'POST', body: {} });
  expect(seed.status, seed.text).toBe(200);
  tokens.admin = (await signInAs(accounts.admin)).idToken;
  tokens.client = (await signInAs(accounts.client)).idToken;
  tokens.otherClient = (await signInAs(otherClient)).idToken;
  tokens.employee = (await signInAs(accounts.employee)).idToken;
});

describe('getClientCard', () => {
  it('returns a client-safe view of a card the client belongs to', async () => {
    const { boardId, cardId } = clientCard();
    const result = await call('getClientCard', {
      token: tokens.client,
      query: { boardId, cardId }
    });
    expect(result.status, result.text).toBe(200);
    const body = result.body as {
      cardId: string;
      boardId: string;
      title: string;
      checklistDone: number;
      checklistTotal: number;
      members: { id: string; name: string }[];
      attachments: unknown[];
    };
    expect(body.cardId).toBe(cardId);
    expect(body.boardId).toBe(boardId);
    expect(body.title.length).toBeGreaterThan(0);
    expect(typeof body.checklistDone).toBe('number');
    expect(typeof body.checklistTotal).toBe('number');
    expect(Array.isArray(body.members)).toBe(true);
    expect(Array.isArray(body.attachments)).toBe(true);
    expect(JSON.stringify(body)).not.toMatch(/amount|currency|scopes|payroll/i);
  });

  it('rejects another client and staff', async () => {
    const { boardId, cardId } = clientCard();
    expect((await call('getClientCard', {
      token: tokens.otherClient,
      query: { boardId, cardId }
    })).status).toBe(403);
    expect((await call('getClientCard', {
      token: tokens.employee,
      query: { boardId, cardId }
    })).status).toBe(403);
  });
});

describe('createComment as client', () => {
  it('posts a comment that is always visibleToClient and ignores mentionIds', async () => {
    const { boardId, cardId } = clientCard();
    const result = await call('createComment', {
      token: tokens.client,
      body: {
        boardId,
        cardId,
        text: 'Client portal note from the test suite',
        mentionIds: [accounts.employee.id]
      }
    });
    expect(result.status, result.text).toBe(200);
    const body = result.body as { id: string; visibleToClient: boolean; mentionIds: string[]; authorId: string };
    expect(body.visibleToClient).toBe(true);
    expect(body.mentionIds).toEqual([]);
    expect(body.authorId).toBe(accounts.client.id);

    const stored = await db
      .collection('boards').doc(boardId).collection('cards').doc(cardId)
      .collection('comments').doc(body.id).get();
    expect(stored.data()?.visibleToClient).toBe(true);
    expect(stored.data()?.mentionIds).toEqual([]);
  });

  it('rejects commenting on a foreign card and on an administrative card', async () => {
    const { boardId, cardId } = clientCard();
    const foreign = await call('createComment', {
      token: tokens.otherClient,
      body: { boardId, cardId, text: 'Should fail' }
    });
    expect(foreign.status).toBe(403);
    expect((foreign.body as { error: { code: string } }).error.code).toBe('CARD_NOT_MEMBER');

    const adminCard = administrativeCardWithClient();
    if (adminCard) {
      const adminResult = await call('createComment', {
        token: tokens.client,
        body: { boardId: adminCard.boardId, cardId: adminCard.cardId, text: 'Should fail' }
      });
      expect(adminResult.status).toBe(403);
      expect((adminResult.body as { error: { code: string } }).error.code).toBe('CARD_ADMIN_ONLY');
    }
  });

  it('cannot change other card fields', async () => {
    const { boardId, cardId } = clientCard();
    const result = await call('updateCard', {
      token: tokens.client,
      body: { id: cardId, boardId, title: 'Hacked title' }
    });
    expect(result.status).toBe(403);
    // updateCard goes through requireBoard (staff-only) before assertCanEditCard.
    expect((result.body as { error: { code: string } }).error.code).toBe('STAFF_ONLY');
  });
});

describe('staff visibleToClient toggle', () => {
  it('defaults staff comments to hidden and stores the toggle when set', async () => {
    const { boardId, cardId } = clientCard();
    const hidden = await call('createComment', {
      token: tokens.admin,
      body: { boardId, cardId, text: 'Internal staff note' }
    });
    expect(hidden.status, hidden.text).toBe(200);
    expect((hidden.body as { visibleToClient: boolean }).visibleToClient).toBe(false);

    const visible = await call('createComment', {
      token: tokens.admin,
      body: { boardId, cardId, text: 'Shared with the client', visibleToClient: true }
    });
    expect(visible.status, visible.text).toBe(200);
    expect((visible.body as { visibleToClient: boolean }).visibleToClient).toBe(true);
  });
});
