import { toBasisPoints, toMinorUnits } from '../../lib/money';
import type { DepositTermsInput } from '../../db/writes';
import type { DayCount } from './interest';

export type TermsFields = {
  rate: string;
  capitalization: 'monthly' | 'none';
  openedAt: string;
  accrualDay: string;
  maturesAt: string | null;
  canWithdraw: boolean;
  minBalance: string;
  dayCount: DayCount;
};

const MAX_RATE_BPS = 10_000; // 100 %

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

/** Deposit terms from the form, or the i18n key of the first invalid field. */
export function parseTerms(f: TermsFields): DepositTermsInput | string {
  const annualRateBps = parseRate(f.rate);
  if (typeof annualRateBps === 'string') return annualRateBps;

  const dayText = f.accrualDay.trim() || f.openedAt.slice(8, 10);
  if (!/^\d{1,2}$/.test(dayText)) return 'deposits.accrualDayInvalid';
  const accrualDay = Number(dayText);
  if (accrualDay < 1 || accrualDay > 31) return 'deposits.accrualDayInvalid';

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

  const { openedAt, maturesAt, capitalization, canWithdraw, dayCount } = f;
  return { openedAt, maturesAt, capitalization, accrualDay, canWithdraw, minBalance, dayCount, annualRateBps };
}
