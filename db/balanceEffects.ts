// Pure logic, deliberately free of drizzle/expo-sqlite imports so it's fast-unit-testable and
// shares no state with the native layer. Used by db/writes.ts for overdraft checks on create,
// edit, and delete alike -- kept in one place so it can't drift from the SQL view's CASE logic.

export type TransactionEffectInput = {
  type: 'income' | 'expense' | 'transfer';
  amount: number;
  accountId: number;
  toAccountId: number | null;
};

/**
 * Mirrors the CASE expression in db/schema.ts's `account_balances` SQL view exactly:
 * income → +amount on its account; expense → -amount; transfer → -amount on the source
 * account, +amount on the destination account; anything else → 0 (transaction doesn't
 * touch this account at all). If the view's CASE logic ever changes, this must change
 * with it -- there is no single source of truth shared between SQL and TS.
 */
export function signedEffectOnAccount(tx: TransactionEffectInput, perspectiveAccountId: number): number {
  if (tx.type === 'income' && tx.accountId === perspectiveAccountId) return tx.amount;
  if (tx.type === 'expense' && tx.accountId === perspectiveAccountId) return -tx.amount;
  if (tx.type === 'transfer' && tx.accountId === perspectiveAccountId) return -tx.amount;
  if (tx.type === 'transfer' && tx.toAccountId === perspectiveAccountId) return tx.amount;
  return 0;
}

/** The set of accounts a transaction touches at all (1 for income/expense, up to 2 for transfer). */
export function touchedAccountIds(tx: Pick<TransactionEffectInput, 'accountId' | 'toAccountId'>): number[] {
  return tx.toAccountId !== null ? [tx.accountId, tx.toAccountId] : [tx.accountId];
}
