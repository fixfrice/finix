import { accrualPeriods, accrueInterest, earningBase, forecastToYearEnd, nextAccrual, planDeposit, rateOn, type AccrualTerms, type BalanceEvent, type ExistingAccrual, type Rate } from '../interest';

// Expected values are Σ(balance × bps × days) / (10 000 × 365), rounded half-up, worked out by hand,
// unless a test says 360.
const MILLION = 100_000_000; // 1 000 000 ₸ in tiyn
const rate15 = [{ validFrom: '2026-01-01', annualRateBps: 1500 }];
const march = { start: '2026-03-01', end: '2026-03-31' }; // 30 days

const planAccruals = (terms: AccrualTerms, rates: Rate[], movements: BalanceEvent[], accruals: Map<string, ExistingAccrual>, today: string) =>
  planDeposit(terms, rates, movements, { accruals, costs: new Map() }, today).accruals;

describe('accrueInterest', () => {
  it('1 000 000 ₸ at 15% for 30 days', () => {
    expect(accrueInterest([{ date: '2026-03-01', amount: MILLION }], rate15, march, 365)).toBe(1_232_877);
  });

  it('counts a mid-month top-up from the day it lands', () => {
    const events = [
      { date: '2026-03-01', amount: MILLION },
      { date: '2026-03-16', amount: MILLION },
    ];
    expect(accrueInterest(events, rate15, march, 365)).toBe(1_849_315);
  });

  it('stops counting a withdrawal from the day it leaves', () => {
    const events = [
      { date: '2026-03-01', amount: 2 * MILLION },
      { date: '2026-03-11', amount: -MILLION },
    ];
    expect(accrueInterest(events, rate15, march, 365)).toBe(1_643_836);
  });

  it('applies the rate in force on each day', () => {
    const rates = [
      { validFrom: '2026-01-01', annualRateBps: 1500 },
      { validFrom: '2026-03-16', annualRateBps: 1000 },
    ];
    expect(accrueInterest([{ date: '2026-03-01', amount: MILLION }], rates, march, 365)).toBe(1_027_397);
  });

  it('divides by 365 in a leap year too, so 29 February earns one more day', () => {
    const events = [{ date: '2027-01-01', amount: MILLION }];
    const rates = [{ validFrom: '2027-01-01', annualRateBps: 1500 }];
    expect(accrueInterest(events, rates, { start: '2027-02-01', end: '2027-03-01' }, 365)).toBe(1_150_685);
    expect(accrueInterest(events, rates, { start: '2028-02-01', end: '2028-03-01' }, 365)).toBe(1_191_781);
  });

  it('earns nothing on a zero or negative balance, or without a rate', () => {
    expect(accrueInterest([{ date: '2026-03-01', amount: -MILLION }], rate15, march, 365)).toBe(0);
    expect(accrueInterest([{ date: '2026-03-01', amount: MILLION }], [], march, 365)).toBe(0);
  });
});

describe('a 360-day year', () => {
  const rate132 = [{ validFrom: '2026-01-01', annualRateBps: 1320 }];
  const april = { start: '2026-04-01', end: '2026-05-01' };
  const earned = (balance: number, period = april) => accrueInterest([{ date: '2026-04-01', amount: balance }], rate132, period, 360);

  it('500 000 ₸ at 13,2% for 30 days is exactly 5 500 ₸', () => {
    expect(earned(50_000_000)).toBe(550_000);
  });

  it('30 days with that interest capitalized bring 60,50 ₸ more', () => {
    expect(earned(50_550_000)).toBe(556_050);
  });

  it('counts the days as they are: a month of 31 earns for 31, compounding', () => {
    const plan = planAccruals(
      { openedAt: '2026-04-01', maturesAt: null, capitalization: 'monthly', accrualDay: 1, dayCount: 360 },
      rate132,
      [{ date: '2026-04-01', amount: 50_000_000 }],
      new Map(),
      '2026-06-01'
    );
    expect(plan.map((a) => a.amount)).toEqual([550_000, 574_585]);
  });
});

const terms: AccrualTerms = { openedAt: '2026-03-01', maturesAt: null, capitalization: 'monthly', accrualDay: 1, dayCount: 365 };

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

