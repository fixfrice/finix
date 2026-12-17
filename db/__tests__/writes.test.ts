import { eq } from 'drizzle-orm';
import { createTestDb } from './helpers/testDb';
import { accounts, categories, transactions } from '../schema';
import { createTransaction, deleteTransaction, updateTransaction, InsufficientFundsError } from '../writes';
import { seedDefaultCategories } from '../seed';
import type { Db } from '../types';

async function setup() {
  const db = await createTestDb();
  const [card] = db.insert(accounts).values({ name: 'Card', type: 'card' }).returning().all();
  const [deposit] = db.insert(accounts).values({ name: 'Deposit', type: 'deposit' }).returning().all();
  return { db, card, deposit };
}

const rowsOn = (db: Db, accountId: number) =>
  db.select().from(transactions).where(eq(transactions.accountId, accountId)).all();

describe('writes run atomically', () => {
  it('writes a transfer that the deposit can absorb', async () => {
    const { db, card, deposit } = await setup();
    await createTransaction(db, { date: '2026-03-01', amount: 1_000, type: 'transfer', accountId: card.id, toAccountId: deposit.id });
    expect(rowsOn(db, card.id)).toHaveLength(1);
  });

  it('rejects a deposit overdraft and writes nothing', async () => {
    const { db, deposit } = await setup();
    await expect(
      createTransaction(db, { date: '2026-03-01', amount: 1, type: 'expense', accountId: deposit.id })
    ).rejects.toBeInstanceOf(InsufficientFundsError);
    expect(rowsOn(db, deposit.id)).toHaveLength(0);
  });

  it('keeps the old row when an update would overdraw', async () => {
    const { db, card, deposit } = await setup();
    await createTransaction(db, { date: '2026-03-01', amount: 1_000, type: 'transfer', accountId: card.id, toAccountId: deposit.id });
    const [tx] = rowsOn(db, card.id);
    // Reversing the transfer takes 1 000 out of a deposit that holds 1 000 → projected -1 000.
    await expect(
      updateTransaction(db, tx.id, { date: '2026-03-01', amount: 1_000, type: 'transfer', accountId: deposit.id, toAccountId: card.id })
    ).rejects.toBeInstanceOf(InsufficientFundsError);
    expect(db.select().from(transactions).where(eq(transactions.id, tx.id)).get()).toMatchObject({ accountId: card.id });

    await deleteTransaction(db, tx.id);
    expect(rowsOn(db, card.id)).toHaveLength(0);
  });

  it('rolls back every statement when the transaction throws', async () => {
    const { db, card } = await setup();
    expect(() =>
      db.transaction((tx) => {
        tx.insert(transactions).values({ date: '2026-03-01', amount: 1, type: 'income', accountId: card.id }).run();
        throw new Error('boom');
      })
    ).toThrow('boom');
    expect(rowsOn(db, card.id)).toHaveLength(0);
  });

  it('seeds default categories once', async () => {
    const db = await createTestDb();
    await seedDefaultCategories(db);
    await seedDefaultCategories(db);
    expect(db.select().from(categories).all()).toHaveLength(14);
  });
});
