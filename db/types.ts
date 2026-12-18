import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import type * as schema from './schema';

// Both drivers are 'sync' SQLite databases: expo-sqlite in the app, better-sqlite3 in jest.
export type Db = BaseSQLiteDatabase<'sync', unknown, typeof schema>;
