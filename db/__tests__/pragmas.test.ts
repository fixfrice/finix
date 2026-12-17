import { sql } from 'drizzle-orm';
import { createTestDb, openTestSqlite } from './helpers/testDb';
import { transactions } from '../schema';
import { migrateWithForeignKeys, ForeignKeyViolationError } from '../pragmas';
import type { Db } from '../types';

const foreignKeysOn = (db: Db) => db.get<{ foreign_keys: number }>(sql`PRAGMA foreign_keys`)?.foreign_keys;

describe('foreign keys', () => {
  it('applyPragmas turns them on for a fresh connection', () => {
    expect(openTestSqlite().pragma('foreign_keys', { simple: true })).toBe(1);
  });

  it('rejects a transaction pointing at a missing account', async () => {
    const db = await createTestDb();
    expect(() =>
      db.insert(transactions).values({ date: '2026-03-01', amount: 1, type: 'income', accountId: 999 }).run()
    ).toThrow(/FOREIGN KEY constraint failed/);
  });

  it('migrateWithForeignKeys fails on violations and leaves foreign keys on', async () => {
    const db = await createTestDb();
    db.run(sql`PRAGMA foreign_keys = OFF`);
    db.insert(transactions).values({ date: '2026-03-01', amount: 1, type: 'income', accountId: 999 }).run();

    await expect(migrateWithForeignKeys(db, () => {})).rejects.toBeInstanceOf(ForeignKeyViolationError);
    expect(foreignKeysOn(db)).toBe(1);
  });
});
