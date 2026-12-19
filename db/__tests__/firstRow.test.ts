import fs from 'fs';
import path from 'path';
import { sql } from 'drizzle-orm';
import { createTestDb } from './helpers/testDb';
import { firstRow } from '../firstRow';

describe('firstRow', () => {
  it('returns the first row of a raw query', async () => {
    const db = await createTestDb();
    expect(firstRow<{ n: number }>(db, sql`SELECT 7 AS n UNION ALL SELECT 8`)).toEqual({ n: 7 });
  });

  it('returns undefined when the query has no rows', async () => {
    const db = await createTestDb();
    expect(firstRow(db, sql`SELECT 1 WHERE 0`)).toBeUndefined();
  });
});

// On the phone, drizzle's expo-sqlite driver leaves db.get(sql`…`) open on its first row, which
// keeps a read transaction on the live connection and makes a restore fail with "destination
// database is in use". better-sqlite3 resets its statements, so jest cannot reproduce that: this
// test keeps such calls out of app code instead.
describe('app code reads raw queries through firstRow', () => {
  const root = path.join(__dirname, '../..');
  const skip = new Set(['node_modules', '__tests__', 'android', 'ios', '.git', '.expo', 'drizzle']);

  function sourceFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      if (skip.has(entry.name)) return [];
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return sourceFiles(full);
      return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [full] : [];
    });
  }

  it('has no db.get(sql`…`) outside the tests', () => {
    const code = (file: string) => fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    const offenders = sourceFiles(root).filter((file) => /\.get\s*(<[^>]*>)?\s*\(\s*sql\b/.test(code(file)));
    expect(offenders.map((file) => path.relative(root, file))).toEqual([]);
  });
});
