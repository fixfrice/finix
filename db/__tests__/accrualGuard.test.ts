import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';

// Recomputing interest can lower a deposit's balance, so a write that recomputes must check the
// balance afterwards: writes do it through guardedWrite in db/writes.ts. Besides it, only the
// catch-up, which reports what it leaves below the limits, may recompute.
const ROOT = join(__dirname, '..', '..');
const SKIP = new Set(['node_modules', '.git', 'android', 'ios', 'dist', '__tests__', 'drizzle', '.expo']);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP.has(entry.name)) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const importsAccrual = (path: string) => /import\s*\{[^}]*\baccrueDeposits\b[^}]*\}\s*from/.test(readFileSync(path, 'utf8'));

describe('interest recomputation', () => {
  it('is imported only by the guarded writes and the catch-up', () => {
    const importers = sources(ROOT)
      .filter(importsAccrual)
      .map((path) => relative(ROOT, path).replace(/\\/g, '/'))
      .sort();
    expect(importers).toEqual(['db/writes.ts', 'features/deposits/catchUp.ts']);
  });
});
