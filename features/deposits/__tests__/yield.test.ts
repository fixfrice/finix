import { effectiveRate, expectedIncome, yieldComparison } from '../yield';

const MILLION = 100_000_000;

describe('effectiveRate', () => {
  it.each([
    [1667, 1800],
    [1840, 2000],
  ])('matches the bank: %i bps nominal with capitalization is %i', (nominal, effective) => {
    expect(effectiveRate(nominal, 'monthly')).toBe(effective);
  });

  it('is the nominal rate without capitalization', () => {
    expect(effectiveRate(1667, 'none')).toBe(1667);
    expect(effectiveRate(0, 'monthly')).toBe(0);
  });
});

describe('expectedIncome', () => {
  const terms = { annualRateBps: 2000, capitalization: 'none' as const, dayCount: 365 as const };

  it('3 months at 20 % bring 5 %', () => {
    expect(expectedIncome(terms, MILLION, 3)).toBe(5_000_000);
  });

  it('follows the accrual base: a 360-day year pays 365/360', () => {
    expect(expectedIncome({ ...terms, annualRateBps: 1800, dayCount: 360 }, MILLION, 12)).toBe(18_250_000);
  });

  it('is nothing on a negative balance', () => {
    expect(expectedIncome(terms, -MILLION, 12)).toBe(0);
  });
});

describe('yieldComparison', () => {
  it('puts the best effective rate first, not the best nominal one', () => {
    const plain = { id: 1, annualRateBps: 1700, capitalization: 'none' as const, dayCount: 365 as const };
    const capitalized = { id: 2, annualRateBps: 1667, capitalization: 'monthly' as const, dayCount: 365 as const };
    expect(yieldComparison([plain, capitalized], MILLION)).toEqual([
      { ...capitalized, effectiveBps: 1800, yearIncome: expect.any(Number) },
      { ...plain, effectiveBps: 1700, yearIncome: 17_000_000 },
    ]);
  });
});
