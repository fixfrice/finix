import { signedEffectOnAccount, touchedAccountIds, type TransactionEffectInput } from '../balanceEffects';

describe('signedEffectOnAccount', () => {
  it('income adds to its own account', () => {
    const tx: TransactionEffectInput = { type: 'income', amount: 1000, accountId: 1, toAccountId: null };
    expect(signedEffectOnAccount(tx, 1)).toBe(1000);
  });

  it('income has no effect on an unrelated account', () => {
    const tx: TransactionEffectInput = { type: 'income', amount: 1000, accountId: 1, toAccountId: null };
    expect(signedEffectOnAccount(tx, 2)).toBe(0);
  });

  it('expense subtracts from its own account', () => {
    const tx: TransactionEffectInput = { type: 'expense', amount: 500, accountId: 1, toAccountId: null };
    expect(signedEffectOnAccount(tx, 1)).toBe(-500);
  });

  it('expense has no effect on an unrelated account', () => {
    const tx: TransactionEffectInput = { type: 'expense', amount: 500, accountId: 1, toAccountId: null };
    expect(signedEffectOnAccount(tx, 2)).toBe(0);
  });

  it('transfer subtracts from the source account', () => {
    const tx: TransactionEffectInput = { type: 'transfer', amount: 700, accountId: 1, toAccountId: 2 };
    expect(signedEffectOnAccount(tx, 1)).toBe(-700);
  });

  it('transfer adds to the destination account', () => {
    const tx: TransactionEffectInput = { type: 'transfer', amount: 700, accountId: 1, toAccountId: 2 };
    expect(signedEffectOnAccount(tx, 2)).toBe(700);
  });

  it('transfer has no effect on an account that is neither source nor destination', () => {
    const tx: TransactionEffectInput = { type: 'transfer', amount: 700, accountId: 1, toAccountId: 2 };
    expect(signedEffectOnAccount(tx, 3)).toBe(0);
  });
});

describe('touchedAccountIds', () => {
  it('returns a single account for income/expense (toAccountId null)', () => {
    expect(touchedAccountIds({ accountId: 1, toAccountId: null })).toEqual([1]);
  });

  it('returns both accounts for a transfer', () => {
    expect(touchedAccountIds({ accountId: 1, toAccountId: 2 })).toEqual([1, 2]);
  });
});
