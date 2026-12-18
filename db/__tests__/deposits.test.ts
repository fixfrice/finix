import { and, eq } from 'drizzle-orm';
import { createTestDb } from './helpers/testDb';
import { accounts, depositRates, depositTerms, transactions } from '../schema';
import {
  createDeposit,
  setDepositRate,
  setDepositTerms,
  DepositTermsError,
  InsufficientFundsError,
  type DepositTermsInput,
} from '../writes';
import { getAccountsWithBalances, getDepositDetails, getDepositSummaries } from '../queries';
import type { Db } from '../types';

const TODAY = '2025-12-16';
const MILLION = 100_000_000;
const JANUARY_15 = 1_273_973; // 1 000 000 ₸ × 15% × 31/365
const terms: DepositTermsInput = {
  openedAt: '2025-01-01',
  capitalization: 'monthly',
  accrualDay: 1,
  canWithdraw: true,
  annualRateBps: 1500,
};

const firstAccrual = (db: Db, accountId: number) =>
  db
    .select()
    .from(transactions)
    .where(and(eq(transactions.accountId, accountId), eq(transactions.period, '2025-02')))
    .get();

async function setup() {
  const db = await createTestDb();
  const card = db.insert(accounts).values({ name: 'Card', type: 'card' }).returning().get();
  return { db, card };
}

describe('createDeposit', () => {
  it('opens the account with terms, first rate and the opening transfer, and accrues', async () => {
    const { db, card } = await setup();
    const id = await createDeposit(db, { ...terms, name: 'Kaspi Deposit', initial: { amount: MILLION, fromAccountId: card.id } }, TODAY);

    expect(db.select().from(depositTerms).where(eq(depositTerms.accountId, id)).get()).toMatchObject({ openedAt: '2025-01-01' });
    expect(db.select().from(depositRates).where(eq(depositRates.accountId, id)).all()).toEqual([
      expect.objectContaining({ validFrom: '2025-01-01', annualRateBps: 1500 }),
    ]);
    expect(db.select().from(transactions).where(eq(transactions.toAccountId, id)).all()).toEqual([
      expect.objectContaining({ date: '2025-01-01', amount: MILLION, accountId: card.id, type: 'transfer' }),
    ]);
    expect(firstAccrual(db, id)?.amount).toBe(JANUARY_15);
  });

  it('creates nothing when the opening transfer is refused', async () => {
    const { db } = await setup();
    const empty = db.insert(accounts).values({ name: 'Empty deposit', type: 'deposit' }).returning().get();

    await expect(
      createDeposit(db, { ...terms, name: 'New', initial: { amount: 1, fromAccountId: empty.id } }, TODAY)
    ).rejects.toBeInstanceOf(InsufficientFundsError);
    expect(db.select().from(accounts).where(eq(accounts.name, 'New')).all()).toEqual([]);
    expect(db.select().from(depositTerms).all()).toEqual([]);
  });

  it("keeps the source deposit's terms for the opening transfer", async () => {
    const { db, card } = await setup();
    const fund = (overrides: Partial<DepositTermsInput>) =>
      createDeposit(db, { ...terms, ...overrides, name: 'Source', initial: { amount: MILLION, fromAccountId: card.id } }, TODAY);
    const locked = await fund({ canWithdraw: false });
    const floored = await fund({ minBalance: MILLION, annualRateBps: 0 }); // no interest above the floor
    const before = db.select().from(accounts).all();

    for (const [source, reason] of [
      [locked, 'no-withdrawal'],
      [floored, 'min-balance'],
    ] as const) {
      const opening = createDeposit(db, { ...terms, name: 'New', initial: { amount: 1, fromAccountId: source } }, TODAY);
      await expect(opening).rejects.toBeInstanceOf(DepositTermsError);
      await expect(opening).rejects.toMatchObject({ reason });
    }
    expect(db.select().from(accounts).all()).toEqual(before);
  });

  it('refuses a min_balance above the opening amount, creating nothing', async () => {
    const { db, card } = await setup();
    const initial = { amount: MILLION, fromAccountId: card.id };
    const today = { ...terms, openedAt: TODAY }; // no interest yet

    for (const input of [{ ...today, minBalance: MILLION + 1, initial }, { ...today, minBalance: 1 }]) {
      const opening = createDeposit(db, { ...input, name: 'New' }, TODAY);
      await expect(opening).rejects.toBeInstanceOf(DepositTermsError);
      await expect(opening).rejects.toMatchObject({ reason: 'min-balance-above-balance' });
    }
    expect(db.select().from(accounts).where(eq(accounts.name, 'New')).all()).toEqual([]);
    expect(db.select().from(transactions).all()).toEqual([]);

    await createDeposit(db, { ...today, minBalance: MILLION, initial, name: 'Exactly' }, TODAY);
  });
});

