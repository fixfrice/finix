import { formatRange, rangeOf } from '../period';

describe('rangeOf', () => {
  it('covers a whole month, a leap February included', () => {
    expect(rangeOf({ kind: 'month', month: '2028-02' }, '2026-12-27')).toEqual({ start: '2028-02-01', end: '2028-02-29' });
    expect(rangeOf({ kind: 'month', month: '2026-12' }, '2026-12-27')).toEqual({ start: '2026-12-01', end: '2026-12-31' });
  });

  it('takes three months across the new year, and the calendar year', () => {
    expect(rangeOf({ kind: 'threeMonths' }, '2027-01-15')).toEqual({ start: '2026-11-01', end: '2027-01-31' });
    expect(rangeOf({ kind: 'year' }, '2027-01-15')).toEqual({ start: '2027-01-01', end: '2027-12-31' });
  });

  it('puts custom dates in order', () => {
    const range = { start: '2026-03-01', end: '2026-03-10' };
    expect(rangeOf({ kind: 'custom', ...range }, '2026-12-27')).toEqual(range);
    expect(rangeOf({ kind: 'custom', start: range.end, end: range.start }, '2026-12-27')).toEqual(range);
  });
});

it('formatRange names the first year only when it differs', () => {
  expect(formatRange({ start: '2026-10-01', end: '2026-12-31' })).toBe('1 октября – 31 декабря 2026');
  expect(formatRange({ start: '2026-11-01', end: '2027-01-31' })).toBe('1 ноября 2026 – 31 января 2027');
});
