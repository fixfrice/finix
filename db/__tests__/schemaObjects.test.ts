import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { createTestDb, migrationsFolder, openTestSqlite } from './helpers/testDb';
import { expectedSchemaObjects, migrationStatus, missingSchemaObjects } from '../schemaObjects';

describe('schema objects', () => {
  it('derives every table and view from the Drizzle schema', () => {
    expect(expectedSchemaObjects()).toEqual([
      'account_balances',
      'accounts',
      'budgets',
      'categories',
      'deposit_rates',
      'deposit_terms',
      'import_batches',
      'merchant_rules',
      'recurring_expenses',
      'recurring_payments',
      'savings_goals',
      'savings_settings',
      'sheets_settings',
      'transactions',
    ]);
  });

  it('finds nothing missing after migrations', async () => {
    expect(missingSchemaObjects(await createTestDb())).toEqual([]);
  });

  it('reports a table that migrations did not create', async () => {
    const db = await createTestDb();
    db.run(sql`DROP TABLE budgets`);
    expect(missingSchemaObjects(db)).toEqual(['budgets']);
  });
});

describe('migrationStatus', () => {
  it('reports everything missing and nothing applied on an unmigrated database', () => {
    expect(migrationStatus(drizzle(openTestSqlite()))).toEqual({ missing: expectedSchemaObjects(), applied: 0 });
  });

  it('reports nothing missing and every migration applied after migrations', async () => {
    expect(migrationStatus(await createTestDb())).toEqual({
      missing: [],
      applied: readMigrationFiles({ migrationsFolder }).length,
    });
  });
});
