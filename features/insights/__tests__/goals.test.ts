import { goalPlan } from '../goals';

const plan = (balance: number, targetDate: string, today = '2026-12-28') => goalPlan({ targetAmount: 1000, targetDate }, balance, today);

describe('goalPlan', () => {
  it.each([
    ['2026-12-28', 1],
    ['2027-01-28', 1],
    ['2027-01-29', 2],
    ['2027-02-01', 2],
    ['2028-02-28', 14],
  ])('until %s there are %i payments', (date, payments) => {
    expect(plan(0, date).monthly).toBe(Math.ceil(1000 / payments));
  });

  it('counts the last day of a shorter month as a whole one', () => {
    expect(plan(0, '2027-02-28', '2027-01-31').monthly).toBe(1000);
  });

  it('rounds the payment up, so the goal is reached', () => {
    expect(plan(0, '2027-03-28')).toEqual({ status: 'active', covered: 0, missing: 1000, monthly: 334 });
  });

  it('is reached with the whole sum, even late', () => {
    expect(plan(1500, '2026-01-01')).toEqual({ status: 'reached', covered: 1000, missing: 0, monthly: 0 });
  });

  it('is overdue the day after its date', () => {
    expect(plan(400, '2026-12-27')).toEqual({ status: 'overdue', covered: 400, missing: 600, monthly: 600 });
  });

  it('does not count a debt as progress', () => {
    expect(plan(-300, '2027-01-28')).toMatchObject({ covered: 0, missing: 1000 });
  });
});
