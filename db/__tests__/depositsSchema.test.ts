import { createTestDb } from './helpers/testDb';
import { accounts, depositRates, depositTerms, transactions } from '../schema';

async function setup() {
  const db = await createTestDb();
  const deposit = db.insert(accounts).values({ name: 'Deposit', type: 'deposit' }).returning().get();
  return { db, deposit };
}

const terms = { openedAt: '2026-03-01', capitalization: 'monthly' as const, accrualDay: 1 };

describe('deposits migration', () => {
  it('defaults new transaction columns for existing-style rows', async () => {
    const { db, deposit } = await setup();
    const row = db
      .insert(transactions)
      .values({ date: '2026-03-01', amount: 100, type: 'income', accountId: deposit.id })
      .returning()
      .get();
    expect(row).toMatchObject({ source: 'manual', period: null, edited: false });
  });

  it('allows one interest accrual per account and period, and any number of rows without a period', async () => {
    const { db, deposit } = await setup();
    const accrual = { date: '2026-04-01', amount: 100, type: 'income' as const, accountId: deposit.id, source: 'interest' as const };
    const plain = { date: '2026-04-01', amount: 100, type: 'income' as const, accountId: deposit.id };

    db.insert(transactions).values([plain, plain, { ...accrual, period: '2026-03' }]).run();
    expect(() => db.insert(transactions).values({ ...accrual, period: '2026-03' }).run()).toThrow(/UNIQUE constraint failed/);
    db.insert(transactions).values({ ...accrual, period: '2026-04' }).run();
  });

  it('keeps one rate per account and day', async () => {
    const { db, deposit } = await setup();
    const rate = { accountId: deposit.id, validFrom: '2026-03-01', annualRateBps: 1500 };
    db.insert(depositRates).values(rate).run();
    expect(() => db.insert(depositRates).values(rate).run()).toThrow(/UNIQUE constraint failed/);
  });

  it('rejects terms out of range and terms for a missing account', async () => {
    const { db, deposit } = await setup();
    expect(() => db.insert(depositTerms).values({ ...terms, accountId: deposit.id, accrualDay: 32 }).run()).toThrow(/CHECK/);
    expect(() => db.insert(depositTerms).values({ ...terms, accountId: deposit.id, minBalance: -1 }).run()).toThrow(/CHECK/);
    expect(() => db.insert(depositRates).values({ accountId: deposit.id, validFrom: '2026-03-01', annualRateBps: -1 }).run()).toThrow(/CHECK/);
    expect(() => db.insert(depositTerms).values({ ...terms, accountId: 999 }).run()).toThrow(/FOREIGN KEY/);
    db.insert(depositTerms).values({ ...terms, accountId: deposit.id }).run();
  });
});
