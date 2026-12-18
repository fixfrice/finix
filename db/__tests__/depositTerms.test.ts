import { eq } from 'drizzle-orm';
import { createTestDb } from './helpers/testDb';
import { accounts, depositTerms, transactions } from '../schema';
import { createTransaction, deleteTransaction, updateAccount, updateTransaction, DepositTermsError, InsufficientFundsError } from '../writes';
import { getAccountsWithBalances, getPlanVsActual, getUnplannedTotal } from '../queries';
import { seedDefaultCategories } from '../seed';

const TODAY = '2026-03-20';

// No rates, so writes accrue nothing and balances stay round.
async function setup(terms: Partial<typeof depositTerms.$inferInsert> = {}) {
  const db = await createTestDb();
  const card = db.insert(accounts).values({ name: 'Card', type: 'card' }).returning().get();
  const deposit = db.insert(accounts).values({ name: 'Deposit', type: 'deposit' }).returning().get();
  db.insert(depositTerms)
    .values({ accountId: deposit.id, openedAt: '2026-03-01', capitalization: 'monthly', accrualDay: 1, ...terms })
    .run();
  await createTransaction(db, { date: '2026-03-01', amount: 10_000, type: 'transfer', accountId: card.id, toAccountId: deposit.id }, TODAY);
  const withdraw = (amount: number, date = '2026-03-10') =>
    createTransaction(db, { date, amount, type: 'transfer', accountId: deposit.id, toAccountId: card.id }, TODAY);
  const balanceOf = async (id: number) => (await getAccountsWithBalances(db)).find((a) => a.id === id)?.balance;
  return { db, card, deposit, withdraw, balanceOf };
}

const reasonOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (e) => (e instanceof DepositTermsError ? e.reason : e)
  );

describe('deposit terms on write', () => {
  it('refuses a withdrawal when can_withdraw is off, but takes top-ups', async () => {
    const { db, card, deposit, withdraw, balanceOf } = await setup({ canWithdraw: false });

    expect(await reasonOf(withdraw(1))).toBe('no-withdrawal');
    await createTransaction(db, { date: '2026-03-02', amount: 500, type: 'transfer', accountId: card.id, toAccountId: deposit.id }, TODAY);
    expect(await balanceOf(deposit.id)).toBe(10_500);
  });

  it('refuses turning an incoming transfer into a withdrawal when can_withdraw is off', async () => {
    const { db, card, deposit } = await setup({ canWithdraw: false });
    const [topUp] = db.select().from(transactions).where(eq(transactions.toAccountId, deposit.id)).all();
    const reversed = { date: '2026-03-01', amount: 100, type: 'transfer' as const, accountId: deposit.id, toAccountId: card.id };
    expect(await reasonOf(updateTransaction(db, topUp.id, reversed, TODAY))).toBe('no-withdrawal');
  });

  // Correcting a top-up or the opening balance fixes data, it is not a withdrawal.
  it('lets a top-up be lowered or deleted and the opening balance lowered when can_withdraw is off', async () => {
    const { db, card, deposit, balanceOf } = await setup({ canWithdraw: false });
    const [topUp] = db.select().from(transactions).where(eq(transactions.toAccountId, deposit.id)).all();

    await updateTransaction(db, topUp.id, { date: '2026-03-01', amount: 4_000, type: 'transfer', accountId: card.id, toAccountId: deposit.id }, TODAY);
    expect(await balanceOf(deposit.id)).toBe(4_000);

    await updateAccount(db, deposit.id, { openingBalance: 3_000 }, TODAY);
    await updateAccount(db, deposit.id, { openingBalance: 1_000 }, TODAY);
    expect(await balanceOf(deposit.id)).toBe(5_000);

    await deleteTransaction(db, topUp.id, TODAY);
    expect(await balanceOf(deposit.id)).toBe(1_000);
  });

  it('still refuses such a correction below zero or min_balance', async () => {
    const { db, card, deposit, balanceOf } = await setup({ canWithdraw: false, minBalance: 4_000 });
    const [topUp] = db.select().from(transactions).where(eq(transactions.toAccountId, deposit.id)).all();
    const lowered = { date: '2026-03-01', amount: 3_000, type: 'transfer' as const, accountId: card.id, toAccountId: deposit.id };

    expect(await reasonOf(updateTransaction(db, topUp.id, lowered, TODAY))).toBe('min-balance');
    expect(await reasonOf(updateAccount(db, deposit.id, { openingBalance: -7_000 }, TODAY))).toBe('min-balance');
    await expect(updateAccount(db, deposit.id, { openingBalance: -20_000 }, TODAY)).rejects.toBeInstanceOf(InsufficientFundsError);
    expect(await balanceOf(deposit.id)).toBe(10_000);
  });

  // Maturity is judged by today, not by the date the write carries.
  it('allows withdrawing everything once the deposit has matured', async () => {
    const { deposit, withdraw, balanceOf } = await setup({ canWithdraw: false, minBalance: 5_000, maturesAt: '2026-03-05' });
    await withdraw(10_000, '2026-03-04');
    expect(await balanceOf(deposit.id)).toBe(0);
  });

  it('refuses a withdrawal dated at a maturity that has not come yet', async () => {
    const locked = await setup({ canWithdraw: false, maturesAt: '2026-04-01' });
    expect(await reasonOf(locked.withdraw(10_000, '2026-04-01'))).toBe('no-withdrawal');
    expect(await locked.balanceOf(locked.deposit.id)).toBe(10_000);

    const floored = await setup({ minBalance: 5_000, maturesAt: '2026-04-01' });
    expect(await reasonOf(floored.withdraw(10_000, '2026-04-01'))).toBe('min-balance');
    expect(await floored.balanceOf(floored.deposit.id)).toBe(10_000);
  });

  it('lets a matured deposit drop below min_balance when a top-up is deleted', async () => {
    const { db, deposit, balanceOf } = await setup({ minBalance: 4_000, maturesAt: '2026-03-05' });
    const [topUp] = db.select().from(transactions).where(eq(transactions.toAccountId, deposit.id)).all();
    await deleteTransaction(db, topUp.id, TODAY);
    expect(await balanceOf(deposit.id)).toBe(0);
  });

  it('keeps the balance at or above min_balance', async () => {
    const { deposit, withdraw, balanceOf } = await setup({ minBalance: 4_000 });
    await withdraw(6_000);
    expect(await reasonOf(withdraw(1))).toBe('min-balance');
    expect(await balanceOf(deposit.id)).toBe(4_000);
  });

  it('applies min_balance to deleting a top-up too', async () => {
    const { db, card, deposit } = await setup({ minBalance: 4_000 });
    await createTransaction(db, { date: '2026-03-02', amount: 1_000, type: 'transfer', accountId: card.id, toAccountId: deposit.id }, TODAY);
    const first = db.select().from(transactions).where(eq(transactions.amount, 10_000)).get()!;
    expect(await reasonOf(deleteTransaction(db, first.id, TODAY))).toBe('min-balance');
  });
});

