import { costKey, planDeposit, type AccrualTerms, type Movement } from '../interest';
import { withdrawalCost, type DepositHistory } from '../withdrawal';

// 1 000 000 ₸ at 18 % by 360 is 500 ₸ a day (50 000 tiyn), so expected values are plain day counts.
const MILLION = 100_000_000;
const DAY = 50_000;
const quarterly: AccrualTerms = {
  openedAt: '2026-01-01',
  maturesAt: null,
  capitalization: 'none',
  accrualDay: 1,
  dayCount: 360,
  termMonths: 3,
  autoRenew: true,
  forfeitsInterest: true,
};
const rates = [{ validFrom: '2026-01-01', annualRateBps: 1800 }];
const opened: Movement = { date: '2026-01-01', amount: MILLION };
const out = (date: string, amount: number, withdrawalId = 1): Movement => ({ date, amount: -amount, withdrawalId });
const none = () => ({ accruals: new Map(), costs: new Map() });

const plan = (movements: Movement[], today: string, terms = quarterly, existing: DepositHistory['existing'] = none()) =>
  planDeposit(terms, rates, movements, existing, today);
const history = (movements: Movement[] = [opened], terms = quarterly): DepositHistory => ({ terms, rates, movements, existing: none() });

describe('burned interest', () => {
  it('charges back what the term has paid and skips its unpaid days', () => {
    // Withdrawn on 11 March: January (31 days) and February (28) were paid, 10 days of March were not.
    const { accruals, costs } = plan([opened, out('2026-03-11', 1)], '2026-04-01');
    expect(costs).toEqual([{ withdrawalId: 1, kind: 'interest_loss', date: '2026-03-11', amount: 59 * DAY }]);
    expect(accruals.map((a) => a.amount)).toEqual([31 * DAY, 28 * DAY, 21 * DAY]);
  });

  it('burns nothing on the renewal day, and only the new term after it', () => {
    expect(plan([opened, out('2026-04-01', 1)], '2026-04-01').costs).toEqual([]);
    const { costs } = plan([opened, out('2026-05-11', 1)], '2026-05-11');
    expect(costs[0].amount).toBe(30 * DAY); // April only
  });

  it('burns the same interest once, whatever the number of withdrawals', () => {
    const { costs } = plan([opened, out('2026-02-10', 1, 1), out('2026-02-10', 1, 2), out('2026-03-11', 1, 3)], '2026-03-31');
    // The third one takes back February from the 10th: 19 days.
    expect(costs.map((c) => c.amount)).toEqual([31 * DAY, 0, 19 * DAY]);
  });

  it('keeps the days before a renewal inside an accrual period', () => {
    const mid = { ...quarterly, openedAt: '2026-01-15' }; // renews on 15 April, interest is paid on the 1st
    const start = { ...opened, date: '2026-01-15' };
    // 1 May pays 1 April – 1 May; a withdrawal on 5 May burns only the 16 days from 15 April.
    expect(plan([start, out('2026-05-05', 1)], '2026-05-05', mid).costs[0].amount).toBe(16 * DAY);
    // On 20 April the first 14 days belong to the old term and stay; 5 days burn.
    expect(plan([start, out('2026-04-20', 1)], '2026-05-01', mid).accruals.at(-1)!.amount).toBe(25 * DAY);
  });

  it('burns nothing once the deposit has ended, or on free terms', () => {
    const fixed = { ...quarterly, autoRenew: false, maturesAt: '2026-04-01' };
    expect(plan([opened, out('2026-04-01', 1)], '2026-04-10', fixed).costs).toEqual([]);
    expect(plan([opened, out('2026-03-31', 1)], '2026-04-10', fixed).costs[0].amount).toBe(59 * DAY);
    expect(plan([opened, out('2026-03-11', 1)], '2026-04-01', { ...quarterly, forfeitsInterest: false }).costs).toEqual([]);
  });

  it('keeps a cost edited by hand and does not compute it again', () => {
    const costs = new Map([[costKey({ withdrawalId: 1, kind: 'interest_loss' }), { amount: 7, edited: true }]]);
    const result = plan([opened, out('2026-03-11', 1)], '2026-03-11', quarterly, { accruals: new Map(), costs });
    expect(result.costs).toEqual([]);
    expect(result.charged).toEqual([{ key: '1:interest_loss', date: '2026-03-11', amount: -7 }]);
  });

  it('lowers what earns afterwards when interest is capitalized', () => {
    const monthly = { ...quarterly, capitalization: 'monthly' as const };
    const { accruals, costs } = plan([opened, out('2026-02-01', MILLION / 2)], '2026-03-01', monthly);
    expect(costs[0].amount).toBe(31 * DAY);
    // Exactly 500 000 ₸ is left on 1 February, 28 days.
    expect(accruals[1].amount).toBe((28 * DAY) / 2);
  });
});

