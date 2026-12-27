import type { SaveImportInput } from '../../db/writes';
import { hashText } from '../../lib/hash';
import { shiftDays } from '../../shared/store/monthUtils';
import type { StatementRow } from './kaspi/parseStatement';

/** Where a row goes: a category, or the other own account of a transfer. */
export type Target = { type: 'income' | 'expense'; categoryId: number } | { type: 'transfer'; accountId: number };
export type Direction = 'in' | 'out';

/** What the database already knows about the statement's account. */
export type ImportContext = {
  /** Rows imported from this account's statements before, by import hash. */
  imported: Map<string, Target | null>;
  /** Transactions a statement row may turn out to be; `effect` is signed for the account. */
  candidates: { id: number; date: string; effect: number; target: Target | null }[];
  /** By ruleKey. */
  rules: Map<string, Target>;
  unpaid: { recurringId: number; name: string; month: string; amount: number; categoryId: number }[];
};

export type ImportRow = {
  index: number;
  row: StatementRow;
  key: string;
  direction: Direction;
  hash: string;
  /** Already in Fnix: from an earlier import, or as a transaction the user entered. */
  known: { transactionId: number | null; target: Target | null } | null;
  /** The user says a row recognised as entered is another transaction. */
  asNew: boolean;
  choice: Target | null;
  /** A choice made for the merchant gives way to a newer one; a choice made for the row stays. */
  chosenFor: 'merchant' | 'row' | null;
  excluded: boolean;
  /** The user put the merchant off in the queue. */
  postponed: boolean;
  obligationDeclined: boolean;
};

export type ImportPlan = { rows: ImportRow[]; learned: Map<string, Target> };

