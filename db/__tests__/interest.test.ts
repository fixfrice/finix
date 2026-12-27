import { and, eq } from 'drizzle-orm';
import { createTestDb } from './helpers/testDb';
import { accounts, categories, depositRates, depositTerms, transactions } from '../schema';
import { accrueDeposits, depositViolations, INTEREST_CATEGORY } from '../interest';
import {
  createTransaction,
  deleteTransaction,
  updateTransaction,
  DepositTermsError,
  InsufficientFundsError,
  InterestDeleteError,
  updateAccount,
  setDepositRate,
} from '../writes';
import { getAccountsWithBalances } from '../queries';
import type { Db } from '../types';

const TODAY = '2025-06-15';
const MILLION = 100_000_000;
// 1 000 000 ₸ at 15% from 1 January 2025, accrued on the 1st, capitalized monthly.
const JANUARY = 1_273_973; // 31 days
const FEBRUARY = 1_165_344; // 28 days on 1 000 000 ₸ + January's interest

async function setup() {
  const db = await createTestDb();
  const card = db.insert(accounts).values({ name: 'Card', type: 'card' }).returning().get();
  const deposit = db.insert(accounts).values({ name: 'Deposit', type: 'deposit' }).returning().get();
  db.insert(depositTerms)
    .values({ accountId: deposit.id, openedAt: '2025-01-01', capitalization: 'monthly', accrualDay: 1, dayCount: 365 })
    .run();
  db.insert(depositRates).values({ accountId: deposit.id, validFrom: '2025-01-01', annualRateBps: 1500 }).run();
  // Inserted directly: createTransaction would accrue up to TODAY.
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

  it('keeps using the interest category after the user renames it', async () => {
    const { db, deposit } = await setup();
    accrueDeposits(db, '2025-02-01');
    const [january] = accrualsOf(db, deposit.id);
    db.update(categories).set({ name: 'Kaspi %' }).where(eq(categories.id, january.categoryId!)).run();

    accrueDeposits(db, '2025-03-01');

    expect(new Set(accrualsOf(db, deposit.id).map((r) => r.categoryId))).toEqual(new Set([january.categoryId]));
    expect(db.select().from(categories).where(eq(categories.type, 'income')).all()).toHaveLength(1);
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

    await updateTransaction(db, january.id, { date: '2030-01-01', amount: 99_900, type: 'expense', accountId: 999 }, TODAY);
    accrueDeposits(db, '2025-03-01');

    const [edited, february] = accrualsOf(db, deposit.id);
    expect(edited).toMatchObject({ amount: 99_900, edited: true, date: '2025-02-01', type: 'income', accountId: deposit.id });
    expect(february.amount).toBe(1_151_834); // 28 days on 1 000 000 ₸ + 999 ₸
  });

  it('ends with a short period at maturity and accrues nothing after it', async () => {
    const { db, deposit } = await setup();
    db.update(depositTerms).set({ maturesAt: '2025-02-15' }).run();

    accrueDeposits(db, '2025-06-01');

    expect(accrualsOf(db, deposit.id).map((r) => [r.period, r.date, r.amount])).toEqual([
      ['2025-02', '2025-02-01', JANUARY],
      ['2025-03', '2025-02-15', 582_672], // 14 days on 1 000 000 ₸ + January's interest
    ]);
  });

  it('removes accruals the schedule no longer has, unless edited by hand', async () => {
    const { db, deposit } = await setup();
    accrueDeposits(db, '2025-05-01');
    const may = accrualsOf(db, deposit.id).find((r) => r.period === '2025-05')!;
    await updateTransaction(db, may.id, { ...may, amount: 1_000 }, '2025-05-01');
    db.update(depositTerms).set({ maturesAt: '2025-02-15' }).run();

    accrueDeposits(db, '2025-05-01');

    expect(accrualsOf(db, deposit.id).map((r) => [r.period, r.date, r.edited])).toEqual([
      ['2025-02', '2025-02-01', false],
      ['2025-03', '2025-02-15', false],
      ['2025-05', '2025-05-01', true],
    ]);
  });

  it('keeps recomputing an accrual whose note alone was changed', async () => {
    const { db, deposit } = await setup();
    accrueDeposits(db, '2025-03-01');
    const [january] = accrualsOf(db, deposit.id);

    await updateTransaction(db, january.id, { ...january, note: 'Kaspi' }, TODAY);
    expect(accrualsOf(db, deposit.id)[0]).toMatchObject({ note: 'Kaspi', edited: false });

    db.update(depositRates).set({ annualRateBps: 3000 }).run();
    accrueDeposits(db, '2025-03-01');
    expect(accrualsOf(db, deposit.id)[0].amount).toBe(2 * JANUARY - 1); // 2 547 945, rounded once
  });

  it('recomputes past accruals after a backdated top-up', async () => {
    const { db, card, deposit } = await setup();
    accrueDeposits(db, '2025-03-01');

    await createTransaction(db, { date: '2025-01-15', amount: MILLION, type: 'transfer', accountId: card.id, toAccountId: deposit.id }, TODAY);

    expect(accrualsOf(db, deposit.id)[0].amount).toBe(1_972_603); // + 1 000 000 ₸ for 17 days
  });

  it('without capitalization, keeps the principal earning after the paid interest is withdrawn', async () => {
    const { db, card, deposit } = await setup();
    db.update(depositTerms).set({ capitalization: 'none' }).run();
    accrueDeposits(db, '2025-02-01');

    const interestOnly = { date: '2025-02-10', amount: JANUARY, type: 'transfer' as const, accountId: deposit.id, toAccountId: card.id };
    await createTransaction(db, interestOnly, '2025-03-01');

    expect(accrualsOf(db, deposit.id).map((r) => r.amount)).toEqual([JANUARY, 1_150_685]); // 28 days on 1 000 000 ₸
  });

  it('refuses to delete an accrual', async () => {
    const { db, deposit } = await setup();
    accrueDeposits(db, '2025-02-01');
    const [accrual] = accrualsOf(db, deposit.id);
    await expect(deleteTransaction(db, accrual.id, TODAY)).rejects.toBeInstanceOf(InterestDeleteError);
  });

  it('skips deposits without terms and periods that earn nothing', async () => {
    const { db, deposit } = await setup();
    const bare = db.insert(accounts).values({ name: 'Old deposit', type: 'deposit', openingBalance: MILLION }).returning().get();
    db.update(depositRates).set({ annualRateBps: 0 }).run();

    accrueDeposits(db, '2025-03-01');

    expect(accrualsOf(db, deposit.id)).toEqual([]);
    expect(accrualsOf(db, bare.id)).toEqual([]);
  });

  it('skips terms left on an account that is no longer a deposit', async () => {
    const { db, deposit } = await setup();
    db.update(accounts).set({ type: 'card' }).where(eq(accounts.id, deposit.id)).run();

    accrueDeposits(db, '2025-03-01');

    expect(accrualsOf(db, deposit.id)).toEqual([]);
  });
});

