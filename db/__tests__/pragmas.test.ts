import { sql } from 'drizzle-orm';
import { createTestDb, openTestSqlite } from './helpers/testDb';
import { transactions } from '../schema';
import { describeViolations, migrateWithForeignKeys } from '../pragmas';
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

  it('migrateWithForeignKeys reports nothing on clean data', async () => {
    const db = await createTestDb();
    expect(await migrateWithForeignKeys(db, () => {})).toEqual([]);
  });

  it('migrateWithForeignKeys reports violations, keeps the rows and leaves foreign keys on', async () => {
    const db = await createTestDb();
    db.run(sql`PRAGMA foreign_keys = OFF`);
    db.insert(transactions).values({ date: '2026-03-01', amount: 1, type: 'income', accountId: 999 }).run();

    const violations = await migrateWithForeignKeys(db, () => {});

    expect(describeViolations(violations)).toBe('transactions #1 → accounts');
    expect(db.select().from(transactions).all()).toHaveLength(1);
    expect(foreignKeysOn(db)).toBe(1);
  });

  it('migrateWithForeignKeys leaves foreign keys on when the migration throws', async () => {
    const db = await createTestDb();
    await expect(
      migrateWithForeignKeys(db, () => {
        throw new Error('boom');
      })
    ).rejects.toThrow('boom');
    expect(foreignKeysOn(db)).toBe(1);
  });
});
