// Pure interest math for deposits: no db or native imports. Amounts are integer tiyn, rates are
// basis points, dates are 'YYYY-MM-DD'. Products are summed in BigInt, so no float is involved.

import { cycleStart, dayInMonth, fromDay, toDay } from './schedule';

export type BalanceEvent = { date: string; amount: number };
/** What moved the deposit, without interest and withdrawal costs. `withdrawalId` marks money taken out. */
export type Movement = BalanceEvent & { withdrawalId?: number };
export type Rate = { validFrom: string; annualRateBps: number };
/** Days in the bank's year; the days of a period are always counted as they are. */
export type DayCount = 360 | 365;
export type AccrualTerms = {
  openedAt: string;
  maturesAt: string | null;
  capitalization: 'monthly' | 'none';
  accrualDay: number;
  dayCount: DayCount;
  // Left out: open-ended, withdrawals cost nothing.
  termMonths?: number | null;
  autoRenew?: boolean;
  forfeitsInterest?: boolean;
  withdrawFeeBps?: number;
  feeFreeDays?: number;
};
/** Interest for the days in [start, end), paid on `end`. `period` is the month of the scheduled accrual. */
export type Period = { period: string; start: string; end: string };
export type Accrual = { period: string; date: string; amount: number };
export type ExistingAccrual = { amount: number; edited: boolean };
export type WithdrawalCost = {
  withdrawalId: number;
  kind: 'interest_loss' | 'withdrawal_fee';
  date: string;
  amount: number;
};
export const costKey = ({ withdrawalId, kind }: Pick<WithdrawalCost, 'withdrawalId' | 'kind'>) => `${withdrawalId}:${kind}`;
type Span = Pick<Period, 'start' | 'end'>;

/** Days between money landing (or leaving) and it starting (or stopping) to earn. 0 = the same day. */
export const EARNING_LAG_DAYS = 0;

/**
 * Interest on the daily balance over [start, end): each day earns balance × rate in force that
 * day / dayCount, the sum is rounded half-up once. A negative balance and `burned` days earn nothing.
 */
export function accrueInterest(
  events: BalanceEvent[],
  rates: Rate[],
  period: Span,
  dayCount: DayCount,
  burned: Span[] = []
): number {
  const lost = burned.map((s) => ({ start: toDay(s.start), end: toDay(s.end) }));
  const start = toDay(period.start);
  const end = toDay(period.end);
  const effective = events
    .map((e) => ({ day: toDay(e.date) + EARNING_LAG_DAYS, amount: e.amount }))
    .sort((a, b) => a.day - b.day);
  const byDate = rates.map((r) => ({ day: toDay(r.validFrom), bps: r.annualRateBps })).sort((a, b) => a.day - b.day);

  let balance = 0;
  let bps = 0;
  let e = 0;
  let r = 0;
  let total = 0n;
  for (let day = start; day < end; day++) {
    while (e < effective.length && effective[e].day <= day) balance += effective[e++].amount;
    while (r < byDate.length && byDate[r].day <= day) bps = byDate[r++].bps;
    if (balance > 0 && !lost.some((s) => day >= s.start && day < s.end)) total += BigInt(balance) * BigInt(bps);
  }
  return divideHalfUp(total, 10_000n * BigInt(dayCount)); // basis points × days in the year
}

const divideHalfUp = (value: bigint, by: bigint) => Number((value * 2n + by) / (2n * by));

/** The rate in force on `date`, or null before the first one. */
export function rateOn(rates: Rate[], date: string): number | null {
  let found: Rate | null = null;
  for (const r of rates) if (r.validFrom <= date && (!found || r.validFrom > found.validFrom)) found = r;
  return found?.annualRateBps ?? null;
}

/**
 * Accrual periods that end on or before `until`. The first starts at openedAt; each ends on the
 * next scheduled accrual date, the last one on maturity. A period cut by maturity keeps the label
 * of the accrual it replaces, so labels stay unique.
 */
export function accrualPeriods(terms: AccrualTerms, until: string): Period[] {
  const opened = toDay(terms.openedAt);
  const limit = toDay(until);
  const matures = terms.maturesAt ? toDay(terms.maturesAt) : Infinity;
  const year = +terms.openedAt.slice(0, 4);
  let month = +terms.openedAt.slice(5, 7) - 1;
  if (dayInMonth(year, month, terms.accrualDay) <= opened) month++;

  const periods: Period[] = [];
  for (let start = opened; start < matures; month++) {
    const scheduled = dayInMonth(year, month, terms.accrualDay);
    const end = Math.min(scheduled, matures);
    if (end > limit) break;
    periods.push({ period: fromDay(scheduled).slice(0, 7), start: fromDay(start), end: fromDay(end) });
    start = end;
  }
  return periods;
}

