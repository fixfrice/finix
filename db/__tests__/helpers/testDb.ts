import path from 'path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from '../../schema';
import { applyPragmas, migrateWithForeignKeys } from '../../pragmas';
import type { Db } from '../../types';

export const migrationsFolder = path.join(__dirname, '../../../drizzle');

export function openTestSqlite(): Database.Database {
  const sqlite = new Database(':memory:');
  // better-sqlite3 turns foreign keys on by itself; start from SQLite's real default so the
  // tests prove applyPragmas() does it, as on the phone.
  sqlite.pragma('foreign_keys = OFF');
  applyPragmas((statement) => sqlite.exec(statement));
  return sqlite;
}

export async function createTestDb(): Promise<Db> {
  const db = drizzle(openTestSqlite(), { schema });
  await migrateWithForeignKeys(db, () => migrate(db, { migrationsFolder }));
  return db;
}
