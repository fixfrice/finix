import {
  assign,
  filingQueue,
  merchantKey,
  planImport,
  postpone,
  reviewImport,
  toSaveInput,
  updateRow,
  type ImportContext,
} from '../plan';
import type { StatementRow } from '../kaspi/parseStatement';

const CARD = 1;
const FOOD = { type: 'expense' as const, categoryId: 10 };
const FUN = { type: 'expense' as const, categoryId: 11 };

const row = (over: Partial<StatementRow>): StatementRow => ({
  date: '2026-03-10',
  amount: -1_000,
  operation: 'Покупка',
  details: 'Shop',
  isBlocked: false,
  isFxDifference: false,
  original: null,
  ...over,
});
const context = (over: Partial<ImportContext> = {}): ImportContext => ({
  imported: new Map(),
  candidates: [],
  rules: new Map(),
  unpaid: [],
  ...over,
});
const plan = (rows: StatementRow[], over?: Partial<ImportContext>) => planImport(rows, CARD, context(over));

describe('merchantKey', () => {
  it('sees one merchant behind different spellings', () => {
    expect(merchantKey('PinDuoDuo')).toBe(merchantKey('PINDUODUO.com'));
    expect(merchantKey('Магазин  «Пример»')).toBe(merchantKey('магазин пример'));
    expect(merchantKey('Shop 1')).not.toBe(merchantKey('Shop 2'));
  });
});

describe('import hash', () => {
  const hashes = (rows: StatementRow[], account = CARD) => planImport(rows, account, context()).rows.map((r) => r.hash);

  it('numbers identical rows of a day, the same way every time', () => {
    const [a, b] = hashes([row({}), row({})]);
    expect(a).not.toBe(b);
    expect(hashes([row({}), row({ date: '2026-03-11' }), row({})])).toEqual([a, expect.any(String), b]);
  });

  it('a blocked row does not shift the settled ones', () => {
    const [settled] = hashes([row({})]);
    expect(hashes([row({ isBlocked: true }), row({})])[1]).toBe(settled);
  });

  it('differs by account', () => {
    expect(hashes([row({})], 1)).not.toEqual(hashes([row({})], 2));
  });
});

describe('recognising entered transactions', () => {
  const candidate = (id: number, date: string, effect = -1_000) => ({ id, date, effect, target: FOOD });
  const matched = (rows: StatementRow[], candidates: ImportContext['candidates']) =>
    plan(rows, { candidates }).rows.map((r) => r.known?.transactionId ?? null);

  it('accepts the same signed amount within a day', () => {
    expect(matched([row({})], [candidate(5, '2026-03-11')])).toEqual([5]);
    expect(matched([row({})], [candidate(5, '2026-03-12')])).toEqual([null]);
    expect(matched([row({})], [candidate(5, '2026-03-10', 1_000)])).toEqual([null]);
  });

  it('uses a transaction once and prefers the same day', () => {
    expect(matched([row({ date: '2026-03-11' }), row({})], [candidate(5, '2026-03-10')])).toEqual([null, 5]);
    expect(matched([row({}), row({})], [candidate(5, '2026-03-10')])).toEqual([5, null]);
  });

  it('leaves blocked rows for the statement where they are settled', () => {
    expect(matched([row({ isBlocked: true })], [candidate(5, '2026-03-10')])).toEqual([null]);
  });

  it('can be overruled', () => {
    const base = assign(plan([row({})], { candidates: [candidate(5, '2026-03-10')] }), 0, FUN, false);
    expect(reviewImport(base, [])[0]).toMatchObject({ group: 'entered', willSave: false });
    expect(reviewImport(updateRow(base, 0, { asNew: true }), [])[0]).toMatchObject({ group: 'new', willSave: true, target: FUN });
  });
});