/**
 * What earns interest, from the deposit's movements (without interest) and its paid interest.
 * Monthly: both. None: paid interest is not principal, and a withdrawal takes from it first;
 * only what exceeds it lowers the principal. Interest paid on a day is there before that day's
 * movements.
 */
export function earningBase(
  capitalization: AccrualTerms['capitalization'],
  movements: BalanceEvent[],
  paid: BalanceEvent[]
): BalanceEvent[] {
  if (capitalization === 'monthly') return [...movements, ...paid];
  const timeline = [...paid.map((e) => ({ ...e, interest: true })), ...movements.map((e) => ({ ...e, interest: false }))].sort(
    (a, b) => a.date.localeCompare(b.date) || Number(b.interest) - Number(a.interest)
  );
  let unwithdrawn = 0;
  const base: BalanceEvent[] = [];
  for (const { date, amount, interest } of timeline) {
    if (interest) unwithdrawn += amount;
    else if (amount >= 0) base.push({ date, amount });
    else {
      const fromInterest = Math.min(unwithdrawn, -amount);
      unwithdrawn -= fromInterest;
      if (amount + fromInterest < 0) base.push({ date, amount: amount + fromInterest });
    }
  }
  return base;
}

/** A withdrawal on `date` burns the interest of the running term; on a renewal day and after maturity it does not. */
function burnsInterest(terms: AccrualTerms, date: string): boolean {
  if (!terms.forfeitsInterest || (terms.maturesAt != null && date >= terms.maturesAt)) return false;
  return cycleStart(terms, date) < date;
}

/** Interest of a period, less the days burned by withdrawals before it is paid. */
function periodInterest(terms: AccrualTerms, rates: Rate[], movements: Movement[], costs: BalanceEvent[], paid: BalanceEvent[], period: Span): number {
  const burned = movements
    .filter((m) => m.withdrawalId != null && m.date > period.start && m.date < period.end && burnsInterest(terms, m.date))
    .map((m) => ({ start: cycleStart(terms, m.date), end: m.date }));
  return accrueInterest(earningBase(terms.capitalization, [...movements, ...costs], paid), rates, period, terms.dayCount, burned);
}

/** Money topped up too recently to leave without the fee. */
export function recentTopUps(terms: Pick<AccrualTerms, 'feeFreeDays'>, movements: Movement[], date: string): number {
  const day = toDay(date);
  return movements
    .filter((m) => m.amount > 0 && m.date <= date && day - toDay(m.date) < (terms.feeFreeDays ?? 0))
    .reduce((sum, m) => sum + m.amount, 0);
}

/** The part of a withdrawal the fee applies to: what older money does not cover. */
function feeBase(terms: AccrualTerms, movements: Movement[], withdrawal: BalanceEvent, balance: number): number {
  const recent = recentTopUps(terms, movements, withdrawal.date);
  const older = Math.max(0, balance - recent);
  return Math.min(recent, Math.max(0, -withdrawal.amount - older));
}

export type DepositPlan = {
  /** To be written; those edited by hand are left out, but count in everything after them. */
  accruals: Accrual[];
  costs: WithdrawalCost[];
  /** Everything paid and charged, edited or not; charges are negative. */
  paid: BalanceEvent[];
  charged: (BalanceEvent & { key: string })[];
};

/**
 * Replays the deposit up to today, in order: each closed period is paid before the next is
 * computed (it compounds when capitalized, and a later withdrawal takes from it when not), and
 * each withdrawal is charged on what had been paid by then.
 *
 * An early withdrawal burns the running term's interest: what was already paid comes back as an
 * `interest_loss`, days not paid yet are left out of the next accrual.
 */
