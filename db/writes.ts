import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Db } from './types';
import {
  accounts,
  transactions,
  budgets,
  categories,
  accountBalances,
  depositTerms,
  depositRates,
  recurringExpenses,
  recurringPayments,
  importBatches,
  merchantRules,
  savingsGoals,
} from './schema';
import { signedEffectOnAccount, touchedAccountIds, type TransactionEffectInput } from './balanceEffects';
import { DEFAULT_CATEGORY_ICON, DEFAULT_CATEGORY_COLOR } from '../shared/theme/categoryPresets';
import { accrueDeposits } from './interest';
import { DERIVED_SOURCES } from './queries';
import type { DayCount } from '../features/deposits/interest';
import { isRenewalDay } from '../features/deposits/schedule';

/**
 * `interestLost`: interest already paid that the write's recomputation took back, in tiyn.
 * `withdrawalCosts`: burned interest and fees the write added.
 */
export class InsufficientFundsError extends Error {
  accountId: number;
  projectedBalance: number;
  interestLost: number;
  withdrawalCosts: number;

  constructor(accountId: number, projectedBalance: number, interestLost = 0, withdrawalCosts = 0) {
    super(`Account ${accountId} would go negative (projected balance ${projectedBalance})`);
    this.name = 'InsufficientFundsError';
    this.accountId = accountId;
    this.projectedBalance = projectedBalance;
    this.interestLost = interestLost;
    this.withdrawalCosts = withdrawalCosts;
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
    public reason: 'no-withdrawal' | 'min-balance' | 'min-balance-above-balance' | 'type-locked' | 'rate-before-opening' | 'below-min-opening',
    public interestLost = 0,
    public withdrawalCosts = 0
  ) {
    super(`Deposit ${accountId} terms forbid this write (${reason})`);
    this.name = 'DepositTermsError';
  }
}

export class InterestDeleteError extends Error {
  constructor(id: number) {
    super(`Transaction ${id} is computed from the deposit's terms; edit its amount instead of deleting it`);
    this.name = 'InterestDeleteError';
  }
}

// Transaction callbacks must stay synchronous (.get/.all/.run, no await): both drivers run
// begin → callback → commit synchronously, so anything after an await would land outside it.
type DbTx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** `withdrawnOn`: the days on which the write takes money out of the account. */
type Touch = { accountId: number; netEffect: number; withdrawnOn: string[] };

const balanceOf = (tx: DbTx, accountId: number) =>
  tx.select().from(accountBalances).where(eq(accountBalances.accountId, accountId)).get()?.balance ?? 0;

const interestPaid = (tx: DbTx, accountId: number) =>
  tx
    .select({ total: sql<number>`COALESCE(SUM(${transactions.amount}), 0)` })
    .from(transactions)
    .where(and(eq(transactions.accountId, accountId), eq(transactions.source, 'interest')))
    .get()?.total ?? 0;

const costsCharged = (tx: DbTx, accountId: number) =>
  tx
    .select({ total: sql<number>`COALESCE(SUM(${transactions.amount}), 0)` })
    .from(transactions)
    .where(and(eq(transactions.accountId, accountId), inArray(transactions.source, ['interest_loss', 'withdrawal_fee'])))
    .get()?.total ?? 0;

/**
 * Runs a write on up-to-date interest and checks the touched deposits after it:
 * 1. accrue what is already due, so `before` is today's real balance and the catch-up cannot
 *    hide a withdrawal in the same call;
 * 2. write, then recompute: a backdated withdrawal also takes back interest already paid, so the
 *    balance ends lower than the write alone says;
 * 3. refuse when the write lowered a deposit's balance and it ends below zero or min_balance.
 * Throwing rolls the whole write back.
 *
 * Type and terms are read after the write, as the write leaves them. Only deposits are protected
 * (cash/card may go negative -- that is credit debt). can_withdraw applies when the write itself
 * takes money out of the account, except on the deposit's renewal day. Once the deposit has matured --
 * today, whatever date the write carries, so a withdrawal dated at maturity cannot empty it
 * early -- neither applies.
 */
