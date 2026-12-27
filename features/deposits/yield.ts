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

/**
 * The yearly rate as banks advertise it: the nominal one, compounded monthly when capitalized, to
 * a tenth of a percent. The bank's 360-day year is not in it, so the income may be a little higher.
 */
export function effectiveRate(annualRateBps: number, capitalization: Capitalization): number {
  if (capitalization === 'none') return annualRateBps;
  return Math.round(((1 + annualRateBps / 10_000 / 12) ** 12 - 1) * 1_000) * 10;
}

/** Interest on `balance` left alone for `months`, in tiyn. */
export function expectedIncome(terms: YieldTerms, balance: number, months: number): number {
  return Math.round(Math.max(balance, 0) * growth(terms, months));
}

/** Each deposit's effective rate and yearly income on the same balance, the most profitable first. */
export function yieldComparison<T extends YieldTerms>(deposits: T[], balance: number) {
  return deposits
    .map((d) => ({
      ...d,
      effectiveBps: effectiveRate(d.annualRateBps, d.capitalization),
      yearIncome: expectedIncome(d, balance, 12),
    }))
    .sort((a, b) => growth(b, 12) - growth(a, 12));
}