// Writes accrue up to TODAY, so these assert refusals and unchanged state, not amounts.
describe('balance after recomputation', () => {
  async function accrued() {
    const ctx = await setup();
    accrueDeposits(ctx.db, TODAY);
    const balanceOf = async (id: number) => (await getAccountsWithBalances(ctx.db)).find((a) => a.id === id)!.balance!;
    const snapshot = () => ctx.db.select().from(transactions).orderBy(transactions.id).all();
    return { ...ctx, balanceOf, snapshot };
  }

  it('refuses a backdated withdrawal that the lost interest would turn negative', async () => {
    const { db, card, deposit, balanceOf, snapshot } = await accrued();
    const before = snapshot();
    const all = await balanceOf(deposit.id);

    const backdated = createTransaction(db, { date: '2025-01-02', amount: all, type: 'transfer', accountId: deposit.id, toAccountId: card.id }, TODAY);

    await expect(backdated).rejects.toBeInstanceOf(InsufficientFundsError);
    // The whole shortfall is interest taken back: the withdrawal alone would have left exactly 0.
    const error: InsufficientFundsError = await backdated.catch((e) => e);
    expect(error.interestLost).toBeGreaterThan(0);
    expect(error.projectedBalance).toBe(-error.interestLost);
    expect(snapshot()).toEqual(before);
  });

  it('reports no interest lost for a plain overdraft', async () => {
    const { db, card, deposit, balanceOf } = await accrued();
    const today = { date: TODAY, amount: (await balanceOf(deposit.id)) + 1, type: 'transfer' as const, accountId: deposit.id, toAccountId: card.id };
    await expect(createTransaction(db, today, TODAY)).rejects.toMatchObject({ projectedBalance: -1, interestLost: 0 });
  });

  it('does not count a hand edit of an accrual as interest lost', async () => {
    const { db, card, deposit, balanceOf } = await accrued();
    db.update(depositTerms).set({ capitalization: 'none' }).run();
    accrueDeposits(db, TODAY);
    await createTransaction(db, { date: TODAY, amount: await balanceOf(deposit.id), type: 'transfer', accountId: deposit.id, toAccountId: card.id }, TODAY);
    const [january] = accrualsOf(db, deposit.id);

    const edit = updateTransaction(db, january.id, { ...january, amount: january.amount - 100 }, TODAY);

    await expect(edit).rejects.toMatchObject({ projectedBalance: -100, interestLost: 0 });
    await expect(edit).rejects.toBeInstanceOf(InsufficientFundsError);
  });

  it('refuses a backdated withdrawal down to min_balance that the lost interest would break', async () => {
    const { db, card, deposit, balanceOf, snapshot } = await accrued();
    db.update(depositTerms).set({ minBalance: 50_000_000 }).run();
    const before = snapshot();
    const toMinimum = (await balanceOf(deposit.id)) - 50_000_000;

    const backdated = createTransaction(db, { date: '2025-01-02', amount: toMinimum, type: 'transfer', accountId: deposit.id, toAccountId: card.id }, TODAY);

    await expect(backdated).rejects.toMatchObject({ reason: 'min-balance', interestLost: expect.any(Number) });
    expect(((await backdated.catch((e) => e)) as DepositTermsError).interestLost).toBeGreaterThan(0);
    await expect(backdated).rejects.toBeInstanceOf(DepositTermsError);
    expect(snapshot()).toEqual(before);
  });

  it('refuses moving a withdrawal of everything back in time', async () => {
    const { db, card, deposit, balanceOf, snapshot } = await accrued();
    const all = await balanceOf(deposit.id);
    const withdrawal = { date: TODAY, amount: all, type: 'transfer' as const, accountId: deposit.id, toAccountId: card.id };
    await createTransaction(db, withdrawal, TODAY);
    expect(await balanceOf(deposit.id)).toBe(0);
    const before = snapshot();
    const id = before.at(-1)!.id;

    await expect(updateTransaction(db, id, { ...withdrawal, date: '2025-01-02' }, TODAY)).rejects.toBeInstanceOf(InsufficientFundsError);
    expect(snapshot()).toEqual(before);
  });

  it('refuses deleting a top-up whose interest has already been withdrawn', async () => {
    const { db, card, deposit, balanceOf, snapshot } = await accrued();
    const second = db
      .insert(transactions)
      .values({ date: '2025-01-01', amount: MILLION, type: 'transfer', accountId: card.id, toAccountId: deposit.id })
      .returning()
      .get();
    accrueDeposits(db, TODAY);
    // Leave exactly the second million: deleting it passes the old check (0), the lost interest does not.
    await createTransaction(db, { date: TODAY, amount: (await balanceOf(deposit.id)) - MILLION, type: 'transfer', accountId: deposit.id, toAccountId: card.id }, TODAY);
    const before = snapshot();

    await expect(deleteTransaction(db, second.id, TODAY)).rejects.toBeInstanceOf(InsufficientFundsError);
    expect(snapshot()).toEqual(before);
  });

  it('refuses a backdated rate cut that the paid interest no longer covers', async () => {
    const { db, card, deposit, balanceOf, snapshot } = await accrued();
    await createTransaction(db, { date: TODAY, amount: await balanceOf(deposit.id), type: 'transfer', accountId: deposit.id, toAccountId: card.id }, TODAY);
    const before = snapshot();

    await expect(setDepositRate(db, deposit.id, '2025-01-01', 0, TODAY)).rejects.toBeInstanceOf(InsufficientFundsError);
    expect(snapshot()).toEqual(before);
    expect(db.select().from(depositRates).all().map((r) => r.annualRateBps)).toEqual([1500]);
  });

  it('recomputes interest when the opening balance changes', async () => {
    const { db, deposit } = await accrued();
    await updateAccount(db, deposit.id, { openingBalance: MILLION }, TODAY);
    expect(accrualsOf(db, deposit.id)[0].amount).toBe(2_547_945); // January on 2 000 000 ₸
  });

  it('refuses lowering the opening balance below min_balance', async () => {
    const { db, card, deposit, balanceOf } = await accrued();
    db.update(accounts).set({ openingBalance: MILLION }).where(eq(accounts.id, deposit.id)).run();
    accrueDeposits(db, TODAY);
    db.update(depositTerms).set({ minBalance: MILLION }).run();
    // Withdraw down to exactly the opening million plus interest on it.
    await createTransaction(db, { date: TODAY, amount: MILLION, type: 'transfer', accountId: deposit.id, toAccountId: card.id }, TODAY);
    const balance = await balanceOf(deposit.id);

    await expect(updateAccount(db, deposit.id, { openingBalance: 0 }, TODAY)).rejects.toMatchObject({ reason: 'min-balance' });
    expect(await balanceOf(deposit.id)).toBe(balance);
  });
});

