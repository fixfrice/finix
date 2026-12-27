import type { PlanVsActualRow } from '../../db/queries';

export type BudgetSummary<T> = {
  /** Categories with a limit, the closest to it (or the furthest over it) first. */
  limited: T[];
  /** Categories without a limit, the most spent first. */
  unlimited: T[];
  planned: number;
  /** Spent in categories with a limit, so that planned − spent is what is left. */
  spent: number;
  spentWithoutLimit: number;
};

export function summarizeBudget<T extends Pick<PlanVsActualRow, 'planned' | 'actual'>>(rows: T[]): BudgetSummary<T> {
  const limited = rows.filter((r) => r.planned > 0).sort((a, b) => b.actual / b.planned - a.actual / a.planned);
  const unlimited = rows.filter((r) => r.planned <= 0).sort((a, b) => b.actual - a.actual);
  const total = (list: T[], key: 'planned' | 'actual') => list.reduce((sum, r) => sum + r[key], 0);
  return {
    limited,
    unlimited,
    planned: total(limited, 'planned'),
    spent: total(limited, 'actual'),
    spentWithoutLimit: total(unlimited, 'actual'),
  };
}

export type LimitState = 'ok' | 'near' | 'over';

/** «Near» starts at 80% of the limit; spending exactly the limit is not over it. */
export function limitState(spent: number, planned: number): LimitState {
  if (spent > planned) return 'over';
  return spent * 5 >= planned * 4 ? 'near' : 'ok';
}
