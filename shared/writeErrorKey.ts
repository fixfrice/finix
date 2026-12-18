import { DepositTermsError, InsufficientFundsError } from '../db/writes';

const DEPOSIT_TERMS_KEYS: Record<DepositTermsError['reason'], string> = {
  'no-withdrawal': 'deposits.noWithdrawal',
  'min-balance': 'deposits.belowMinBalance',
  'type-locked': 'deposits.typeLocked',
};

/** i18n key for a refusal from db/writes, or null for an unexpected error. */
export function writeErrorKey(e: unknown): string | null {
  if (e instanceof InsufficientFundsError) return 'common.insufficientFunds';
  if (e instanceof DepositTermsError) return DEPOSIT_TERMS_KEYS[e.reason];
  return null;
}
