import { is, sql } from 'drizzle-orm';
import { SQLiteTable, SQLiteView, getTableConfig, getViewConfig } from 'drizzle-orm/sqlite-core';
import * as schema from './schema';
import type { Db } from './types';
import { firstRow } from './firstRow';

/** Every table and view declared in db/schema.ts — the list migrations must have created. */
export function expectedSchemaObjects(): string[] {
  return Object.values(schema)
    .flatMap((x) => (is(x, SQLiteTable) ? [getTableConfig(x).name] : is(x, SQLiteView) ? [getViewConfig(x).name] : []))
    .sort();
}

export function missingSchemaObjects(db: Db): string[] {
  const existing = new Set(
    db.all<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE type IN ('table', 'view')`).map((r) => r.name)
  );
  return expectedSchemaObjects().filter((name) => !existing.has(name));
}

/** Schema objects migrations failed to create, and how many migrations are recorded as applied. */
export function migrationStatus(db: Db): { missing: string[]; applied: number } {
  const hasJournal = firstRow(db, sql`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'`);
  const applied = hasJournal ? (firstRow<{ n: number }>(db, sql`SELECT COUNT(*) AS n FROM __drizzle_migrations`)?.n ?? 0) : 0;
  return { missing: missingSchemaObjects(db), applied };
}
