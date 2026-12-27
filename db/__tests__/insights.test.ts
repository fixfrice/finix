import { createTestDb } from './helpers/testDb';
import { accounts, recurringExpenses, transactions } from '../schema';
import { getGrowingCategories, getMonthForecast, getObligations, getSubscriptions, getTransactionsForMonth } from '../queries';
import { createCategory, createRecurring, payRecurring, setDepositTerms, updateRecurring, upsertBudget } from '../writes';

const TODAY = '2026-12-28';

async function setup() {
  const db = await createTestDb();
  const add = (name: string, type: 'card' | 'cash' | 'deposit', openingBalance = 0) =>
    db.insert(accounts).values({ name, type, openingBalance }).returning().get().id;
  const card = add('Card', 'card', 1_000_000_00);
  const cash = add('Cash', 'cash');
  const { id: fun } = await createCategory(db, { name: 'Fun', type: 'expense' });
  const spend = (date: string, amount: number, change: Partial<typeof transactions.$inferInsert> = {}) =>
    db.insert(transactions).values({ date, amount, type: 'expense', accountId: card, categoryId: fun, ...change }).returning().get().id;
  const monthly = (note: string, amount: number, dates = ['2026-10-20', '2026-11-20', '2026-12-20']) =>
    dates.map((date) => spend(date, amount, { note, source: 'import' }));
  return { db, card, cash, fun, add, spend, monthly };
}

describe('getSubscriptions', () => {
  it('finds a monthly expense and leaves out transfers and what the app wrote itself', async () => {
    const { db, card, cash, spend, monthly } = await setup();
    monthly('Netflix', 3_000_00);
    for (const date of ['2026-10-05', '2026-11-05', '2026-12-05']) {
      spend(date, 500_00, { note: 'Transfer', type: 'transfer', categoryId: null, toAccountId: cash });
      spend(date, 700_00, { note: 'Fee', source: 'interest_loss', accountId: card });
    }
    expect((await getSubscriptions(db, TODAY)).map((s) => [s.name, s.yearly])).toEqual([['Netflix', 36_000_00]]);
  });

  it('comes back when its template is archived', async () => {
    const { db, card, fun, monthly } = await setup();
    monthly('Netflix', 3_000_00);
    const id = await createRecurring(db, { name: 'Films', amount: 3_000_00, dayOfMonth: 20, accountId: card, categoryId: fun });
    expect(await getSubscriptions(db, TODAY)).toEqual([]);
    await updateRecurring(db, id, { isArchived: true });
    expect(await getSubscriptions(db, TODAY)).toHaveLength(1);
  });
});

describe('making a subscription mandatory', () => {
  it('links its payments, so it leaves the list and this month is already paid', async () => {
    const { db, card, fun, monthly } = await setup();
    const payments = monthly('Netflix', 3_000_00);
    monthly('Spotify', 3_100_00);
    const id = await createRecurring(db, { name: 'Films', amount: 3_000_00, dayOfMonth: 20, accountId: card, categoryId: fun }, payments);

    // The other one costs about the same in the same category and still stays.
    expect((await getSubscriptions(db, TODAY)).map((s) => s.name)).toEqual(['Spotify']);
    for (const month of ['2026-10', '2026-12']) {
      expect(await getObligations(db, month)).toEqual([expect.objectContaining({ id, paidAmount: 3_000_00 })]);
    }
  });

  it('keeps one payment of a month that has two', async () => {
    const { db, card, fun, monthly } = await setup();
    const payments = monthly('Gym', 9_000_00, ['2026-10-01', '2026-10-31', '2026-11-30', '2026-12-28']);
    await createRecurring(db, { name: 'Gym', amount: 9_000_00, dayOfMonth: 28, accountId: card, categoryId: fun }, payments);
    expect((await getObligations(db, '2026-10')).map((o) => o.paidAmount)).toEqual([9_000_00]);
    expect(await getSubscriptions(db, TODAY)).toEqual([]);
  });
});

describe('getGrowingCategories', () => {
  it('sums expenses by month: a refund lowers them, a transfer is not one', async () => {
    const { db, cash, fun, spend } = await setup();
    for (const month of ['2026-09', '2026-10', '2026-11']) spend(`${month}-03`, 1000);
    spend('2026-12-01', 2000);
    spend('2026-12-02', -500);
    spend('2026-12-03', 9000, { type: 'transfer', categoryId: null, toAccountId: cash });
    expect(await getGrowingCategories(db, '2026-12')).toEqual([
      { categoryId: fun, current: 1500, average: 1000, increase: 500, percent: 50 },
    ]);
  });
});

describe('getMonthForecast', () => {
  const DAY = '2026-11-10';

  it('follows a new expense and leaves transfers out', async () => {
    const { db, cash, fun, spend } = await setup();
    await upsertBudget(db, fun, '2026-11', 2500_00);
    expect(await getMonthForecast(db, DAY)).toMatchObject({ left: 1_000_000_00, projected: 0, over: [] });
    spend('2026-11-09', 1000_00);
    spend('2026-11-09', 5000_00, { type: 'transfer', categoryId: null, toAccountId: cash });
    // 1000 spent, 2000 to come at 100 a day.
    expect(await getMonthForecast(db, DAY)).toMatchObject({
      left: 997_000_00,
      projected: 3000_00,
      over: [{ categoryId: fun, amount: 500_00 }],
    });
  });

  it('ends the same whether a mandatory payment is paid or still ahead', async () => {
    const { db, card, fun } = await setup();
    const id = await createRecurring(db, { name: 'Rent', amount: 200_000_00, dayOfMonth: 5, accountId: card, categoryId: fun });
    db.update(recurringExpenses).set({ createdAt: '2026-10-01 12:00:00' }).run();
    expect(await getMonthForecast(db, DAY)).toMatchObject({ left: 800_000_00, spent: 0, projected: 200_000_00 });
    await payRecurring(db, id, '2026-11', DAY);
    expect(await getMonthForecast(db, DAY)).toMatchObject({ left: 800_000_00, spent: 200_000_00, projected: 200_000_00 });
  });

  it('does not count money locked in a deposit', async () => {
    const { db, add } = await setup();
    const id = add('Locked', 'deposit', 5_000_000_00);
    await setDepositTerms(db, id, { openedAt: '2026-11-01', capitalization: 'monthly', accrualDay: 1, canWithdraw: false, annualRateBps: 1000 }, DAY);
    expect((await getMonthForecast(db, DAY))?.left).toBe(1_000_000_00);
  });
});

it('getTransactionsForMonth filters by category', async () => {
  const { db, fun, spend } = await setup();
  const id = spend('2026-12-01', 100);
  spend('2026-12-01', 200, { categoryId: null });
  expect((await getTransactionsForMonth(db, { month: '2026-12', categoryId: fun })).map((t) => t.id)).toEqual([id]);
});
