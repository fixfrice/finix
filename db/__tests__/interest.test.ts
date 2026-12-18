import { and, eq } from 'drizzle-orm';
import { createTestDb } from './helpers/testDb';
import { accounts, categories, depositRates, depositTerms, transactions } from '../schema';
import { accrueDeposits, INTEREST_CATEGORY } from '../interest';
import { createTransaction, deleteTransaction, InterestDeleteError, updateTransaction } from '../writes';
import type { Db } from '../types';

const MILLION = 100_000_000;
// 1 000 000 ₸ at 15% from 1 January 2025, accrued on the 1st, capitalized monthly.
const JANUARY = 1_273_973; // 31 days
const FEBRUARY = 1_165_344; // 28 days on 1 000 000 ₸ + January's interest

async function setup() {
  const db = await createTestDb();
  const card = db.insert(accounts).values({ name: 'Card', type: 'card' }).returning().get();
  const deposit = db.insert(accounts).values({ name: 'Deposit', type: 'deposit' }).returning().get();
  db.insert(depositTerms)
    .values({ accountId: deposit.id, openedAt: '2025-01-01', capitalization: 'monthly', accrualDay: 1 })
    .run();
  db.insert(depositRates).values({ accountId: deposit.id, validFrom: '2025-01-01', annualRateBps: 1500 }).run();
  // Inserted directly: createTransaction would accrue up to the real today.
  db.insert(transactions)
    .values({ date: '2025-01-01', amount: MILLION, type: 'transfer', accountId: card.id, toAccountId: deposit.id })
    .run();
  return { db, card, deposit };
}

const accrualsOf = (db: Db, accountId: number) =>
  db
    .select()
    .from(transactions)
    .where(and(eq(transactions.accountId, accountId), eq(transactions.source, 'interest')))
    .orderBy(transactions.period)
    .all();

describe('accrueDeposits', () => {
  it('writes one income accrual per closed period in the interest category', async () => {
    const { db, deposit } = await setup();
    accrueDeposits(db, '2025-03-01');

    const rows = accrualsOf(db, deposit.id);
    expect(rows.map((r) => [r.period, r.date, r.amount])).toEqual([
      ['2025-02', '2025-02-01', JANUARY],
      ['2025-03', '2025-03-01', FEBRUARY],
    ]);
    const category = db.select().from(categories).where(eq(categories.id, rows[0].categoryId!)).get();
    expect(category).toMatchObject({ name: INTEREST_CATEGORY, type: 'income' });
    expect(rows.every((r) => r.type === 'income')).toBe(true);
  });

  it('creates no duplicates when run again', async () => {
    const { db, deposit } = await setup();
    accrueDeposits(db, '2025-03-01');
    const first = accrualsOf(db, deposit.id);
    accrueDeposits(db, '2025-03-01');
    accrueDeposits(db, '2025-03-15');

    expect(accrualsOf(db, deposit.id)).toEqual(first);
    expect(db.select().from(categories).where(eq(categories.name, INTEREST_CATEGORY)).all()).toHaveLength(1);
  });

  it('catches up every missed period', async () => {
    const { db, deposit } = await setup();
    accrueDeposits(db, '2025-02-01');
    accrueDeposits(db, '2025-06-01');
    expect(accrualsOf(db, deposit.id).map((r) => r.period)).toEqual(['2025-02', '2025-03', '2025-04', '2025-05', '2025-06']);
  });

  it('keeps an edited accrual and compounds its amount', async () => {
    const { db, deposit } = await setup();
    accrueDeposits(db, '2025-03-01');
    const [january] = accrualsOf(db, deposit.id);

    await updateTransaction(db, january.id, { date: '2030-01-01', amount: 99_900, type: 'expense', accountId: 999 });
    accrueDeposits(db, '2025-03-01');

    const [edited, february] = accrualsOf(db, deposit.id);
    expect(edited).toMatchObject({ amount: 99_900, edited: true, date: '2025-02-01', type: 'income', accountId: deposit.id });
    expect(february.amount).toBe(1_151_834); // 28 days on 1 000 000 ₸ + 999 ₸
  });

  it('recomputes past accruals after a backdated top-up', async () => {
    const { db, card, deposit } = await setup();
    accrueDeposits(db, '2025-03-01');

    await createTransaction(db, { date: '2025-01-15', amount: MILLION, type: 'transfer', accountId: card.id, toAccountId: deposit.id });

    expect(accrualsOf(db, deposit.id)[0].amount).toBe(1_972_603); // + 1 000 000 ₸ for 17 days
  });

  it('refuses to delete an accrual', async () => {
    const { db, deposit } = await setup();
    accrueDeposits(db, '2025-02-01');
    const [accrual] = accrualsOf(db, deposit.id);
    await expect(deleteTransaction(db, accrual.id)).rejects.toBeInstanceOf(InterestDeleteError);
  });

  it('skips deposits without terms and periods that earn nothing', async () => {
    const { db, deposit } = await setup();
    const bare = db.insert(accounts).values({ name: 'Old deposit', type: 'deposit', openingBalance: MILLION }).returning().get();
    db.update(depositRates).set({ annualRateBps: 0 }).run();

    accrueDeposits(db, '2025-03-01');

    expect(accrualsOf(db, deposit.id)).toEqual([]);
    expect(accrualsOf(db, bare.id)).toEqual([]);
  });
});
