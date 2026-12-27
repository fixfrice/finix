import { formatDayLabel, formatFullDate, shiftDays, shiftMonth } from './monthUtils';

/** Both days inclusive, 'YYYY-MM-DD'. */
export type DateRange = { start: string; end: string };
export type PeriodChoice =
  | { kind: 'month'; month: string }
  | { kind: 'threeMonths' }
  | { kind: 'year' }
  | ({ kind: 'custom' } & DateRange);

const monthEnd = (month: string) => shiftDays(`${shiftMonth(month, 1)}-01`, -1);

/** Three months are this one and the two before it; the year is the calendar one. */
export function rangeOf(choice: PeriodChoice, today: string): DateRange {
  const month = today.slice(0, 7);
  switch (choice.kind) {
    case 'month':
      return { start: `${choice.month}-01`, end: monthEnd(choice.month) };
    case 'threeMonths':
      return { start: `${shiftMonth(month, -2)}-01`, end: monthEnd(month) };
    case 'year':
      return { start: `${today.slice(0, 4)}-01-01`, end: `${today.slice(0, 4)}-12-31` };
    case 'custom':
      // The two dates are picked one at a time, so for a moment they may be the wrong way round.
      return choice.start <= choice.end ? { start: choice.start, end: choice.end } : { start: choice.end, end: choice.start };
  }
}

/** «1 октября – 31 декабря 2026», with both years when they differ. */
export function formatRange({ start, end }: DateRange): string {
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${sameYear ? formatDayLabel(start) : formatFullDate(start)} – ${formatFullDate(end)}`;
}
