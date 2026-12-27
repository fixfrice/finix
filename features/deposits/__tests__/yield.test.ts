import { effectiveRate, expectedIncome, yieldComparison } from '../yield';

const MILLION = 100_000_000;

describe('effectiveRate', () => {
  it('turns 16,67 % nominal with capitalization into about 18 %', () => {
    expect(effectiveRate(1667, 'monthly', 365)).toBe(1800);
    expect(effectiveRate(1667, 'monthly', 360)).toBe(1827);
  });

  it('without capitalization is the nominal rate, more by 365/360 in a 360-day year', () => {
    expect(effectiveRate(2000, 'none', 365)).toBe(2000);
    expect(effectiveRate(1800, 'none', 360)).toBe(1825);
    expect(effectiveRate(0, 'monthly', 360)).toBe(0);
  });
});

describe('expectedIncome', () => {
  const terms = { annualRateBps: 2000, capitalization: 'none' as const, dayCount: 365 as const };

  it('3 months at 20 % bring 5 %', () => {
    expect(expectedIncome(terms, MILLION, 3)).toBe(5_000_000);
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
