import { shiftDays, shiftMonth, formatMonthLabel } from '../monthUtils';

describe('shiftDays', () => {
  it('crosses month and year boundaries both ways', () => {
    expect(shiftDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(shiftDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDays('2026-02-10', -90)).toBe('2025-11-12');
  });
});

describe('shiftMonth', () => {
  it('advances within the same year', () => {
    expect(shiftMonth('2026-03', 1)).toBe('2026-04');
  });

  it('goes back within the same year', () => {
    expect(shiftMonth('2026-03', -1)).toBe('2026-02');
  });

  it('rolls over into the next year from December', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });

  it('rolls back into the previous year from January', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  it('handles multi-month jumps across a year boundary', () => {
    expect(shiftMonth('2026-11', 3)).toBe('2027-02');
  });

  it('is a no-op with delta 0', () => {
    expect(shiftMonth('2026-06', 0)).toBe('2026-06');
  });
});

describe('formatMonthLabel', () => {
  it('formats a mid-year month', () => {
    expect(formatMonthLabel('2026-06')).toBe('Июнь 2026');
  });

  it('formats January correctly (index edge case)', () => {
    expect(formatMonthLabel('2026-01')).toBe('Январь 2026');
  });

  it('formats December correctly (index edge case)', () => {
    expect(formatMonthLabel('2026-12')).toBe('Декабрь 2026');
  });
});
