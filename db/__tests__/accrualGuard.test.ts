import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';

// Recomputing interest can lower a deposit's balance, so every write that recomputes must check
// the balance afterwards. The only way to get both is guardedWrite in db/writes.ts.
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

const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const calls = (text: string) => text.match(/\baccrueDeposits\(/g)?.length ?? 0;

describe('interest recomputation on write', () => {
  const callers = Object.fromEntries(
    sources(ROOT)
      .map((path) => [relative(ROOT, path).replace(/\\/g, '/'), calls(read(path))] as const)
      .filter(([, count]) => count > 0)
  );

  it('happens only in guardedWrite, in the definition and in the catch-up that reports violations', () => {
    expect(callers).toEqual({ 'db/interest.ts': 1, 'db/writes.ts': 1, 'features/deposits/catchUp.ts': 1 });
  });

  it('is followed by the balance check inside guardedWrite', () => {
    const writes = read(join(ROOT, 'db', 'writes.ts'));
    const start = writes.indexOf('function guardedWrite(');
    const body = writes.slice(start, writes.indexOf('\n}\n', start));
    expect(calls(body)).toBe(1);
    expect(body.indexOf('accrueDeposits(')).toBeLessThan(body.indexOf('balanceOf(tx, accountId);\n    if (after'));
  });
});
