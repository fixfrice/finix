// Deposit dates: 'YYYY-MM-DD' strings and whole-day numbers, both in UTC, so no time zone moves a day.

const DAY_MS = 86_400_000;

export const toDay = (date: string) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / DAY_MS;
export const fromDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** The month's `dayOfMonth`, or its last day when the month is shorter. `monthIndex` may exceed 11. */
export function dayInMonth(year: number, monthIndex: number, dayOfMonth: number): number {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return Date.UTC(year, monthIndex, Math.min(dayOfMonth, lastDay)) / DAY_MS;
}

export function addMonths(date: string, months: number): string {
  return fromDay(dayInMonth(+date.slice(0, 4), +date.slice(5, 7) - 1 + months, +date.slice(8, 10)));
}

export type RenewalTerms = {
  openedAt: string;
  maturesAt: string | null;
  termMonths?: number | null;
  autoRenew?: boolean;
};

/** Start of the term `date` falls in: the last renewal on or before it, or the opening. */
export function cycleStart({ openedAt, termMonths, autoRenew }: RenewalTerms, date: string): string {
  let start = openedAt;
  if (!autoRenew || !termMonths) return start;
  // Always counted from the opening day: a deposit of the 31st renews on the 28th, then on the 31st again.
  for (let n = 1; ; n++) {
    const renewal = addMonths(openedAt, n * termMonths);
    if (renewal > date) return start;
    start = renewal;
  }
}

/** The deposit's next renewal, or its end, on or after `today`; null when neither is ahead. */
export function nextRenewal(terms: RenewalTerms, today: string): string | null {
  const { openedAt, maturesAt, termMonths, autoRenew } = terms;
  if (!autoRenew || !termMonths) return maturesAt != null && maturesAt >= today ? maturesAt : null;
  for (let n = 1; ; n++) {
    const renewal = addMonths(openedAt, n * termMonths);
    if (renewal >= today) return renewal;
  }
}

export function isRenewalDay(terms: RenewalTerms, date: string): boolean {
  return date > terms.openedAt && cycleStart(terms, date) === date;
}
