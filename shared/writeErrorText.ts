import type { TFunction } from 'i18next';
import { DepositTermsError, InsufficientFundsError } from '../db/writes';
import { formatMoney } from '../lib/money';

const DEPOSIT_TERMS_KEYS: Record<DepositTermsError['reason'], string> = {
  'no-withdrawal': 'deposits.noWithdrawal',
  'min-balance': 'deposits.belowMinBalance',
  'min-balance-above-balance': 'deposits.minBalanceAboveBalance',
  'type-locked': 'deposits.typeLocked',
  'rate-before-opening': 'deposits.rateBeforeOpening',
  'below-min-opening': 'deposits.belowMinOpening',
};

/**
 * The user-facing text of a refusal from db/writes, or null for an unexpected error. When the
 * refusal comes from the costs of an early withdrawal, or from interest recomputed back in time, the text says so: otherwise withdrawing
 * exactly the balance on screen and being told it is not enough makes no sense.
 */
export function writeErrorText(e: unknown, t: TFunction): string | null {
  if (e instanceof InsufficientFundsError) {
    if (e.withdrawalCosts > 0) return t('deposits.costsNegative', { amount: formatMoney(e.withdrawalCosts) });
    return e.interestLost > 0
      ? t('deposits.interestLostNegative', { amount: formatMoney(e.interestLost) })
      : t('common.insufficientFunds');
  }
  if (e instanceof DepositTermsError) {
    if (e.reason === 'min-balance' && e.withdrawalCosts > 0) {
      return t('deposits.costsMinBalance', { amount: formatMoney(e.withdrawalCosts) });
    }
    return e.reason === 'min-balance' && e.interestLost > 0
      ? t('deposits.interestLostMinBalance', { amount: formatMoney(e.interestLost) })
      : t(DEPOSIT_TERMS_KEYS[e.reason]);
  }
  return null;
}
