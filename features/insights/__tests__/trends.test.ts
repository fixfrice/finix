import { growingCategories, type CategoryMonth } from '../trends';

const HISTORY = '2026-01-01';
/** Spending of a category in October, November, December and January. */
const spent = (categoryId: number, ...amounts: number[]): CategoryMonth[] =>
  ['2026-10', '2026-11', '2026-12', '2027-01'].map((month, i) => ({ categoryId, month, spent: amounts[i] }));

describe('growingCategories', () => {
  it('compares with the average of the three months before, across a new year', () => {
    expect(growingCategories(spent(1, 1000, 2000, 3000, 3000), HISTORY, '2027-01')).toEqual([
      { categoryId: 1, current: 3000, average: 2000, increase: 1000, percent: 50 },
    ]);
  });

  it('needs more than 20%', () => {
    expect(growingCategories(spent(1, 1000, 1000, 1000, 1200), HISTORY, '2027-01')).toEqual([]);
    expect(growingCategories(spent(1, 1000, 1000, 1000, 1201), HISTORY, '2027-01')).toHaveLength(1);
  });

  it('counts a month without spending as zero and skips a new category', () => {
    const rows = [...spent(1, 0, 0, 300, 200), ...spent(2, 0, 0, 0, 5000)];
    expect(growingCategories(rows, HISTORY, '2027-01')).toEqual([{ categoryId: 1, current: 200, average: 100, increase: 100, percent: 100 }]);
  });

  it('puts the most extra money first and ignores other months', () => {
    const rows = [...spent(1, 100, 100, 100, 300), ...spent(2, 1000, 1000, 1000, 1500), { categoryId: 1, month: '2026-09', spent: 9000 }];
    expect(growingCategories(rows, HISTORY, '2027-01')?.map((g) => g.categoryId)).toEqual([2, 1]);
  });

  it('waits for three full months', () => {
    expect(growingCategories([], null, '2027-01')).toBeNull();
    expect(growingCategories([], '2026-10-07', '2027-01')).toEqual([]);
    expect(growingCategories([], '2026-10-08', '2027-01')).toBeNull();
  });
});
