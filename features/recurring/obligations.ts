/** The template's day in a 'YYYY-MM' month, or the month's last day when the month is shorter. */
export function dueDate(day: number, month: string): string {
  const [year, m] = month.split('-').map(Number);
  const lastDay = new Date(year, m, 0).getDate();
  return `${month}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
}

export type ObligationStatus = 'paid' | 'due' | 'overdue';

/** Overdue starts the day after the due date. */
export function obligationStatus(due: string, isPaid: boolean, today: string): ObligationStatus {
  if (isPaid) return 'paid';
  return today > due ? 'overdue' : 'due';
}

/** `paidAmount` is what the payment's transaction holds, null while unpaid; it may differ from the template. */
export type ObligationAmounts = { amount: number; paidAmount: number | null };

export function summarizeObligations(rows: ObligationAmounts[]): { total: number; paid: number; left: number } {
  const paid = rows.reduce((sum, r) => sum + (r.paidAmount ?? 0), 0);
  const left = rows.reduce((sum, r) => sum + (r.paidAmount == null ? r.amount : 0), 0);
  return { total: paid + left, paid, left };
}

/** Close enough to be the same payment: its price drifts with the exchange rate and small raises. */
export const isWithinTenth = (amount: number, expected: number) => Math.abs(amount - expected) * 10 <= expected;
