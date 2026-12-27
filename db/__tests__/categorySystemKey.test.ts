import { categories, transactions } from '../schema';
import { createDbBefore, upgrade } from './helpers/testDb';
import { INTEREST_CATEGORY, INTEREST_CATEGORY_KEY } from '../interest';

const dbBeforeSystemKey = () => createDbBefore('0003_category_system_key');

const keyed = (db: Awaited<ReturnType<typeof dbBeforeSystemKey>>) =>
  db.select({ id: categories.id, systemKey: categories.systemKey }).from(categories).all().filter((c) => c.systemKey);

describe('categories.system_key migration', () => {
  it('keys the category existing accruals already use, whatever it is called now', async () => {
    const db = await dbBeforeSystemKey();
    const ids = (name: string) => db.$client.prepare(`INSERT INTO categories (name, type, is_system) VALUES (?, 'income', 1)`).run(name).lastInsertRowid;
    ids(INTEREST_CATEGORY);
    const renamed = Number(ids('Kaspi %'));
    const deposit = db.$client.prepare(`INSERT INTO accounts (name, type) VALUES ('D', 'deposit')`).run().lastInsertRowid;
    db.$client
      .prepare(`INSERT INTO transactions (date, amount, type, account_id, category_id, source, period) VALUES ('2025-02-01', 1, 'income', ?, ?, 'interest', '2025-02')`)
      .run(deposit, renamed);

    await upgrade(db);

    expect(keyed(db)).toEqual([{ id: renamed, systemKey: INTEREST_CATEGORY_KEY }]);
    expect(db.select().from(transactions).all()).toHaveLength(1);
  });

  it('keys the category by its name when nothing has accrued yet, and nothing when there is none', async () => {
    const named = await dbBeforeSystemKey();
    named.$client.prepare(`INSERT INTO categories (name, type, is_system) VALUES ('Продукты', 'expense', 1)`).run();
    const id = Number(named.$client.prepare(`INSERT INTO categories (name, type, is_system) VALUES (?, 'income', 1)`).run(INTEREST_CATEGORY).lastInsertRowid);
    await upgrade(named);
    expect(keyed(named)).toEqual([{ id, systemKey: INTEREST_CATEGORY_KEY }]);

    const fresh = await dbBeforeSystemKey();
    await upgrade(fresh);
    expect(keyed(fresh)).toEqual([]);
  });
});
