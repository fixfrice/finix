import { shiftMonth } from '../../shared/store/monthUtils';

export type CategoryMonth = { categoryId: number; month: string; spent: number };
export type Growth = { categoryId: number; current: number; average: number; increase: number; percent: number };

const BASE_MONTHS = 3;
const MIN_GROWTH_PERCENT = 20;
/** A history that starts later than this in its first month makes that month too cheap to compare with. */
const FULL_MONTH_FROM_DAY = '07';

/**
 * Categories that cost over 20% more this month than on average in the three before it, by the
 * extra money. Null until there are three full months to compare with.
 */
export function growingCategories(rows: CategoryMonth[], firstExpense: string | null, month: string): Growth[] | null {
  const from = shiftMonth(month, -BASE_MONTHS);
  if (firstExpense == null || firstExpense > `${from}-${FULL_MONTH_FROM_DAY}`) return null;

  const totals = new Map<number, { current: number; before: number }>();
  for (const { categoryId, month: m, spent } of rows) {
    if (m < from || m > month) continue;
    const total = totals.get(categoryId) ?? { current: 0, before: 0 };
    total[m === month ? 'current' : 'before'] += spent;
    totals.set(categoryId, total);
  }

  return [...totals]
    .filter(([, { current, before }]) => before > 0 && current * BASE_MONTHS * 100 > before * (100 + MIN_GROWTH_PERCENT))
    .map(([categoryId, { current, before }]) => {
      const average = Math.round(before / BASE_MONTHS);
      return { categoryId, current, average, increase: current - average, percent: Math.round(((current * BASE_MONTHS) / before - 1) * 100) };
    })
    .sort((a, b) => b.increase - a.increase);
}
