import type { AccrualTerms } from './interest';

type LiquidityTerms = Pick<AccrualTerms, 'maturesAt' | 'forfeitsInterest' | 'withdrawFeeBps'> & {
  canWithdraw: boolean;
  minBalance: number | null;
};

/**
 * What can be taken from an account at once and for free. `terms` is null for cash, a card (its
 * debt counts against the rest) and a deposit without terms. `recent` is money still under the fee.
 */
export function liquidAmount(balance: number, terms: LiquidityTerms | null, recent: number, today: string): number {
  if (!terms || (terms.maturesAt != null && today >= terms.maturesAt)) return balance;
  if (!terms.canWithdraw || terms.forfeitsInterest) return 0;
  return Math.max(0, balance - (terms.minBalance ?? 0) - (terms.withdrawFeeBps ? recent : 0));
}

export type CushionPlan = {
  target: number;
  /** The part of the target already there, 0 to `target`. */
  covered: number;
  surplus: number;
};

/** The cushion is `months` of mandatory expenses; null while there are none to count from. */
export function cushionPlan(liquid: number, monthlyObligations: number, months: number): CushionPlan | null {
  if (monthlyObligations <= 0) return null;
  const target = monthlyObligations * months;
  return { target, covered: Math.min(Math.max(liquid, 0), target), surplus: Math.max(0, liquid - target) };
}
