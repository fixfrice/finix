import { parseConditions, parseRate, parseTerms, withdrawalMode, type TermsFields } from '../termsForm';

const fields: TermsFields = {
  rate: '15,5',
  capitalization: 'monthly',
  openedAt: '2026-03-14',
  accrualDay: '',
  maturesAt: null,
  termMonths: '',
  autoRenew: true,
  withdrawal: 'free',
  fee: '',
  feeFreeDays: '',
  minBalance: '',
  minOpeningAmount: '',
  dayCount: 360,
};

describe('parseRate', () => {
  it('takes rates from 0 to 100 %', () => {
    expect(parseRate('15,5')).toBe(1550);
    expect(parseRate('0')).toBe(0);
    expect(parseRate('100')).toBe(10_000);
    expect(parseRate('100,00')).toBe(10_000);
  });

  it('names what is wrong with any other input', () => {
    expect(parseRate(' ')).toBe('deposits.rateRequired');
    expect(parseRate('-1')).toBe('deposits.rateFormat');
    expect(parseRate('15abc')).toBe('deposits.rateFormat');
    expect(parseRate('15,555')).toBe('deposits.rateFormat');
    expect(parseRate('100,01')).toBe('deposits.rateInvalid');
    expect(parseRate('155')).toBe('deposits.rateInvalid');
  });
});

describe('parseTerms', () => {
  it('defaults the accrual day to the opening day', () => {
    expect(parseTerms(fields)).toEqual({
      openedAt: '2026-03-14',
      maturesAt: null,
      capitalization: 'monthly',
      accrualDay: 14,
      canWithdraw: true,
      termMonths: null,
      autoRenew: false,
      forfeitsInterest: false,
      withdrawFeeBps: 0,
      feeFreeDays: 0,
      minBalance: null,
      minOpeningAmount: null,
      dayCount: 360,
      annualRateBps: 1550,
    });
  });

  it('names the invalid field', () => {
    expect(parseTerms({ ...fields, rate: '-5' })).toBe('deposits.rateFormat');
    expect(parseTerms({ ...fields, rate: '101' })).toBe('deposits.rateInvalid');
    for (const accrualDay of ['32', '0', '1e1', '0x1F', '5.0', '-5', '+5', '015']) {
      expect(parseTerms({ ...fields, accrualDay })).toBe('deposits.accrualDayInvalid');
    }
    expect(parseTerms({ ...fields, accrualDay: ' 31 ' })).toMatchObject({ accrualDay: 31 });
    expect(parseTerms({ ...fields, accrualDay: '05' })).toMatchObject({ accrualDay: 5 });
    expect(parseTerms({ ...fields, maturesAt: '2026-03-14' })).toBe('deposits.maturityBeforeOpening');
    expect(parseTerms({ ...fields, maturesAt: '2026-01-01' })).toBe('deposits.maturityBeforeOpening');
    expect(parseTerms({ ...fields, minBalance: '-100' })).toBe('deposits.minBalanceInvalid');
    expect(parseTerms({ ...fields, minBalance: 'abc' })).toBe('deposits.minBalanceInvalid');
    for (const minBalance of ['1.000,50', '500abc', '1e3', '19,995']) {
      expect(parseTerms({ ...fields, minBalance })).toBe('deposits.minBalanceInvalid');
    }
  });

  it('takes a maturity after opening and a minimum balance of zero or more', () => {
    expect(parseTerms({ ...fields, maturesAt: '2026-03-15', minBalance: '0' })).toMatchObject({ maturesAt: '2026-03-15', minBalance: 0 });
    expect(parseTerms({ ...fields, minBalance: '1 000,5' })).toMatchObject({ minBalance: 100_050 });
  });
});

describe('parseConditions', () => {
  it('describes a 3-month deposit that renews, burns interest and charges a fee', () => {
    const saver = { ...fields, termMonths: '3', withdrawal: 'loss' as const, fee: '0,95', feeFreeDays: '15', minOpeningAmount: '100 000' };
    expect(parseConditions(saver)).toMatchObject({
      maturesAt: null,
      termMonths: 3,
      autoRenew: true,
      canWithdraw: true,
      forfeitsInterest: true,
      withdrawFeeBps: 95,
      feeFreeDays: 15,
      minOpeningAmount: 10_000_000,
    });
  });

  it('ends after the term without auto-renewal, ignoring a date set by hand', () => {
    expect(parseConditions({ ...fields, termMonths: '3', autoRenew: false, maturesAt: '2030-01-01' })).toMatchObject({
      maturesAt: '2026-06-14',
      autoRenew: false,
    });
    expect(parseConditions({ ...fields, maturesAt: '2030-01-01' })).toMatchObject({ maturesAt: '2030-01-01', autoRenew: false });
  });

  it('names the invalid field', () => {
    for (const termMonths of ['0', '241', '1,5', '-3']) {
      expect(parseConditions({ ...fields, termMonths })).toBe('deposits.termMonthsInvalid');
    }
    expect(parseConditions({ ...fields, withdrawal: 'loss' })).toBe('deposits.lossNeedsTerm');
    expect(parseConditions({ ...fields, fee: '101' })).toBe('deposits.feeInvalid');
    expect(parseConditions({ ...fields, fee: '1' })).toBe('deposits.feeFreeDaysInvalid');
    expect(parseConditions({ ...fields, fee: '1', feeFreeDays: '366' })).toBe('deposits.feeFreeDaysInvalid');
    expect(parseConditions({ ...fields, minOpeningAmount: '-1' })).toBe('deposits.minOpeningInvalid');
  });

  it('reads the withdrawal mode back', () => {
    for (const withdrawal of ['free', 'loss', 'none'] as const) {
      const parsed = parseConditions({ ...fields, termMonths: '3', withdrawal });
      expect(withdrawalMode(parsed as { canWithdraw: boolean; forfeitsInterest: boolean })).toBe(withdrawal);
    }
  });
});
