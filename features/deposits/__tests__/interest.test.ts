import { accrualPeriods, accrueInterest, forecastToYearEnd, planAccruals, rateOn, type AccrualTerms } from '../interest';

// Expected values are Σ(balance × bps × days) / (10 000 × 365), rounded half-up, worked out by hand.
const MILLION = 100_000_000; // 1 000 000 ₸ in tiyn
const rate15 = [{ validFrom: '2026-01-01', annualRateBps: 1500 }];
const march = { start: '2026-03-01', end: '2026-03-31' }; // 30 days

describe('accrueInterest', () => {
  it('1 000 000 ₸ at 15% for 30 days', () => {
    expect(accrueInterest([{ date: '2026-03-01', amount: MILLION }], rate15, march)).toBe(1_232_877);
  });

  it('counts a mid-month top-up from the day it lands', () => {
    const events = [
      { date: '2026-03-01', amount: MILLION },
      { date: '2026-03-16', amount: MILLION },
    ];
    expect(accrueInterest(events, rate15, march)).toBe(1_849_315);
  });

  it('stops counting a withdrawal from the day it leaves', () => {
    const events = [
      { date: '2026-03-01', amount: 2 * MILLION },
      { date: '2026-03-11', amount: -MILLION },
    ];
    expect(accrueInterest(events, rate15, march)).toBe(1_643_836);
  });

  it('applies the rate in force on each day', () => {
    const rates = [
      { validFrom: '2026-01-01', annualRateBps: 1500 },
      { validFrom: '2026-03-16', annualRateBps: 1000 },
    ];
    expect(accrueInterest([{ date: '2026-03-01', amount: MILLION }], rates, march)).toBe(1_027_397);
  });

  it('divides by 365 in a leap year too, so 29 February earns one more day', () => {
    const events = [{ date: '2027-01-01', amount: MILLION }];
    const rates = [{ validFrom: '2027-01-01', annualRateBps: 1500 }];
    expect(accrueInterest(events, rates, { start: '2027-02-01', end: '2027-03-01' })).toBe(1_150_685);
    expect(accrueInterest(events, rates, { start: '2028-02-01', end: '2028-03-01' })).toBe(1_191_781);
  });

  it('earns nothing on a zero or negative balance, or without a rate', () => {
    expect(accrueInterest([{ date: '2026-03-01', amount: -MILLION }], rate15, march)).toBe(0);
    expect(accrueInterest([{ date: '2026-03-01', amount: MILLION }], [], march)).toBe(0);
  });
});

const terms: AccrualTerms = { openedAt: '2026-03-01', maturesAt: null, capitalization: 'monthly', accrualDay: 1 };

