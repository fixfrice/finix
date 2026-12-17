import { sql } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { createTestDb, migrationsFolder, openTestSqlite } from './helpers/testDb';
import { transactions } from '../schema';
import { describeViolations, migrateWithForeignKeys } from '../pragmas';
import type { Db } from '../types';

const foreignKeysOn = (db: Db) => db.get<{ foreign_keys: number }>(sql`PRAGMA foreign_keys`)?.foreign_keys;
const userVersion = (db: Db) => db.get<{ user_version: number }>(sql`PRAGMA user_version`)?.user_version;
const migrationCount = readMigrationFiles({ migrationsFolder }).length;
const noMigration = () => {};

function insertOrphan(db: Db) {
  db.run(sql`PRAGMA foreign_keys = OFF`);
  db.insert(transactions).values({ date: '2026-03-01', amount: 1, type: 'income', accountId: 999 }).run();
  db.run(sql`PRAGMA foreign_keys = ON`);
}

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
});

describe('migrateWithForeignKeys', () => {
  it('marks a clean database as checked at the current migration count', async () => {
    expect(userVersion(await createTestDb())).toBe(migrationCount);
  });

  it('skips the check when no migration ran since the last clean check', async () => {
    const db = await createTestDb();
    insertOrphan(db);
    expect(await migrateWithForeignKeys(db, noMigration)).toEqual([]);
  });

  it('checks a restored file even when its migrations are current', async () => {
    const db = await createTestDb();
    insertOrphan(db);
    expect(describeViolations(await migrateWithForeignKeys(db, noMigration, { force: true }))).toBe(
      'transactions #1 → accounts'
    );
  });

  it('reports violations in a database from before foreign keys, keeps the rows and checks again next launch', async () => {
    const db = await createTestDb();
    insertOrphan(db);
    db.run(sql`PRAGMA user_version = 0`);

    expect(await migrateWithForeignKeys(db, noMigration)).toHaveLength(1);
    expect(db.select().from(transactions).all()).toHaveLength(1);
    expect(foreignKeysOn(db)).toBe(1);
    expect(userVersion(db)).toBe(0);
    expect(await migrateWithForeignKeys(db, noMigration)).toHaveLength(1);
  });

  it('leaves foreign keys on when the migration throws', async () => {
    const db = await createTestDb();
    await expect(
      migrateWithForeignKeys(db, () => {
        throw new Error('boom');
      })
    ).rejects.toThrow('boom');
    expect(foreignKeysOn(db)).toBe(1);
  });
});
