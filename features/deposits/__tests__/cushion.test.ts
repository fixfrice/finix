import { cushionPlan, liquidAmount } from '../cushion';

const TODAY = '2026-03-11';
const free = { maturesAt: null, canWithdraw: true, minBalance: null };

describe('liquidAmount', () => {
  it('takes cash and cards as they are, debt included', () => {
    expect(liquidAmount(500, null, TODAY)).toBe(500);
    expect(liquidAmount(-300, null, TODAY)).toBe(-300);
  });

  it('counts a deposit only when it can be emptied for free', () => {
    expect(liquidAmount(1_000, free, TODAY)).toBe(1_000);
    expect(liquidAmount(1_000, { ...free, canWithdraw: false }, TODAY)).toBe(0);
    expect(liquidAmount(1_000, { ...free, forfeitsInterest: true }, TODAY)).toBe(0);
  });

  it('leaves out the minimum balance', () => {
    expect(liquidAmount(1_000, { ...free, minBalance: 200 }, TODAY)).toBe(800);
    expect(liquidAmount(100, { ...free, minBalance: 200 }, TODAY)).toBe(0);
  });

  it('counts a matured deposit in full', () => {
    const terms = { maturesAt: TODAY, canWithdraw: false, minBalance: 200, forfeitsInterest: true };
    expect(liquidAmount(1_000, terms, TODAY)).toBe(1_000);
    expect(liquidAmount(1_000, terms, '2026-03-10')).toBe(0);
  });
});

describe('cushionPlan', () => {
  it('splits liquid money into the cushion and what is above it', () => {
    expect(cushionPlan(500, 100, 3)).toEqual({ target: 300, covered: 300, surplus: 200 });
    expect(cushionPlan(120, 100, 3)).toEqual({ target: 300, covered: 120, surplus: 0 });
    expect(cushionPlan(-50, 100, 3)).toEqual({ target: 300, covered: 0, surplus: 0 });
  });

  it('is unknown without mandatory expenses', () => {
    expect(cushionPlan(500, 0, 3)).toBeNull();
  });
});
