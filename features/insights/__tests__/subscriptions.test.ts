import { shiftDays } from '../../../shared/store/monthUtils';
import { findSubscriptions, type Expense } from '../subscriptions';

const TODAY = '2026-12-28';
let nextId = 1;
const pay = (date: string, amount = 3_000_00, change: Partial<Expense> = {}): Expense => ({
  id: nextId++, date, amount, accountId: 1, categoryId: 1, note: 'Netflix', recurringId: null, ...change,
});
/** Payments ending on 20 December, `gaps` days apart going back. */
const every = (gaps: number[], amounts: number[] = [], change: Partial<Expense> = {}) => {
  let date = '2026-12-20';
  return [0, ...gaps].map((gap, i) => pay((date = shiftDays(date, -gap)), amounts[i], change));
};
const find = (expenses: Expense[], neverPaid: { amount: number; categoryId: number }[] = []) => findSubscriptions(expenses, neverPaid, TODAY);

describe('findSubscriptions', () => {
  it('finds three monthly payments with the cost per year', () => {
    const payments = every([30, 31]);
    expect(find([...payments].reverse())).toEqual([
      { name: 'Netflix', amount: 3_000_00, yearly: 36_000_00, date: '2026-12-20', accountId: 1, categoryId: 1, transactionIds: payments.map((p) => p.id) },
    ]);
  });

  it('needs three payments', () => {
    expect(find(every([30]))).toEqual([]);
  });

  it.each([[25, 1], [35, 1], [24, 0], [36, 0]])('an interval of %i days gives %i', (gap, count) => {
    expect(find(every([gap, gap]))).toHaveLength(count);
  });

  it('allows a tenth of difference between neighbours, not more', () => {
    expect(find(every([30, 30], [1000, 1100, 1200]))).toHaveLength(1);
    expect(find(every([30, 30], [1000, 1101, 1101]))).toHaveLength(0);
  });

  it('is not misled by a shop visited often, even with payments a month apart', () => {
    expect(find(every([7, 7, 8, 8, 7, 7, 8, 8, 7]))).toEqual([]);
  });

  it('tells two subscriptions of one merchant apart, the dearest first', () => {
    const found = find([...every([30, 30], [999, 999, 999]), ...every([30, 30], [2990, 2990, 2990])]);
    expect(found.map((s) => s.amount)).toEqual([2990, 999]);
  });

  it('reads the merchant through spelling and a foreign amount', () => {
    const [a, b, c] = every([30, 30]);
    const found = find([{ ...a, note: 'NETFLIX.com · - 7,99 USD' }, { ...b, note: 'Netflix · - 8,10 USD' }, { ...c, note: 'netflix' }]);
    expect(found.map((s) => s.name)).toEqual(['NETFLIX.com']);
  });

  it('skips refunds and payments without a note', () => {
    expect(find(every([30, 30], [-500, -500, -500]))).toEqual([]);
    expect(find(every([30, 30], [], { note: null }))).toEqual([]);
  });

  it('drops a cancelled one', () => {
    const payments = every([30, 30]);
    expect(findSubscriptions(payments, [], shiftDays('2026-12-20', 45))).toHaveLength(1);
    expect(findSubscriptions(payments, [], shiftDays('2026-12-20', 46))).toEqual([]);
  });

  it('hides what a template covers', () => {
    const [a, b, c] = every([30, 30]);
    expect(find([a, b, { ...c, recurringId: 7 }])).toEqual([]);
    expect(find([a, b, c], [{ amount: 3_100_00, categoryId: 1 }])).toEqual([]);
    expect(find([a, b, c], [{ amount: 3_100_00, categoryId: 2 }])).toHaveLength(1);
  });
});
