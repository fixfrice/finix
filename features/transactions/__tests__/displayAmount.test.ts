import { displayAmount } from '../displayAmount';

const transfer = { type: 'transfer' as const, amount: 500, accountId: 1, toAccountId: 2 };

describe('displayAmount', () => {
  it('signs a transfer relative to the filtered account', () => {
    expect(displayAmount(transfer, 1)).toBe(-500);
    expect(displayAmount(transfer, 2)).toBe(500);
  });

  it('shows a transfer unsigned when no account is selected', () => {
    expect(displayAmount(transfer, null)).toBe(500);
  });

  it('signs income and expense by their type', () => {
    expect(displayAmount({ type: 'income', amount: 300, accountId: 1, toAccountId: null }, null)).toBe(300);
    expect(displayAmount({ type: 'expense', amount: 300, accountId: 1, toAccountId: null }, 1)).toBe(-300);
  });
});
