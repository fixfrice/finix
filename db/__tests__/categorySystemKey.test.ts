import fs from 'fs';
import os from 'os';
import path from 'path';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from '../schema';
import { accounts, categories, transactions } from '../schema';
import { migrateWithForeignKeys } from '../pragmas';
import { migrationsFolder, openTestSqlite } from './helpers/testDb';
import { INTEREST_CATEGORY, INTEREST_CATEGORY_KEY } from '../interest';

/** The migrations folder as it was before `tag`, to reach a database from an older app version. */
function folderBefore(tag: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fnix-migrations-'));
  fs.mkdirSync(path.join(dir, 'meta'));
  const journal = JSON.parse(fs.readFileSync(path.join(migrationsFolder, 'meta', '_journal.json'), 'utf8'));
  journal.entries = journal.entries.slice(0, journal.entries.findIndex((e: { tag: string }) => e.tag === tag));
  fs.writeFileSync(path.join(dir, 'meta', '_journal.json'), JSON.stringify(journal));
  for (const { tag: t } of journal.entries) fs.copyFileSync(path.join(migrationsFolder, `${t}.sql`), path.join(dir, `${t}.sql`));
  return dir;
}

async function dbBeforeSystemKey() {
  const db = drizzle(openTestSqlite(), { schema });
  const folder = folderBefore('0003_category_system_key');
  await migrateWithForeignKeys(db, () => migrate(db, { migrationsFolder: folder }));
  fs.rmSync(folder, { recursive: true });
  return db;
}

const upgrade = (db: Awaited<ReturnType<typeof dbBeforeSystemKey>>) =>
  migrateWithForeignKeys(db, () => migrate(db, { migrationsFolder }));

const keyed = (db: Awaited<ReturnType<typeof dbBeforeSystemKey>>) =>
  db.select({ id: categories.id, systemKey: categories.systemKey }).from(categories).all().filter((c) => c.systemKey);

describe('categories.system_key migration', () => {
  it('keys the category existing accruals already use, whatever it is called now', async () => {
    const db = await dbBeforeSystemKey();
    const ids = (name: string) => db.$client.prepare(`INSERT INTO categories (name, type, is_system) VALUES (?, 'income', 1)`).run(name).lastInsertRowid;
    ids(INTEREST_CATEGORY);
    const renamed = Number(ids('Kaspi %'));
    const { id: deposit } = db.insert(accounts).values({ name: 'D', type: 'deposit' }).returning().get();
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
