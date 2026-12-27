import { addMonths, cycleStart, isRenewalDay, nextRenewal } from '../schedule';

const quarterly = { openedAt: '2026-01-31', maturesAt: null, termMonths: 3, autoRenew: true };

describe('addMonths', () => {
  it('ends on the last day of a shorter month and crosses years', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2027-11-30', 3)).toBe('2028-02-29');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  });
});

describe('nextRenewal', () => {
  it('counts terms from the opening day, so a short month does not shift the later ones', () => {
    expect(nextRenewal(quarterly, '2026-02-01')).toBe('2026-04-30');
    expect(nextRenewal(quarterly, '2026-05-01')).toBe('2026-07-31');
  });

  it('is today on the renewal day, but never the opening day', () => {
    expect(nextRenewal(quarterly, '2026-04-30')).toBe('2026-04-30');
    expect(nextRenewal(quarterly, '2026-01-31')).toBe('2026-04-30');
    expect(nextRenewal(quarterly, '2025-06-01')).toBe('2026-04-30');
  });

  it('is the end date without auto-renewal, and null once it has passed or was never set', () => {
    const fixed = { openedAt: '2026-01-31', maturesAt: '2026-04-30', termMonths: 3, autoRenew: false };
    expect(nextRenewal(fixed, '2026-04-30')).toBe('2026-04-30');
    expect(nextRenewal(fixed, '2026-05-01')).toBeNull();
    expect(nextRenewal({ openedAt: '2026-01-31', maturesAt: null }, '2026-02-01')).toBeNull();
  });
});

describe('cycleStart', () => {
  it('is the last renewal on or before the day, or the opening', () => {
    expect(cycleStart(quarterly, '2026-04-29')).toBe('2026-01-31');
    expect(cycleStart(quarterly, '2026-04-30')).toBe('2026-04-30');
    expect(cycleStart(quarterly, '2026-07-30')).toBe('2026-04-30');
    expect(cycleStart({ openedAt: '2026-01-31', maturesAt: '2026-04-30' }, '2026-06-01')).toBe('2026-01-31');
  });

  it('marks renewal days, not the opening day', () => {
    expect(isRenewalDay(quarterly, '2026-04-30')).toBe(true);
    expect(isRenewalDay(quarterly, '2026-04-29')).toBe(false);
    expect(isRenewalDay(quarterly, '2026-01-31')).toBe(false);
  });
});
