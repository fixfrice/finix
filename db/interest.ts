import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from './types';
import { accountBalances, accounts, categories, depositRates, depositTerms, transactions } from './schema';
import { depositMovements } from './queries';
import { planAccruals } from '../features/deposits/interest';
import { presetForCategory } from '../shared/theme/categoryPresets';

export const INTEREST_CATEGORY = 'Проценты по депозиту';
export const INTEREST_CATEGORY_KEY = 'deposit_interest';

/** Found by its key, so renaming the category does not make the next accrual create another. */
function interestCategoryId(db: Db): number {
  const found = db.select({ id: categories.id }).from(categories).where(eq(categories.systemKey, INTEREST_CATEGORY_KEY)).get();
  if (found) return found.id;
  const { icon, color } = presetForCategory(INTEREST_CATEGORY, 'income');
  return db
    .insert(categories)
    .values({ name: INTEREST_CATEGORY, type: 'income', isSystem: true, systemKey: INTEREST_CATEGORY_KEY, icon, color })
    .returning({ id: categories.id })
    .get().id;
}

type Terms = typeof depositTerms.$inferSelect;

function accrueDeposit(db: Db, terms: Terms, today: string): void {
  const accountId = terms.accountId;
  const rates = db.select().from(depositRates).where(eq(depositRates.accountId, accountId)).all();
  const { rows, events } = depositMovements(db, terms);
  const existing = new Map(rows.filter((t) => t.source === 'interest').map((t) => [t.period!, t]));

  const plan = planAccruals(terms, rates, events, existing, today);
  const planned = new Set(plan.map((a) => a.period));
  // An accrual for a period the schedule no longer has (maturity moved, the clock went back) is
  // stale; one the user corrected stays, it is the bank's figure.
  for (const row of existing.values()) {
    if (!row.edited && !planned.has(row.period!)) db.delete(transactions).where(eq(transactions.id, row.id)).run();
  }

  for (const accrual of plan) {
    const row = existing.get(accrual.period);
    if (row && accrual.amount === 0) {
      db.delete(transactions).where(eq(transactions.id, row.id)).run();
    } else if (row && (row.amount !== accrual.amount || row.date !== accrual.date)) {
      db.update(transactions).set({ amount: accrual.amount, date: accrual.date }).where(eq(transactions.id, row.id)).run();
    } else if (!row && accrual.amount > 0) {
      db.insert(transactions)
        .values({
          date: accrual.date,
          amount: accrual.amount,
          type: 'income',
          accountId,
          categoryId: interestCategoryId(db),
          source: 'interest',
          period: accrual.period,
        })
        .run();
    }
  }
}

/**
 * Writes the interest of every closed period up to today for the given deposits (all when
 * omitted; only accounts of type deposit that have terms), recomputing accruals that were not edited by hand. Idempotent: a repeated run
 * finds the same amounts and changes nothing. Runs in its own (nested, if called inside one)
 * transaction.
 */
export function accrueDeposits(db: Db, today: string, accountIds?: number[]): void {
  db.transaction((tx) => {
    const deposits = tx
      .select({ terms: depositTerms })
      .from(depositTerms)
      .innerJoin(accounts, eq(accounts.id, depositTerms.accountId))
      .where(and(eq(accounts.type, 'deposit'), accountIds ? inArray(depositTerms.accountId, accountIds) : undefined))
      .all();
    for (const { terms } of deposits) accrueDeposit(tx, terms, today);
  });
}

export type DepositViolation = {
  accountId: number;
  name: string;
  balance: number;
  minBalance: number | null;
  reason: 'negative' | 'min-balance';
};

/**
 * Deposits whose balance is below zero, or below min_balance before maturity. Writes refuse to
 * get there; a recomputation outside a write (app start, coming back to the app) or a restored
 * backup can, and the user should see it.
 */
export function depositViolations(db: Db, today: string): DepositViolation[] {
  const rows = db
    .select({
      accountId: accounts.id,
      name: accounts.name,
      balance: accountBalances.balance,
      minBalance: depositTerms.minBalance,
      maturesAt: depositTerms.maturesAt,
    })
    .from(accounts)
    .leftJoin(depositTerms, eq(depositTerms.accountId, accounts.id))
    .leftJoin(accountBalances, eq(accountBalances.accountId, accounts.id))
    .where(eq(accounts.type, 'deposit'))
    .all();

  return rows.flatMap(({ accountId, name, balance, minBalance, maturesAt }): DepositViolation[] => {
    const current = balance ?? 0;
    const matured = maturesAt != null && today >= maturesAt;
    if (current < 0) return [{ accountId, name, balance: current, minBalance, reason: 'negative' }];
    if (!matured && minBalance != null && current < minBalance) {
      return [{ accountId, name, balance: current, minBalance, reason: 'min-balance' }];
    }
    return [];
  });
}
