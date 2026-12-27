import { eq } from 'drizzle-orm';
import { createTestDb } from './helpers/testDb';
import { accounts, categories, transactions } from '../schema';
import {
  createAccount,
  createTransaction,
  updateAccount,
  deleteTransaction,
  updateTransaction,
  InsufficientFundsError,
  SameAccountTransferError,
} from '../writes';
import { seedDefaultCategories } from '../seed';
import type { Db } from '../types';

const TODAY = '2026-03-20';

async function setup() {
  const db = await createTestDb();
  const [card] = db.insert(accounts).values({ name: 'Card', type: 'card' }).returning().all();
  const [deposit] = db.insert(accounts).values({ name: 'Deposit', type: 'deposit' }).returning().all();
  return { db, card, deposit };
}

const rowsOn = (db: Db, accountId: number) =>
  db.select().from(transactions).where(eq(transactions.accountId, accountId)).all();

describe('card digits', () => {
  it('are kept for cards only, and dropped when the account stops being one', async () => {
    const db = await createTestDb();
    await createAccount(db, { name: 'Card', type: 'card', cardLast4: '1234' });
    await createAccount(db, { name: 'Cash', type: 'cash', cardLast4: '1234' });
    const digits = () => db.select().from(accounts).all().map((a) => a.cardLast4);
    expect(digits()).toEqual(['1234', null]);

    await updateAccount(db, 1, { name: 'Renamed' }, TODAY);
    expect(digits()).toEqual(['1234', null]);
    await updateAccount(db, 1, { type: 'cash', cardLast4: '1234' }, TODAY);
    expect(digits()).toEqual([null, null]);
  });
});

describe('writes run atomically', () => {
  it('writes a transfer that the deposit can absorb', async () => {
    const { db, card, deposit } = await setup();
    await createTransaction(db, { date: '2026-03-01', amount: 1_000, type: 'transfer', accountId: card.id, toAccountId: deposit.id }, TODAY);
    expect(rowsOn(db, card.id)).toHaveLength(1);
  });

  it('returns the id of the new row, so exactly that one can be taken back', async () => {
    const { db, card } = await setup();
    const row = { date: '2026-03-01', amount: 100, type: 'expense' as const, accountId: card.id };
    const first = await createTransaction(db, row, TODAY);
    const second = await createTransaction(db, row, TODAY);
    await deleteTransaction(db, second, TODAY);
    expect(rowsOn(db, card.id).map((r) => r.id)).toEqual([first]);
  });

  it('rejects a deposit overdraft and writes nothing', async () => {
    const { db, deposit } = await setup();
    await expect(
      createTransaction(db, { date: '2026-03-01', amount: 1, type: 'expense', accountId: deposit.id }, TODAY)
    ).rejects.toBeInstanceOf(InsufficientFundsError);
    expect(rowsOn(db, deposit.id)).toHaveLength(0);
  });

  it('keeps the old row when an update would overdraw', async () => {
    const { db, card, deposit } = await setup();
    await createTransaction(db, { date: '2026-03-01', amount: 1_000, type: 'transfer', accountId: card.id, toAccountId: deposit.id }, TODAY);
    const [tx] = rowsOn(db, card.id);
    // Reversing the transfer takes 1 000 out of a deposit that holds 1 000 → projected -1 000.
    await expect(
      updateTransaction(db, tx.id, { date: '2026-03-01', amount: 1_000, type: 'transfer', accountId: deposit.id, toAccountId: card.id }, TODAY)
    ).rejects.toBeInstanceOf(InsufficientFundsError);
    expect(db.select().from(transactions).where(eq(transactions.id, tx.id)).get()).toMatchObject({ accountId: card.id });

    await deleteTransaction(db, tx.id, TODAY);
    expect(rowsOn(db, card.id)).toHaveLength(0);
  });

  it('rejects a transfer to the same account on create and update', async () => {
    const { db, card, deposit } = await setup();
    const sameAccount = { date: '2026-03-01', amount: 100, type: 'transfer' as const, accountId: card.id, toAccountId: card.id };
    await expect(createTransaction(db, sameAccount, TODAY)).rejects.toBeInstanceOf(SameAccountTransferError);
    expect(rowsOn(db, card.id)).toHaveLength(0);

    await createTransaction(db, { ...sameAccount, toAccountId: deposit.id }, TODAY);
    const [tx] = rowsOn(db, card.id);
    await expect(updateTransaction(db, tx.id, sameAccount, TODAY)).rejects.toBeInstanceOf(SameAccountTransferError);
    expect(db.select().from(transactions).where(eq(transactions.id, tx.id)).get()).toMatchObject({ toAccountId: deposit.id });
  });

  it('seeds default categories once', async () => {
    const db = await createTestDb();
    await seedDefaultCategories(db);
    await seedDefaultCategories(db);
    expect(db.select().from(categories).all()).toHaveLength(14);
  });
});
