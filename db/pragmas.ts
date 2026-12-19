import { sql } from 'drizzle-orm';
import type { Db } from './types';
import { firstRow } from './firstRow';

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
 * With foreign keys on, only a migration or a restored file can bring in a broken reference, so
 * the full-table check runs only when the migration count differs from the one last checked
 * clean (kept in PRAGMA user_version; 0 on databases from before foreign keys) or on `force`.
 * Violations are returned, not thrown: refusing to start would lock the user out of their own
 * records. While any remain, user_version is not advanced, so every launch reports them again.
 */
export async function migrateWithForeignKeys(
  db: Db,
  runMigrate: () => unknown,
  { force = false }: { force?: boolean } = {}
): Promise<ForeignKeyViolation[]> {
  db.run(sql`PRAGMA foreign_keys = OFF`);
  try {
    await runMigrate();
    const migrations = firstRow<{ n: number }>(db, sql`SELECT COUNT(*) AS n FROM __drizzle_migrations`)?.n ?? 0;
    const checked = firstRow<{ user_version: number }>(db, sql`PRAGMA user_version`)?.user_version;
    if (!force && checked === migrations) return [];

    const violations = db.all<ForeignKeyViolation>(sql`PRAGMA foreign_key_check`);
    if (violations.length === 0) db.run(sql.raw(`PRAGMA user_version = ${migrations}`));
    return violations;
  } finally {
    db.run(sql`PRAGMA foreign_keys = ON`);
  }
}

/** One line per broken reference, e.g. "transactions #12 → accounts". */
export function describeViolations(violations: ForeignKeyViolation[]): string {
  return violations.map((v) => `${v.table} #${v.rowid} → ${v.parent}`).join('\n');
}
