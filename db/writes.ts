import { eq, sql } from 'drizzle-orm';
import type { Db } from './types';
import { accounts, transactions, budgets, categories, accountBalances, depositTerms, depositRates } from './schema';
import { signedEffectOnAccount, touchedAccountIds, type TransactionEffectInput } from './balanceEffects';
import { DEFAULT_CATEGORY_ICON, DEFAULT_CATEGORY_COLOR } from '../shared/theme/categoryPresets';
import { currentDate } from '../shared/store/monthUtils';
import { accrueDeposits } from './interest';

export class InsufficientFundsError extends Error {
  accountId: number;
  projectedBalance: number;

  constructor(accountId: number, projectedBalance: number) {
    super(`Account ${accountId} would go negative (projected balance ${projectedBalance})`);
    this.name = 'InsufficientFundsError';
    this.accountId = accountId;
    this.projectedBalance = projectedBalance;
  }
}

export class SameAccountTransferError extends Error {
  constructor(accountId: number) {
    super(`Transfer from account ${accountId} to itself`);
    this.name = 'SameAccountTransferError';
  }
}

export class DepositTermsError extends Error {
  constructor(
    public accountId: number,
    public reason: 'no-withdrawal' | 'min-balance'
  ) {
    super(`Deposit ${accountId} terms forbid this write (${reason})`);
    this.name = 'DepositTermsError';
  }
}

export class InterestDeleteError extends Error {
  constructor(id: number) {
    super(`Transaction ${id} is an interest accrual; edit its amount instead of deleting it`);
    this.name = 'InterestDeleteError';
  }
}

// Transaction callbacks must stay synchronous (.get/.all/.run, no await): both drivers run
// begin → callback → commit synchronously, so anything after an await would land outside it.
type DbTx = Parameters<Parameters<Db['transaction']>[0]>[0];

/**
 * Only deposit accounts are protected from going negative (cash/card may legitimately go
 * negative -- a card going negative just means credit debt). Skips the check entirely for
 * a non-negative net effect, since that can never cause an overdraft.
 *
 * `withdrawalDate` is set when the written transaction itself takes money out of the account
 * (not for deletes): then can_withdraw applies. From maturity on, the deposit can be emptied.
 */
function assertAccountCanAbsorb(tx: DbTx, accountId: number, netEffect: number, withdrawalDate: string | null): void {
  if (netEffect >= 0) return;

  const account = tx.select().from(accounts).where(eq(accounts.id, accountId)).get();
  if (!account || account.type !== 'deposit') return;

  const terms = tx.select().from(depositTerms).where(eq(depositTerms.accountId, accountId)).get();
  const matured = withdrawalDate != null && terms?.maturesAt != null && withdrawalDate >= terms.maturesAt;
  if (withdrawalDate != null && terms && !terms.canWithdraw && !matured) {
    throw new DepositTermsError(accountId, 'no-withdrawal');
  }

  const row = tx.select().from(accountBalances).where(eq(accountBalances.accountId, accountId)).get();
  const projected = (row?.balance ?? 0) + netEffect;
  if (projected < 0) {
    throw new InsufficientFundsError(accountId, projected);
  }
  if (!matured && projected < (terms?.minBalance ?? 0)) {
    throw new DepositTermsError(accountId, 'min-balance');
  }
}

const withdrawalDate = (effect: TransactionEffectInput, accountId: number, date: string) =>
  signedEffectOnAccount(effect, accountId) < 0 ? date : null;

export type NewTransactionInput = {
  date: string;
  amount: number;
  type: 'income' | 'expense' | 'transfer';
  categoryId?: number | null;
  accountId: number;
  toAccountId?: number | null;
  isUnplanned?: boolean;
  note?: string | null;
};

function assertDistinctTransferAccounts(input: NewTransactionInput): void {
  if (input.type === 'transfer' && input.toAccountId === input.accountId) {
    throw new SameAccountTransferError(input.accountId);
  }
}

export async function createTransaction(db: Db, input: NewTransactionInput): Promise<void> {
  db.transaction((tx) => insertTransaction(tx, input));
}

function insertTransaction(tx: DbTx, input: NewTransactionInput): void {
  assertDistinctTransferAccounts(input);
  const effect: TransactionEffectInput = {
    type: input.type,
    amount: input.amount,
    accountId: input.accountId,
    toAccountId: input.toAccountId ?? null,
  };

  for (const accountId of touchedAccountIds(effect)) {
    assertAccountCanAbsorb(tx, accountId, signedEffectOnAccount(effect, accountId), withdrawalDate(effect, accountId, input.date));
  }

  tx.insert(transactions).values({
    date: input.date,
    amount: input.amount,
    type: input.type,
    categoryId: input.categoryId ?? null,
    accountId: input.accountId,
    toAccountId: input.toAccountId ?? null,
    isUnplanned: input.isUnplanned ?? false,
    note: input.note ?? null,
  }).run();

  accrueDeposits(tx, currentDate(), touchedAccountIds(effect));
}

