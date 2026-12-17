import { signedEffectOnAccount, type TransactionEffectInput } from '../../db/balanceEffects';

/**
 * Amount as the list shows it. With an account filter every row is signed from that account's
 * point of view (an incoming transfer is +). Without one a transfer has no side, so it stays
 * unsigned and is not coloured.
 */
export function displayAmount(
  tx: TransactionEffectInput,
  perspectiveAccountId: number | null
): { value: number; signed: boolean } {
  if (perspectiveAccountId != null) return { value: signedEffectOnAccount(tx, perspectiveAccountId), signed: true };
  if (tx.type === 'transfer') return { value: tx.amount, signed: false };
  return { value: signedEffectOnAccount(tx, tx.accountId), signed: true };
}
