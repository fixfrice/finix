import { dueDate, obligationStatus, summarizeObligations } from '../obligations';

describe('dueDate', () => {
  it('keeps the day when the month has it', () => {
    expect(dueDate(5, '2026-03')).toBe('2026-03-05');
    expect(dueDate(31, '2026-12')).toBe('2026-12-31');
  });

  it('falls back to the last day of a shorter month', () => {
    expect(dueDate(31, '2027-02')).toBe('2027-02-28');
    expect(dueDate(31, '2028-02')).toBe('2028-02-29');
    expect(dueDate(31, '2026-04')).toBe('2026-04-30');
  });
});

describe('obligationStatus', () => {
  it('is due up to and including the due date, overdue from the next day', () => {
    expect(obligationStatus('2026-03-05', false, '2026-03-04')).toBe('due');
    expect(obligationStatus('2026-03-05', false, '2026-03-05')).toBe('due');
    expect(obligationStatus('2026-03-05', false, '2026-03-06')).toBe('overdue');
    expect(obligationStatus('2026-12-31', false, '2027-01-01')).toBe('overdue');
  });

  it('is paid whatever the date', () => {
    expect(obligationStatus('2026-03-05', true, '2026-03-01')).toBe('paid');
    expect(obligationStatus('2026-03-05', true, '2026-04-01')).toBe('paid');
  });
});

describe('summarizeObligations', () => {
  it('counts a paid row by what was really paid', () => {
    expect(
      summarizeObligations([
        { amount: 100_000, paidAmount: 120_000 },
        { amount: 5_000, paidAmount: null },
      ])
    ).toEqual({ total: 125_000, paid: 120_000, left: 5_000 });
  });

  it('is zero without templates', () => {
    expect(summarizeObligations([])).toEqual({ total: 0, paid: 0, left: 0 });
  });
});
