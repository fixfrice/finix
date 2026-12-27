import { eq } from 'drizzle-orm';
import { createTestDb } from '../../../db/__tests__/helpers/testDb';
import { accounts, budgets, categories, transactions } from '../../../db/schema';
import type { Db } from '../../../db/types';
import { hashText } from '../../../lib/hash';
import { buildSheets } from '../snapshot';

function seed(db: Db) {
  db.insert(accounts)
    .values([
      { id: 1, name: 'Карта', type: 'card', openingBalance: 1_000_050 },
      { id: 2, name: 'Вклад', type: 'deposit' },
      { id: 3, name: 'Старый', type: 'cash', isArchived: true },
    ])
    .run();
  db.insert(categories)
    .values([
      { id: 101, name: 'Еда', type: 'expense' },
      { id: 102, name: 'Кафе', type: 'expense' },
    ])
    .run();
  db.insert(transactions)
    .values([
      { id: 1, date: '2026-12-01', amount: 150_025, type: 'expense', accountId: 1, categoryId: 101, isUnplanned: true, note: '=1+1' },
      { id: 2, date: '2026-12-02', amount: 200_000, type: 'transfer', accountId: 1, toAccountId: 2 },
      { id: 3, date: '2026-11-30', amount: 500, type: 'expense', accountId: 3, categoryId: 101 },
    ])
    .run();
  db.insert(budgets)
    .values([
      { categoryId: 101, month: '2026-12', plannedAmount: 100_000 },
      { categoryId: 102, month: '2026-12', plannedAmount: 5_000 },
    ])
    .run();
}

describe('buildSheets', () => {
  it('writes transactions newest first, with names instead of ids and amounts in tenge', async () => {
    const db = await createTestDb();
    seed(db);
    expect(buildSheets(db)[0].rows).toEqual([
      [2, '2026-12-02', 'Перевод', 2000, 'Карта', 'Вклад', '', '', '', 'Вручную'],
      [1, '2026-12-01', 'Расход', 1500.25, 'Карта', '', 'Еда', 'Да', '=1+1', 'Вручную'],
      [3, '2026-11-30', 'Расход', 5, 'Старый', '', 'Еда', '', '', 'Вручную'],
    ]);
  });

  it('writes every account with its balance, archived ones included', async () => {
    const db = await createTestDb();
    seed(db);
    expect(buildSheets(db)[1].rows).toEqual([
      [1, 'Карта', 'Карта', 10000.5, 6500.25, ''],
      [2, 'Вклад', 'Вклад', 0, 2000, ''],
      [3, 'Старый', 'Наличные', 0, -5, 'Да'],
    ]);
  });

  it("compares each budget with its own month's expenses", async () => {
    const db = await createTestDb();
    seed(db);
    expect(buildSheets(db)[2].rows).toEqual([
      ['2026-12', 'Еда', 1000, 1500.25, 500.25],
      ['2026-12', 'Кафе', 50, 0, -50],
    ]);
  });

  it('keeps headers and matching formats when there is no data', async () => {
    const sheets = buildSheets(await createTestDb());
    expect(sheets.map((s) => s.name)).toEqual(['Транзакции', 'Счета', 'Бюджеты']);
    for (const s of sheets) {
      expect(s.rows).toEqual([]);
      expect(s.formats).toHaveLength(s.header.length);
    }
  });

  it('hashes the same data the same and a renamed category differently', async () => {
    const db = await createTestDb();
    seed(db);
    const hash = () => hashText(JSON.stringify(buildSheets(db)));
    const before = hash();
    expect(hash()).toBe(before);
    db.update(categories).set({ name: 'Продукты' }).where(eq(categories.id, 101)).run();
    expect(hash()).not.toBe(before);
  });
});
