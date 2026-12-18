import { toBasisPoints, toMinorUnits } from '../../lib/money';
import type { DepositTermsInput } from '../../db/writes';

export type TermsFields = {
  rate: string;
  capitalization: 'monthly' | 'none';
  openedAt: string;
  accrualDay: string;
  maturesAt: string | null;
  canWithdraw: boolean;
  minBalance: string;
};

/** The rate in basis points, or the i18n key of what is wrong with the input. */
export function parseRate(text: string): number | string {
  let bps: number;
  try {
    bps = toBasisPoints(text);
  } catch {
    return 'deposits.rateRequired';
  }
  return bps < 0 ? 'deposits.rateInvalid' : bps;
}

/** Deposit terms from the form, or the i18n key of the first invalid field. */
export function parseTerms(f: TermsFields): DepositTermsInput | string {
  const annualRateBps = parseRate(f.rate);
  if (typeof annualRateBps === 'string') return annualRateBps;

  const accrualDay = f.accrualDay.trim() ? Number(f.accrualDay) : Number(f.openedAt.slice(8, 10));
  if (!Number.isInteger(accrualDay) || accrualDay < 1 || accrualDay > 31) return 'deposits.accrualDayInvalid';

  if (f.maturesAt != null && f.maturesAt <= f.openedAt) return 'deposits.maturityBeforeOpening';

  let minBalance: number | null = null;
  if (f.minBalance.trim()) {
    try {
      minBalance = toMinorUnits(f.minBalance);
    } catch {
      return 'deposits.minBalanceInvalid';
    }
    if (minBalance < 0) return 'deposits.minBalanceInvalid';
  }

  const { openedAt, maturesAt, capitalization, canWithdraw } = f;
  return { openedAt, maturesAt, capitalization, accrualDay, canWithdraw, minBalance, annualRateBps };
}