/**
 * An interest accrual keeps its date, account and category: only the amount and note change,
 * and the row is marked edited so recomputation never overwrites the bank's figure.
 */
export async function updateTransaction(db: Db, id: number, edit: NewTransactionInput): Promise<void> {
  assertDistinctTransferAccounts(edit);
  db.transaction((tx) => {
    const old = tx.select().from(transactions).where(eq(transactions.id, id)).get();
    if (!old) throw new Error(`Transaction ${id} not found`);
    const isAccrual = old.source === 'interest';
    const input: NewTransactionInput = isAccrual
      ? { ...edit, date: old.date, type: old.type, accountId: old.accountId, toAccountId: null, categoryId: old.categoryId }
      : edit;

    const oldEffect: TransactionEffectInput = {
      type: old.type,
      amount: old.amount,
      accountId: old.accountId,
      toAccountId: old.toAccountId,
    };
    const newEffect: TransactionEffectInput = {
      type: input.type,
      amount: input.amount,
      accountId: input.accountId,
      toAccountId: input.toAccountId ?? null,
    };

    // Union of accounts touched by either version -- editing can change the account or the
    // type (e.g. expense -> transfer), so the set of affected accounts isn't just one side.
    const affectedAccountIds = Array.from(
      new Set([...touchedAccountIds(oldEffect), ...touchedAccountIds(newEffect)])
    );

    for (const accountId of affectedAccountIds) {
      const netEffect = signedEffectOnAccount(newEffect, accountId) - signedEffectOnAccount(oldEffect, accountId);
      assertAccountCanAbsorb(tx, accountId, netEffect, withdrawalDate(newEffect, accountId, input.date));
    }

    tx
      .update(transactions)
      .set({
        date: input.date,
        amount: input.amount,
        type: input.type,
        categoryId: input.categoryId ?? null,
        accountId: input.accountId,
        toAccountId: input.toAccountId ?? null,
        isUnplanned: input.isUnplanned ?? false,
        note: input.note ?? null,
        edited: old.edited || isAccrual,
      })
      .where(eq(transactions.id, id))
      .run();

    accrueDeposits(tx, currentDate(), affectedAccountIds);
  });
}

/**
 * Delete is blocked only if it would make a deposit account's CURRENT balance negative --
 * not if some historical point in time would have gone negative had this transaction never
 * existed. Deliberate scope choice for consistency with create/edit, which also only validate
 * the current end-state, not a full running-balance-over-time replay.
 */
export async function deleteTransaction(db: Db, id: number): Promise<void> {
  db.transaction((tx) => {
    const old = tx.select().from(transactions).where(eq(transactions.id, id)).get();
    if (!old) return;
    if (old.source === 'interest') throw new InterestDeleteError(id);

    const oldEffect: TransactionEffectInput = {
      type: old.type,
      amount: old.amount,
      accountId: old.accountId,
      toAccountId: old.toAccountId,
    };

    for (const accountId of touchedAccountIds(oldEffect)) {
      assertAccountCanAbsorb(tx, accountId, -signedEffectOnAccount(oldEffect, accountId), null);
    }

    tx.delete(transactions).where(eq(transactions.id, id)).run();

    accrueDeposits(tx, currentDate(), touchedAccountIds(oldEffect));
  });
}

export type NewAccountInput = {
  name: string;
  type: 'cash' | 'card' | 'deposit';
  openingBalance?: number;
};

export async function createAccount(db: Db, input: NewAccountInput): Promise<void> {
  await db.insert(accounts).values({
    name: input.name,
    type: input.type,
    openingBalance: input.openingBalance ?? 0,
  });
}

export type UpdateAccountInput = Partial<NewAccountInput> & { isArchived?: boolean };

/**
 * Converting an account's type to 'deposit' is itself an integrity-sensitive write: if the
 * account is already negative (allowed while it was cash/card), flipping it to 'deposit' would
 * silently create an already-invalid deposit. Checked here, not just at transaction time.
 */
export async function updateAccount(db: Db, id: number, input: UpdateAccountInput): Promise<void> {
  db.transaction((tx) => {
    if (input.type === 'deposit') {
      const row = tx.select().from(accountBalances).where(eq(accountBalances.accountId, id)).get();
      const balance = row?.balance ?? 0;
      if (balance < 0) {
        throw new InsufficientFundsError(id, balance);
      }
    }
    tx.update(accounts).set(input).where(eq(accounts.id, id)).run();
  });
}

export async function upsertBudget(db: Db, categoryId: number, month: string, plannedAmount: number): Promise<void> {
  await db
    .insert(budgets)
    .values({ categoryId, month, plannedAmount })
    .onConflictDoUpdate({
      target: [budgets.categoryId, budgets.month],
      set: { plannedAmount },
    });
}

