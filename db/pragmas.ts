import { sql } from 'drizzle-orm';
import type { Db } from './types';

/**
 * Connection-level settings, applied right after open by both the app and the jest test db.
 * - journal_mode = DELETE: expo-sqlite defaults to WAL, whose -wal sidecar a raw file-copy
 *   backup could miss; DELETE keeps everything in the single .db file.
 * - foreign_keys = ON: SQLite ignores REFERENCES clauses unless this is set per connection.
 */
export function applyPragmas(exec: (statement: string) => void): void {
  exec('PRAGMA journal_mode = DELETE;');
  exec('PRAGMA foreign_keys = ON;');
}

export type ForeignKeyViolation = { table: string; rowid: number; parent: string; fkid: number };

/**
 * Runs migrations with foreign keys off, turns them back on and returns every reference that
 * is broken. Drizzle rebuilds tables (create new → copy → drop old) inside its own transaction,
 * where a migration's own `PRAGMA foreign_keys=OFF` is a no-op, so the drop would otherwise
 * cascade or fail. PRAGMA foreign_keys can only change outside a transaction, hence here.
 *
 * Violations are returned, not thrown: data written before foreign keys were enabled may hold
 * them, and refusing to start would lock the user out of their own records. SQLite only
 * enforces the keys on rows written from now on.
 */
export async function migrateWithForeignKeys(db: Db, runMigrate: () => unknown): Promise<ForeignKeyViolation[]> {
  db.run(sql`PRAGMA foreign_keys = OFF`);
  try {
    await runMigrate();
    return db.all<ForeignKeyViolation>(sql`PRAGMA foreign_key_check`);
  } finally {
    db.run(sql`PRAGMA foreign_keys = ON`);
  }
}

/** One line per broken reference, e.g. "transactions #12 → accounts". */
export function describeViolations(violations: ForeignKeyViolation[]): string {
  return violations.map((v) => `${v.table} #${v.rowid} → ${v.parent}`).join('\n');
}