describe('earningBase', () => {
  const opened = { date: '2026-01-01', amount: MILLION };

  it('takes movements and paid interest alike when capitalized', () => {
    const paid = [{ date: '2026-02-01', amount: 1_000 }];
    expect(earningBase('monthly', [opened], paid)).toEqual([opened, ...paid]);
  });

  it('without capitalization, takes withdrawals from paid interest first, the rest from the principal', () => {
    const paid = [
      { date: '2026-02-01', amount: 1_000 },
      { date: '2026-03-01', amount: 1_000 },
    ];
    const movements = [opened, { date: '2026-02-10', amount: -600 }, { date: '2026-03-01', amount: -2_000 }, { date: '2026-03-05', amount: 500 }];
    // 2026-02-10 takes 600 of 1 000 paid; 2026-03-01 is paid 1 000 first, takes 1 400, 600 from the principal.
    expect(earningBase('none', movements, paid)).toEqual([
      opened,
      { date: '2026-03-01', amount: -600 },
      { date: '2026-03-05', amount: 500 },
    ]);
  });

  it('ignores paid interest that nothing withdraws', () => {
    expect(earningBase('none', [opened], [{ date: '2026-02-01', amount: 1_000 }])).toEqual([opened]);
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

  it('without capitalization, keeps the principal earning when only interest is withdrawn', () => {
    const none = { ...novTerms, capitalization: 'none' as const };
    const interestOnly = [...events, { date: '2026-12-10', amount: -1_232_877 }];
    expect(planAccruals(none, rate15, interestOnly, new Map(), '2027-01-01').map((a) => a.amount)).toEqual([1_232_877, 1_273_973]);

    // 100 000 ₸ more than the interest: December is 9 days on 1 000 000 ₸ and 22 days on 900 000 ₸.
    const beyond = [...events, { date: '2026-12-10', amount: -1_232_877 - 10_000_000 }];
    expect(planAccruals(none, rate15, beyond, new Map(), '2027-01-01').map((a) => a.amount)).toEqual([1_232_877, 1_183_562]);
  });

  it('without capitalization, takes withdrawals from an edited accrual by its edited amount', () => {
    const none = { ...novTerms, capitalization: 'none' as const };
    const existing = new Map([['2026-12', { amount: 1_000_000, edited: true }]]);
    // 10 000 ₸ paid, 12 328,77 ₸ withdrawn: 2 328,77 ₸ comes from the principal for the last 22 days.
    const withdrawn = [...events, { date: '2026-12-10', amount: -1_232_877 }];
    expect(planAccruals(none, rate15, withdrawn, existing, '2027-01-01')).toEqual([
      { period: '2027-01', date: '2027-01-01', amount: 1_271_867 },
    ]);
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

  it('counts the accruals paid by 31 December, compounding them', () => {
    // October (31 days), paid 1 November; November (30 days) on 1 000 000 ₸ + that, paid 1 December
    expect(forecastToYearEnd({ ...terms, openedAt: '2026-01-01' }, rate15, opened, [], [], '2026-10-01')).toBe(1_273_973 + 1_248_583);
  });

  it('counts the current period from its start, and stops at maturity', () => {
    const t = { ...terms, openedAt: '2026-01-01', capitalization: 'none' as const };
    expect(forecastToYearEnd(t, rate15, opened, [], [], '2026-11-01')).toBe(1_232_877);
    expect(forecastToYearEnd(t, rate15, opened, [], [], '2026-11-16')).toBe(1_232_877); // all 30 days of November
    expect(forecastToYearEnd({ ...t, maturesAt: '2026-11-02' }, rate15, opened, [], [], '2026-11-01')).toBe(41_096);
    expect(forecastToYearEnd({ ...t, maturesAt: '2026-06-01' }, rate15, opened, [], [], '2026-11-01')).toBe(0);
  });

  it('leaves out December interest paid on 1 January', () => {
    const t = { ...terms, openedAt: '2026-01-01', capitalization: 'none' as const };
    expect(forecastToYearEnd(t, rate15, opened, [], [], '2026-12-01')).toBe(0);
    expect(forecastToYearEnd({ ...t, maturesAt: '2027-01-01' }, rate15, opened, [], [], '2026-12-16')).toBe(0);
  });

  describe('with an accrual day other than the 1st', () => {
    const on15th = { ...terms, openedAt: '2026-01-15', accrualDay: 15 };
    const events = [{ date: '2026-01-15', amount: MILLION }];

    it('counts nothing after the last accrual of the year', () => {
      expect(forecastToYearEnd({ ...on15th, capitalization: 'none' }, rate15, events, [], [], '2026-12-20')).toBe(0);
    });

    it('counts the current period up to its accrual on 15 December', () => {
      // 15 November → 15 December, 30 days
      expect(forecastToYearEnd(on15th, rate15, events, [], [], '2026-12-10')).toBe(1_232_877);
    });

    it('counts the accrual at a maturity before the year ends', () => {
      // 15 December → 25 December: 10 days
      expect(forecastToYearEnd({ ...on15th, capitalization: 'none', maturesAt: '2026-12-25' }, rate15, events, [], [], '2026-12-20')).toBe(410_959);
    });
  });

  it('without capitalization, does not let a withdrawal of paid interest lower the forecast', () => {
    const t = { ...terms, openedAt: '2026-01-01', capitalization: 'none' as const };
    const paid = [{ date: '2026-02-01', amount: 1_273_973 }];
    const withdrawn = [...opened, { date: '2026-02-10', amount: -1_273_973 }];
    expect(forecastToYearEnd(t, rate15, withdrawn, [], paid, '2026-11-16')).toBe(1_232_877);
  });

  it('counts passed days with the balance they had, and ignores movements after today', () => {
    const t = { ...terms, openedAt: '2026-01-01', capitalization: 'none' as const };
    const events = [
      ...opened,
      { date: '2026-11-10', amount: MILLION },
      { date: '2026-11-20', amount: MILLION },
    ];
    // 1 000 000 ₸ × 30 days + 1 000 000 ₸ × 21 days, paid 1 December
    expect(forecastToYearEnd(t, rate15, events, [], [], '2026-11-16')).toBe(2_095_890);
  });
});

describe('nextAccrual', () => {
  const none = { ...terms, openedAt: '2026-01-01', capitalization: 'none' as const };
  const opened = [{ date: '2026-01-01', amount: MILLION }];

  it('closes the current period at its accrual date, on the balance as it is today', () => {
    const later = [...opened, { date: '2026-11-20', amount: MILLION }];
    expect(nextAccrual(none, rate15, later, [], [], '2026-11-16')).toEqual({ period: '2026-12', date: '2026-12-01', amount: 1_232_877 });
  });

  it('on an accrual day, is the period that starts that day', () => {
    expect(nextAccrual(none, rate15, opened, [], [], '2026-12-01')).toEqual({ period: '2027-01', date: '2027-01-01', amount: 1_273_973 });
  });

  it('compounds the interest paid so far when capitalized', () => {
    const paid = [{ date: '2026-11-01', amount: 1_273_973 }];
    expect(nextAccrual({ ...none, capitalization: 'monthly' }, rate15, opened, [], paid, '2026-11-16')?.amount).toBe(1_248_583);
    expect(nextAccrual(none, rate15, opened, [], paid, '2026-11-16')?.amount).toBe(1_232_877);
  });

  it('ends at maturity, and is null once the deposit has matured', () => {
    const matures = { ...none, maturesAt: '2026-11-20' };
    // 1 November → 20 November: 19 days
    expect(nextAccrual(matures, rate15, opened, [], [], '2026-11-16')).toEqual({ period: '2026-12', date: '2026-11-20', amount: 780_822 });
    expect(nextAccrual(matures, rate15, opened, [], [], '2026-11-20')).toBeNull();
  });

  it('for a deposit opened in the future, is its first accrual, with nothing earned yet', () => {
    const future = { ...none, openedAt: '2027-03-10' };
    const events = [{ date: '2027-03-10', amount: MILLION }];
    expect(nextAccrual(future, rate15, events, [], [], '2026-12-16')).toEqual({ period: '2027-04', date: '2027-04-01', amount: 0 });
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
