import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEMO_CLIENTS } from '../src/seed/demo-data';
import { accounts, call, organizationId, projectId, signInAs } from './helpers';

const db = getFirestore(initializeApp({ projectId }, 'client-invoices-test'));

interface Invoice {
  id: string;
  title: string;
  date: string | null;
  amount: number | null;
  currency: string;
  status: 'pending' | 'paid';
  paidAt: string | null;
  paymentMethod: string | null;
  last4: string | null;
  brand: string | null;
}

const CLIENT_INVOICE_FIELDS = ['amount', 'brand', 'currency', 'date', 'id', 'last4', 'paidAt', 'paymentMethod', 'status', 'title'];

const otherClient = DEMO_CLIENTS[1];
const tokens = { admin: '', employee: '', accountant: '', client: '', otherClient: '' };

const invoicesOf = async (token: string): Promise<Invoice[]> => {
  const result = await call('getClientInvoices', { token });
  expect(result.status, result.text).toBe(200);
  return result.body as Invoice[];
};
const pay = (token: string, body: unknown) => call('payClientInvoiceDemo', { token, body });

beforeAll(async () => {
  const seed = await call('seedDatabase', { method: 'POST', body: {} });
  expect(seed.status, seed.text).toBe(200);
  tokens.admin = (await signInAs(accounts.admin)).idToken;
  tokens.employee = (await signInAs(accounts.employee)).idToken;
  tokens.accountant = (await signInAs(accounts.accountant)).idToken;
  tokens.client = (await signInAs(accounts.client)).idToken;
  tokens.otherClient = (await signInAs(otherClient)).idToken;
});

describe('getClientInvoices', () => {
  it('returns the invoices of the client, newest first, with client-safe fields only', async () => {
    const invoices = await invoicesOf(tokens.client);
    expect(invoices.length).toBeGreaterThanOrEqual(4);
    for (const invoice of invoices) {
      expect(Object.keys(invoice).sort()).toEqual(CLIENT_INVOICE_FIELDS);
    }
    const dates = invoices.map(invoice => invoice.date ?? '');
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(invoices.some(invoice => invoice.status === 'paid' && invoice.paymentMethod === 'card_demo' && invoice.last4 !== null)).toBe(true);
    expect(invoices.some(invoice => invoice.status === 'pending' && invoice.amount !== null)).toBe(true);
    expect(invoices.some(invoice => invoice.amount === null)).toBe(true);
  });

  it('never contains internal fields or other clients', async () => {
    const ownText = JSON.stringify(await invoicesOf(tokens.client));
    for (const internal of ['cardId', 'boardId', 'boardTitle', 'createdBy', 'note', 'source', 'removed']) {
      expect(ownText, internal).not.toContain(`"${internal}"`);
    }
    const own = new Set((await invoicesOf(tokens.client)).map(invoice => invoice.id));
    const others = await invoicesOf(tokens.otherClient);
    expect(others.length).toBeGreaterThan(0);
    expect(others.filter(invoice => own.has(invoice.id))).toEqual([]);
  });

  it('does not list manual entries or expenses', async () => {
    const all = [...(await invoicesOf(tokens.client)), ...(await invoicesOf(tokens.otherClient))];
    const entries = await db.collection('organizations').doc(organizationId).collection('accountingEntries').get();
    const notInvoices = entries.docs.filter(doc => doc.data().source !== 'card' || doc.data().type !== 'income').map(doc => doc.id);
    expect(notInvoices.length).toBeGreaterThan(0);
    expect(all.filter(invoice => notInvoices.includes(invoice.id))).toEqual([]);
  });

  it.each(['admin', 'employee', 'accountant'] as const)('is refused to %s', async role => {
    expect((await call('getClientInvoices', { token: tokens[role] })).status).toBe(403);
  });

  it('needs a token', async () => {
    expect((await call('getClientInvoices')).status).toBe(401);
  });
});

