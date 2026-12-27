import { dueDate } from '../recurring/obligations';

export type CategorySpending = {
  categoryId: number | null;
  /** Everything spent this month. */
  spent: number;
  /** The part up to today that sets the pace: no mandatory payments and no deposit costs. */
  everyday: number;
  /** Mandatory payments still to come this month. */
  unpaid: number;
  /** The month's limit, 0 without one. */
  planned: number;
};

export type ForecastInput = {
  /** Money at hand now. */
  liquid: number;
  categories: CategorySpending[];
  /** Spent by date, in any order. */
  daily: { date: string; spent: number }[];
};

export type ForecastPoint = { day: number; actual: number | null; projected: number | null };
export type MonthForecast = {
  /** Money at hand on the last day; income still to come is not counted. */
  left: number;
  spent: number;
  /** Spending of the whole month. */
  projected: number;
  /** Categories that will end over their limit, the furthest over first. */
  over: { categoryId: number; amount: number }[];
  points: ForecastPoint[];
};

/** Before this day one purchase decides the pace. */
export const FORECAST_FROM_DAY = 5;

/**
 * Everyday spending goes on at the month's pace; mandatory payments are added as they are, or a
 * rent paid on the 1st would be spent again every day. Null in the first days of a month.
 */
export function forecastMonth({ liquid, categories, daily }: ForecastInput, today: string): MonthForecast | null {
  const day = Number(today.slice(8));
  if (day < FORECAST_FROM_DAY) return null;
  const month = today.slice(0, 7);
  const lastDay = Number(dueDate(31, month).slice(8));

  const ends = categories.map(({ categoryId, spent, everyday, unpaid, planned }) => {
    const ahead = Math.round((Math.max(everyday, 0) * (lastDay - day)) / day) + unpaid;
    return { categoryId, planned, ahead, total: spent + ahead };
  });
  const ahead = ends.reduce((sum, c) => sum + c.ahead, 0);
  const spent = categories.reduce((sum, c) => sum + c.spent, 0);

  const points: ForecastPoint[] = [];
  let actual = 0;
  for (let d = 1; d <= day; d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    actual += daily.reduce((sum, row) => (row.date === date ? sum + row.spent : sum), 0);
    points.push({ day: d, actual, projected: d === day ? actual : null });
  }
  if (day < lastDay) points.push({ day: lastDay, actual: null, projected: spent + ahead });

  return {
    left: liquid - ahead,
    spent,
    projected: spent + ahead,
    over: ends
      .flatMap((c) => (c.categoryId != null && c.planned > 0 && c.total > c.planned ? [{ categoryId: c.categoryId, amount: c.total - c.planned }] : []))
      .sort((a, b) => b.amount - a.amount),
    points,
  };
}
