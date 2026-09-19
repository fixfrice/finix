import { eq, sql } from 'drizzle-orm';
import { getDb } from './client';
import { accounts, transactions, budgets, categories, accountBalances } from './schema';
import { signedEffectOnAccount, touchedAccountIds, type TransactionEffectInput } from './balanceEffects';
import { DEFAULT_CATEGORY_ICON, DEFAULT_CATEGORY_COLOR } from '../shared/theme/categoryPresets';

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

type DbTx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

/**
 * Only deposit accounts are protected from going negative (cash/card may legitimately go
 * negative -- a card going negative just means credit debt). Skips the check entirely for
 * a non-negative net effect, since that can never cause an overdraft.
 */
async function assertAccountCanAbsorb(tx: DbTx, accountId: number, netEffect: number): Promise<void> {
  if (netEffect >= 0) return;

  const [account] = await tx.select().from(accounts).where(eq(accounts.id, accountId));
  if (!account || account.type !== 'deposit') return;

  const [row] = await tx.select().from(accountBalances).where(eq(accountBalances.accountId, accountId));
  const projected = (row?.balance ?? 0) + netEffect;
  if (projected < 0) {
    throw new InsufficientFundsError(accountId, projected);
  }
}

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

export async function createTransaction(input: NewTransactionInput): Promise<void> {
  const db = getDb();
  await db.transaction(async (tx) => {
    const effect: TransactionEffectInput = {
      type: input.type,
      amount: input.amount,
      accountId: input.accountId,
      toAccountId: input.toAccountId ?? null,
    };

    for (const accountId of touchedAccountIds(effect)) {
      await assertAccountCanAbsorb(tx, accountId, signedEffectOnAccount(effect, accountId));
    }

    await tx.insert(transactions).values({
      date: input.date,
      amount: input.amount,
      type: input.type,
      categoryId: input.categoryId ?? null,
      accountId: input.accountId,
      toAccountId: input.toAccountId ?? null,
      isUnplanned: input.isUnplanned ?? false,
      note: input.note ?? null,
    });
  });
}

export async function updateTransaction(id: number, input: NewTransactionInput): Promise<void> {
  const db = getDb();
  await db.transaction(async (tx) => {
    const [old] = await tx.select().from(transactions).where(eq(transactions.id, id));
    if (!old) throw new Error(`Transaction ${id} not found`);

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
      await assertAccountCanAbsorb(tx, accountId, netEffect);
    }

    await tx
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
      })
      .where(eq(transactions.id, id));
  });
}

/**
 * Delete is blocked only if it would make a deposit account's CURRENT balance negative --
 * not if some historical point in time would have gone negative had this transaction never
 * existed. Deliberate scope choice for consistency with create/edit, which also only validate
 * the current end-state, not a full running-balance-over-time replay.
 */
export async function deleteTransaction(id: number): Promise<void> {
  const db = getDb();
  await db.transaction(async (tx) => {
    const [old] = await tx.select().from(transactions).where(eq(transactions.id, id));
    if (!old) return;

    const oldEffect: TransactionEffectInput = {
      type: old.type,
      amount: old.amount,
      accountId: old.accountId,
      toAccountId: old.toAccountId,
    };

    for (const accountId of touchedAccountIds(oldEffect)) {
      await assertAccountCanAbsorb(tx, accountId, -signedEffectOnAccount(oldEffect, accountId));
    }

    await tx.delete(transactions).where(eq(transactions.id, id));
  });
}

export type NewAccountInput = {
  name: string;
  type: 'cash' | 'card' | 'deposit';
  openingBalance?: number;
};

export async function createAccount(input: NewAccountInput): Promise<void> {
  const db = getDb();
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
export async function updateAccount(id: number, input: UpdateAccountInput): Promise<void> {
  const db = getDb();
  await db.transaction(async (tx) => {
    if (input.type === 'deposit') {
      const [row] = await tx.select().from(accountBalances).where(eq(accountBalances.accountId, id));
      const balance = row?.balance ?? 0;
      if (balance < 0) {
        throw new InsufficientFundsError(id, balance);
      }
    }
    await tx.update(accounts).set(input).where(eq(accounts.id, id));
  });
}

export async function upsertBudget(categoryId: number, month: string, plannedAmount: number): Promise<void> {
  const db = getDb();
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

export async function createCategory(input: NewCategoryInput): Promise<{ id: number }> {
  const db = getDb();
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

export async function updateCategory(id: number, input: UpdateCategoryInput): Promise<void> {
  const db = getDb();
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
export async function deleteCategory(id: number): Promise<void> {
  const db = getDb();
  await db.transaction(async (tx) => {
    const [txCountRow] = await tx
      .select({ count: sql<number>`COUNT(*)` })
      .from(transactions)
      .where(eq(transactions.categoryId, id));
    const [budgetCountRow] = await tx
      .select({ count: sql<number>`COUNT(*)` })
      .from(budgets)
      .where(eq(budgets.categoryId, id));

    const transactionCount = txCountRow?.count ?? 0;
    const budgetCount = budgetCountRow?.count ?? 0;

    if (transactionCount > 0 || budgetCount > 0) {
      throw new CategoryInUseError(id, transactionCount, budgetCount);
    }

    await tx.delete(categories).where(eq(categories.id, id));
  });
}
