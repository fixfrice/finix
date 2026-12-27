import { eq, and, or, ne, gte, inArray, isNotNull, isNull, lte, notInArray, sql, desc } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import type { Db } from './types';
import {
  accounts,
  categories,
  budgets,
  transactions,
  accountBalances,
  depositTerms,
  depositRates,
  recurringExpenses,
  recurringPayments,
  importBatches,
  merchantRules,
  savingsGoals,
} from './schema';
import { signedEffectOnAccount } from './balanceEffects';
import type { ImportContext, Target } from '../features/import/plan';
import { withdrawalCost, type Withdrawal, type WithdrawalPreview } from '../features/deposits/withdrawal';
import { shiftDays, shiftMonth } from '../shared/store/monthUtils';
import type { DateRange } from '../shared/store/period';
import { readSavingsSettings } from './savingsSettings';
import { cushionPlan, liquidAmount, type CushionPlan } from '../features/deposits/cushion';
import { costKey, forecastToYearEnd, nextAccrual, rateOn, type Movement } from '../features/deposits/interest';
import { upcomingEnds, type DepositEnd } from '../features/deposits/reminders';
import { yieldComparison } from '../features/deposits/yield';
import { forecastMonth, type CategorySpending, type MonthForecast } from '../features/insights/forecast';
import { goalPlan } from '../features/insights/goals';
import { findSubscriptions, type Subscription } from '../features/insights/subscriptions';
import { growingCategories, type Growth } from '../features/insights/trends';

type Source = (typeof transactions.$inferSelect)['source'];
/** Rows the app writes itself from a deposit's terms; the user only corrects their amounts. */
export const DERIVED_SOURCES: Source[] = ['interest', 'interest_loss', 'withdrawal_fee'];

export async function getCategories(db: Db, opts?: { includeArchived?: boolean }) {
  if (opts?.includeArchived) {
    return db.select().from(categories).orderBy(categories.type, categories.sortOrder);
  }
  return db
    .select()
    .from(categories)
    .where(eq(categories.isArchived, false))
    .orderBy(categories.type, categories.sortOrder);
}

/** What a transaction is about in one line: its category, or «from → to» for a transfer. */
export async function getTransactionSubject(db: Db, id: number): Promise<string> {
  const from = alias(accounts, 'from_account');
  const to = alias(accounts, 'to_account');
  const row = db
    .select({ category: categories.name, from: from.name, to: to.name })
    .from(transactions)
    .innerJoin(from, eq(from.id, transactions.accountId))
    .leftJoin(to, eq(to.id, transactions.toAccountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .where(eq(transactions.id, id))
    .get();
  if (!row) return '';
  return row.to != null ? `${row.from} → ${row.to}` : row.category ?? row.from;
}

export type CategoryMismatch = {
  id: number;
  date: string;
  amount: number;
  type: 'income' | 'expense' | 'transfer';
  categoryName: string;
};

/** Income on an expense category and the reverse, newest first: the form used to keep the category when the type changed. */
export async function getCategoryMismatches(db: Db): Promise<CategoryMismatch[]> {
  return db
    .select({
      id: transactions.id,
      date: transactions.date,
      amount: transactions.amount,
      type: transactions.type,
      categoryName: categories.name,
    })
    .from(transactions)
    .innerJoin(categories, eq(categories.id, transactions.categoryId))
    .where(and(ne(transactions.type, 'transfer'), ne(transactions.type, categories.type)))
    .orderBy(desc(transactions.date), desc(transactions.id));
}

export type LastUsedAccounts = {
  expense: number | null;
  income: number | null;
  transfer: { accountId: number; toAccountId: number } | null;
};

/**
 * Accounts of the latest hand-entered transaction of each type; archived accounts are skipped, and
 * so are payments of recurring expenses: their account comes from the template.
 */
export async function lastUsedAccounts(db: Db): Promise<LastUsedAccounts> {
  const live = db.select({ id: accounts.id }).from(accounts).where(eq(accounts.isArchived, false));
  const obligations = db.select({ id: recurringPayments.transactionId }).from(recurringPayments);
  const last = (type: 'income' | 'expense' | 'transfer') =>
    db
      .select({ accountId: transactions.accountId, toAccountId: transactions.toAccountId })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, type),
          eq(transactions.source, 'manual'),
          notInArray(transactions.id, obligations),
          inArray(transactions.accountId, live),
          type === 'transfer' ? inArray(transactions.toAccountId, live) : undefined
        )
      )
      .orderBy(desc(transactions.id))
      .limit(1)
      .get();

  const transfer = last('transfer');
  return {
    expense: last('expense')?.accountId ?? null,
    income: last('income')?.accountId ?? null,
    transfer:
      transfer?.toAccountId != null ? { accountId: transfer.accountId, toAccountId: transfer.toAccountId } : null,
  };
}