function guardedWrite(tx: DbTx, today: string, touches: Touch[], write: () => void): void {
  const ids = touches.map((t) => t.accountId);
  accrueDeposits(tx, today, ids);
  const before = new Map(ids.map((id) => [id, balanceOf(tx, id)]));
  const costsBefore = new Map(ids.map((id) => [id, costsCharged(tx, id)]));

  write();
  // Measured after the write, so a hand edit of an accrual is the user's own change, not interest lost.
  const interestWritten = new Map(ids.map((id) => [id, interestPaid(tx, id)]));
  accrueDeposits(tx, today, ids);

  for (const { accountId, netEffect, withdrawnOn } of touches) {
    const account = tx.select().from(accounts).where(eq(accounts.id, accountId)).get();
    if (account?.type !== 'deposit') continue;
    const terms = tx.select().from(depositTerms).where(eq(depositTerms.accountId, accountId)).get();
    const matured = terms?.maturesAt != null && today >= terms.maturesAt;
    if (netEffect < 0 && terms && !terms.canWithdraw && !matured && withdrawnOn.some((day) => !isRenewalDay(terms, day))) {
      throw new DepositTermsError(accountId, 'no-withdrawal');
    }

    const after = balanceOf(tx, accountId);
    if (after >= before.get(accountId)!) continue;
    const interestLost = Math.max(0, interestWritten.get(accountId)! - interestPaid(tx, accountId));
    const costs = Math.max(0, costsCharged(tx, accountId) - costsBefore.get(accountId)!);
    if (after < 0) throw new InsufficientFundsError(accountId, after, interestLost, costs);
    if (!matured && terms?.minBalance != null && after < terms.minBalance) {
      throw new DepositTermsError(accountId, 'min-balance', interestLost, costs);
    }
  }
}

/** New terms must already hold: a deposit cannot start below its own min_balance. */
function assertStartsAboveMinBalance(tx: DbTx, today: string, accountId: number): void {
  const terms = tx.select().from(depositTerms).where(eq(depositTerms.accountId, accountId)).get();
  if (terms?.minBalance == null || (terms.maturesAt != null && today >= terms.maturesAt)) return;
  if (balanceOf(tx, accountId) < terms.minBalance) throw new DepositTermsError(accountId, 'min-balance-above-balance');
}

/** How a write on `date` that turns `oldEffect` (null for a new row) into `newEffect` moves an account. */
function touch(accountId: number, date: string, newEffect: TransactionEffectInput, oldEffect: TransactionEffectInput | null): Touch {
  const effect = signedEffectOnAccount(newEffect, accountId);
  return {
    accountId,
    netEffect: effect - (oldEffect ? signedEffectOnAccount(oldEffect, accountId) : 0),
    withdrawnOn: effect < 0 ? [date] : [],
  };
}

export type NewTransactionInput = {
  date: string;
  amount: number;
  type: 'income' | 'expense' | 'transfer';
  categoryId?: number | null;
  accountId: number;
  toAccountId?: number | null;
  isUnplanned?: boolean;
  /** A transfer out of a deposit handed over in cash. */
  isCash?: boolean;
  note?: string | null;
};

function assertDistinctTransferAccounts(input: NewTransactionInput): void {
  if (input.type === 'transfer' && input.toAccountId === input.accountId) {
    throw new SameAccountTransferError(input.accountId);
  }
}

/** Returns the id of the new transaction. */
export async function createTransaction(db: Db, input: NewTransactionInput, today: string): Promise<number> {
  return db.transaction((tx) => insertTransaction(tx, input, today));
}

