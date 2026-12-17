import { sql } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { createTestDb, migrationsFolder } from './helpers/testDb';
import { accounts, categories, transactions } from '../schema';
import { getAccountsWithBalances, getPlanVsActual } from '../queries';

describe('in-memory test db', () => {
  it('applies every migration from drizzle/', async () => {
    const db = await createTestDb();
    const names = db
      .all<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE type IN ('table','view') ORDER BY name`)
      .map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(['accounts', 'account_balances', 'budgets', 'categories', 'transactions']));
    expect(db.all(sql`SELECT * FROM __drizzle_migrations`)).toHaveLength(readMigrationFiles({ migrationsFolder }).length);
  });

  it('runs app queries against the account_balances view', async () => {
    const db = await createTestDb();
    const [card] = db.insert(accounts).values({ name: 'Card', type: 'card', openingBalance: 10_000 }).returning().all();
    const [food] = db.insert(categories).values({ name: 'Food', type: 'expense' }).returning().all();
    db.insert(transactions)
      .values([
        { date: '2026-03-01', amount: 5_000, type: 'income', accountId: card.id },
        { date: '2026-03-02', amount: 2_000, type: 'expense', accountId: card.id, categoryId: food.id },
      ])
      .run();

    expect(await getAccountsWithBalances(db)).toEqual([expect.objectContaining({ id: card.id, balance: 13_000 })]);
    expect(await getPlanVsActual(db, '2026-03')).toEqual([
      expect.objectContaining({ categoryId: food.id, planned: 0, actual: 2_000, delta: 2_000 }),
    ]);
  });
});