describe('top-ups and withdrawals are transfers', () => {
  it('move both balances but stay out of income, expenses and the budget', async () => {
    const { db, card, deposit, withdraw, balanceOf } = await setup();
    await seedDefaultCategories(db);
    await withdraw(3_000);

    expect(await balanceOf(deposit.id)).toBe(7_000);
    expect(await balanceOf(card.id)).toBe(-7_000);
    const plan = await getPlanVsActual(db, '2026-03');
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.every((row) => row.actual === 0 && row.unplannedActual === 0)).toBe(true);
    expect(await getUnplannedTotal(db, '2026-03')).toBe(0);
  });
});

describe('deposit account type', () => {
  it('stays deposit once the account has terms', async () => {
    const { db, deposit } = await setup();
    expect(await reasonOf(updateAccount(db, deposit.id, { name: 'Renamed', type: 'card' }, TODAY))).toBe('type-locked');
    expect(db.select().from(accounts).where(eq(accounts.id, deposit.id)).get()).toMatchObject({ name: 'Deposit', type: 'deposit' });

    await updateAccount(db, deposit.id, { name: 'Renamed', type: 'deposit' }, TODAY);
    expect(db.select().from(accounts).where(eq(accounts.id, deposit.id)).get()?.name).toBe('Renamed');
  });

  it('checks an account that the same write turns into a deposit', async () => {
    const { db } = await setup();
    const cash = db.insert(accounts).values({ name: 'Cash', type: 'cash', openingBalance: 100 }).returning().get();

    await expect(updateAccount(db, cash.id, { type: 'deposit', openingBalance: -50 }, TODAY)).rejects.toBeInstanceOf(InsufficientFundsError);
    expect(db.select().from(accounts).where(eq(accounts.id, cash.id)).get()).toMatchObject({ type: 'cash', openingBalance: 100 });
  });

  it('lets a deposit already below zero be edited as long as the edit does not lower it', async () => {
    const { db, deposit, balanceOf } = await setup({ minBalance: 5_000 });
    // What a catch-up or a restored backup can leave behind: writes alone never get here.
    db.insert(transactions).values({ date: '2026-03-02', amount: 15_000, type: 'expense', accountId: deposit.id }).run();
    expect(await balanceOf(deposit.id)).toBe(-5_000);

    await updateAccount(db, deposit.id, { name: 'Renamed', type: 'deposit' }, TODAY);
    await updateAccount(db, deposit.id, { name: 'Renamed', type: 'deposit', openingBalance: 2_000 }, TODAY);
    expect(await balanceOf(deposit.id)).toBe(-3_000);
    expect(db.select().from(accounts).where(eq(accounts.id, deposit.id)).get()?.name).toBe('Renamed');

    await expect(updateAccount(db, deposit.id, { openingBalance: 1_000 }, TODAY)).rejects.toBeInstanceOf(InsufficientFundsError);
    expect(await balanceOf(deposit.id)).toBe(-3_000);
  });

  it('can change while the deposit has no terms', async () => {
    const { db } = await setup();
    const bare = db.insert(accounts).values({ name: 'Bare', type: 'deposit' }).returning().get();
    await updateAccount(db, bare.id, { type: 'card' }, TODAY);
    expect(db.select().from(accounts).where(eq(accounts.id, bare.id)).get()?.type).toBe('card');
  });
});
