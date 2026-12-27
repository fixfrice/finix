import { eq } from 'drizzle-orm';
import { createDbBefore, createTestDb, upgrade } from './helpers/testDb';
import { accounts, depositTerms, savingsSettings, transactions } from '../schema';

describe('deposit analytics migration', () => {
  it('leaves existing deposits as they were: open-ended, free to withdraw from, without a fee', async () => {
    const db = await createDbBefore('0009_deposit_analytics');
    db.$client.exec(`
      INSERT INTO accounts (id, name, type) VALUES (1, 'D', 'deposit');
      INSERT INTO deposit_terms (account_id, opened_at, capitalization, accrual_day, min_balance) VALUES (1, '2025-01-01', 'monthly', 1, 500);
    `);
    await upgrade(db);

    expect(db.select().from(depositTerms).get()).toMatchObject({
      accountId: 1,
      minBalance: 500,
      termMonths: null,
      autoRenew: false,
      forfeitsInterest: false,
      withdrawFeeBps: 0,
      feeFreeDays: 0,
      minOpeningAmount: null,
    });
  });

  it('keeps one cost of each kind per withdrawal and deletes them with it', async () => {
    const db = await createTestDb();
    const { id: accountId } = db.insert(accounts).values({ name: 'D', type: 'deposit' }).returning().get();
    const row = { date: '2026-03-01', amount: 100, type: 'expense' as const, accountId };
    const { id: withdrawalId } = db.insert(transactions).values(row).returning().get();
    const cost = { ...row, withdrawalId, source: 'interest_loss' as const };
    db.insert(transactions).values([cost, { ...cost, source: 'withdrawal_fee' }]).run();
    expect(() => db.insert(transactions).values(cost).run()).toThrow(/UNIQUE/);

    db.delete(transactions).where(eq(transactions.id, withdrawalId)).run();
    expect(db.select().from(transactions).all()).toEqual([]);
  });

  it('allows a single row of savings settings, in range', async () => {
    const db = await createTestDb();
    db.insert(savingsSettings).values({}).run();
    expect(db.select().from(savingsSettings).get()).toEqual({ id: 1, cushionMonths: 3, remindDaysBefore: 3 });
    expect(() => db.insert(savingsSettings).values({ id: 2 }).run()).toThrow(/CHECK/);
    expect(() => db.update(savingsSettings).set({ cushionMonths: 0 }).run()).toThrow(/CHECK/);
  });
});
