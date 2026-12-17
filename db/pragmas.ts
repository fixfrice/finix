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

export class ForeignKeyViolationError extends Error {
  violations: ForeignKeyViolation[];

  constructor(violations: ForeignKeyViolation[]) {
    super(`Foreign key violations: ${violations.map((v) => `${v.table}#${v.rowid} → ${v.parent}`).join(', ')}`);
    this.name = 'ForeignKeyViolationError';
    this.violations = violations;
  }
}

/**
 * Runs migrations with foreign keys off, then re-checks every reference before turning them
 * back on. Drizzle rebuilds tables (create new → copy → drop old) inside its own transaction,
 * where a migration's own `PRAGMA foreign_keys=OFF` is a no-op, so the drop would otherwise
 * cascade or fail. PRAGMA foreign_keys can only change outside a transaction, hence here.
 */
export async function migrateWithForeignKeys(db: Db, runMigrate: () => unknown): Promise<void> {
  db.run(sql`PRAGMA foreign_keys = OFF`);
  try {
    await runMigrate();
    const violations = db.all<ForeignKeyViolation>(sql`PRAGMA foreign_key_check`);
    if (violations.length > 0) throw new ForeignKeyViolationError(violations);
  } finally {
    db.run(sql`PRAGMA foreign_keys = ON`);
  }
}
