import { addMonths } from '../deposits/schedule';

export type GoalPlan = {
  status: 'active' | 'reached' | 'overdue';
  /** The part of the target already there, 0 to the target. */
  covered: number;
  missing: number;
  /** What to put aside each month to be in time; all that is missing once the date has passed. */
  monthly: number;
};

/** Monthly payments from today to `date`; a started month counts, and there is always at least one. */
function paymentsUntil(date: string, today: string): number {
  const months = (+date.slice(0, 4) - +today.slice(0, 4)) * 12 + +date.slice(5, 7) - +today.slice(5, 7);
  return Math.max(1, addMonths(today, months) < date ? months + 1 : months);
}

/** Deposit interest is left out, so the payment is slightly more than enough. */
export function goalPlan(goal: { targetAmount: number; targetDate: string }, balance: number, today: string): GoalPlan {
  const covered = Math.min(Math.max(balance, 0), goal.targetAmount);
  const missing = goal.targetAmount - covered;
  if (missing === 0) return { status: 'reached', covered, missing, monthly: 0 };
  if (goal.targetDate < today) return { status: 'overdue', covered, missing, monthly: missing };
  return { status: 'active', covered, missing, monthly: Math.ceil(missing / paymentsUntil(goal.targetDate, today)) };
}
