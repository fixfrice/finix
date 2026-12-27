import { forecastMonth, type CategorySpending } from '../forecast';

const category = (change: Partial<CategorySpending>): CategorySpending => ({ categoryId: 1, spent: 0, everyday: 0, unpaid: 0, planned: 0, ...change });
const forecast = (categories: CategorySpending[], today = '2026-11-10', daily: { date: string; spent: number }[] = []) =>
  forecastMonth({ liquid: 10_000, categories, daily }, today);

describe('forecastMonth', () => {
  it('goes on at the pace of the days gone, today included', () => {
    // 100 a day for 10 days, 20 more to go.
    expect(forecast([category({ spent: 1000, everyday: 1000 })])).toMatchObject({ left: 8000, spent: 1000, projected: 3000 });
  });

  it('adds mandatory payments once: those paid are not repeated, those ahead are taken off', () => {
    expect(forecast([category({ spent: 5000 })])).toMatchObject({ left: 10_000, projected: 5000 });
    expect(forecast([category({ unpaid: 5000 })])).toMatchObject({ left: 5000, projected: 5000 });
  });

  it('does not expect refunds to go on', () => {
    expect(forecast([category({ spent: -500, everyday: -500 })])).toMatchObject({ left: 10_000, projected: -500 });
  });

  it('has only unpaid payments ahead on the last day', () => {
    const last = forecast([category({ spent: 3000, everyday: 3000, unpaid: 100 })], '2026-02-28')!;
    expect(last.left).toBe(9900);
    expect(last.points).toHaveLength(28);
  });

  it('starts on the 5th', () => {
    expect(forecast([], '2026-11-04')).toBeNull();
    expect(forecast([], '2026-11-05')).not.toBeNull();
  });

  it('names the categories that will go over their limit, the furthest first', () => {
    const { over } = forecast([
      category({ categoryId: 1, spent: 1000, everyday: 1000, planned: 3000 }),
      category({ categoryId: 2, spent: 1000, everyday: 1000, planned: 2900 }),
      category({ categoryId: 3, spent: 100, unpaid: 900, planned: 500 }),
      category({ categoryId: 4, spent: 9000, everyday: 9000 }),
    ])!;
    expect(over).toEqual([{ categoryId: 3, amount: 500 }, { categoryId: 2, amount: 100 }]);
  });

  it('draws spending day by day, then a line to the forecast', () => {
    const { points } = forecast([category({ spent: 600, everyday: 600 })], '2026-11-06', [
      { date: '2026-11-05', spent: 500 },
      { date: '2026-11-02', spent: 100 },
    ])!;
    expect(points.map((p) => p.actual)).toEqual([0, 100, 100, 100, 600, 600, null]);
    expect(points.slice(-2)).toEqual([{ day: 6, actual: 600, projected: 600 }, { day: 30, actual: null, projected: 3000 }]);
  });
});
