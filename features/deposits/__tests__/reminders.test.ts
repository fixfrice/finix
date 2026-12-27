import { planReminders, upcomingEnds } from '../reminders';

const renewing = { accountId: 1, name: 'Saver', openedAt: '2026-01-10', maturesAt: null, termMonths: 3, autoRenew: true };
const fixed = { accountId: 2, name: 'Fixed', openedAt: '2026-01-01', maturesAt: '2026-04-09' };
const open = { accountId: 3, name: 'Open', openedAt: '2026-01-01', maturesAt: null };
const at = (day: number, hour: number, month = 4) => new Date(2026, month - 1, day, hour);

describe('upcomingEnds', () => {
  it('lists renewals and ends within the days, both edges included', () => {
    const all = [renewing, fixed, open];
    expect(upcomingEnds(all, '2026-04-05', 3)).toEqual([]);
    expect(upcomingEnds(all, '2026-04-07', 3)).toEqual([
      { accountId: 2, name: 'Fixed', kind: 'end', date: '2026-04-09' },
      { accountId: 1, name: 'Saver', kind: 'renewal', date: '2026-04-10' },
    ]);
    expect(upcomingEnds(all, '2026-04-10', 0).map((e) => e.accountId)).toEqual([1]);
    expect(upcomingEnds(all, '2026-04-11', 3)).toEqual([]);
  });
});

describe('planReminders', () => {
  it('reminds at 10:00 the given days before', () => {
    expect(planReminders([renewing, fixed, open], at(1, 12), 3)).toEqual([
      { accountId: 1, name: 'Saver', kind: 'renewal', date: '2026-04-10', at: at(7, 10) },
      { accountId: 2, name: 'Fixed', kind: 'end', date: '2026-04-09', at: at(6, 10) },
    ]);
  });

  it('moves on to the next renewal once the moment has passed, and drops an ended deposit', () => {
    expect(planReminders([renewing, fixed], at(7, 10), 3)).toEqual([
      { accountId: 1, name: 'Saver', kind: 'renewal', date: '2026-07-10', at: at(7, 10, 7) },
    ]);
  });

  it('on 0 days reminds on the day itself', () => {
    expect(planReminders([fixed], at(9, 9), 0)[0].at).toEqual(at(9, 10));
    expect(planReminders([fixed], at(9, 11), 0)).toEqual([]);
  });

  it('finds a future moment even when the notice is as long as the term', () => {
    const [monthly] = planReminders([{ ...renewing, termMonths: 1 }], at(1, 12), 30);
    expect(monthly.at > at(1, 12)).toBe(true);
  });
});
