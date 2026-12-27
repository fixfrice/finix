// Runs the app's extractor and parser on the statements in fixtures/kaspi/ (never committed).
// Prints counts and pass/fail only: no names, numbers or amounts.
// Usage: node scripts/check-statement.mjs
import { readdirSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import { parseKaspiStatement, reconcile } from '../features/import/kaspi/parseStatement.ts';

const root = new URL('../', import.meta.url);
const folder = new URL('fixtures/kaspi/', root);
const source = readFileSync(new URL('features/import/pdf/extractPages.webjs', root), 'utf8');
const extractPages = vm.runInThisContext(`${source};extractPages`);

const count = (rows, test) => rows.filter(test).length;

for (const name of readdirSync(folder).filter((f) => f.toLowerCase().endsWith('.pdf'))) {
  const statement = parseKaspiStatement(await extractPages(pdfjs, new Uint8Array(readFileSync(new URL(name, folder)))));
  const { rows, unreadable } = statement;
  const mismatches = reconcile(statement);
  console.log({
    rows: rows.length,
    unreadable: unreadable.length,
    withoutDetails: count(rows, (r) => !r.details),
    operations: Object.fromEntries(Map.groupBy(rows, (r) => r.operation).entries().map(([k, v]) => [k, v.length])),
    fxDifferences: count(rows, (r) => r.isFxDifference),
    foreign: count(rows, (r) => r.original),
    refunds: count(rows, (r) => r.operation === 'Покупка' && r.amount > 0 && !r.isFxDifference),
    blocked: count(rows, (r) => r.isBlocked),
    outsidePeriod: count(rows, (r) => r.date < statement.period.start || r.date > statement.period.end),
    reconciled: mismatches.length === 0 ? 'OK' : `MISMATCH: ${mismatches.map((m) => m.label ?? 'balance').join(', ')}`,
  });
  if (mismatches.length || unreadable.length) process.exitCode = 1;
}
