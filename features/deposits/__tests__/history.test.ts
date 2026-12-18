import { historyKind } from '../history';

describe('historyKind', () => {
  const transfer = { type: 'transfer' as const, source: 'manual', accountId: 1, toAccountId: 2 };

  it('tells top-ups from withdrawals by the side the deposit is on', () => {
    expect(historyKind(transfer, 2)).toBe('topUp');
    expect(historyKind(transfer, 1)).toBe('withdraw');
  });

  it('recognises accruals by source, and leaves plain income or expense as other', () => {
    expect(historyKind({ type: 'income', source: 'interest', accountId: 2, toAccountId: null }, 2)).toBe('interest');
    expect(historyKind({ type: 'income', source: 'manual', accountId: 2, toAccountId: null }, 2)).toBe('other');
  });
});
