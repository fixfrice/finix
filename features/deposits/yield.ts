import type { AccrualTerms, DayCount } from './interest';

type Capitalization = AccrualTerms['capitalization'];
export type YieldTerms = { annualRateBps: number; capitalization: Capitalization; dayCount: DayCount };

/**
 * Growth of 1 ₸ over whole months. A calendar year has 365 days whatever the bank divides by, so
 * a 360-day year pays 365/360 of the nominal rate. Months are taken as equal: the accruals
 * themselves count real days. An estimate, so float is fine here.
 */
function growth({ annualRateBps, capitalization, dayCount }: YieldTerms, months: number): number {
  const monthly = ((annualRateBps / 10_000) * (365 / dayCount)) / 12;
  return capitalization === 'monthly' ? (1 + monthly) ** months - 1 : monthly * months;
}

/** What the deposit really brings in a year, in basis points. */
export function effectiveRate(annualRateBps: number, capitalization: Capitalization, dayCount: DayCount): number {
  return Math.round(growth({ annualRateBps, capitalization, dayCount }, 12) * 10_000);
}

/** Interest on `balance` left alone for `months`, in tiyn. */
export function expectedIncome(terms: YieldTerms, balance: number, months: number): number {
  return Math.round(Math.max(balance, 0) * growth(terms, months));
}

/** Each deposit's effective rate and yearly income on the same balance, the best first. */
export function yieldComparison<T extends YieldTerms>(deposits: T[], balance: number) {
  return deposits
    .map((d) => ({
      ...d,
      effectiveBps: effectiveRate(d.annualRateBps, d.capitalization, d.dayCount),
      yearIncome: expectedIncome(d, balance, 12),
    }))
    .sort((a, b) => b.effectiveBps - a.effectiveBps);
}
