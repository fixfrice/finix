import path from 'path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from '../../schema';
import type { Db } from '../../types';

const migrationsFolder = path.join(__dirname, '../../../drizzle');

export function createTestDb(): Db {
  const db = drizzle(new Database(':memory:'), { schema });
  migrate(db, { migrationsFolder });
  return db;
}
