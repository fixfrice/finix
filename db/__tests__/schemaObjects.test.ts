import { sql } from 'drizzle-orm';
import { createTestDb } from './helpers/testDb';
import { expectedSchemaObjects, missingSchemaObjects } from '../schemaObjects';

describe('schema objects', () => {
  it('derives every table and view from the Drizzle schema', () => {
    expect(expectedSchemaObjects()).toEqual(['account_balances', 'accounts', 'budgets', 'categories', 'transactions']);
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
