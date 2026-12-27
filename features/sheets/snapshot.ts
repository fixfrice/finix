import { asc, desc, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import type { Db } from '../../db/types';
import { accountBalances, accounts, budgets, categories, transactions } from '../../db/schema';
import { toMajorUnits } from '../../lib/money';

export type Cell = string | number;
/** One sheet to write. `formats`: per column, 'text' or a Google Sheets number format. */
export type Sheet = { name: string; header: string[]; formats: string[]; rows: Cell[][] };

/** Tables whose changes can alter the snapshot. */
export const SYNCED_TABLES: ReadonlySet<string> = new Set(['transactions', 'accounts', 'categories', 'budgets']);

const MONEY = '#,##0.00';
const DATE = 'yyyy-mm-dd';

const TRANSACTION_TYPES: Record<(typeof transactions.$inferSelect)['type'], string> = {
  income: 'Доход',
  expense: 'Расход',
  transfer: 'Перевод',
};
const SOURCES: Record<(typeof transactions.$inferSelect)['source'], string> = {
  manual: 'Вручную',
  interest: 'Проценты',
  import: 'Импорт',
};
const ACCOUNT_TYPES: Record<(typeof accounts.$inferSelect)['type'], string> = {
  cash: 'Наличные',
  card: 'Карта',
  deposit: 'Вклад',
};
const yes = (value: boolean) => (value ? 'Да' : '');

function sheet(name: string, columns: [title: string, format: string][], rows: Cell[][]): Sheet {
  return { name, header: columns.map(([title]) => title), formats: columns.map(([, format]) => format), rows };
}

function transactionsSheet(db: Db): Sheet {
  const target = alias(accounts, 'target');
  const rows = db
    .select({ tx: transactions, account: accounts.name, target: target.name, category: categories.name })
    .from(transactions)
    .leftJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(target, eq(target.id, transactions.toAccountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .orderBy(desc(transactions.date), desc(transactions.id))
    .all();
  return sheet(
    'Транзакции',
    [
      ['ID', '0'],
      ['Дата', DATE],
      ['Тип', 'text'],
      ['Сумма', MONEY],
      ['Счёт', 'text'],
      ['Счёт получателя', 'text'],
      ['Категория', 'text'],
      ['Незапланированная', 'text'],
      ['Заметка', 'text'],
      ['Источник', 'text'],
    ],
    rows.map(({ tx, account, target, category }) => [
      tx.id,
      tx.date,
      TRANSACTION_TYPES[tx.type],
      toMajorUnits(tx.amount),
      account ?? '',
      target ?? '',
      category ?? '',
      yes(tx.isUnplanned),
      tx.note ?? '',
      SOURCES[tx.source],
    ])
  );
}

function accountsSheet(db: Db): Sheet {
  const rows = db
    .select({ account: accounts, balance: accountBalances.balance })
    .from(accounts)
    .leftJoin(accountBalances, eq(accountBalances.accountId, accounts.id))
    .orderBy(asc(accounts.id))
    .all();
  return sheet(
    'Счета',
    [
      ['ID', '0'],
      ['Название', 'text'],
      ['Тип', 'text'],
      ['Начальный баланс', MONEY],
      ['Баланс', MONEY],
      ['В архиве', 'text'],
    ],
    rows.map(({ account, balance }) => [
      account.id,
      account.name,
      ACCOUNT_TYPES[account.type],
      toMajorUnits(account.openingBalance),
      toMajorUnits(balance ?? 0),
      yes(account.isArchived),
    ])
  );
}

function budgetsSheet(db: Db): Sheet {
  const rows = db
    .select({
      month: budgets.month,
      category: categories.name,
      planned: budgets.plannedAmount,
      actual: sql<number>`COALESCE(SUM(${transactions.amount}), 0)`,
    })
    .from(budgets)
    .leftJoin(categories, eq(categories.id, budgets.categoryId))
    .leftJoin(
      transactions,
      sql`${transactions.categoryId} = ${budgets.categoryId} AND ${transactions.type} = 'expense' AND strftime('%Y-%m', ${transactions.date}) = ${budgets.month}`
    )
    .groupBy(budgets.id)
    .orderBy(desc(budgets.month), asc(budgets.categoryId))
    .all();
  return sheet(
    'Бюджеты',
    [
      ['Месяц', 'text'],
      ['Категория', 'text'],
      ['План', MONEY],
      ['Факт', MONEY],
      ['Разница', MONEY],
    ],
    // Fact minus plan, as on the budget screen: positive is overspending.
    rows.map((r) => [
      r.month,
      r.category ?? '',
      toMajorUnits(r.planned),
      toMajorUnits(r.actual),
      toMajorUnits(r.actual - r.planned),
    ])
  );
}

export function buildSheets(db: Db): Sheet[] {
  return [transactionsSheet(db), accountsSheet(db), budgetsSheet(db)];
}

/** cyrb53: a 53-bit hash that tells snapshots apart; not for security. */
export function hashText(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
