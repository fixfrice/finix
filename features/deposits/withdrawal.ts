import { planDeposit, unpaidInterest, type AccrualTerms, type ExistingAccrual, type Movement, type Rate } from './interest';
import { fromDay, nextRenewal, toDay } from './schedule';

/** All that `planDeposit` needs besides the day. */
export type DepositHistory = {
  terms: AccrualTerms;
  rates: Rate[];
  movements: Movement[];
  existing: { accruals: Map<string, ExistingAccrual>; costs: Map<string, ExistingAccrual> };
};

export type WithdrawalPreview = {
  /** Interest of the running term that burns: the part already paid and the part not paid yet. */
  interestLost: number;
  fee: number;
  /** When a withdrawal next burns nothing; null when this one does not, or no such day is ahead. */
  freeOn: string | null;
  /** What stays on the deposit after the withdrawal and its costs. */
  balanceAfter: number;
};

// Sorts after the real withdrawals of the same day, as the new row will.
const TRIAL_ID = Number.MAX_SAFE_INTEGER;

export type Withdrawal = { amount: number; date: string; isCash: boolean };

/** What a withdrawal costs: a trial run of the plan that later writes the costs. */
export function withdrawalCost({ terms, rates, movements, existing }: DepositHistory, { amount, date, isCash }: Withdrawal, today: string): WithdrawalPreview {
  const withdrawn = [...movements, { date, amount: -amount, withdrawalId: TRIAL_ID, isCash }];
  const plan = planDeposit(terms, rates, withdrawn, existing, date > today ? date : today);
  const costOf = (kind: 'interest_loss' | 'withdrawal_fee') =>
    plan.costs.find((c) => c.withdrawalId === TRIAL_ID && c.kind === kind)?.amount;

  const paidBack = costOf('interest_loss');
  const burns = paidBack != null;
  const before = planDeposit(terms, rates, movements, existing, date);
  return {
    interestLost: burns ? paidBack + unpaidInterest(terms, rates, movements, before, date) : 0,
    fee: costOf('withdrawal_fee') ?? 0,
    freeOn: burns ? nextRenewal(terms, fromDay(toDay(date) + 1)) : null,
    balanceAfter: [...withdrawn, ...plan.paid, ...plan.charged].reduce((sum, e) => sum + e.amount, 0),
  };
}
