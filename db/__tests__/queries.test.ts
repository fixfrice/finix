import { createTestDb } from './helpers/testDb';
import { accounts, transactions } from '../schema';
import { getTransactionsForMonth } from '../queries';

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