describe('payClientInvoiceDemo', () => {
  const payable = async () => {
    const invoice = (await invoicesOf(tokens.client)).find(candidate => candidate.status === 'pending' && candidate.amount !== null);
    if (!invoice) throw new Error('The seed has no payable invoice for the demo client');
    return invoice;
  };

  it('is refused to staff', async () => {
    const invoice = await payable();
    for (const role of ['admin', 'employee', 'accountant'] as const) {
      const result = await pay(tokens[role], { invoiceId: invoice.id, last4: '4242', brand: 'visa' });
      expect(result.status, role).toBe(403);
    }
    expect((await payable()).status).toBe('pending');
  });

  it("does not let a client pay (or see) another client's invoice", async () => {
    const invoice = await payable();
    const result = await pay(tokens.otherClient, { invoiceId: invoice.id, last4: '4242', brand: 'visa' });
    expect(result.status).toBe(404);
    expect(result.text).toContain('INVOICE_NOT_FOUND');
    expect((await payable()).id).toBe(invoice.id);
  });

  it('does not treat manual entries as invoices', async () => {
    const manual = await db.collection('organizations').doc(organizationId).collection('accountingEntries')
      .where('source', '==', 'manual').where('type', '==', 'income').limit(1).get();
    expect(manual.size).toBe(1);
    const result = await pay(tokens.client, { invoiceId: manual.docs[0].id, last4: '4242', brand: 'visa' });
    expect(result.status).toBe(404);
  });

  it('rejects an unknown invoice', async () => {
    expect((await pay(tokens.client, { invoiceId: 'does-not-exist', last4: '4242', brand: 'visa' })).status).toBe(404);
  });

  it('rejects an invoice without an amount', async () => {
    const invoice = (await invoicesOf(tokens.client)).find(candidate => candidate.amount === null);
    expect(invoice).toBeTruthy();
    const result = await pay(tokens.client, { invoiceId: invoice?.id, last4: '4242', brand: 'visa' });
    expect(result.status).toBe(409);
    expect(result.text).toContain('INVOICE_AMOUNT_MISSING');
    expect((await invoicesOf(tokens.client)).find(candidate => candidate.id === invoice?.id)?.status).toBe('pending');
  });

  it('accepts nothing but the invoice, the last four digits and the brand', async () => {
    const invoice = await payable();
    const withCard = await pay(tokens.client, {
      invoiceId: invoice.id, last4: '4242', brand: 'visa', cardNumber: '4242424242424242', expiry: '12/40', cvc: '123'
    });
    expect(withCard.status).toBe(400);
    expect(withCard.text).toContain('VALIDATION_UNSUPPORTED_FIELDS');
    expect(withCard.text).not.toContain('4242424242424242');
    for (const bad of [{ last4: '424' }, { last4: '42424' }, { last4: 'abcd' }, { brand: 'diners' }, { invoiceId: '' }]) {
      const result = await pay(tokens.client, { invoiceId: invoice.id, last4: '4242', brand: 'visa', ...bad });
      expect(result.status, JSON.stringify(bad)).toBe(400);
    }
    expect((await payable()).id).toBe(invoice.id);
  });

  it('marks the invoice paid, records the staff activity, and paying twice changes nothing', async () => {
    const invoice = await payable();
    const activities = db.collection('organizations').doc(organizationId).collection('activities');
    const before = (await activities.where('metadata.invoiceId', '==', invoice.id).get()).size;

    const first = await pay(tokens.client, { invoiceId: invoice.id, last4: '4242', brand: 'visa' });
    expect(first.status, first.text).toBe(200);
    const paid = first.body as Invoice;
    expect(paid).toMatchObject({ id: invoice.id, status: 'paid', paymentMethod: 'card_demo', last4: '4242', brand: 'visa', amount: invoice.amount });
    expect(paid.paidAt).toBeTruthy();

    const second = await pay(tokens.client, { invoiceId: invoice.id, last4: '4444', brand: 'mastercard' });
    expect(second.status, second.text).toBe(200);
    expect(second.body).toEqual(paid);

    const written = await activities.where('metadata.invoiceId', '==', invoice.id).get();
    expect(written.size - before).toBe(1);
    expect(written.docs[0].data()).toMatchObject({ type: 'payment_received', userName: accounts.client.name, createdBy: accounts.client.id });
    expect((await invoicesOf(tokens.client)).find(candidate => candidate.id === invoice.id)).toEqual(paid);
  });

  it('shows the payment to accounting', async () => {
    const result = await call('getAccountingEntries', { token: tokens.admin, query: { organizationId } });
    expect(result.status, result.text).toBe(200);
    const entries = (result.body as { entries: { id: string; status: string; paymentMethod: string | null; last4: string | null }[] }).entries;
    const paidByCard = entries.filter(entry => entry.paymentMethod === 'card_demo');
    expect(paidByCard.length).toBeGreaterThan(0);
    for (const entry of paidByCard) {
      expect(entry.status).toBe('paid');
      expect(entry.last4).toMatch(/^\d{4}$/);
    }
  });

  it('forgets the payment details when accounting sets the entry back to pending', async () => {
    const entry = (await invoicesOf(tokens.client)).find(candidate => candidate.paymentMethod === 'card_demo');
    expect(entry).toBeTruthy();
    const result = await call('updateAccountingEntry', { token: tokens.admin, body: { organizationId, id: entry?.id, status: 'pending' } });
    expect(result.status, result.text).toBe(200);
    expect(result.body).toMatchObject({ status: 'pending', paymentMethod: null, last4: null, brand: null, paidAt: null });
  });
});