describe('setDepositTerms', () => {
  it('gives an existing deposit terms, so what it holds starts earning', async () => {
    const { db, card } = await setup();
    const old = db.insert(accounts).values({ name: 'Old', type: 'deposit' }).returning().get();
    db.insert(transactions)
      .values({ date: '2024-06-01', amount: MILLION, type: 'transfer', accountId: card.id, toAccountId: old.id })
      .run();

    await setDepositTerms(db, old.id, terms, TODAY);
    expect(firstAccrual(db, old.id)?.amount).toBe(JANUARY_15);
  });

  it('refuses a min_balance above what the deposit holds', async () => {
    const { db, card } = await setup();
    const old = db.insert(accounts).values({ name: 'Old', type: 'deposit' }).returning().get();
    db.insert(transactions).values({ date: '2024-06-01', amount: MILLION, type: 'transfer', accountId: card.id, toAccountId: old.id }).run();

    const today = { ...terms, openedAt: TODAY }; // no interest yet
    await expect(setDepositTerms(db, old.id, { ...today, minBalance: MILLION + 1 }, TODAY)).rejects.toMatchObject({
      reason: 'min-balance-above-balance',
    });
    expect(db.select().from(depositTerms).all()).toEqual([]);
    expect(db.select().from(transactions).where(eq(transactions.source, 'interest')).all()).toEqual([]);

    await setDepositTerms(db, old.id, { ...today, minBalance: MILLION }, TODAY);
  });

  it('refuses an account that already has terms or is not a deposit', async () => {
    const { db, card } = await setup();
    const id = await createDeposit(db, { ...terms, name: 'D' }, TODAY);
    await expect(setDepositTerms(db, id, terms, TODAY)).rejects.toThrow(/UNIQUE constraint failed/);
    await expect(setDepositTerms(db, card.id, terms, TODAY)).rejects.toThrow(/not a deposit/);
  });
});

describe('setDepositRate', () => {
  it('recomputes accruals after a backdated rate change, replacing a rate set for the same day', async () => {
    const { db, card } = await setup();
    const id = await createDeposit(db, { ...terms, name: 'D', initial: { amount: MILLION, fromAccountId: card.id } }, TODAY);

    await setDepositRate(db, id, '2025-01-15', 1200, TODAY);
    await setDepositRate(db, id, '2025-01-15', 1000, TODAY);

    expect(db.select().from(depositRates).where(eq(depositRates.accountId, id)).all()).toHaveLength(2);
    expect(firstAccrual(db, id)?.amount).toBe(1_041_096); // 14 days at 15% + 17 days at 10%
  });
});

describe('deposit queries', () => {
  it('summarises rate in force and interest accrued this month', async () => {
    const { db, card } = await setup();
    const id = await createDeposit(db, { ...terms, name: 'D', initial: { amount: MILLION, fromAccountId: card.id } }, TODAY);
    await setDepositRate(db, id, '2025-03-01', 1000, TODAY);
    const bare = db.insert(accounts).values({ name: 'Bare', type: 'deposit' }).returning().get();

    const summaries = await getDepositSummaries(db, '2025-02-20');
    expect(summaries.get(id)).toEqual({ rateBps: 1500, accruedThisMonth: JANUARY_15 });
    expect(summaries.get(bare.id)).toBeUndefined();
    expect((await getDepositSummaries(db, '2025-03-05')).get(id)?.rateBps).toBe(1000);
  });

  it('details the balance, interest accrued in total and a forecast', async () => {
    const { db, card } = await setup();
    const id = await createDeposit(db, { ...terms, name: 'D', initial: { amount: MILLION, fromAccountId: card.id } }, TODAY);

    const details = await getDepositDetails(db, id, '2025-12-01');
    const balance = (await getAccountsWithBalances(db)).find((a) => a.id === id)?.balance;
    const accrued = db
      .select()
      .from(transactions)
      .where(and(eq(transactions.accountId, id), eq(transactions.source, 'interest')))
      .all()
      .reduce((sum, t) => sum + t.amount, 0);

    expect(details).toMatchObject({ balance, accruedTotal: accrued, currentRateBps: 1500 });
    expect(details!.forecast).toBeGreaterThan(0);
    expect(await getDepositDetails(db, 999, '2025-12-01')).toBeNull();
  });

  it('forecasts December in full on the real balance, paid interest earning only when capitalized', async () => {
    const { db, card } = await setup();
    db.update(accounts).set({ openingBalance: 2 * MILLION }).where(eq(accounts.id, card.id)).run();
    const initial = { amount: MILLION, fromAccountId: card.id };
    const monthly = await createDeposit(db, { ...terms, name: 'M', initial }, TODAY);
    const none = await createDeposit(db, { ...terms, capitalization: 'none', name: 'N', initial }, TODAY);
    const paidBy = (id: number, date: string) =>
      db
        .select()
        .from(transactions)
        .where(and(eq(transactions.accountId, id), eq(transactions.source, 'interest')))
        .all()
        .filter((t) => t.date <= date)
        .reduce((sum, t) => sum + t.amount, 0);
    const december = (balance: number) => Math.round((balance * 1500 * 31) / 3_650_000);

    expect((await getDepositDetails(db, none, '2025-12-16'))!.forecast).toBe(JANUARY_15);
    expect((await getDepositDetails(db, monthly, '2025-12-16'))!.forecast).toBe(december(MILLION + paidBy(monthly, '2025-12-16')));
  });
});