/** One merchant is spelled in different ways: «PinDuoDuo», «PINDUODUO.com». */
export function merchantKey(details: string): string {
  return details
    .normalize('NFKC')
    .toLowerCase()
    .replace(/["'«»“”„]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.(com|kz|ru)$/, '');
}

export const ruleKey = (key: string, direction: Direction) => `${direction}:${key}`;

/** A refund is money in, but it belongs with the merchant's purchases. */
const directionOf = (row: StatementRow): Direction => (row.operation === 'Покупка' || row.amount < 0 ? 'out' : 'in');

/**
 * Identical rows of one day are told apart by their number. Settled rows are numbered first, so a
 * blocked one does not shift them.
 */
function importHashes(rows: StatementRow[], accountId: number): string[] {
  const seen = new Map<string, number>();
  const hashes: string[] = new Array(rows.length);
  const number = (blocked: boolean) =>
    rows.forEach((r, i) => {
      if (r.isBlocked !== blocked) return;
      const base = JSON.stringify([accountId, r.date, r.amount, r.operation, merchantKey(r.details), r.isFxDifference]);
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      hashes[i] = hashText(`${base}#${n}`);
    });
  number(false);
  number(true);
  return hashes;
}

export function planImport(statementRows: StatementRow[], accountId: number, context: ImportContext): ImportPlan {
  const hashes = importHashes(statementRows, accountId);
  const rows = statementRows.map((row, index): ImportRow => {
    const key = merchantKey(row.details);
    const direction = directionOf(row);
    const rule = context.rules.get(ruleKey(key, direction)) ?? null;
    const target = context.imported.get(hashes[index]);
    return {
      index,
      row,
      key,
      direction,
      hash: hashes[index],
      known: target === undefined ? null : { transactionId: null, target },
      asNew: false,
      choice: rule,
      chosenFor: rule && 'merchant',
      excluded: row.isBlocked,
      postponed: false,
      obligationDeclined: false,
    };
  });

  // The same day first, so a neighbour's transaction is not taken from the row it really is. A
  // blocked row is left alone: once settled it comes back, maybe changed, and has to match then.
  const free = new Set(context.candidates);
  for (const distance of [0, 1]) {
    for (const r of rows) {
      if (r.known || r.row.isBlocked) continue;
      const days = [shiftDays(r.row.date, -distance), shiftDays(r.row.date, distance)];
      const match = [...free].find((c) => c.effect === r.row.amount && days.includes(c.date));
      if (!match) continue;
      free.delete(match);
      r.known = { transactionId: match.id, target: match.target };
    }
  }
  return { rows, learned: new Map() };
}

const updateRows = (plan: ImportPlan, test: (r: ImportRow) => boolean, change: Partial<ImportRow>): ImportPlan => ({
  ...plan,
  rows: plan.rows.map((r) => (test(r) ? { ...r, ...change } : r)),
});

export const updateRow = (plan: ImportPlan, index: number, change: Partial<ImportRow>) =>
  updateRows(plan, (r) => r.index === index, change);

/** Files a row; with `remember` also the merchant's other rows and, on saving, its future ones. */
export function assign(plan: ImportPlan, index: number, target: Target, remember: boolean): ImportPlan {
  const { key, direction } = plan.rows[index];
  if (!remember) return updateRow(plan, index, { choice: target, chosenFor: 'row' });
  const sameMerchant = (r: ImportRow) => r.key === key && r.direction === direction;
  const next = updateRows(plan, (r) => sameMerchant(r) && (r.index === index || r.chosenFor !== 'row'), {
    choice: target,
    chosenFor: 'merchant',
  });
  return { ...next, learned: new Map(plan.learned).set(ruleKey(key, direction), target) };
}

export function postpone(plan: ImportPlan, index: number): ImportPlan {
  const { key, direction } = plan.rows[index];
  return updateRows(plan, (r) => r.key === key && r.direction === direction, { postponed: true });
}

export type ImportGroup = 'uncategorized' | 'obligation' | 'new' | 'transfer' | 'entered' | 'blocked' | 'duplicate';

export type ReviewedRow = ImportRow & {
  target: Target | null;
  group: ImportGroup;
  obligation: ImportContext['unpaid'][number] | null;
  /** Will become a new transaction. */
  willSave: boolean;
};

/** An exchange difference goes where its purchase went: the nearest one of the merchant by date. */
function fxTarget(fx: ImportRow, rows: ImportRow[]): Target | null {
  if (fx.chosenFor === 'row') return fx.choice;
  const distance = (r: ImportRow) => Math.abs(Date.parse(r.row.date) - Date.parse(fx.row.date));
  const purchases = rows
    .filter((r) => !r.row.isFxDifference && r.key === fx.key && r.direction === fx.direction)
    .map((r) => ({ target: targetOf(r), distance: distance(r) }))
    .filter((p) => p.target)
    .sort((a, b) => a.distance - b.distance);
  return purchases[0]?.target ?? fx.choice;
}

const targetOf = (r: ImportRow) => (r.known && !r.asNew ? r.known.target : r.choice);

const isWithinTenth = (amount: number, expected: number) => Math.abs(amount - expected) * 10 <= expected;

/** The plan as the user sees it: every row's target and group, with what follows from other rows. */
export function reviewImport({ rows }: ImportPlan, unpaid: ImportContext['unpaid']): ReviewedRow[] {
  const open = new Set(unpaid);
  return rows.map((r): ReviewedRow => {
    const isKnown = r.known != null && !r.asNew;
    const target = r.row.isFxDifference && !isKnown ? fxTarget(r, rows) : targetOf(r);
    const willSave = !isKnown && !r.excluded && target != null;

    let obligation: ReviewedRow['obligation'] = null;
    if (willSave && target.type === 'expense' && !r.row.isFxDifference && !r.obligationDeclined) {
      const amount = -r.row.amount;
      obligation =
        [...open]
          .filter((o) => o.month === r.row.date.slice(0, 7) && o.categoryId === target.categoryId && isWithinTenth(amount, o.amount))
          .sort((a, b) => Math.abs(amount - a.amount) - Math.abs(amount - b.amount))[0] ?? null;
      if (obligation) open.delete(obligation);
    }

    const group = (): ImportGroup => {
      if (isKnown) return r.known!.transactionId == null ? 'duplicate' : 'entered';
      if (r.row.isBlocked) return 'blocked';
      if (!target) return 'uncategorized';
      if (obligation) return 'obligation';
      return target.type === 'transfer' ? 'transfer' : 'new';
    };
    return { ...r, target, group: group(), obligation, willSave };
  });
}

/**
 * Rows to ask about, one per merchant, the most frequent first. An exchange difference is asked
 * about only when its merchant has no other row to take the category from.
 */
export function filingQueue(rows: ReviewedRow[]): { row: ReviewedRow; count: number }[] {
  const merchants = new Map<string, ReviewedRow[]>();
  for (const r of rows) {
    if (r.target || r.excluded || r.postponed) continue;
    const id = ruleKey(r.key, r.direction);
    merchants.set(id, [...(merchants.get(id) ?? []), r]);
  }
  return [...merchants.values()]
    .map((list) => ({ row: list.find((r) => !r.row.isFxDifference) ?? list[0], count: list.length }))
    .sort((a, b) => b.count - a.count);
}

/** Money to and from people: the details are a person's name, and notes go to the user's Google Sheet. */
const PERSONAL: ReadonlySet<StatementRow['operation']> = new Set(['Перевод', 'Пополнение']);

function noteOf({ operation, details, original, isFxDifference }: StatementRow): string | null {
  if (PERSONAL.has(operation)) return null;
  return [details, original, isFxDifference ? 'Курсовая разница' : null].filter(Boolean).join(' · ');
}

type Batch = Pick<SaveImportInput, 'accountId' | 'fileName' | 'period'>;

/** What saving writes. A refund is an expense with a negative amount: it lowers its category's spending. */
export function toSaveInput(rows: ReviewedRow[], learned: ImportPlan['learned'], batch: Batch): SaveImportInput {
  const { accountId } = batch;
  return {
    ...batch,
    rows: rows.flatMap(({ willSave, target, row, hash, obligation }): SaveImportInput['rows'] => {
      if (!willSave || !target) return [];
      const common = {
        date: row.date,
        note: noteOf(row),
        importHash: hash,
        obligation: obligation && { recurringId: obligation.recurringId, month: obligation.month },
      };
      if (target.type === 'transfer') {
        const [from, to] = row.amount < 0 ? [accountId, target.accountId] : [target.accountId, accountId];
        return [{ ...common, type: target.type, amount: Math.abs(row.amount), accountId: from, toAccountId: to, categoryId: null }];
      }
      const amount = target.type === 'expense' ? -row.amount : row.amount;
      return [{ ...common, type: target.type, amount, accountId, toAccountId: null, categoryId: target.categoryId }];
    }),
    recognized: rows.flatMap((r) =>
      r.group === 'entered' ? [{ transactionId: r.known!.transactionId!, importHash: r.hash }] : []
    ),
    rules: [...learned].map(([id, target]) => ({
      direction: id.startsWith('in:') ? 'in' : 'out',
      merchantKey: id.slice(id.indexOf(':') + 1),
      type: target.type,
      categoryId: target.type === 'transfer' ? null : target.categoryId,
      toAccountId: target.type === 'transfer' ? target.accountId : null,
    })),
  };
}
