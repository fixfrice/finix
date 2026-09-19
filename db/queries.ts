import { eq, and, sql, desc } from 'drizzle-orm';
import { getDb } from './client';
import { accounts, categories, budgets, transactions, accountBalances } from './schema';

export async function getCategories(opts?: { includeArchived?: boolean }) {
  const db = getDb();
  if (opts?.includeArchived) {
    return db.select().from(categories).orderBy(categories.type, categories.sortOrder);
  }
  return db
    .select()
    .from(categories)
    .where(eq(categories.isArchived, false))
    .orderBy(categories.type, categories.sortOrder);
}

/**
 * Most recently used category for a given account + transaction type, derived from actual
 * transaction history rather than a separately stored preference -- the ledger already encodes
 * it. Used to pre-select the transaction form's category picker for repeat entries.
 */
export async function getLastUsedCategoryId(accountId: number, type: 'income' | 'expense'): Promise<number | null> {
  const db = getDb();
  const [row] = await db
    .select({ categoryId: transactions.categoryId })
    .from(transactions)
    .where(and(eq(transactions.accountId, accountId), eq(transactions.type, type)))
    .orderBy(desc(transactions.id))
    .limit(1);
  return row?.categoryId ?? null;
}

export async function getAccountsWithBalances() {
  const db = getDb();
  return db
    .select({
      id: accounts.id,
      name: accounts.name,
      type: accounts.type,
      isArchived: accounts.isArchived,
      balance: accountBalances.balance,
    })
    .from(accounts)
    .leftJoin(accountBalances, eq(accountBalances.accountId, accounts.id))
    .where(eq(accounts.isArchived, false));
}

export async function getNetWorth(): Promise<number> {
  const db = getDb();
  const [row] = await db
    .select({ total: sql<number>`COALESCE(SUM(${accountBalances.balance}), 0)` })
    .from(accountBalances)
    .innerJoin(accounts, eq(accounts.id, accountBalances.accountId))
    .where(eq(accounts.isArchived, false));
  return row?.total ?? 0;
}

export type PlanVsActualRow = {
  categoryId: number;
  categoryName: string;
  planned: number;
  actual: number;
  delta: number;
  unplannedActual: number;
};

export async function getPlanVsActual(month: string): Promise<PlanVsActualRow[]> {
  const db = getDb();
  const rows = await db
    .select({
      categoryId: categories.id,
      categoryName: categories.name,
      planned: sql<number>`COALESCE(${budgets.plannedAmount}, 0)`,
      actual: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'expense' THEN ${transactions.amount} ELSE 0 END), 0)`,
      unplannedActual: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'expense' AND ${transactions.isUnplanned} = 1 THEN ${transactions.amount} ELSE 0 END), 0)`,
    })
    .from(categories)
    .leftJoin(budgets, and(eq(budgets.categoryId, categories.id), eq(budgets.month, month)))
    .leftJoin(
      transactions,
      and(
        eq(transactions.categoryId, categories.id),
        eq(transactions.type, 'expense'),
        sql`strftime('%Y-%m', ${transactions.date}) = ${month}`
      )
    )
    .where(eq(categories.type, 'expense'))
    .groupBy(categories.id);

  return rows
    .map((r) => ({ ...r, delta: r.actual - r.planned }))
    .sort((a, b) => b.delta - a.delta);
}

export async function getUnplannedTotal(month: string): Promise<number> {
  const db = getDb();
  const [row] = await db
    .select({ total: sql<number>`COALESCE(SUM(${transactions.amount}), 0)` })
    .from(transactions)
    .where(
      and(
        eq(transactions.type, 'expense'),
        eq(transactions.isUnplanned, true),
        sql`strftime('%Y-%m', ${transactions.date}) = ${month}`
      )
    );
  return row?.total ?? 0;
}

export type TransactionFilters = {
  month?: string;
  accountId?: number | null;
  unplannedOnly?: boolean;
};

export async function getTransactionsForMonth(filters: TransactionFilters) {
  const db = getDb();
  const conditions = [];
  if (filters.month) {
    conditions.push(sql`strftime('%Y-%m', ${transactions.date}) = ${filters.month}`);
  }
  if (filters.accountId != null) {
    conditions.push(eq(transactions.accountId, filters.accountId));
  }
  if (filters.unplannedOnly) {
    conditions.push(eq(transactions.isUnplanned, true));
  }

  return db
    .select()
    .from(transactions)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(transactions.date), desc(transactions.id));
}