describe('withdrawal fee', () => {
  const fee: AccrualTerms = { ...quarterly, forfeitsInterest: false, withdrawFeeBps: 95, feeFreeDays: 15 };
  const topUp: Movement = { date: '2026-02-10', amount: 10_000_000 };
  const feeOf = (amount: number, date: string) => withdrawalCost(history([opened, topUp], fee), { amount, date, isCash: true }, date).fee;

  it('applies for 14 days after a top-up and is gone on the 15th', () => {
    const all = MILLION + 10_000_000;
    // January's interest is older money too, so 100 000 ₸ less 15 500 ₸ is recent.
    expect(feeOf(all, '2026-02-24')).toBe(Math.round(((10_000_000 - 31 * DAY) * 95) / 10_000));
    expect(feeOf(all, '2026-02-25')).toBe(0);
  });

  it('is charged on cash only: a transfer to an own account is free', () => {
    const cost = (isCash: boolean) => withdrawalCost(history([opened], fee), { amount: 10_000_000, date: '2026-01-05', isCash }, '2026-01-05').fee;
    expect(cost(true)).toBe(95_000);
    expect(cost(false)).toBe(0);
  });

  it('takes older money first', () => {
    expect(feeOf(MILLION, '2026-02-11')).toBe(0);
  });

  it('applies to a new deposit withdrawn at once, half-up to a tiyn', () => {
    expect(withdrawalCost(history([opened], fee), { amount: 10_000_000, date: '2026-01-05', isCash: true }, '2026-01-05').fee).toBe(0 + 95_000);
    expect(withdrawalCost(history([opened], fee), { amount: 100, date: '2026-01-05', isCash: true }, '2026-01-05').fee).toBe(1);
  });
});

describe('withdrawalCost', () => {
  it('counts paid and unpaid interest and names the next free day', () => {
    expect(withdrawalCost(history(), { amount: 10_000_000, date: '2026-03-11', isCash: false }, '2026-03-11')).toEqual({
      interestLost: (59 + 10) * DAY,
      fee: 0,
      freeOn: '2026-04-01',
      balanceAfter: MILLION - 10_000_000,
    });
  });

  it('costs nothing on the renewal day', () => {
    expect(withdrawalCost(history(), { amount: 10_000_000, date: '2026-04-01', isCash: false }, '2026-04-01')).toEqual({
      interestLost: 0,
      fee: 0,
      freeOn: null,
      balanceAfter: MILLION - 10_000_000 + 90 * DAY,
    });
  });

  it('for a day in the past, leaves the balance as the recomputation will', () => {
    // On 15 March; the withdrawal of 11 February burns January and 10 days, February then pays 18 days.
    const preview = withdrawalCost(history(), { amount: MILLION / 2, date: '2026-02-11', isCash: false }, '2026-03-15');
    expect(preview.interestLost).toBe(41 * DAY);
    expect(preview.balanceAfter).toBe(MILLION / 2 + (18 * DAY) / 2);
  });

  it('for a day ahead, counts the interest paid by then', () => {
    expect(withdrawalCost(history(), { amount: 1, date: '2026-03-11', isCash: false }, '2026-01-20').interestLost).toBe(69 * DAY);
  });

  it('finds nothing left to burn after another withdrawal of the same day', () => {
    expect(withdrawalCost(history([opened, out('2026-03-11', 1)]), { amount: 1, date: '2026-03-11', isCash: false }, '2026-03-11').interestLost).toBe(0);
  });
});