describe('filing', () => {
  const rows = [row({ details: 'Rare' }), row({}), row({ details: 'SHOP.com' }), row({ details: 'Shop', amount: 700 })];

  it('asks once per merchant, the most frequent first; a refund counts as its merchant', () => {
    const queue = filingQueue(reviewImport(plan(rows), []));
    expect(queue.map((q) => [q.row.key, q.count])).toEqual([['shop', 3], ['rare', 1]]);
  });

  it('remembering files the merchant at once and is saved as a rule', () => {
    const next = assign(plan(rows), 1, FOOD, true);
    const reviewed = reviewImport(next, []);
    expect(reviewed.map((r) => r.target)).toEqual([null, FOOD, FOOD, FOOD]);
    const input = toSaveInput(reviewed, next.learned, { accountId: CARD, fileName: 'x', period: { start: '', end: '' } });
    expect(input.rules).toEqual([{ merchantKey: 'shop', direction: 'out', type: 'expense', categoryId: 10, toAccountId: null }]);
    // The refund lowers the spending.
    expect(input.rows.map((r) => r.amount)).toEqual([1_000, 1_000, -700]);
  });

  it('without remembering files one row, and a later rule does not override it', () => {
    const one = assign(plan(rows), 1, FUN, false);
    expect(one.learned.size).toBe(0);
    expect(reviewImport(assign(one, 2, FOOD, true), []).map((r) => r.target)).toEqual([null, FUN, FOOD, FOOD]);
  });

  it('a postponed merchant leaves the queue and is not saved', () => {
    const reviewed = reviewImport(postpone(plan(rows), 1), []);
    expect(filingQueue(reviewed).map((q) => q.row.key)).toEqual(['rare']);
    expect(reviewed.every((r) => !r.willSave)).toBe(true);
  });

  it('keeps money from and to one person apart', () => {
    const person = [row({ operation: 'Перевод', details: 'X Y.' }), row({ operation: 'Пополнение', details: 'X Y.', amount: 500 })];
    expect(filingQueue(reviewImport(plan(person), []))).toHaveLength(2);
  });
});

describe('exchange difference', () => {
  const fx = row({ date: '2026-03-12', amount: 5, isFxDifference: true });

  it('follows the nearest purchase of its merchant and is not asked about', () => {
    const base = plan([fx, row({ date: '2026-03-11' }), row({ date: '2026-03-01' })]);
    expect(filingQueue(reviewImport(base, []))).toEqual([expect.objectContaining({ row: expect.objectContaining({ index: 1 }) })]);
    const filed = assign(assign(base, 1, FOOD, false), 2, FUN, false);
    expect(reviewImport(filed, [])[0]).toMatchObject({ target: FOOD, willSave: true });
  });

  it('follows a purchase that is already in Fnix', () => {
    const base = plan([fx, row({ date: '2026-03-11' })], { candidates: [{ id: 5, date: '2026-03-11', effect: -1_000, target: FUN }] });
    expect(reviewImport(base, [])[0].target).toEqual(FUN);
  });

  it('is asked about when there is nothing to follow', () => {
    expect(filingQueue(reviewImport(plan([fx]), []))).toHaveLength(1);
  });
});

describe('obligations', () => {
  const rent = { recurringId: 7, name: 'Rent', month: '2026-03', amount: 1_000, categoryId: 10 };
  const suggested = (amounts: number[], unpaid = [rent]) =>
    reviewImport(
      amounts.reduce((p, _, i) => assign(p, i, FOOD, false), plan(amounts.map((a) => row({ amount: -a })))),
      unpaid
    ).map((r) => r.obligation?.recurringId ?? null);

  it('suggests an unpaid template of the month and category within 10%', () => {
    expect(suggested([1_100])).toEqual([7]);
    expect(suggested([900])).toEqual([7]);
    expect(suggested([1_101])).toEqual([null]);
    expect(suggested([1_000], [{ ...rent, month: '2026-04' }])).toEqual([null]);
    expect(suggested([1_000], [{ ...rent, categoryId: 11 }])).toEqual([null]);
  });

  it('suggests a template once', () => {
    expect(suggested([1_000, 1_000])).toEqual([7, null]);
  });

  it('can be declined; the expense is still saved', () => {
    const base = updateRow(assign(plan([row({})]), 0, FOOD, false), 0, { obligationDeclined: true });
    expect(reviewImport(base, [rent])[0]).toMatchObject({ group: 'new', obligation: null, willSave: true });
  });
});
