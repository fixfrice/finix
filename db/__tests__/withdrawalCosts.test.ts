import { eq, inArray } from 'drizzle-orm';
import { createTestDb } from './helpers/testDb';
import { accounts, categories, depositRates, transactions } from '../schema';
import { accrueDeposits, LOSS_CATEGORY_KEY } from '../interest';
import { categoryUsage, getAccountsWithBalances, getDepositDetails, getPlanVsActual, getWithdrawalPreview, lastUsedAccounts } from '../queries';
import {
  createDeposit,
  createTransaction,
  deleteTransaction,
  DepositTermsError,
  InsufficientFundsError,
  InterestDeleteError,
  saveImport,
  undoImport,
  updateDepositTerms,
  updateTransaction,
  type NewDepositInput,
} from '../writes';
import type { Db } from '../types';

// 1 000 000 ₸ at 18 % by 360 is 500 ₸ a day.
const MILLION = 100_000_000;
const DAY = 50_000;
const TODAY = '2026-03-11';

const quarterly: Omit<NewDepositInput, 'initial'> = {
  name: 'Saver',
  openedAt: '2026-01-01',
  capitalization: 'none',
  accrualDay: 1,
  canWithdraw: true,
  dayCount: 360,
  annualRateBps: 1800,
  termMonths: 3,
  autoRenew: true,
  forfeitsInterest: true,
};

async function setup(terms: Partial<NewDepositInput> = {}) {
  const db = await createTestDb();
  const card = db.insert(accounts).values({ name: 'Card', type: 'card' }).returning().get().id;
  const deposit = await createDeposit(db, { ...quarterly, ...terms, initial: { amount: MILLION, fromAccountId: card } }, TODAY);
  const withdraw = (amount: number, date = TODAY, isCash = false) =>
    createTransaction(db, { date, amount, type: 'transfer', accountId: deposit, toAccountId: card, isCash }, TODAY);
  return { db, card, deposit, withdraw };
}

const costsOf = (db: Db) =>
  db.select().from(transactions).where(inArray(transactions.source, ['interest_loss', 'withdrawal_fee'])).orderBy(transactions.id).all();
const balanceOf = async (db: Db, id: number) => (await getAccountsWithBalances(db)).find((a) => a.id === id)!.balance!;

describe('withdrawal costs', () => {
  it('are written with the withdrawal as expenses of the deposit', async () => {
    const { db, deposit, withdraw } = await setup({ withdrawFeeBps: 100, feeFreeDays: 90 });
    const id = await withdraw(MILLION / 2, TODAY, true);

    const category = db.select().from(categories).where(eq(categories.systemKey, LOSS_CATEGORY_KEY)).get()!;
    const shared = { type: 'expense', accountId: deposit, withdrawalId: id, date: TODAY, categoryId: category.id };
    expect(costsOf(db)).toEqual([
      expect.objectContaining({ ...shared, source: 'interest_loss', amount: 59 * DAY }),
      expect.objectContaining({ ...shared, source: 'withdrawal_fee', amount: 500_000 }),
    ]);
    expect(await balanceOf(db, deposit)).toBe(MILLION / 2 - 500_000);
    expect((await getPlanVsActual(db, '2026-03')).find((r) => r.categoryId === category.id)?.actual).toBe(59 * DAY + 500_000);
    expect(await getDepositDetails(db, deposit, TODAY)).toMatchObject({ accruedTotal: 59 * DAY, interestLostTotal: 59 * DAY });
  });

  it('change nothing when run again, and go away with the withdrawal', async () => {
    const { db, deposit, withdraw } = await setup();
    const before = await balanceOf(db, deposit);
    const id = await withdraw(1_000);
    const written = costsOf(db);
    accrueDeposits(db, TODAY);
    expect(costsOf(db)).toEqual(written);

    await deleteTransaction(db, id, TODAY);
    expect(costsOf(db)).toEqual([]);
    expect(await balanceOf(db, deposit)).toBe(before);
  });

  it('follow the withdrawal when it is edited, and disappear when it stops being one', async () => {
    const { db, card, deposit, withdraw } = await setup();
    const id = await withdraw(1_000);
    const edit = { date: '2026-02-10', amount: 1_000, type: 'transfer' as const, accountId: deposit, toAccountId: card };
    await updateTransaction(db, id, edit, TODAY);
    expect(costsOf(db)).toMatchObject([{ date: '2026-02-10', amount: 31 * DAY }]);

    await updateTransaction(db, id, { ...edit, accountId: card, toAccountId: deposit }, TODAY);
    expect(costsOf(db)).toEqual([]);
  });

  it('include the fee only while the withdrawal is in cash', async () => {
    const { db, card, deposit, withdraw } = await setup({ forfeitsInterest: false, withdrawFeeBps: 100, feeFreeDays: 90 });
    const id = await withdraw(MILLION / 2);
    expect(costsOf(db)).toEqual([]);

    const edit = { date: TODAY, amount: MILLION / 2, type: 'transfer' as const, accountId: deposit, toAccountId: card };
    await updateTransaction(db, id, { ...edit, isCash: true }, TODAY);
    // The paid interest is older money, so it leaves without the fee.
    expect(costsOf(db)).toMatchObject([{ source: 'withdrawal_fee', amount: (MILLION / 2 - 59 * DAY) / 100 }]);
    await updateTransaction(db, id, edit, TODAY);
    expect(costsOf(db)).toEqual([]);
  });

  it('are left out of the last used account and the frequent categories', async () => {
    const { db, withdraw } = await setup();
    await withdraw(1_000);
    expect((await lastUsedAccounts(db)).expense).toBeNull();
    expect((await categoryUsage(db, 'expense', '2026-01-01')).size).toBe(0);
  });
});

