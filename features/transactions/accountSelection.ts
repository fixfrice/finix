export type AccountForSelection = { id: number; type: 'cash' | 'card' | 'deposit' };

/**
 * Returns the account to auto-select for a new transaction, or null if the user must choose
 * explicitly. Fires only when there is EXACTLY ONE account among cash+card combined -- deposit
 * accounts never count toward this in either direction, and one cash + one card is already two
 * non-deposit accounts, so that case is left to the user too.
 */
export function selectDefaultAccount(accounts: AccountForSelection[]): number | null {
  const nonDeposit = accounts.filter((a) => a.type === 'cash' || a.type === 'card');
  return nonDeposit.length === 1 ? nonDeposit[0].id : null;
}