/** Uses per category since a date, inclusive. Rows the app writes itself are left out: the user did not pick their category. */
export async function categoryUsage(db: Db, type: 'income' | 'expense', since: string): Promise<Map<number, number>> {
  const rows = db
    .select({ categoryId: transactions.categoryId, uses: sql<number>`COUNT(*)` })
    .from(transactions)
    .where(and(eq(transactions.type, type), notInArray(transactions.source, DERIVED_SOURCES), gte(transactions.date, since)))
    .groupBy(transactions.categoryId)
    .all();
  return new Map(rows.flatMap((r) => (r.categoryId != null ? [[r.categoryId, r.uses] as const] : [])));
}

export async function getAccountsWithBalances(db: Db) {
  return db
    .select({
      id: accounts.id,
      name: accounts.name,
      type: accounts.type,
      cardLast4: accounts.cardLast4,
      openingBalance: accounts.openingBalance,
      isArchived: accounts.isArchived,
      balance: accountBalances.balance,
    })
    .from(accounts)
    .leftJoin(accountBalances, eq(accountBalances.accountId, accounts.id))
    .where(eq(accounts.isArchived, false));
}

export async function getNetWorth(db: Db): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`COALESCE(SUM(${accountBalances.balance}), 0)` })
    .from(accountBalances)
    .innerJoin(accounts, eq(accounts.id, accountBalances.accountId))
    .where(eq(accounts.isArchived, false));
  return row?.total ?? 0;
}

/** getNetWorth as of the last day of each month ('YYYY-MM', ascending). */
export async function getNetWorthAtMonthEnds(db: Db, months: string[]): Promise<number[]> {
  const live = (alias: string) => sql.raw(`${alias}.is_archived = 0`);
  const [opening] = db.all<{ total: number }>(
    sql`SELECT COALESCE(SUM(opening_balance), 0) AS total FROM accounts a WHERE ${live('a')}`
  );
  const flows = db.all<{ month: string; flow: number }>(sql`
    SELECT strftime('%Y-%m', t.date) AS month, SUM(
      CASE
        WHEN t.type = 'income'  AND ${live('fa')} THEN  t.amount
        WHEN t.type = 'expense' AND ${live('fa')} THEN -t.amount
        WHEN t.type = 'transfer' THEN
          (CASE WHEN ${live('ta')} THEN t.amount ELSE 0 END) - (CASE WHEN ${live('fa')} THEN t.amount ELSE 0 END)
        ELSE 0
      END
    ) AS flow
    FROM transactions t
    JOIN accounts fa ON fa.id = t.account_id
    LEFT JOIN accounts ta ON ta.id = t.to_account_id
    GROUP BY month
  `);
  return months.map((m) => flows.reduce((sum, f) => (f.month <= m ? sum + f.flow : sum), opening.total));
}

export type MonthTotals = { income: number; expense: number };

/**
 * Income and expense of one month ('YYYY-MM') on the accounts getNetWorth counts, so the balance
 * card's two lines agree. Transfers move money between accounts and earn or cost nothing, so they
 * are left out; deposit interest is income and stays in.
 */
export async function getMonthTotals(db: Db, month: string): Promise<MonthTotals> {
  const [row] = db.all<MonthTotals>(sql`
    SELECT
      COALESCE(SUM(CASE WHEN t.type = 'income'  THEN t.amount ELSE 0 END), 0) AS income,
      COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0) AS expense
    FROM transactions t
    JOIN accounts a ON a.id = t.account_id
    WHERE a.is_archived = 0 AND strftime('%Y-%m', t.date) = ${month}
  `);
  return row ?? { income: 0, expense: 0 };
}

export type PlanVsActualRow = {
  categoryId: number;
  categoryName: string;
  planned: number;
  actual: number;
  delta: number;
  unplannedActual: number;
};