describe('writes on interest not caught up yet', () => {
  it('refuses lowering a deposit below min_balance even when the catch-up pays more than the write takes', async () => {
    const { db, card, deposit } = await setup(); // January is due on 1 February, not written
    db.update(depositTerms).set({ minBalance: MILLION + JANUARY + 1 }).run();

    const withdrawal = createTransaction(db, { date: '2025-02-01', amount: 100, type: 'transfer', accountId: deposit.id, toAccountId: card.id }, '2025-02-01');

    await expect(withdrawal).rejects.toMatchObject({ reason: 'min-balance', interestLost: 0 });
    expect(accrualsOf(db, deposit.id)).toEqual([]);
  });

  it('counts interest due before the write in what a backdated write takes back', async () => {
    const { db, card, deposit } = await setup();
    accrueDeposits(db, '2025-02-01'); // February is due on 1 March, not written

    const all = MILLION + JANUARY + FEBRUARY;
    const backdated = createTransaction(db, { date: '2025-01-02', amount: all, type: 'transfer', accountId: deposit.id, toAccountId: card.id }, '2025-03-01');

    const error: InsufficientFundsError = await backdated.catch((e) => e);
    expect(error).toBeInstanceOf(InsufficientFundsError);
    expect(error.interestLost).toBe(JANUARY + FEBRUARY - 41_096); // only 1 January still earns
    expect(error.projectedBalance).toBe(-error.interestLost);
  });
});

describe('depositViolations', () => {
  it('lists deposits below zero or below min_balance before maturity', async () => {
    const db = await createTestDb();
    const deposit = (name: string, openingBalance: number, terms?: { minBalance?: number; maturesAt?: string }) => {
      const { id } = db.insert(accounts).values({ name, type: 'deposit', openingBalance }).returning().get();
      if (terms) db.insert(depositTerms).values({ accountId: id, openedAt: '2025-01-01', capitalization: 'none', accrualDay: 1, dayCount: 365, ...terms }).run();
      return id;
    };
    const negative = deposit('Negative', -100);
    const floored = deposit('Floored', 500, { minBalance: 1_000 });
    deposit('Matured', 500, { minBalance: 1_000, maturesAt: '2025-06-01' });
    deposit('Fine', 1_000, { minBalance: 1_000 });
    db.insert(accounts).values({ name: 'Card', type: 'card', openingBalance: -100 }).run();

    expect(depositViolations(db, '2025-06-01')).toEqual([
      { accountId: negative, name: 'Negative', balance: -100, minBalance: null, reason: 'negative' },
      { accountId: floored, name: 'Floored', balance: 500, minBalance: 1_000, reason: 'min-balance' },
    ]);
  });
});