describe('correcting a cost', () => {
  it("keeps the user's amount, zero included, and refuses to delete the row alone", async () => {
    const { db, deposit, withdraw } = await setup();
    await withdraw(1_000);
    const [cost] = costsOf(db);
    const edit = { date: '2020-01-01', type: 'income' as const, accountId: 999, amount: 0 };
    await updateTransaction(db, cost.id, edit, TODAY);
    accrueDeposits(db, TODAY);

    expect(costsOf(db)).toEqual([{ ...cost, amount: 0, edited: true, note: null }]);
    expect(await balanceOf(db, deposit)).toBe(MILLION + 59 * DAY - 1_000);
    await expect(deleteTransaction(db, cost.id, TODAY)).rejects.toBeInstanceOf(InterestDeleteError);
  });

  it('does not outlive the withdrawal being charged', async () => {
    const { db, card, deposit, withdraw } = await setup();
    const id = await withdraw(1_000);
    const [cost] = costsOf(db);
    await updateTransaction(db, cost.id, { date: TODAY, type: 'expense', accountId: deposit, amount: 5 }, TODAY);
    await updateTransaction(db, id, { date: TODAY, amount: 1_000, type: 'transfer', accountId: card, toAccountId: deposit }, TODAY);
    expect(costsOf(db)).toEqual([]);
  });
});

describe('refusals', () => {
  it('names the costs when they do not fit into the balance, and writes nothing', async () => {
    const { db, deposit, withdraw } = await setup();
    const balance = await balanceOf(db, deposit);
    const error = await withdraw(balance).catch((e) => e);
    expect(error).toBeInstanceOf(InsufficientFundsError);
    expect(error.withdrawalCosts).toBe(59 * DAY);
    expect(costsOf(db)).toEqual([]);

    await withdraw(balance - 59 * DAY);
    expect(await balanceOf(db, deposit)).toBe(0);
  });

  it('lets a deposit closed to withdrawals pay out on its renewal day only', async () => {
    const db = await createTestDb();
    const card = db.insert(accounts).values({ name: 'Card', type: 'card' }).returning().get().id;
    const closed = { ...quarterly, canWithdraw: false, forfeitsInterest: false, initial: { amount: MILLION, fromAccountId: card } };
    const deposit = await createDeposit(db, closed, '2026-04-02');
    const withdraw = (date: string) =>
      createTransaction(db, { date, amount: 1_000, type: 'transfer', accountId: deposit, toAccountId: card }, '2026-04-02');

    await expect(withdraw('2026-04-02')).rejects.toMatchObject({ reason: 'no-withdrawal' });
    await withdraw('2026-04-01');
    expect(costsOf(db)).toEqual([]);
  });

  it('refuses an opening amount below the bank minimum', async () => {
    await expect(setup({ minOpeningAmount: MILLION + 1 })).rejects.toBeInstanceOf(DepositTermsError);
    await setup({ minOpeningAmount: MILLION });
  });
});

