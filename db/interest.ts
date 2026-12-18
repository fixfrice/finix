import { and, eq, inArray, or } from 'drizzle-orm';
import type { Db } from './types';
import { accountBalances, accounts, categories, depositRates, depositTerms, transactions } from './schema';
import { signedEffectOnAccount } from './balanceEffects';
import { planAccruals, type BalanceEvent } from '../features/deposits/interest';
import { presetForCategory } from '../shared/theme/categoryPresets';

export const INTEREST_CATEGORY = 'Проценты по депозиту';

function interestCategoryId(db: Db): number {
  const where = and(eq(categories.name, INTEREST_CATEGORY), eq(categories.type, 'income'), eq(categories.isSystem, true));
  const found = db.select({ id: categories.id }).from(categories).where(where).get();
  if (found) return found.id;
  const { icon, color } = presetForCategory(INTEREST_CATEGORY, 'income');
  return db
    .insert(categories)
    .values({ name: INTEREST_CATEGORY, type: 'income', isSystem: true, icon, color })
    .returning({ id: categories.id })
    .get().id;
}

type Terms = typeof depositTerms.$inferSelect;

/** The deposit's rows, and its movements without interest; the opening balance counts from openedAt. */
function movements(db: Db, terms: Terms) {
  const accountId = terms.accountId;
  const account = db.select().from(accounts).where(eq(accounts.id, accountId)).get();
  const rows = db
    .select()
    .from(transactions)
    .where(or(eq(transactions.accountId, accountId), eq(transactions.toAccountId, accountId)))
    .all();

  const events: BalanceEvent[] = rows
    .filter((t) => t.source !== 'interest')
    .map((t) => ({ date: t.date, amount: signedEffectOnAccount(t, accountId) }));
  if (account?.openingBalance) events.push({ date: terms.openedAt, amount: account.openingBalance });
  return { rows, events };
}

/** What earns interest on the deposit: its movements, plus paid interest when it is capitalized. */
export function earningEvents(db: Db, terms: Terms): BalanceEvent[] {
  const { rows, events } = movements(db, terms);
  if (terms.capitalization === 'none') return events;
  return [...events, ...rows.filter((t) => t.source === 'interest').map((t) => ({ date: t.date, amount: t.amount }))];
}

function accrueDeposit(db: Db, terms: Terms, today: string): void {
  const accountId = terms.accountId;
  const rates = db.select().from(depositRates).where(eq(depositRates.accountId, accountId)).all();
  const { rows, events } = movements(db, terms);
  const existing = new Map(rows.filter((t) => t.source === 'interest').map((t) => [t.period!, t]));

  for (const accrual of planAccruals(terms, rates, events, existing, today)) {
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