export async function getPlanVsActual(db: Db, month: string): Promise<PlanVsActualRow[]> {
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

export async function getUnplannedTotal(db: Db, month: string): Promise<number> {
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

export type Obligation = {
  id: number;
  name: string;
  amount: number;
  dayOfMonth: number;
  categoryId: number;
  icon: string | null;
  color: string | null;
  /** What the month's payment really came to; null while unpaid. */
  paidAmount: number | null;
};

/**
 * Templates of one month ('YYYY-MM'): live ones from the month they were created in, and any
 * template, archived too, in a month it was paid for.
 */
export async function getObligations(db: Db, month: string): Promise<Obligation[]> {
  return db
    .select({
      id: recurringExpenses.id,
      name: recurringExpenses.name,
      amount: recurringExpenses.amount,
      dayOfMonth: recurringExpenses.dayOfMonth,
      categoryId: recurringExpenses.categoryId,
      icon: categories.icon,
      color: categories.color,
      paidAmount: transactions.amount,
    })
    .from(recurringExpenses)
    .innerJoin(categories, eq(categories.id, recurringExpenses.categoryId))
    .leftJoin(
      recurringPayments,
      and(eq(recurringPayments.recurringId, recurringExpenses.id), eq(recurringPayments.month, month))
    )
    .leftJoin(transactions, eq(transactions.id, recurringPayments.transactionId))
    .where(
      or(
        isNotNull(recurringPayments.id),
        and(
          eq(recurringExpenses.isArchived, false),
          // created_at is UTC, months on screen are local.
          sql`strftime('%Y-%m', ${recurringExpenses.createdAt}, 'localtime') <= ${month}`
        )
      )
    )
    .orderBy(recurringExpenses.dayOfMonth, recurringExpenses.id);
}

/** What the live templates cost per month. */
export async function monthlyObligations(db: Db): Promise<number> {
  const row = db
    .select({ total: sql<number>`COALESCE(SUM(${recurringExpenses.amount}), 0)` })
    .from(recurringExpenses)
    .where(eq(recurringExpenses.isArchived, false))
    .get();
  return row?.total ?? 0;
}

const SUBSCRIPTION_HISTORY_MONTHS = 12;

/** Payments that repeat every month and are not a mandatory expense yet, the dearest first. */
export async function getSubscriptions(db: Db, today: string): Promise<Subscription[]> {
  const expenses = db
    .select({
      id: transactions.id,
      date: transactions.date,
      amount: transactions.amount,
      accountId: transactions.accountId,
      categoryId: transactions.categoryId,
      note: transactions.note,
      recurringId: recurringExpenses.id,
    })
    .from(transactions)
    .leftJoin(recurringPayments, eq(recurringPayments.transactionId, transactions.id))
    .leftJoin(recurringExpenses, and(eq(recurringExpenses.id, recurringPayments.recurringId), eq(recurringExpenses.isArchived, false)))
    .where(
      and(
        eq(transactions.type, 'expense'),
        notInArray(transactions.source, DERIVED_SOURCES),
        gte(transactions.date, `${shiftMonth(today.slice(0, 7), -SUBSCRIPTION_HISTORY_MONTHS)}-01`),
        lte(transactions.date, today)
      )
    )
    .all();
  const neverPaid = db
    .select({ amount: recurringExpenses.amount, categoryId: recurringExpenses.categoryId })
    .from(recurringExpenses)
    .leftJoin(recurringPayments, eq(recurringPayments.recurringId, recurringExpenses.id))
    .where(and(eq(recurringExpenses.isArchived, false), isNull(recurringPayments.id)))
    .all();
  return findSubscriptions(expenses, neverPaid, today);
}

/** Categories that grew against the three months before `month`; null while the history is shorter. */
export async function getGrowingCategories(db: Db, month: string): Promise<Growth[] | null> {
  const monthOf = sql<string>`substr(${transactions.date}, 1, 7)`;
  const rows = db
    .select({ categoryId: categories.id, month: monthOf, spent: sql<number>`SUM(${transactions.amount})` })
    .from(transactions)
    .innerJoin(categories, eq(categories.id, transactions.categoryId))
    .where(and(eq(transactions.type, 'expense'), gte(transactions.date, `${shiftMonth(month, -3)}-01`)))
    .groupBy(categories.id, monthOf)
    .all();
  const first = db
    .select({ date: sql<string | null>`MIN(${transactions.date})` })
    .from(transactions)
    .where(eq(transactions.type, 'expense'))
    .get();
  return growingCategories(rows, first?.date ?? null, month);
}

/** Where the current month is heading; null in its first days. */
export async function getMonthForecast(db: Db, today: string): Promise<MonthForecast | null> {
  const month = today.slice(0, 7);
  const byCategory = new Map<number | null, CategorySpending>();
  const of = (categoryId: number | null) => {
    const row = byCategory.get(categoryId) ?? { categoryId, spent: 0, everyday: 0, unpaid: 0, planned: 0 };
    byCategory.set(categoryId, row);
    return row;
  };

  const expenses = db
    .select({
      date: transactions.date,
      amount: transactions.amount,
      categoryId: transactions.categoryId,
      source: transactions.source,
      paymentId: recurringPayments.id,
    })
    .from(transactions)
    .leftJoin(recurringPayments, eq(recurringPayments.transactionId, transactions.id))
    .where(and(eq(transactions.type, 'expense'), sql`strftime('%Y-%m', ${transactions.date}) = ${month}`))
    .all();
  for (const e of expenses) {
    const row = of(e.categoryId);
    row.spent += e.amount;
    if (e.paymentId == null && e.date <= today && !DERIVED_SOURCES.includes(e.source)) row.everyday += e.amount;
  }
  for (const o of await getObligations(db, month)) if (o.paidAmount == null) of(o.categoryId).unpaid += o.amount;
  for (const b of db.select().from(budgets).where(eq(budgets.month, month)).all()) of(b.categoryId).planned = b.plannedAmount;

  const liquid = (await getLiquid(db, today)).reduce((sum, a) => sum + a.available, 0);
  const daily = expenses.map(({ date, amount }) => ({ date, spent: amount }));
  return forecastMonth({ liquid, categories: [...byCategory.values()], daily }, today);
}

export type Goal = Awaited<ReturnType<typeof getGoals>>[number];

/** Savings goals with their progress, the nearest date first. */
export async function getGoals(db: Db, today: string) {
  return db
    .select({ goal: savingsGoals, accountName: accounts.name, balance: accountBalances.balance })
    .from(savingsGoals)
    .innerJoin(accounts, eq(accounts.id, savingsGoals.accountId))
    .leftJoin(accountBalances, eq(accountBalances.accountId, savingsGoals.accountId))
    .orderBy(savingsGoals.targetDate, savingsGoals.id)
    .all()
    .map(({ goal, accountName, balance }) => ({ ...goal, accountName, plan: goalPlan(goal, balance ?? 0, today) }));
}

type TargetColumns = { type: 'income' | 'expense' | 'transfer'; categoryId: number | null };

const toTarget = ({ type, categoryId }: TargetColumns, otherAccountId: number | null): Target | null => {
  if (type === 'transfer') return otherAccountId == null ? null : { type, accountId: otherAccountId };
  return categoryId == null ? null : { type, categoryId };
};

/** What the import of a statement of `accountId` has to know; `plan.ts` decides on it. */
export async function getImportContext(
  db: Db,
  accountId: number,
  period: { start: string; end: string }
): Promise<ImportContext> {
  const touching = or(eq(transactions.accountId, accountId), eq(transactions.toAccountId, accountId));
  const rows = db
    .select({ tx: transactions, batchAccountId: importBatches.accountId })
    .from(transactions)
    .leftJoin(importBatches, eq(importBatches.id, transactions.importBatchId))
    .where(and(touching, notInArray(transactions.source, DERIVED_SOURCES)))
    .all();
  const targetOf = (tx: typeof transactions.$inferSelect) =>
    toTarget(tx, tx.accountId === accountId ? tx.toAccountId : tx.accountId);

  const imported: ImportContext['imported'] = new Map();
  const candidates: ImportContext['candidates'] = [];
  const [from, to] = [shiftDays(period.start, -1), shiftDays(period.end, 1)];
  for (const { tx, batchAccountId } of rows) {
    if (tx.importHash != null && batchAccountId === accountId) {
      imported.set(tx.importHash, targetOf(tx));
    } else if (tx.date >= from && tx.date <= to) {
      // Entered by hand, or a transfer the other account's statement brought.
      candidates.push({ id: tx.id, date: tx.date, effect: signedEffectOnAccount(tx, accountId), target: targetOf(tx) });
    }
  }

  const rules = db
    .select({ rule: merchantRules })
    .from(merchantRules)
    .leftJoin(categories, eq(categories.id, merchantRules.categoryId))
    .leftJoin(accounts, eq(accounts.id, merchantRules.toAccountId))
    // Archived targets are no longer offered, so the rule asks again.
    .where(or(eq(categories.isArchived, false), eq(accounts.isArchived, false)))
    .all()
    .flatMap(({ rule }) => {
      const target = toTarget(rule, rule.toAccountId);
      const isSelf = target?.type === 'transfer' && target.accountId === accountId;
      return target && !isSelf ? [[`${rule.direction}:${rule.merchantKey}`, target] as const] : [];
    });

  const unpaid: ImportContext['unpaid'] = [];
  for (let month = period.start.slice(0, 7); month <= period.end.slice(0, 7); month = shiftMonth(month, 1)) {
    for (const o of await getObligations(db, month)) {
      if (o.paidAmount == null) unpaid.push({ recurringId: o.id, name: o.name, month, amount: o.amount, categoryId: o.categoryId });
    }
  }
  return { imported, candidates, rules: new Map(rules), unpaid };
}

/** The account's balance at the end of `date`. */
export async function getBalanceOn(db: Db, accountId: number, date: string): Promise<number> {
  const opening = db.select({ value: accounts.openingBalance }).from(accounts).where(eq(accounts.id, accountId)).get()?.value ?? 0;
  const rows = db
    .select()
    .from(transactions)
    .where(and(or(eq(transactions.accountId, accountId), eq(transactions.toAccountId, accountId)), lte(transactions.date, date)))
    .all();
  return rows.reduce((sum, tx) => sum + signedEffectOnAccount(tx, accountId), opening);
}

export async function getImportBatches(db: Db) {
  return db
    .select({ batch: importBatches, accountName: accounts.name })
    .from(importBatches)
    .innerJoin(accounts, eq(accounts.id, importBatches.accountId))
    .orderBy(desc(importBatches.id));
}

export type TransactionFilters = {
  month?: string;
  accountId?: number | null;
  categoryId?: number | null;
  unplannedOnly?: boolean;
};

export async function getTransactionsForMonth(db: Db, filters: TransactionFilters) {
  const conditions = [];
  if (filters.month) {
    conditions.push(sql`strftime('%Y-%m', ${transactions.date}) = ${filters.month}`);
  }
  if (filters.accountId != null) {
    conditions.push(or(eq(transactions.accountId, filters.accountId), eq(transactions.toAccountId, filters.accountId)));
  }
  if (filters.categoryId != null) {
    conditions.push(eq(transactions.categoryId, filters.categoryId));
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

/** Everything that touched the account in the range, both days inclusive, newest first. */
export async function getAccountTransactions(db: Db, accountId: number, { start, end }: DateRange) {
  return db
    .select()
    .from(transactions)
    .where(
      and(
        or(eq(transactions.accountId, accountId), eq(transactions.toAccountId, accountId)),
        gte(transactions.date, start),
        lte(transactions.date, end)
      )
    )
    .orderBy(desc(transactions.date), desc(transactions.id));
}

export type Terms = typeof depositTerms.$inferSelect;
type Row = typeof transactions.$inferSelect;

/** Everything the deposit's plan is computed from; the opening balance counts from openedAt. */
export function depositHistory(db: Db, terms: Terms) {
  const accountId = terms.accountId;
  const account = db.select().from(accounts).where(eq(accounts.id, accountId)).get();
  const rates = db.select().from(depositRates).where(eq(depositRates.accountId, accountId)).all();
  const rows = db
    .select()
    .from(transactions)
    .where(or(eq(transactions.accountId, accountId), eq(transactions.toAccountId, accountId)))
    .all();

  const existing = { accruals: new Map<string, Row>(), costs: new Map<string, Row>() };
  const movements: Movement[] = [];
  for (const row of rows) {
    if (row.source === 'interest') existing.accruals.set(row.period!, row);
    else if (row.source === 'interest_loss' || row.source === 'withdrawal_fee') {
      existing.costs.set(costKey({ withdrawalId: row.withdrawalId!, kind: row.source }), row);
    } else {
      const amount = signedEffectOnAccount(row, accountId);
      movements.push(amount < 0 ? { date: row.date, amount, withdrawalId: row.id, isCash: row.isCash } : { date: row.date, amount });
    }
  }
  if (account?.openingBalance) movements.push({ date: terms.openedAt, amount: account.openingBalance });
  return { terms, rates, movements, existing };
}

/** Terms by deposit; a deposit without them is missing. */
export async function getDepositTerms(db: Db): Promise<Map<number, Terms>> {
  return new Map(db.select().from(depositTerms).all().map((t) => [t.accountId, t]));
}

/** Deposits with terms that are not archived. */
export async function getLiveDeposits(db: Db) {
  return db
    .select({ name: accounts.name, terms: depositTerms })
    .from(depositTerms)
    .innerJoin(accounts, eq(accounts.id, depositTerms.accountId))
    .where(and(eq(accounts.type, 'deposit'), eq(accounts.isArchived, false)))
    .all()
    .map(({ name, terms }) => ({ ...terms, name }));
}

/** Renewals and ends close enough for a banner, by the user's setting. */
export async function getUpcomingEnds(db: Db, today: string): Promise<DepositEnd[]> {
  return upcomingEnds(await getLiveDeposits(db), today, readSavingsSettings(db).remindDaysBefore);
}

export type DepositYield = Awaited<ReturnType<typeof getDepositYields>>[number];

/** Live deposits that earn today, on the same `balance`, the best rate first. */
export async function getDepositYields(db: Db, balance: number, today: string) {
  const rates = db.select().from(depositRates).all();
  const deposits = (await getLiveDeposits(db)).flatMap((deposit) => {
    const annualRateBps = rateOn(rates.filter((r) => r.accountId === deposit.accountId), today);
    if (annualRateBps == null || (deposit.maturesAt != null && today >= deposit.maturesAt)) return [];
    return [{ ...deposit, annualRateBps }];
  });
  return yieldComparison(deposits, balance);
}

export type Cushion = {
  months: number;
  /** Null while there are no mandatory expenses. */
  plan: CushionPlan | null;
  /** Deposits that hold money until their term ends, the best rate first. */
  savers: DepositYield[];
  /** The account with the most free money: where the surplus is taken from. */
  source: { accountId: number; available: number } | null;
};

/** What each live account can give at once and for free. */
async function getLiquid(db: Db, today: string) {
  const byAccount = await getDepositTerms(db);
  return (await getAccountsWithBalances(db)).map(({ id, type, balance }) => {
    const terms = type === 'deposit' ? (byAccount.get(id) ?? null) : null;
    return { accountId: id, available: liquidAmount(balance ?? 0, terms, today) };
  });
}

/** How much to keep at hand and where the rest may go. */
export async function getCushion(db: Db, today: string): Promise<Cushion> {
  const months = readSavingsSettings(db).cushionMonths;
  const liquid = await getLiquid(db, today);
  const total = liquid.reduce((sum, a) => sum + a.available, 0);
  const richest = liquid.reduce<Cushion['source']>((best, a) => (a.available > (best?.available ?? 0) ? a : best), null);
  return {
    months,
    plan: cushionPlan(total, await monthlyObligations(db), months),
    savers: (await getDepositYields(db, 0, today)).filter((d) => !d.canWithdraw || d.forfeitsInterest),
    source: richest,
  };
}

function projections(db: Db, terms: Terms, today: string) {
  const { rates, movements, existing } = depositHistory(db, terms);
  const paid = [...existing.accruals.values()].map(({ date, amount }) => ({ date, amount }));
  const costs = [...existing.costs.values()].map(({ date, amount }) => ({ date, amount: -amount }));
  return {
    forecast: forecastToYearEnd(terms, rates, movements, costs, paid, today),
    nextAccrual: nextAccrual(terms, rates, movements, costs, paid, today),
  };
}

/** What a withdrawal from the deposit would cost; null for a deposit without terms. */
export async function getWithdrawalPreview(db: Db, accountId: number, withdrawal: Withdrawal, today: string): Promise<WithdrawalPreview | null> {
  const terms = db.select().from(depositTerms).where(eq(depositTerms.accountId, accountId)).get();
  return terms ? withdrawalCost(depositHistory(db, terms), withdrawal, today) : null;
}

export async function getDepositDetails(db: Db, accountId: number, today: string) {
  const account = db.select().from(accounts).where(eq(accounts.id, accountId)).get();
  if (!account) return null;
  const terms = db.select().from(depositTerms).where(eq(depositTerms.accountId, accountId)).get() ?? null;
  const rates = db.select().from(depositRates).where(eq(depositRates.accountId, accountId)).orderBy(desc(depositRates.validFrom)).all();
  const balance = db.select().from(accountBalances).where(eq(accountBalances.accountId, accountId)).get()?.balance ?? 0;
  const totalOf = (source: Source) =>
    db
      .select({ total: sql<number>`COALESCE(SUM(${transactions.amount}), 0)` })
      .from(transactions)
      .where(and(eq(transactions.accountId, accountId), eq(transactions.source, source)))
      .get()?.total ?? 0;

  return {
    account,
    terms,
    rates,
    balance,
    accruedTotal: totalOf('interest'),
    interestLostTotal: totalOf('interest_loss'),
    currentRateBps: rateOn(rates, today),
    ...(terms ? projections(db, terms, today) : { forecast: 0, nextAccrual: null }),
  };
}