describe('a statement with a withdrawal', () => {
  it('brings its costs, and undoing the import takes them away', async () => {
    const { db, card, deposit } = await setup();
    const before = await balanceOf(db, deposit);
    const batch = await saveImport(
      db,
      {
        accountId: card,
        fileName: 's.pdf',
        period: { start: '2026-03-01', end: TODAY },
        rows: [{ date: TODAY, amount: 1_000, type: 'transfer', accountId: deposit, toAccountId: card, categoryId: null, note: null, importHash: 'h', obligation: null }],
        recognized: [],
        rules: [],
      },
      TODAY
    );
    expect(costsOf(db)).toMatchObject([{ amount: 59 * DAY }]);

    await undoImport(db, batch, TODAY);
    expect(costsOf(db)).toEqual([]);
    expect(await balanceOf(db, deposit)).toBe(before);
  });
});

describe('updateDepositTerms', () => {
  const { name: _name, annualRateBps: _rate, ...terms } = quarterly;

  it('recomputes past withdrawals by the new terms', async () => {
    const { db, deposit, withdraw } = await setup({ forfeitsInterest: false });
    await withdraw(1_000);
    expect(costsOf(db)).toEqual([]);
    await updateDepositTerms(db, deposit, terms, TODAY);
    expect(costsOf(db)).toMatchObject([{ amount: 59 * DAY }]);
    await updateDepositTerms(db, deposit, { ...terms, forfeitsInterest: false }, TODAY);
    expect(costsOf(db)).toEqual([]);
  });

  it('refuses terms whose costs the balance does not cover, changing nothing', async () => {
    const { db, deposit, withdraw } = await setup({ forfeitsInterest: false });
    await withdraw(await balanceOf(db, deposit));
    await expect(updateDepositTerms(db, deposit, terms, TODAY)).rejects.toBeInstanceOf(InsufficientFundsError);
    expect((await getDepositDetails(db, deposit, TODAY))!.terms!.forfeitsInterest).toBe(false);
  });

  it('refuses a new min_balance above what the deposit holds', async () => {
    const { db, deposit } = await setup();
    await expect(updateDepositTerms(db, deposit, { ...terms, minBalance: 2 * MILLION }, TODAY)).rejects.toMatchObject({
      reason: 'min-balance-above-balance',
    });
  });

  it('moves the first rate with the opening day, either way', async () => {
    const { db, deposit } = await setup();
    const rates = () => db.select().from(depositRates).orderBy(depositRates.validFrom).all().map((r) => [r.validFrom, r.annualRateBps]);
    await updateDepositTerms(db, deposit, { ...terms, openedAt: '2025-12-01' }, TODAY);
    expect(rates()).toEqual([['2025-12-01', 1800]]);

    db.insert(depositRates).values({ accountId: deposit, validFrom: '2026-01-10', annualRateBps: 1500 }).run();
    await updateDepositTerms(db, deposit, { ...terms, openedAt: '2026-02-01' }, TODAY);
    expect(rates()).toEqual([['2026-02-01', 1500]]);
  });
});

describe('getWithdrawalPreview', () => {
  it.each(['2026-02-10', TODAY])('on %s foresees the balance the write then leaves', async (date) => {
    const { db, deposit, withdraw } = await setup({ capitalization: 'monthly', withdrawFeeBps: 95, feeFreeDays: 90 });
    await withdraw(5_000_000, '2026-01-20');
    const preview = await getWithdrawalPreview(db, deposit, { amount: MILLION / 4, date, isCash: true }, TODAY);
    const id = await withdraw(MILLION / 4, date, true);

    expect(preview!.balanceAfter).toBe(await balanceOf(db, deposit));
    expect(preview!.fee).toBe(costsOf(db).find((c) => c.withdrawalId === id && c.source === 'withdrawal_fee')?.amount);
    expect(preview!.interestLost).toBeGreaterThan(0);
  });

  it('is null for a deposit without terms', async () => {
    const { db } = await setup();
    const bare = db.insert(accounts).values({ name: 'Bare', type: 'deposit' }).returning().get().id;
    expect(await getWithdrawalPreview(db, bare, { amount: 1, date: TODAY, isCash: true }, TODAY)).toBeNull();
  });
});
