// Pure interest math for deposits: no db or native imports. Amounts are integer tiyn, rates are
// basis points, dates are 'YYYY-MM-DD'. Products are summed in BigInt, so no float is involved.

export type BalanceEvent = { date: string; amount: number };
export type Rate = { validFrom: string; annualRateBps: number };
/** Days in the bank's year; the days of a period are always counted as they are. */
export type DayCount = 360 | 365;
export type AccrualTerms = {
  openedAt: string;
  maturesAt: string | null;
  capitalization: 'monthly' | 'none';
  accrualDay: number;
  dayCount: DayCount;
};
/** Interest for the days in [start, end), paid on `end`. `period` is the month of the scheduled accrual. */
export type Period = { period: string; start: string; end: string };
export type Accrual = { period: string; date: string; amount: number };
export type ExistingAccrual = { amount: number; edited: boolean };

/** Days between money landing (or leaving) and it starting (or stopping) to earn. 0 = the same day. */
export const EARNING_LAG_DAYS = 0;

const DAY_MS = 86_400_000;

const toDay = (date: string) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / DAY_MS;
const fromDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/**
 * Interest on the daily balance over [start, end): each day earns balance × rate in force that
 * day / dayCount, the sum is rounded half-up once. A negative balance earns nothing.
 */
export function accrueInterest(
  events: BalanceEvent[],
  rates: Rate[],
  period: Pick<Period, 'start' | 'end'>,
  dayCount: DayCount
): number {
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
    if (balance > 0) total += BigInt(balance) * BigInt(bps);
  }
  const denominator = 10_000n * BigInt(dayCount); // basis points × days in the year
  return Number((total * 2n + denominator) / (2n * denominator));
}

/** The rate in force on `date`, or null before the first one. */
export function rateOn(rates: Rate[], date: string): number | null {
  let found: Rate | null = null;
  for (const r of rates) if (r.validFrom <= date && (!found || r.validFrom > found.validFrom)) found = r;
  return found?.annualRateBps ?? null;
}

/** Accrual date in a month: accrualDay, or the month's last day when the month is shorter. */
function scheduledAccrual(year: number, monthIndex: number, accrualDay: number): number {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return Date.UTC(year, monthIndex, Math.min(accrualDay, lastDay)) / DAY_MS;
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
  if (scheduledAccrual(year, month, terms.accrualDay) <= opened) month++;

  const periods: Period[] = [];
  for (let start = opened; start < matures; month++) {
    const scheduled = scheduledAccrual(year, month, terms.accrualDay);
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

/**
 * Accruals for every closed period up to today, in order, so that each one is paid before the
 * next is computed: it compounds when capitalized, and a later withdrawal takes from it when
 * not. `movements` exclude interest; edited accruals are not recomputed, but their amount counts.
 */
export function planAccruals(
  terms: AccrualTerms,
  rates: Rate[],
  movements: BalanceEvent[],
  existing: Map<string, ExistingAccrual>,
  today: string
): Accrual[] {
  const paid: BalanceEvent[] = [];
  const plan: Accrual[] = [];
  for (const p of accrualPeriods(terms, today)) {
    const kept = existing.get(p.period);
    const amount = kept?.edited ? kept.amount : accrueInterest(earningBase(terms.capitalization, movements, paid), rates, p, terms.dayCount);
    if (!kept?.edited) plan.push({ period: p.period, date: p.end, amount });
    paid.push({ date: p.end, amount });
  }
  return plan;
}

/**
 * The accrual that closes the current period (the first one dated after today), if the balance
 * stays as it is today; null once the deposit has matured. Days already passed in the period
 * count with the balance they actually had.
 */
export function nextAccrual(
  terms: AccrualTerms,
  rates: Rate[],
  movements: BalanceEvent[],
  paid: BalanceEvent[],
  today: string
): Accrual | null {
  // A period is never longer than two months, counted from today or from a future opening.
  const horizon = fromDay(toDay(terms.openedAt > today ? terms.openedAt : today) + 62);
  const current = accrualPeriods(terms, horizon).find((p) => p.end > today);
  if (!current) return null;
  const base = earningBase(
    terms.capitalization,
    movements.filter((e) => e.date <= today),
    paid.filter((e) => e.date <= today)
  );
  return { period: current.period, date: current.end, amount: accrueInterest(base, rates, current, terms.dayCount) };
}

/**
 * Interest still to be paid this year: the accruals dated after today and on or before
 * 31 December, if the balance stays as it is today. Interest earned in December but paid in
 * January is next year's. `movements` exclude interest, `paid` is the interest paid so far; days
 * already passed in the current period count with the balance they actually had.
 */
export function forecastToYearEnd(
  terms: AccrualTerms,
  rates: Rate[],
  movements: BalanceEvent[],
  paid: BalanceEvent[],
  today: string
): number {
  const known = movements.filter((e) => e.date <= today);
  const paidSoFar = paid.filter((e) => e.date <= today);
  let total = 0;
  for (const p of accrualPeriods(terms, `${today.slice(0, 4)}-12-31`)) {
    if (p.end <= today) continue;
    const amount = accrueInterest(earningBase(terms.capitalization, known, paidSoFar), rates, p, terms.dayCount);
    total += amount;
    paidSoFar.push({ date: p.end, amount });
  }
  return total;
}