describe('accrualPeriods', () => {
  it('starts at opening and returns only periods closed by the given day', () => {
    expect(accrualPeriods(terms, '2026-05-15')).toEqual([
      { period: '2026-04', start: '2026-03-01', end: '2026-04-01' },
      { period: '2026-05', start: '2026-04-01', end: '2026-05-01' },
    ]);
  });

  it('moves an accrual day past the end of a short month to its last day', () => {
    const periods = accrualPeriods({ ...terms, openedAt: '2027-01-10', accrualDay: 31 }, '2027-04-30');
    expect(periods.map((p) => p.end)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  });

  it('ends at maturity, labelled as the accrual it replaces', () => {
    expect(accrualPeriods({ ...terms, maturesAt: '2026-04-10' }, '2026-12-31')).toEqual([
      { period: '2026-04', start: '2026-03-01', end: '2026-04-01' },
      { period: '2026-05', start: '2026-04-01', end: '2026-04-10' },
    ]);
  });
});

describe('planAccruals', () => {
  const events = [{ date: '2026-11-01', amount: MILLION }];
  const novTerms = { ...terms, openedAt: '2026-11-01' };

  it('compounds monthly: November interest earns in December', () => {
    expect(planAccruals(novTerms, rate15, events, new Map(), '2027-01-01')).toEqual([
      { period: '2026-12', date: '2026-12-01', amount: 1_232_877 },
      { period: '2027-01', date: '2027-01-01', amount: 1_289_679 },
    ]);
  });

  it('does not compound without capitalization', () => {
    const plan = planAccruals({ ...novTerms, capitalization: 'none' }, rate15, events, new Map(), '2027-01-01');
    expect(plan.map((a) => a.amount)).toEqual([1_232_877, 1_273_973]);
  });

  it('leaves an edited accrual out of the plan but compounds its amount', () => {
    const existing = new Map([['2026-12', { amount: 1_000_000, edited: true }]]);
    expect(planAccruals(novTerms, rate15, events, existing, '2027-01-01')).toEqual([
      { period: '2027-01', date: '2027-01-01', amount: 1_286_712 }, // (1 000 000 ₸ + 10 000 ₸) × 15% × 31/365
    ]);
  });
});

describe('forecastToYearEnd', () => {
  const opened = [{ date: '2026-01-01', amount: MILLION }];

  it('compounds the remaining months of the year at the current balance', () => {
    expect(forecastToYearEnd({ ...terms, openedAt: '2026-01-01' }, rate15, opened, '2026-11-01')).toBe(2_522_556);
  });

  it('counts the current period from its start, and stops at maturity', () => {
    const t = { ...terms, openedAt: '2026-01-01', capitalization: 'none' as const };
    expect(forecastToYearEnd(t, rate15, opened, '2026-12-01')).toBe(1_273_973);
    expect(forecastToYearEnd(t, rate15, opened, '2026-12-16')).toBe(1_273_973); // all 31 days of December
    expect(forecastToYearEnd({ ...t, maturesAt: '2026-12-02' }, rate15, opened, '2026-12-01')).toBe(41_096);
    expect(forecastToYearEnd({ ...t, maturesAt: '2026-06-01' }, rate15, opened, '2026-12-01')).toBe(0);
  });

  describe('with an accrual day other than the 1st', () => {
    const on15th = { ...terms, openedAt: '2026-01-15', accrualDay: 15 };
    const events = [{ date: '2026-01-15', amount: MILLION }];

    it('counts the tail from the last accrual to 1 January', () => {
      // 15 December → 1 January: 17 days
      expect(forecastToYearEnd({ ...on15th, capitalization: 'none' }, rate15, events, '2026-12-20')).toBe(698_630);
    });

    it('compounds the current period into the tail', () => {
      // 15 November → 15 December, 30 days: 1 232 877; then 17 days on 1 000 000 ₸ + that
      expect(forecastToYearEnd(on15th, rate15, events, '2026-12-10')).toBe(1_232_877 + 707_243);
    });

    it('cuts the tail at a maturity before the year ends', () => {
      // 15 December → 25 December: 10 days
      expect(forecastToYearEnd({ ...on15th, capitalization: 'none', maturesAt: '2026-12-25' }, rate15, events, '2026-12-20')).toBe(410_959);
    });
  });

  it('counts passed days with the balance they had, and ignores movements after today', () => {
    const t = { ...terms, openedAt: '2026-01-01', capitalization: 'none' as const };
    const events = [
      ...opened,
      { date: '2026-12-10', amount: MILLION },
      { date: '2026-12-20', amount: MILLION },
    ];
    // 1 000 000 ₸ × 31 days + 1 000 000 ₸ × 22 days
    expect(forecastToYearEnd(t, rate15, events, '2026-12-16')).toBe(2_178_082);
  });
});

describe('rateOn', () => {
  it('picks the latest rate valid on the day, whatever the input order', () => {
    const rates = [
      { validFrom: '2026-06-01', annualRateBps: 1200 },
      { validFrom: '2026-01-01', annualRateBps: 1500 },
    ];
    expect(rateOn(rates, '2025-12-31')).toBeNull();
    expect(rateOn(rates, '2026-05-31')).toBe(1500);
    expect(rateOn(rates, '2026-06-01')).toBe(1200);
  });
});
