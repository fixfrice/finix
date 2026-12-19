import type { SQL } from 'drizzle-orm';
import type { Db } from './types';

/**
 * The first row of a raw SQL query. Use it instead of db.get(sql`…`), which must not run on the
 * app's connection: drizzle's expo-sqlite driver runs it with a single sqlite3_step and never
 * resets or finalizes the statement. A query that returns a row then stays open and keeps a read
 * transaction on the connection until the garbage collector happens to free the statement. While
 * that read is open, the connection cannot be the destination of backupDatabaseSync ("destination
 * database is in use"), and that is how a restore writes a backup into the live database.
 * all() steps to the end, which ends the read.
 */
export function firstRow<T>(db: Db, query: SQL): T | undefined {
  return db.all<T>(query)[0];
}
