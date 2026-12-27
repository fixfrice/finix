import { parseRate, parseTerms, type TermsFields } from '../termsForm';

const fields: TermsFields = {
  rate: '15,5',
  capitalization: 'monthly',
  openedAt: '2026-03-14',
  accrualDay: '',
  maturesAt: null,
  canWithdraw: true,
  minBalance: '',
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
      minBalance: null,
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
