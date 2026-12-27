import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from './types';
import { accountBalances, accounts, categories, depositTerms, transactions } from './schema';
import { depositHistory } from './queries';
import { costKey, planDeposit } from '../features/deposits/interest';
import { presetForCategory } from '../shared/theme/categoryPresets';

export const INTEREST_CATEGORY = 'Проценты по депозиту';
export const INTEREST_CATEGORY_KEY = 'deposit_interest';

export const LOSS_CATEGORY = 'Потери по вкладам';
export const LOSS_CATEGORY_KEY = 'deposit_loss';

const COST_NOTES = { interest_loss: 'Сгоревшие проценты', withdrawal_fee: 'Комиссия за снятие' };

/** Found by its key, so renaming the category does not make the next run create another. */
function systemCategoryId(db: Db, systemKey: string, name: string, type: 'income' | 'expense'): number {
  const found = db.select({ id: categories.id }).from(categories).where(eq(categories.systemKey, systemKey)).get();
  if (found) return found.id;
  const { icon, color } = presetForCategory(name, type);
  return db
    .insert(categories)
    .values({ name, type, isSystem: true, systemKey, icon, color })
    .returning({ id: categories.id })
    .get().id;
}

type Terms = typeof depositTerms.$inferSelect;

function accrueDeposit(db: Db, terms: Terms, today: string): void {
  const accountId = terms.accountId;
  const { rates, movements, existing } = depositHistory(db, terms);
  const plan = planDeposit(terms, rates, movements, existing, today);
  const remove = (id: number) => db.delete(transactions).where(eq(transactions.id, id)).run();
  const planned = new Set(plan.accruals.map((a) => a.period));
  // An accrual for a period the schedule no longer has (maturity moved, the clock went back) is
  // stale; one the user corrected stays, it is the bank's figure.
  for (const row of existing.accruals.values()) if (!row.edited && !planned.has(row.period!)) remove(row.id);

  for (const accrual of plan.accruals) {
    const row = existing.accruals.get(accrual.period);
    if (row && accrual.amount === 0) {
      remove(row.id);
    } else if (row && (row.amount !== accrual.amount || row.date !== accrual.date)) {
      db.update(transactions).set({ amount: accrual.amount, date: accrual.date }).where(eq(transactions.id, row.id)).run();
    } else if (!row && accrual.amount > 0) {
      db.insert(transactions)
        .values({
          date: accrual.date,
          amount: accrual.amount,
          type: 'income',
          accountId,
          categoryId: systemCategoryId(db, INTEREST_CATEGORY_KEY, INTEREST_CATEGORY, 'income'),
          source: 'interest',
          period: accrual.period,
        })
        .run();
    }
  }

  // A cost lives as long as its withdrawal is charged; the user's figure does not outlive that.
  const charged = new Set(plan.charged.map((c) => c.key));
  for (const [key, row] of existing.costs) if (!charged.has(key)) remove(row.id);

  for (const { withdrawalId, kind, date, amount } of plan.costs) {
    const row = existing.costs.get(costKey({ withdrawalId, kind }));
    if (row && amount === 0) {
      remove(row.id);
    } else if (row && (row.amount !== amount || row.date !== date)) {
      db.update(transactions).set({ amount, date }).where(eq(transactions.id, row.id)).run();
    } else if (!row && amount > 0) {
      db.insert(transactions)
        .values({
          date,
          amount,
          type: 'expense',
          accountId,
          categoryId: systemCategoryId(db, LOSS_CATEGORY_KEY, LOSS_CATEGORY, 'expense'),
          source: kind,
          withdrawalId,
          note: COST_NOTES[kind],
        })
        .run();
    }
  }
}

/**
 * Writes the interest of every closed period up to today, and what early withdrawals cost, for the given deposits (all when
 * omitted; only accounts of type deposit that have terms), recomputing what was not edited by hand. Idempotent: a repeated run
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
