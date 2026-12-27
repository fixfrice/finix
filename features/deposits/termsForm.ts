import { toBasisPoints, toMinorUnits } from '../../lib/money';
import type { DepositTermsInput } from '../../db/writes';
import type { DayCount } from './interest';
import { addMonths } from './schedule';

/** Before the term ends: for free, at the cost of the term's interest, or not at all. */
export type WithdrawalMode = 'free' | 'loss' | 'none';
export type DepositConditions = Omit<DepositTermsInput, 'annualRateBps'>;

export type ConditionFields = {
  capitalization: 'monthly' | 'none';
  openedAt: string;
  accrualDay: string;
  termMonths: string;
  autoRenew: boolean;
  /** Set by hand; used when there is no term in months. */
  maturesAt: string | null;
  withdrawal: WithdrawalMode;
  fee: string;
  feeFreeDays: string;
  minBalance: string;
  minOpeningAmount: string;
  dayCount: DayCount;
};
export type TermsFields = ConditionFields & { rate: string };

const MAX_RATE_BPS = 10_000; // 100 %
const MAX_TERM_MONTHS = 240;
const MAX_FEE_FREE_DAYS = 365;

/** The rate in basis points, 0–100 %, or the i18n key of what is wrong with the input. */
export function parseRate(text: string): number | string {
  if (!text.trim()) return 'deposits.rateRequired';
  let bps: number;
  try {
    bps = toBasisPoints(text);
  } catch {
    return 'deposits.rateFormat';
  }
  return bps > MAX_RATE_BPS ? 'deposits.rateInvalid' : bps;
}

/** A term in whole months, or null when the text is empty or not one. */
export function parseTermMonths(text: string): number | null {
  return parseCount(text, MAX_TERM_MONTHS) || null;
}

export const withdrawalMode = (terms: { canWithdraw: boolean; forfeitsInterest: boolean }): WithdrawalMode =>
  !terms.canWithdraw ? 'none' : terms.forfeitsInterest ? 'loss' : 'free';

/** A whole number from 1 to `max`; null for an empty field, NaN for anything else. */
function parseCount(text: string, max: number): number | null {
  if (!text.trim()) return null;
  const value = /^\d+$/.test(text.trim()) && text.trim().length <= String(max).length ? Number(text) : NaN;
  return value >= 1 && value <= max ? value : NaN;
}

/** An amount from 0; null for an empty field, NaN for anything else. */
function parseLimit(text: string): number | null {
  if (!text.trim()) return null;
  try {
    const amount = toMinorUnits(text);
    return amount >= 0 ? amount : NaN;
  } catch {
    return NaN;
  }
}

/** Everything but the rate, or the i18n key of the first invalid field. */
export function parseConditions(f: ConditionFields): DepositConditions | string {
  const accrualDay = parseCount(f.accrualDay.trim() || f.openedAt.slice(8, 10), 31);
  if (!accrualDay) return 'deposits.accrualDayInvalid';

  const termMonths = parseCount(f.termMonths, MAX_TERM_MONTHS);
  if (Number.isNaN(termMonths)) return 'deposits.termMonthsInvalid';
  const autoRenew = termMonths != null && f.autoRenew;
  const maturesAt = autoRenew ? null : termMonths != null ? addMonths(f.openedAt, termMonths) : f.maturesAt;
  if (maturesAt != null && maturesAt <= f.openedAt) return 'deposits.maturityBeforeOpening';
  if (f.withdrawal === 'loss' && !autoRenew && maturesAt == null) return 'deposits.lossNeedsTerm';

  const withdrawFeeBps = f.fee.trim() ? parseRate(f.fee) : 0;
  if (typeof withdrawFeeBps === 'string') return 'deposits.feeInvalid';
  const feeFreeDays = withdrawFeeBps > 0 ? parseCount(f.feeFreeDays, MAX_FEE_FREE_DAYS) : 0;
  if (feeFreeDays == null || Number.isNaN(feeFreeDays)) return 'deposits.feeFreeDaysInvalid';

  const minBalance = parseLimit(f.minBalance);
  if (Number.isNaN(minBalance)) return 'deposits.minBalanceInvalid';
  const minOpeningAmount = parseLimit(f.minOpeningAmount);
  if (Number.isNaN(minOpeningAmount)) return 'deposits.minOpeningInvalid';

  return {
    openedAt: f.openedAt,
    maturesAt,
    termMonths,
    autoRenew,
    capitalization: f.capitalization,
    accrualDay,
    canWithdraw: f.withdrawal !== 'none',
    forfeitsInterest: f.withdrawal === 'loss',
    withdrawFeeBps,
    feeFreeDays,
    minBalance,
    minOpeningAmount,
    dayCount: f.dayCount,
  };
}

/** Deposit terms with the first rate from the form, or the i18n key of the first invalid field. */
export function parseTerms(f: TermsFields): DepositTermsInput | string {
  const annualRateBps = parseRate(f.rate);
  if (typeof annualRateBps === 'string') return annualRateBps;
  const conditions = parseConditions(f);
  return typeof conditions === 'string' ? conditions : { ...conditions, annualRateBps };
}
