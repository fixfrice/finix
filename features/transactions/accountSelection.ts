export type AccountForSelection = { id: number; type: 'cash' | 'card' | 'deposit' };

/**
 * Returns the account to auto-select on the transaction form, or null if the user must choose
 * explicitly. Fires only when there is EXACTLY ONE account among cash+card combined -- deposit
 * accounts never count toward this in either direction, and one cash + one card is already two
 * non-deposit accounts, so that case shows the chip row too, not an auto-select.
 */
export function selectDefaultAccount(accounts: AccountForSelection[]): number | null {
  const nonDeposit = accounts.filter((a) => a.type === 'cash' || a.type === 'card');
  return nonDeposit.length === 1 ? nonDeposit[0].id : null;
}
