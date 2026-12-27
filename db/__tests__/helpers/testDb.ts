import fs from 'fs';
import os from 'os';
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

/** The migrations folder as it was before `tag`. */
function folderBefore(tag: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fnix-migrations-'));
  fs.mkdirSync(path.join(dir, 'meta'));
  const journal = JSON.parse(fs.readFileSync(path.join(migrationsFolder, 'meta', '_journal.json'), 'utf8'));
  journal.entries = journal.entries.slice(0, journal.entries.findIndex((e: { tag: string }) => e.tag === tag));
  fs.writeFileSync(path.join(dir, 'meta', '_journal.json'), JSON.stringify(journal));
  for (const { tag: t } of journal.entries) fs.copyFileSync(path.join(migrationsFolder, `${t}.sql`), path.join(dir, `${t}.sql`));
  return dir;
}

/** A database as an older app version left it: every migration before `tag` applied. */
export async function createDbBefore(tag: string) {
  const db = drizzle(openTestSqlite(), { schema });
  const folder = folderBefore(tag);
  await migrateWithForeignKeys(db, () => migrate(db, { migrationsFolder: folder }));
  fs.rmSync(folder, { recursive: true });
  return db;
}

export const upgrade = (db: Awaited<ReturnType<typeof createDbBefore>>) =>
  migrateWithForeignKeys(db, () => migrate(db, { migrationsFolder }));