export function planDeposit(
  terms: AccrualTerms,
  rates: Rate[],
  movements: Movement[],
  existing: { accruals: Map<string, ExistingAccrual>; costs: Map<string, ExistingAccrual> },
  today: string
): DepositPlan {
  const plan: DepositPlan = { accruals: [], costs: [], paid: [], charged: [] };
  const closed: (Span & { amount: number })[] = [];
  const withdrawals = movements
    .filter((m) => m.withdrawalId != null && m.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.withdrawalId! - b.withdrawalId!);
  let burnedUntil = '';

  const charge = (withdrawalId: number, kind: WithdrawalCost['kind'], date: string, computed: number) => {
    const key = costKey({ withdrawalId, kind });
    const kept = existing.costs.get(key);
    const amount = kept?.edited ? kept.amount : computed;
    if (!kept?.edited) plan.costs.push({ withdrawalId, kind, date, amount });
    plan.charged.push({ key, date, amount: 0 - amount });
  };

  /** Interest of the running term paid by `date` and not charged back yet. */
  const burnedBy = (date: string) => {
    const start = cycleStart(terms, date);
    const from = burnedUntil > start ? burnedUntil : start;
    return closed
      .filter((p) => p.end > from)
      .reduce((sum, p) => {
        // A period may begin before the renewal; that part belongs to the previous term and is kept.
        const kept = p.start < start ? periodInterest(terms, rates, movements, plan.charged, plan.paid, { start: p.start, end: start }) : 0;
        return sum + Math.max(0, p.amount - kept);
      }, 0);
  };

  const settle = (index: number) => {
    const { date, amount, withdrawalId } = withdrawals[index];
    if (burnsInterest(terms, date)) {
      charge(withdrawalId!, 'interest_loss', date, burnedBy(date));
      burnedUntil = date;
    }
    if (terms.withdrawFeeBps && !(terms.maturesAt != null && date >= terms.maturesAt)) {
      const before = movements.filter((m) => m.date <= date && (m.withdrawalId == null || withdrawals.indexOf(m) < index));
      const balance = [...before, ...plan.paid, ...plan.charged].reduce((sum, e) => sum + e.amount, 0);
      const base = feeBase(terms, movements, { date, amount }, balance);
      charge(withdrawalId!, 'withdrawal_fee', date, divideHalfUp(BigInt(base) * BigInt(terms.withdrawFeeBps), 10_000n));
    }
  };

  let next = 0;
  for (const p of accrualPeriods(terms, today)) {
    while (next < withdrawals.length && withdrawals[next].date < p.end) settle(next++);
    const kept = existing.accruals.get(p.period);
    const amount = kept?.edited ? kept.amount : periodInterest(terms, rates, movements, plan.charged, plan.paid, p);
    if (!kept?.edited) plan.accruals.push({ period: p.period, date: p.end, amount });
    plan.paid.push({ date: p.end, amount });
    closed.push({ start: p.start, end: p.end, amount });
  }
  while (next < withdrawals.length) settle(next++);
  return plan;
}

/** Interest of the running term earned by `date` and not paid yet: what a withdrawal that day burns besides the paid part. */
export function unpaidInterest(terms: AccrualTerms, rates: Rate[], movements: Movement[], plan: DepositPlan, date: string): number {
  // An earlier withdrawal of the same day has already burned it.
  if (movements.some((m) => m.withdrawalId != null && m.date === date)) return 0;
  const lastPaid = accrualPeriods(terms, date).at(-1)?.end ?? terms.openedAt;
  const renewed = cycleStart(terms, date);
  const start = lastPaid > renewed ? lastPaid : renewed;
  return periodInterest(terms, rates, movements, plan.charged, plan.paid, { start, end: date });
}

/**
 * The accrual that closes the current period (the first one dated after today), if the balance
 * stays as it is today; null once the deposit has matured. Days already passed in the period
 * count with the balance they actually had.
 */
export function nextAccrual(
  terms: AccrualTerms,
  rates: Rate[],
  movements: Movement[],
  costs: BalanceEvent[],
  paid: BalanceEvent[],
  today: string
): Accrual | null {
  // A period is never longer than two months, counted from today or from a future opening.
  const horizon = fromDay(toDay(terms.openedAt > today ? terms.openedAt : today) + 62);
  const current = accrualPeriods(terms, horizon).find((p) => p.end > today);
  if (!current) return null;
  const upToToday = <T extends BalanceEvent>(events: T[]) => events.filter((e) => e.date <= today);
  const amount = periodInterest(terms, rates, upToToday(movements), upToToday(costs), upToToday(paid), current);
  return { period: current.period, date: current.end, amount };
}

/**
 * Interest still to be paid this year: the accruals dated after today and on or before
 * 31 December, if the balance stays as it is today. Interest earned in December but paid in
 * January is next year's. `movements` exclude interest and costs, `paid` is the interest paid so far; days
 * already passed in the current period count with the balance they actually had.
 */
export function forecastToYearEnd(
  terms: AccrualTerms,
  rates: Rate[],
  movements: Movement[],
  costs: BalanceEvent[],
  paid: BalanceEvent[],
  today: string
): number {
  const known = movements.filter((e) => e.date <= today);
  const charged = costs.filter((e) => e.date <= today);
  const paidSoFar = paid.filter((e) => e.date <= today);
  let total = 0;
  for (const p of accrualPeriods(terms, `${today.slice(0, 4)}-12-31`)) {
    if (p.end <= today) continue;
    const amount = periodInterest(terms, rates, known, charged, paidSoFar, p);
    total += amount;
    paidSoFar.push({ date: p.end, amount });
  }
  return total;
}