export class CategoryInUseError extends Error {
  categoryId: number;
  transactionCount: number;
  budgetCount: number;

  constructor(categoryId: number, transactionCount: number, budgetCount: number) {
    super(`Category ${categoryId} is referenced by ${transactionCount} transaction(s) and ${budgetCount} budget(s)`);
    this.name = 'CategoryInUseError';
    this.categoryId = categoryId;
    this.transactionCount = transactionCount;
    this.budgetCount = budgetCount;
  }
}

export type NewCategoryInput = {
  name: string;
  type: 'income' | 'expense';
  icon?: string | null;
  color?: string | null;
};

export async function createCategory(db: Db, input: NewCategoryInput): Promise<{ id: number }> {
  const [row] = await db
    .insert(categories)
    .values({
      name: input.name,
      type: input.type,
      icon: input.icon ?? DEFAULT_CATEGORY_ICON,
      color: input.color ?? DEFAULT_CATEGORY_COLOR,
      isSystem: false,
    })
    .returning();
  return { id: row.id };
}

export type UpdateCategoryInput = Partial<{
  name: string;
  icon: string;
  color: string;
  isArchived: boolean;
}>;

export async function updateCategory(db: Db, id: number, input: UpdateCategoryInput): Promise<void> {
  await db.update(categories).set(input).where(eq(categories.id, id));
}

/**
 * Hard-deletes a category only if nothing references it (transactions or budgets). Throws
 * CategoryInUseError otherwise -- the caller should catch this and offer
 * updateCategory(id, { isArchived: true }) as the alternative, same "typed error, caller
 * decides the fallback" pattern as InsufficientFundsError. No functional distinction based on
 * isSystem: a default category with zero history is just as safely deletable as a user-added
 * one; isSystem is purely informational elsewhere in the UI.
 */
export async function deleteCategory(db: Db, id: number): Promise<void> {
  db.transaction((tx) => {
    const txCountRow = tx
      .select({ count: sql<number>`COUNT(*)` })
      .from(transactions)
      .where(eq(transactions.categoryId, id))
      .get();
    const budgetCountRow = tx
      .select({ count: sql<number>`COUNT(*)` })
      .from(budgets)
      .where(eq(budgets.categoryId, id))
      .get();

    const transactionCount = txCountRow?.count ?? 0;
    const budgetCount = budgetCountRow?.count ?? 0;

    if (transactionCount > 0 || budgetCount > 0) {
      throw new CategoryInUseError(id, transactionCount, budgetCount);
    }

    tx.delete(categories).where(eq(categories.id, id)).run();
  });
}

export type DepositTermsInput = {
  openedAt: string;
  maturesAt?: string | null;
  capitalization: 'monthly' | 'none';
  accrualDay: number;
  canWithdraw: boolean;
  minBalance?: number | null;
  annualRateBps: number;
};

function insertDepositTerms(tx: DbTx, accountId: number, { annualRateBps, ...terms }: DepositTermsInput): void {
  tx.insert(depositTerms).values({ accountId, ...terms }).run();
  tx.insert(depositRates).values({ accountId, validFrom: terms.openedAt, annualRateBps }).run();
}

export type NewDepositInput = DepositTermsInput & { name: string; initial?: { amount: number; fromAccountId: number } };

/** Account, terms, first rate and the opening transfer in one transaction: all or nothing. */
export async function createDeposit(db: Db, { name, initial, ...terms }: NewDepositInput): Promise<number> {
  return db.transaction((tx) => {
    const { id } = tx.insert(accounts).values({ name, type: 'deposit' }).returning({ id: accounts.id }).get();
    insertDepositTerms(tx, id, terms);
    if (initial) {
      insertTransaction(tx, {
        date: terms.openedAt,
        amount: initial.amount,
        type: 'transfer',
        accountId: initial.fromAccountId,
        toAccountId: id,
      });
    }
    return id;
  });
}

/** Terms for a deposit account that has none yet; what it already holds earns from openedAt. */
export async function setDepositTerms(db: Db, accountId: number, terms: DepositTermsInput): Promise<void> {
  db.transaction((tx) => {
    const account = tx.select().from(accounts).where(eq(accounts.id, accountId)).get();
    if (account?.type !== 'deposit') throw new Error(`Account ${accountId} is not a deposit`);
    insertDepositTerms(tx, accountId, terms);
    accrueDeposits(tx, currentDate(), [accountId]);
  });
}

/** Adds a rate from validFrom on (replacing one set for the same day) and recomputes accruals. */
export async function setDepositRate(db: Db, accountId: number, validFrom: string, annualRateBps: number): Promise<void> {
  db.transaction((tx) => {
    tx.insert(depositRates)
      .values({ accountId, validFrom, annualRateBps })
      .onConflictDoUpdate({ target: [depositRates.accountId, depositRates.validFrom], set: { annualRateBps } })
      .run();
    accrueDeposits(tx, currentDate(), [accountId]);
  });
}
