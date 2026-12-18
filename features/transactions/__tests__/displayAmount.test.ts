import { displayAmount } from '../displayAmount';

const transfer = { type: 'transfer' as const, amount: 500, accountId: 1, toAccountId: 2 };

describe('displayAmount', () => {
  it('signs a transfer relative to the filtered account', () => {
    expect(displayAmount(transfer, 1)).toEqual({ value: -500, signed: true });
    expect(displayAmount(transfer, 2)).toEqual({ value: 500, signed: true });
  });

  it('shows a transfer unsigned and uncoloured when no account is selected', () => {
    expect(displayAmount(transfer, null)).toEqual({ value: 500, signed: false });
  });

  it('signs income and expense by their type', () => {
    expect(displayAmount({ type: 'income', amount: 300, accountId: 1, toAccountId: null }, null)).toEqual({
      value: 300,
      signed: true,
    });
    expect(displayAmount({ type: 'expense', amount: 300, accountId: 1, toAccountId: null }, 1)).toEqual({
      value: -300,
      signed: true,
    });
  });
});
