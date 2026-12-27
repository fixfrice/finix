import { fromIso, shiftDays, toIso } from '../../shared/store/monthUtils';
import { nextRenewal, type RenewalTerms } from './schedule';

export type RemindedDeposit = RenewalTerms & { accountId: number; name: string };
export type DepositEnd = {
  accountId: number;
  name: string;
  kind: 'renewal' | 'end';
  date: string;
};

const REMIND_AT_HOUR = 10;

function endFrom(deposit: RemindedDeposit, day: string): DepositEnd | null {
  const date = nextRenewal(deposit, day);
  if (date == null) return null;
  return { accountId: deposit.accountId, name: deposit.name, kind: deposit.autoRenew ? 'renewal' : 'end', date };
}

/** Deposits that renew or end within `days`, today included, the nearest first. */
export function upcomingEnds(deposits: RemindedDeposit[], today: string, days: number): DepositEnd[] {
  const until = shiftDays(today, days);
  return deposits
    .flatMap((d) => endFrom(d, today) ?? [])
    .filter((e) => e.date <= until)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * One notification per deposit, `days` before its next renewal or end. When that moment has
 * passed, the banner already shows this one, so the next renewal is planned.
 */
export function planReminders(deposits: RemindedDeposit[], now: Date, days: number): (DepositEnd & { at: Date })[] {
  return deposits.flatMap((deposit) => {
    let end = endFrom(deposit, toIso(now));
    while (end) {
      const at = fromIso(shiftDays(end.date, -days));
      at.setHours(REMIND_AT_HOUR);
      if (at > now) return [{ ...end, at }];
      end = endFrom(deposit, shiftDays(end.date, 1));
    }
    return [];
  });
}
