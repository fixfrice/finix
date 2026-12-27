import { signedEffectOnAccount, type TransactionEffectInput } from '../../db/balanceEffects';
import { toMajorUnits } from '../../lib/money';
import { DEFAULT_CATEGORY_COLOR, DEFAULT_CATEGORY_ICON, type IoniconName } from '../../shared/theme/categoryPresets';
import { TRANSFER_COLOR } from '../../shared/theme/colors';

export type StatementRow = TransactionEffectInput & {
  date: string;
  source: string;
  categoryId: number | null;
  note: string | null;
};

/** What an operation is, seen from the account; each has a `statement.kind.*` string. */
export type OperationKind = 'interest' | 'interest_loss' | 'withdrawal_fee' | 'topUp' | 'withdraw' | 'transfer' | 'refund' | 'income' | 'expense';

export type StatementContext = {
  account: { id: number; type: 'cash' | 'card' | 'deposit' };
  accountNames: Map<number, string>;
  categories: Map<number, { name: string; icon: string | null; color: string | null }>;
};

export function operationKind(row: StatementRow, account: StatementContext['account']): OperationKind {
  if (row.source === 'interest' || row.source === 'interest_loss' || row.source === 'withdrawal_fee') return row.source;
  if (row.type === 'transfer') {
    if (row.toAccountId === account.id) return 'topUp';
    return account.type === 'deposit' ? 'withdraw' : 'transfer';
  }
  // The import files a refund as an expense with a negative amount.
  return row.type === 'expense' && row.amount < 0 ? 'refund' : row.type;
}

export type OperationView = { kind: OperationKind; title: string; icon: IoniconName; color: string };

/** A transfer is titled by the other account, anything else by its category. */
export function operationView(row: StatementRow, { account, accountNames, categories }: StatementContext): OperationView {
  const kind = operationKind(row, account);
  if (row.type === 'transfer') {
    const other = row.toAccountId === account.id ? row.accountId : row.toAccountId;
    return { kind, title: (other != null && accountNames.get(other)) || '?', icon: 'swap-horizontal', color: TRANSFER_COLOR };
  }
  const category = row.categoryId != null ? categories.get(row.categoryId) : undefined;
  return {
    kind,
    title: category?.name ?? '?',
    icon: (category?.icon as IoniconName | null | undefined) ?? DEFAULT_CATEGORY_ICON,
    color: category?.color ?? DEFAULT_CATEGORY_COLOR,
  };
}

/** Money in and out of the account, both positive. Transfers count: for one account they are real movements. */
export function statementTotals(rows: StatementRow[], accountId: number): { incoming: number; outgoing: number } {
  let incoming = 0;
  let outgoing = 0;
  for (const row of rows) {
    const effect = signedEffectOnAccount(row, accountId);
    if (effect > 0) incoming += effect;
    else outgoing -= effect;
  }
  return { incoming, outgoing };
}

/** Sections by day; the order of rows, newest first, is the query's. */
export function groupByDate<T extends { date: string }>(rows: T[]): { date: string; data: T[] }[] {
  const byDate = new Map<string, T[]>();
  for (const row of rows) {
    const day = byDate.get(row.date);
    if (day) day.push(row);
    else byDate.set(row.date, [row]);
  }
  return [...byDate].map(([date, data]) => ({ date, data }));
}

/** Quoted always; a leading apostrophe keeps a spreadsheet from running the text as a formula. */
function csvText(text: string): string {
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** For Excel with Russian settings: a BOM, «;» between cells and a decimal comma. */
export function statementCsv(
  rows: StatementRow[],
  context: StatementContext,
  header: string[],
  kindLabel: (kind: OperationKind) => string
): string {
  const lines = rows.map((row) => {
    const { kind, title } = operationView(row, context);
    const amount = toMajorUnits(signedEffectOnAccount(row, context.account.id)).toFixed(2).replace('.', ',');
    return [row.date, csvText(title), csvText(kindLabel(kind)), csvText(row.note ?? ''), amount].join(';');
  });
  return `\uFEFF${[header.map(csvText).join(';'), ...lines].join('\r\n')}\r\n`;
}
