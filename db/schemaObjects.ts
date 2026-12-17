import { is, sql } from 'drizzle-orm';
import { SQLiteTable, SQLiteView, getTableConfig, getViewConfig } from 'drizzle-orm/sqlite-core';
import * as schema from './schema';
import type { Db } from './types';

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