function insertTransaction(tx: DbTx, input: NewTransactionInput, today: string): number {
  assertDistinctTransferAccounts(input);
  const effect: TransactionEffectInput = {
    type: input.type,
    amount: input.amount,
    accountId: input.accountId,
    toAccountId: input.toAccountId ?? null,
  };

  const touches = touchedAccountIds(effect).map((accountId) => touch(accountId, input.date, effect, null));

  let id = 0;
  guardedWrite(tx, today, touches, () => {
    id = tx.insert(transactions).values({
      date: input.date,
      amount: input.amount,
      type: input.type,
      categoryId: input.categoryId ?? null,
      accountId: input.accountId,
      toAccountId: input.toAccountId ?? null,
      isUnplanned: input.isUnplanned ?? false,
      isCash: input.isCash ?? false,
      note: input.note ?? null,
    }).returning({ id: transactions.id }).get().id;
  });
  return id;
}

/**
 * An interest accrual, or the cost of a withdrawal, keeps its date, account and category: only the amount and note change.
 * A changed amount marks the row edited, so recomputation never overwrites the bank's figure;
 * a note alone leaves it to the recomputation.
 */
export async function updateTransaction(db: Db, id: number, edit: NewTransactionInput, today: string): Promise<void> {
  assertDistinctTransferAccounts(edit);
  db.transaction((tx) => {
    const old = tx.select().from(transactions).where(eq(transactions.id, id)).get();
    if (!old) throw new Error(`Transaction ${id} not found`);
    const isDerived = DERIVED_SOURCES.includes(old.source);
    const input: NewTransactionInput = isDerived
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

    const touches = affectedAccountIds.map((accountId) => touch(accountId, input.date, newEffect, oldEffect));

    guardedWrite(tx, today, touches, () =>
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
          isCash: input.isCash ?? false,
          note: input.note ?? null,
          edited: old.edited || (isDerived && input.amount !== old.amount),
        })
        .where(eq(transactions.id, id))
        .run()
    );
    // An income or a transfer pays no obligation.
    if (input.type !== 'expense') tx.delete(recurringPayments).where(eq(recurringPayments.transactionId, id)).run();
  });
}

/**
 * Delete is blocked only if it would leave a deposit's CURRENT balance (after interest is
 * recomputed) negative or below min_balance -- not if some historical point in time would have
 * gone negative had this transaction never existed. Same end-state-only rule as create/edit.
 */
export async function deleteTransaction(db: Db, id: number, today: string): Promise<void> {
  db.transaction((tx) => {
    const old = tx.select().from(transactions).where(eq(transactions.id, id)).get();
    if (!old) return;
    if (DERIVED_SOURCES.includes(old.source)) throw new InterestDeleteError(id);

    const oldEffect: TransactionEffectInput = {
      type: old.type,
      amount: old.amount,
      accountId: old.accountId,
      toAccountId: old.toAccountId,
    };

    const touches = touchedAccountIds(oldEffect).map((accountId) => ({
      accountId,
      netEffect: -signedEffectOnAccount(oldEffect, accountId),
      withdrawnOn: [],
    }));

    guardedWrite(tx, today, touches, () => tx.delete(transactions).where(eq(transactions.id, id)).run());
  });
}

export type NewAccountInput = {
  name: string;
  type: 'cash' | 'card' | 'deposit';
  openingBalance?: number;
  cardLast4?: string | null;
};

export async function createAccount(db: Db, input: NewAccountInput): Promise<void> {
  await db.insert(accounts).values({
    name: input.name,
    type: input.type,
    openingBalance: input.openingBalance ?? 0,
    cardLast4: input.type === 'card' ? input.cardLast4 : null,
  });
}

export type UpdateAccountInput = Partial<NewAccountInput> & { isArchived?: boolean };

/**
 * Converting an account's type to 'deposit' is itself an integrity-sensitive write: if the
 * account is already negative (allowed while it was cash/card), flipping it to 'deposit' would
 * silently create an already-invalid deposit. Checked only when the type really changes: an
 * edit of a deposit that does not lower its balance is always allowed, even one already below
 * its limits. A deposit with terms stays a deposit: its rates and accruals mean nothing on a card.
 * The opening balance is part of a deposit's interest base, so the write goes through the same
 * recompute-then-check as transactions. An account that stops being a card loses its digits.
 */
