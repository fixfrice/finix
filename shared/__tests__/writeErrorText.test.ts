import type { TFunction } from 'i18next';
import { DepositTermsError, InsufficientFundsError } from '../../db/writes';
import { formatMoney } from '../../lib/money';
import { writeErrorText } from '../writeErrorText';

const t = ((key: string, options?: Record<string, unknown>) => (options ? `${key} ${JSON.stringify(options)}` : key)) as unknown as TFunction;

describe('writeErrorText', () => {
  it('explains a refusal caused by interest taken back', () => {
    const amount = JSON.stringify({ amount: formatMoney(150) });
    expect(writeErrorText(new InsufficientFundsError(1, -150, 150), t)).toBe(`deposits.interestLostNegative ${amount}`);
    expect(writeErrorText(new DepositTermsError(1, 'min-balance', 150), t)).toBe(`deposits.interestLostMinBalance ${amount}`);
  });

  it('puts the costs of an early withdrawal first', () => {
    const amount = JSON.stringify({ amount: formatMoney(150) });
    expect(writeErrorText(new InsufficientFundsError(1, -1, 20, 150), t)).toBe(`deposits.costsNegative ${amount}`);
    expect(writeErrorText(new DepositTermsError(1, 'min-balance', 20, 150), t)).toBe(`deposits.costsMinBalance ${amount}`);
  });

  it('keeps the plain texts otherwise', () => {
    expect(writeErrorText(new InsufficientFundsError(1, -1), t)).toBe('common.insufficientFunds');
    expect(writeErrorText(new DepositTermsError(1, 'min-balance'), t)).toBe('deposits.belowMinBalance');
    expect(writeErrorText(new DepositTermsError(1, 'no-withdrawal', 150), t)).toBe('deposits.noWithdrawal');
    expect(writeErrorText(new DepositTermsError(1, 'rate-before-opening'), t)).toBe('deposits.rateBeforeOpening');
    expect(writeErrorText(new Error('boom'), t)).toBeNull();
  });
});
