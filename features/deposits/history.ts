type HistoryRow = { type: 'income' | 'expense' | 'transfer'; source: string; accountId: number; toAccountId: number | null };

export type HistoryKind = 'topUp' | 'withdraw' | 'interest' | 'other';

/** What a row of a deposit's history is, seen from that deposit. */
export function historyKind(row: HistoryRow, depositId: number): HistoryKind {
  if (row.source === 'interest') return 'interest';
  if (row.type === 'transfer') return row.toAccountId === depositId ? 'topUp' : 'withdraw';
  return 'other';
}