export async function updateAccount(db: Db, id: number, input: UpdateAccountInput, today: string): Promise<void> {
  db.transaction((tx) => {
    const currentType = tx.select({ type: accounts.type }).from(accounts).where(eq(accounts.id, id)).get()?.type;
    const typeChanges = input.type != null && input.type !== currentType;
    if (typeChanges && input.type !== 'deposit') {
      const terms = tx.select().from(depositTerms).where(eq(depositTerms.accountId, id)).get();
      if (terms) throw new DepositTermsError(id, 'type-locked');
    }
    if (typeChanges && input.type === 'deposit') {
      const row = tx.select().from(accountBalances).where(eq(accountBalances.accountId, id)).get();
      const balance = row?.balance ?? 0;
      if (balance < 0) {
        throw new InsufficientFundsError(id, balance);
      }
    }
    guardedWrite(tx, today, [{ accountId: id, netEffect: 0, withdrawnOn: [] }], () =>
      tx.update(accounts).set(input.type != null && input.type !== 'card' ? { ...input, cardLast4: null } : input).where(eq(accounts.id, id)).run()
    );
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
  recurringCount: number;

  constructor(categoryId: number, transactionCount: number, budgetCount: number, recurringCount: number) {
    super(
      `Category ${categoryId} is referenced by ${transactionCount} transaction(s), ${budgetCount} budget(s) and ${recurringCount} recurring expense(s)`
    );
    this.name = 'CategoryInUseError';
    this.categoryId = categoryId;
    this.transactionCount = transactionCount;
    this.budgetCount = budgetCount;
    this.recurringCount = recurringCount;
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
 * Hard-deletes a category only if nothing references it (transactions, budgets, recurring expenses). Throws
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

    const recurringCountRow = tx
      .select({ count: sql<number>`COUNT(*)` })
      .from(recurringExpenses)
      .where(eq(recurringExpenses.categoryId, id))
      .get();

    const transactionCount = txCountRow?.count ?? 0;
    const budgetCount = budgetCountRow?.count ?? 0;
    const recurringCount = recurringCountRow?.count ?? 0;

    if (transactionCount > 0 || budgetCount > 0 || recurringCount > 0) {
      throw new CategoryInUseError(id, transactionCount, budgetCount, recurringCount);
    }

    tx.delete(categories).where(eq(categories.id, id)).run();
  });
}

export type RecurringInput = {
  name: string;
  amount: number;
  dayOfMonth: number;
  accountId: number;
  categoryId: number;
};

/** `paidBy`: past expenses that turned out to be its payments, each of the month it was made in. */
export async function createRecurring(db: Db, input: RecurringInput, paidBy: number[] = []): Promise<number> {
  return db.transaction((tx) => {
    const recurringId = tx.insert(recurringExpenses).values(input).returning({ id: recurringExpenses.id }).get().id;
    const payments = tx
      .select({ id: transactions.id, date: transactions.date })
      .from(transactions)
      .where(inArray(transactions.id, paidBy))
      .all();
    for (const { id, date } of payments) {
      // Two payments 30 days apart may share a month, which holds only one.
      tx.insert(recurringPayments).values({ recurringId, month: date.slice(0, 7), transactionId: id }).onConflictDoNothing().run();
    }
    return recurringId;
  });
}

/** Payments already made keep their amount, account and category: they are transactions of their own. */
export async function updateRecurring(
  db: Db,
  id: number,
  input: Partial<RecurringInput> & { isArchived?: boolean }
): Promise<void> {
  db.update(recurringExpenses).set(input).where(eq(recurringExpenses.id, id)).run();
}

const paymentOf = (db: Db | DbTx, recurringId: number, month: string) =>
  db
    .select({ transactionId: recurringPayments.transactionId })
    .from(recurringPayments)
    .where(and(eq(recurringPayments.recurringId, recurringId), eq(recurringPayments.month, month)))
    .get();

/**
 * Pays a template for `month` with an expense dated today and returns the expense's id. A month
 * already paid is left as it is, so a double tap cannot spend twice.
 */
export async function payRecurring(db: Db, recurringId: number, month: string, today: string): Promise<number> {
  return db.transaction((tx) => {
    const paid = paymentOf(tx, recurringId, month);
    if (paid) return paid.transactionId;
    const template = tx.select().from(recurringExpenses).where(eq(recurringExpenses.id, recurringId)).get();
    if (!template) throw new Error(`Recurring expense ${recurringId} not found`);

    const { name, amount, accountId, categoryId } = template;
    const transactionId = insertTransaction(tx, { date: today, amount, type: 'expense', accountId, categoryId, note: name }, today);
    tx.insert(recurringPayments).values({ recurringId, month, transactionId }).run();
    return transactionId;
  });
}

/** Deletes the expense that paid `month`; the mark goes with it by cascade. */
export async function unpayRecurring(db: Db, recurringId: number, month: string, today: string): Promise<void> {
  const paid = paymentOf(db, recurringId, month);
  if (paid) await deleteTransaction(db, paid.transactionId, today);
}

export type GoalInput = { name: string; targetAmount: number; targetDate: string; accountId: number };

export async function createGoal(db: Db, input: GoalInput): Promise<number> {
  return db.insert(savingsGoals).values(input).returning({ id: savingsGoals.id }).get().id;
}

export async function updateGoal(db: Db, id: number, input: GoalInput): Promise<void> {
  db.update(savingsGoals).set(input).where(eq(savingsGoals.id, id)).run();
}

export async function deleteGoal(db: Db, id: number): Promise<void> {
  db.delete(savingsGoals).where(eq(savingsGoals.id, id)).run();
}

export type SaveImportInput = {
  accountId: number;
  fileName: string;
  period: { start: string; end: string };
  rows: (Required<Omit<NewTransactionInput, 'isUnplanned' | 'isCash'>> & {
    importHash: string;
    /** The template's month this expense pays. */
    obligation: { recurringId: number; month: string } | null;
  })[];
  /** Transactions already in Fnix that statement rows turned out to be. */
  recognized: { transactionId: number; importHash: string }[];
  rules: Omit<typeof merchantRules.$inferInsert, 'id' | 'updatedAt'>[];
};

const effectOf = (t: Pick<NewTransactionInput, 'date' | 'type' | 'amount' | 'accountId' | 'toAccountId'>): TransactionEffectInput => ({
  type: t.type,
  amount: t.amount,
  accountId: t.accountId,
  toAccountId: t.toAccountId ?? null,
});

/** How many writes at once move each account; `sign` is -1 when they are taken back. */
function combinedTouches(rows: Parameters<typeof effectOf>[0][], sign: 1 | -1): Touch[] {
  const touches = new Map<number, Touch>();
  for (const row of rows) {
    const effect = effectOf(row);
    for (const accountId of touchedAccountIds(effect)) {
      const moved = signedEffectOnAccount(effect, accountId);
      const touch = touches.get(accountId) ?? { accountId, netEffect: 0, withdrawnOn: [] };
      touch.netEffect += sign * moved;
      if (sign === 1 && moved < 0) touch.withdrawnOn.push(row.date);
      touches.set(accountId, touch);
    }
  }
  return [...touches.values()];
}

/**
 * Writes a statement in one transaction and returns the batch's id. Deposits are checked once, by
 * the result of the whole statement: its rows are facts, and their order within a day is unknown.
 */
export async function saveImport(db: Db, input: SaveImportInput, today: string): Promise<number> {
  return db.transaction((tx) => {
    const importBatchId = tx
      .insert(importBatches)
      .values({
        accountId: input.accountId,
        fileName: input.fileName,
        periodStart: input.period.start,
        periodEnd: input.period.end,
        rowCount: input.rows.length,
      })
      .returning({ id: importBatches.id })
      .get().id;

    guardedWrite(tx, today, combinedTouches(input.rows, 1), () => {
      for (const { obligation, ...row } of input.rows) {
        assertDistinctTransferAccounts(row);
        const { id } = tx
          .insert(transactions)
          .values({ ...row, source: 'import', importBatchId })
          .returning({ id: transactions.id })
          .get();
        // A month paid in the meantime keeps its payment; this stays an ordinary expense.
        if (obligation) tx.insert(recurringPayments).values({ ...obligation, transactionId: id }).onConflictDoNothing().run();
      }
    });

    for (const { transactionId, importHash } of input.recognized) {
      // A transfer known from the other account's statement keeps that statement's mark.
      tx.update(transactions)
        .set({ importHash, importBatchId })
        .where(and(eq(transactions.id, transactionId), isNull(transactions.importHash)))
        .run();
    }
    for (const rule of input.rules) {
      tx.insert(merchantRules)
        .values(rule)
        .onConflictDoUpdate({
          target: [merchantRules.merchantKey, merchantRules.direction],
          set: { type: rule.type, categoryId: rule.categoryId, toAccountId: rule.toAccountId, updatedAt: sql`(datetime('now'))` },
        })
        .run();
    }
    return importBatchId;
  });
}

/** Deletes what the import created and only unmarks what it recognised. Merchant rules stay. */
export async function undoImport(db: Db, batchId: number, today: string): Promise<void> {
  db.transaction((tx) => {
    const created = and(eq(transactions.importBatchId, batchId), eq(transactions.source, 'import'));
    const rows = tx.select().from(transactions).where(created).all();
    guardedWrite(tx, today, combinedTouches(rows, -1), () => tx.delete(transactions).where(created).run());
    tx.update(transactions)
      .set({ importBatchId: null, importHash: null })
      .where(eq(transactions.importBatchId, batchId))
      .run();
    tx.delete(importBatches).where(eq(importBatches.id, batchId)).run();
  });
}

export type DepositTermsInput = {
  openedAt: string;
  maturesAt?: string | null;
  capitalization: 'monthly' | 'none';
  accrualDay: number;
  canWithdraw: boolean;
  minBalance?: number | null;
  dayCount?: DayCount;
  termMonths?: number | null;
  autoRenew?: boolean;
  forfeitsInterest?: boolean;
  withdrawFeeBps?: number;
  feeFreeDays?: number;
  minOpeningAmount?: number | null;
  annualRateBps: number;
};

function insertDepositTerms(tx: DbTx, accountId: number, { annualRateBps, ...terms }: DepositTermsInput): void {
  tx.insert(depositTerms).values({ accountId, ...terms }).run();
  tx.insert(depositRates).values({ accountId, validFrom: terms.openedAt, annualRateBps }).run();
}

export type NewDepositInput = DepositTermsInput & { name: string; initial?: { amount: number; fromAccountId: number } };

/**
 * Account, terms, first rate and the opening transfer in one transaction: all or nothing. The
 * opening amount has to cover min_balance and the bank's minimum.
 */
export async function createDeposit(db: Db, { name, initial, ...terms }: NewDepositInput, today: string): Promise<number> {
  return db.transaction((tx) => {
    if (initial && initial.amount < (terms.minOpeningAmount ?? 0)) throw new DepositTermsError(initial.fromAccountId, 'below-min-opening');
    const { id } = tx.insert(accounts).values({ name, type: 'deposit' }).returning({ id: accounts.id }).get();
    insertDepositTerms(tx, id, terms);
    if (initial) {
      insertTransaction(tx, {
        date: terms.openedAt,
        amount: initial.amount,
        type: 'transfer',
        accountId: initial.fromAccountId,
        toAccountId: id,
      }, today);
    }
    assertStartsAboveMinBalance(tx, today, id);
    return id;
  });
}

/**
 * Terms for a deposit account that has none yet; what it already holds earns from openedAt and
 * has to cover min_balance.
 */
export async function setDepositTerms(db: Db, accountId: number, terms: DepositTermsInput, today: string): Promise<void> {
  db.transaction((tx) => {
    const account = tx.select().from(accounts).where(eq(accounts.id, accountId)).get();
    if (account?.type !== 'deposit') throw new Error(`Account ${accountId} is not a deposit`);
    guardedWrite(tx, today, [{ accountId, netEffect: 0, withdrawnOn: [] }], () => insertDepositTerms(tx, accountId, terms));
    assertStartsAboveMinBalance(tx, today, accountId);
  });
}

/**
 * Changes the terms of a deposit that has them; rates have their own history, see setDepositRate.
 * The terms hold from the opening on, so interest and the costs of past withdrawals are recomputed.
 */
export async function updateDepositTerms(db: Db, accountId: number, terms: Omit<DepositTermsInput, 'annualRateBps'>, today: string): Promise<void> {
  db.transaction((tx) => {
    const old = termsOf(tx, accountId);
    guardedWrite(tx, today, [{ accountId, netEffect: 0, withdrawnOn: [] }], () => {
      tx.update(depositTerms).set(terms).where(eq(depositTerms.accountId, accountId)).run();
      if (terms.openedAt !== old.openedAt) moveFirstRate(tx, accountId, terms.openedAt);
    });
    if ((terms.minBalance ?? 0) > (old.minBalance ?? 0)) assertStartsAboveMinBalance(tx, today, accountId);
  });
}

/** Rates start on the opening day: the one in force then, or the earliest, moves to it; those before it go. */
function moveFirstRate(tx: DbTx, accountId: number, openedAt: string): void {
  const rates = tx.select().from(depositRates).where(eq(depositRates.accountId, accountId)).orderBy(asc(depositRates.validFrom)).all();
  const first = rates.filter((r) => r.validFrom <= openedAt).at(-1) ?? rates[0];
  if (!first) return;
  for (const r of rates) if (r.validFrom < first.validFrom) tx.delete(depositRates).where(eq(depositRates.id, r.id)).run();
  tx.update(depositRates).set({ validFrom: openedAt }).where(eq(depositRates.id, first.id)).run();
}

function termsOf(tx: DbTx, accountId: number) {
  const found = tx
    .select({ openedAt: depositTerms.openedAt, minBalance: depositTerms.minBalance })
    .from(depositTerms)
    .innerJoin(accounts, eq(accounts.id, depositTerms.accountId))
    .where(and(eq(depositTerms.accountId, accountId), eq(accounts.type, 'deposit')))
    .get();
  if (!found) throw new Error(`Account ${accountId} is not a deposit with terms`);
  return found;
}

/**
 * Adds a rate from validFrom on (replacing one set for the same day) and recomputes accruals.
 * Only a deposit with terms has rates, and none before it opened.
 * A lower rate back in time takes back interest already paid, so it is checked like a withdrawal.
 */
export async function setDepositRate(db: Db, accountId: number, validFrom: string, annualRateBps: number, today: string): Promise<void> {
  db.transaction((tx) => {
    if (validFrom < termsOf(tx, accountId).openedAt) throw new DepositTermsError(accountId, 'rate-before-opening');
    guardedWrite(tx, today, [{ accountId, netEffect: 0, withdrawnOn: [] }], () =>
      tx.insert(depositRates)
        .values({ accountId, validFrom, annualRateBps })
        .onConflictDoUpdate({ target: [depositRates.accountId, depositRates.validFrom], set: { annualRateBps } })
        .run()
    );
  });
}

/** Recomputes accruals with the bank's year; a longer one takes back interest, so it is checked like a withdrawal. */
export async function setDepositDayCount(db: Db, accountId: number, dayCount: DayCount, today: string): Promise<void> {
  db.transaction((tx) => {
    termsOf(tx, accountId);
    guardedWrite(tx, today, [{ accountId, netEffect: 0, withdrawnOn: [] }], () =>
      tx.update(depositTerms).set({ dayCount }).where(eq(depositTerms.accountId, accountId)).run()
    );
  });
}
