import { createTestDb } from './helpers/testDb';
import { accounts, transactions } from '../schema';
import { getMonthTotals, getNetWorth, getNetWorthAtMonthEnds, getTransactionsForMonth } from '../queries';

describe('getNetWorthAtMonthEnds', () => {
  it('rolls the live accounts forward month by month and ignores archived ones', async () => {
    const db = await createTestDb();
    const [card, cash, old] = db
      .insert(accounts)
      .values([
        { name: 'Card', type: 'card', openingBalance: 10_000 },
        { name: 'Cash', type: 'cash' },
        { name: 'Old', type: 'cash', openingBalance: 500, isArchived: true },
      ])
      .returning()
      .all();
    db.insert(transactions)
      .values([
        { date: '2026-01-10', amount: 3_000, type: 'income', accountId: card.id },
        { date: '2026-02-05', amount: 1_000, type: 'expense', accountId: cash.id },
        { date: '2026-02-06', amount: 2_000, type: 'transfer', accountId: card.id, toAccountId: cash.id },
        { date: '2026-03-01', amount: 400, type: 'transfer', accountId: old.id, toAccountId: card.id },
        { date: '2026-03-02', amount: 100, type: 'expense', accountId: old.id },
      ])
      .run();

    expect(await getNetWorthAtMonthEnds(db, ['2025-12', '2026-01', '2026-02', '2026-03', '2026-04'])).toEqual([
      10_000, 13_000, 12_000, 12_400, 12_400,
    ]);
    expect((await getNetWorthAtMonthEnds(db, ['2026-04']))[0]).toBe(await getNetWorth(db));
  });
});

describe('getMonthTotals', () => {
  it('sums income and expense of the month on live accounts, interest in, transfers out', async () => {
    const db = await createTestDb();
    const [card, deposit, old] = db
      .insert(accounts)
      .values([
        { name: 'Card', type: 'card', openingBalance: 50_000 },
        { name: 'Deposit', type: 'deposit' },
        { name: 'Old', type: 'cash', openingBalance: 1_000, isArchived: true },
      ])
      .returning()
      .all();
    db.insert(transactions)
      .values([
        { date: '2026-03-01', amount: 20_000, type: 'income', accountId: card.id },
        { date: '2026-03-31', amount: 7_000, type: 'expense', accountId: card.id },
        // A top-up and a withdrawal of the deposit: money moves, nothing is earned or spent.
        { date: '2026-03-05', amount: 30_000, type: 'transfer', accountId: card.id, toAccountId: deposit.id },
        { date: '2026-03-20', amount: 5_000, type: 'transfer', accountId: deposit.id, toAccountId: card.id },
        { date: '2026-03-31', amount: 312, type: 'income', accountId: deposit.id, source: 'interest', period: '2026-03' },
        // The archived account is outside the balance, so outside the totals too.
        { date: '2026-03-10', amount: 900, type: 'expense', accountId: old.id },
        // Neighbouring months.
        { date: '2026-02-28', amount: 4_000, type: 'expense', accountId: card.id },
        { date: '2026-04-01', amount: 6_000, type: 'income', accountId: card.id },
      ])
      .run();

    const totals = await getMonthTotals(db, '2026-03');
    expect(totals).toEqual({ income: 20_312, expense: 7_000 });

    // With no transfer across the archived line, the card's balance change is exactly income − expense.
    const [feb, mar] = await getNetWorthAtMonthEnds(db, ['2026-02', '2026-03']);
    expect(mar - feb).toBe(totals.income - totals.expense);
  });

  it('is zero for a month without transactions', async () => {
    const db = await createTestDb();
    expect(await getMonthTotals(db, '2026-03')).toEqual({ income: 0, expense: 0 });
  });
});

describe('getTransactionsForMonth', () => {
  it('filters an account by both outgoing and incoming transfers', async () => {
    const db = await createTestDb();
    const [card, deposit, cash] = db
      .insert(accounts)
      .values([
        { name: 'Card', type: 'card' },
        { name: 'Deposit', type: 'deposit' },
        { name: 'Cash', type: 'cash' },
      ])
      .returning()
      .all();
    db.insert(transactions)
      .values([
        { date: '2026-03-01', amount: 1_000, type: 'transfer', accountId: card.id, toAccountId: deposit.id },
        { date: '2026-03-02', amount: 200, type: 'transfer', accountId: deposit.id, toAccountId: cash.id },
        { date: '2026-03-03', amount: 50, type: 'income', accountId: cash.id },
      ])
      .run();

    const amounts = async (accountId: number) =>
      (await getTransactionsForMonth(db, { month: '2026-03', accountId })).map((t) => t.amount);

    expect(await amounts(deposit.id)).toEqual([200, 1_000]);
    expect(await amounts(card.id)).toEqual([1_000]);
    expect(await amounts(cash.id)).toEqual([50, 200]);
  });
});
