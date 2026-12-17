import { signedEffectOnAccount, type TransactionEffectInput } from '../../db/balanceEffects';

/**
 * Amount as the list shows it. With an account filter every row is signed from that account's
 * point of view (an incoming transfer is +). Without one a transfer has no side, so it stays
 * unsigned.
 */
export function displayAmount(tx: TransactionEffectInput, perspectiveAccountId: number | null): number {
  if (perspectiveAccountId != null) return signedEffectOnAccount(tx, perspectiveAccountId);
  return tx.type === 'transfer' ? tx.amount : signedEffectOnAccount(tx, tx.accountId);
}
