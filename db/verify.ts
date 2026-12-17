import { eq, and, sql } from 'drizzle-orm';
import { deleteDatabaseSync } from 'expo-sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { Paths } from 'expo-file-system';
import { accounts, categories, transactions, budgets, accountBalances } from './schema';
import * as schema from './schema';
import { createBackupFile, restoreFromBackupFile } from '../features/backup/backup';
import { getDb } from './client';
import {
  createTransaction,
  updateTransaction,
  deleteTransaction,
  createAccount,
  updateAccount,
  upsertBudget,
  InsufficientFundsError,
} from './writes';
import { getPlanVsActual, getNetWorth, getAccountsWithBalances, getTransactionsForMonth } from './queries';
import { seedDefaultCategories } from './seed';

/**
 * Check (c): journal_mode must read back as "delete", not the expo-sqlite default "wal".
 * The PRAGMA that sets this runs in db/client.ts, before any other statement; this only
 * reads it back to confirm the set actually stuck.
 */
export function verifyJournalMode(sqlite: SQLiteDatabase): boolean {
  const row = sqlite.getFirstSync<{ journal_mode: string }>('PRAGMA journal_mode;');
  const mode = row?.journal_mode ?? 'unknown';
  const pass = mode.toLowerCase() === 'delete';
  console.log(`${pass ? '✅' : '❌'} [journal_mode] expected "delete", got "${mode}"`);
  return pass;
}

export function verifyForeignKeys(sqlite: SQLiteDatabase): boolean {
  const enabled = sqlite.getFirstSync<{ foreign_keys: number }>('PRAGMA foreign_keys;')?.foreign_keys === 1;
  const violations = sqlite.getAllSync('PRAGMA foreign_key_check;').length;
  const pass = enabled && violations === 0;
  console.log(`${pass ? '✅' : '❌'} [foreign_keys] enabled=${enabled}, violations=${violations}`);
  return pass;
}

/**
 * Check (a): migrations actually ran — the four tables plus the account_balances view
 * exist, and __drizzle_migrations has at least one row recorded.
 */
export function verifyMigrations(sqlite: SQLiteDatabase): boolean {
  const rows = sqlite.getAllSync<{ name: string }>(
    `SELECT name FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name;`
  );
  const names = rows.map((r) => r.name);
  const expected = ['account_balances', 'accounts', 'budgets', 'categories', 'transactions'];
  const missing = expected.filter((e) => !names.includes(e));

  let migrationCount = 0;
  let migrationsTableError: unknown = null;
  try {
    const row = sqlite.getFirstSync<{ count: number }>('SELECT COUNT(*) as count FROM __drizzle_migrations;');
    migrationCount = row?.count ?? 0;
  } catch (e) {
    migrationsTableError = e;
  }

  console.log(
    `${missing.length === 0 ? '✅' : '❌'} [schema] tables/views found: [${names.join(', ')}]` +
      (missing.length ? ` — MISSING: [${missing.join(', ')}]` : '')
  );
  if (migrationsTableError) {
    console.log('❌ [migrations] __drizzle_migrations table not found:', migrationsTableError);
  } else {
    console.log(`${migrationCount > 0 ? '✅' : '❌'} [migrations] __drizzle_migrations row count: ${migrationCount}`);
  }

  return missing.length === 0 && migrationCount > 0;
}

// Thrown deliberately inside the probe transaction below to force a rollback
// regardless of pass/fail, so the check leaves zero residue in the real database.
class RollbackProbe extends Error {
  result: number | null;
  constructor(result: number | null) {
    super('rollback-probe');
    this.result = result;
  }
}

/**
 * Check (b): account_balances computes correctly. Inserts a throwaway account plus an
 * income and expense transaction on it, reads the view, then throws to roll the whole
 * transaction back — so the assertion runs against real inserted rows but nothing persists.
 */
export async function verifyAccountBalancesView(
  db: ExpoSQLiteDatabase<typeof schema>
): Promise<boolean> {
  const OPENING = 10000;
  const INCOME = 5000;
  const EXPENSE = 2000;
  const EXPECTED = OPENING + INCOME - EXPENSE;

  let actual: number | null = null;
  let unexpectedError: unknown = null;

  try {
    db.transaction((tx) => {
      const acc = tx
        .insert(accounts)
        .values({ name: '__verify_test_account__', type: 'cash', openingBalance: OPENING })
        .returning()
        .get();

      tx.insert(transactions).values({
        date: '2026-01-01',
        amount: INCOME,
        type: 'income',
        accountId: acc.id,
      }).run();
      tx.insert(transactions).values({
        date: '2026-01-02',
        amount: EXPENSE,
        type: 'expense',
        accountId: acc.id,
      }).run();

      const row = tx
        .select()
        .from(accountBalances)
        .where(eq(accountBalances.accountId, acc.id))
        .get();

      throw new RollbackProbe(row?.balance ?? null);
    });
  } catch (e) {
    if (e instanceof RollbackProbe) {
      actual = e.result;
    } else {
      unexpectedError = e;
    }
  }

  if (unexpectedError) {
    console.log('❌ [account_balances] probe transaction failed unexpectedly:', unexpectedError);
    return false;
  }

  const pass = actual === EXPECTED;
  console.log(
    `${pass ? '✅' : '❌'} [account_balances] expected ${EXPECTED} (opening ${OPENING} + income ${INCOME} - expense ${EXPENSE}), got ${actual} — test rows rolled back`
  );
  return pass;
}

function fromFileUri(uri: string): string {
  return uri.startsWith('file://') ? uri.slice('file://'.length) : uri;
}

export type RoundTripSnapshot = {
  id: number;
  note: string | null;
  amount: number;
  date: string;
  accountId: number;
};

export type RoundTripCheckResult = {
  pass: boolean;
  inserted: RoundTripSnapshot | null;
  foundAfterImport: RoundTripSnapshot | null;
  mismatches: string[];
  error?: string;
};

/**
 * End-to-end check that export→import actually round-trips data, not just that neither step
 * throws: insert a marker row, back it up, mutate the live db so it diverges from the backup,
 * restore the backup, then re-query through a fresh getDb() call to confirm the marker is back
 * and the divergent mutation was discarded. Exercises the real production export/restore code
 * (createBackupFile/restoreFromBackupFile), only skipping the OS share sheet and document picker
 * UI around them. Cleans up its own test rows and backup file in a finally block either way.
 *
 * Returns the exact inserted-vs-found row snapshots (not just a boolean) so the caller can show
 * a genuine field-by-field comparison, since console.log isn't reliably reaching the terminal
 * in every environment (DevTools/Metro connection issues).
 */
export async function verifyBackupRoundTrip(): Promise<RoundTripCheckResult> {
  console.log('--- Fnix backup round-trip verification ---');
  const MARKER_NOTE = 'IMPORT-TEST-MARKER';
  const MARKER_AMOUNT = 12345;
  const MARKER_DATE = '2026-01-01';

  let testAccountId: number | null = null;
  let backupFileName: string | null = null;
  let inserted: RoundTripSnapshot | null = null;

  try {
    const db = getDb();

    const [account] = await db
      .insert(accounts)
      .values({ name: '__roundtrip_test_account__', type: 'cash', openingBalance: 0 })
      .returning();
    testAccountId = account.id;

    const [markerTx] = await db
      .insert(transactions)
      .values({
        date: MARKER_DATE,
        amount: MARKER_AMOUNT,
        type: 'expense',
        accountId: testAccountId,
        note: MARKER_NOTE,
      })
      .returning();

    inserted = {
      id: markerTx.id,
      note: markerTx.note,
      amount: markerTx.amount,
      date: markerTx.date,
      accountId: markerTx.accountId,
    };
    console.log('ℹ️ [roundtrip] inserted:', inserted);

    const backup = createBackupFile();
    backupFileName = backup.fileName;
    console.log(`ℹ️ [roundtrip] backup created at ${backup.path}`);

    // Diverge live state from the backup: delete the marker row.
    await db.delete(transactions).where(eq(transactions.id, markerTx.id));
    const [goneCheck] = await db.select().from(transactions).where(eq(transactions.id, markerTx.id));
    if (goneCheck) {
      throw new Error('marker row was not actually deleted before import — test setup is broken');
    }
    console.log('ℹ️ [roundtrip] confirmed marker row deleted from live db before restore');

    // Real production restore path (same function importBackup() calls after the picker).
    await restoreFromBackupFile(backup.path);

    // Re-query through a fresh getDb() call, not a reference captured before the restore.
    const restored = await getDb().select().from(transactions).where(eq(transactions.note, MARKER_NOTE));
    const foundRow = restored[0] ?? null;
    const foundAfterImport: RoundTripSnapshot | null = foundRow
      ? {
          id: foundRow.id,
          note: foundRow.note,
          amount: foundRow.amount,
          date: foundRow.date,
          accountId: foundRow.accountId,
        }
      : null;
    console.log('ℹ️ [roundtrip] found after import:', foundAfterImport);

    const mismatches: string[] = [];
    if (!foundAfterImport) {
      mismatches.push('no row with the marker note was found after import');
    } else {
      if (foundAfterImport.note !== inserted.note) mismatches.push(`note: ${inserted.note} → ${foundAfterImport.note}`);
      if (foundAfterImport.amount !== inserted.amount)
        mismatches.push(`amount: ${inserted.amount} → ${foundAfterImport.amount}`);
      if (foundAfterImport.date !== inserted.date) mismatches.push(`date: ${inserted.date} → ${foundAfterImport.date}`);
      if (foundAfterImport.accountId !== inserted.accountId)
        mismatches.push(`accountId: ${inserted.accountId} → ${foundAfterImport.accountId}`);
    }

    const pass = mismatches.length === 0;
    console.log(
      `${pass ? '✅' : '❌'} [roundtrip] ${pass ? 'exact match' : 'MISMATCH: ' + mismatches.join('; ')}`
    );
    return { pass, inserted, foundAfterImport, mismatches };
  } catch (e) {
    console.log('❌ [roundtrip] failed with an exception:', e);
    return { pass: false, inserted, foundAfterImport: null, mismatches: [], error: String(e) };
  } finally {
    try {
      const cleanupDb = getDb();
      await cleanupDb.delete(transactions).where(eq(transactions.note, MARKER_NOTE));
      if (testAccountId !== null) {
        await cleanupDb.delete(accounts).where(eq(accounts.id, testAccountId));
      }
      if (backupFileName) {
        deleteDatabaseSync(backupFileName, fromFileUri(Paths.cache.uri));
      }
    } catch (cleanupError) {
      console.log('⚠️ [roundtrip] cleanup failed (non-fatal):', cleanupError);
    }
  }
}

export type CheckResult = { name: string; pass: boolean; detail: string };

/**
 * On-device verification for db/writes.ts, db/queries.ts, and db/seed.ts -- everything that
 * touches real SQLite and therefore can't be covered by the jest suite (that suite only covers
 * the pure decision logic in db/balanceEffects.ts). Runs two independent scenarios so mutation
 * order in one never affects assertions in the other, and cleans up all test rows in a finally
 * block regardless of outcome. Seeded default categories are never touched/removed.
 */
export async function verifyDataLayer(): Promise<{ pass: boolean; results: CheckResult[] }> {
  console.log('--- Fnix data-layer verification (writes/queries/seed) ---');
  const results: CheckResult[] = [];
  const check = (name: string, pass: boolean, detail: string) => {
    results.push({ name, pass, detail });
    console.log(`${pass ? '✅' : '❌'} [datalayer] ${name}: ${detail}`);
  };

  const db = getDb();
  let depositId: number | null = null;
  let negCashId: number | null = null;
  let queryCashId: number | null = null;
  let queryTxIds: number[] = [];
  let budgetInserted = false;
  const BUDGET_MONTH = '2026-02';

  try {
    // --- seed idempotency ---
    await seedDefaultCategories(getDb());
    const [{ count: firstCount }] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(categories);
    await seedDefaultCategories(getDb());
    const [{ count: secondCount }] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(categories);
    check(
      'seedDefaultCategories is idempotent',
      firstCount === 14 && secondCount === firstCount,
      `first run: ${firstCount} categories, second run: ${secondCount} categories (expected 14 both times)`
    );

    const [productsCategory] = await db.select().from(categories).where(eq(categories.name, 'Продукты'));
    if (!productsCategory) throw new Error('seeded category "Продукты" not found — seed step must be broken');

    // === Scenario A: overdraft enforcement on create/update/delete ===
    const [depositAcc] = await db
      .insert(accounts)
      .values({ name: '__dl_test_deposit__', type: 'deposit', openingBalance: 0 })
      .returning();
    depositId = depositAcc.id;

    await createTransaction(getDb(), { date: '2026-01-10', amount: 10000, type: 'income', accountId: depositId });
    const [afterIncome] = await db.select().from(accountBalances).where(eq(accountBalances.accountId, depositId));
    check('create income on deposit succeeds', afterIncome?.balance === 10000, `balance = ${afterIncome?.balance} (expected 10000)`);

    const [expenseTx] = await (async () => {
      await createTransaction(getDb(), {
        date: '2026-01-15',
        amount: 6000,
        type: 'expense',
        accountId: depositId!,
        categoryId: productsCategory.id,
      });
      return db.select().from(transactions).where(and(eq(transactions.accountId, depositId!), eq(transactions.type, 'expense')));
    })();
    const [afterExpense] = await db.select().from(accountBalances).where(eq(accountBalances.accountId, depositId));
    check('create expense within balance succeeds', afterExpense?.balance === 4000, `balance = ${afterExpense?.balance} (expected 4000)`);

    let overdraftCreateBlocked = false;
    try {
      await createTransaction(getDb(), { date: '2026-01-16', amount: 999999999, type: 'expense', accountId: depositId });
    } catch (e) {
      overdraftCreateBlocked = e instanceof InsufficientFundsError;
    }
    const [afterBlockedCreate] = await db.select().from(accountBalances).where(eq(accountBalances.accountId, depositId));
    check(
      'create expense exceeding balance is rejected',
      overdraftCreateBlocked && afterBlockedCreate?.balance === 4000,
      `rejected=${overdraftCreateBlocked}, balance still ${afterBlockedCreate?.balance} (expected 4000, unchanged)`
    );

    let overdraftUpdateBlocked = false;
    try {
      await updateTransaction(getDb(), expenseTx.id, {
        date: expenseTx.date,
        amount: 50000,
        type: 'expense',
        accountId: depositId,
        categoryId: productsCategory.id,
      });
    } catch (e) {
      overdraftUpdateBlocked = e instanceof InsufficientFundsError;
    }
    const [afterBlockedUpdate] = await db.select().from(accountBalances).where(eq(accountBalances.accountId, depositId));
    check(
      'update that would overdraw is rejected',
      overdraftUpdateBlocked && afterBlockedUpdate?.balance === 4000,
      `rejected=${overdraftUpdateBlocked}, balance still ${afterBlockedUpdate?.balance} (expected 4000, unchanged)`
    );

    const [incomeTx] = await db
      .select()
      .from(transactions)
      .where(and(eq(transactions.accountId, depositId), eq(transactions.type, 'income')));
    let deleteOldIncomeBlocked = false;
    try {
      await deleteTransaction(getDb(), incomeTx.id);
    } catch (e) {
      deleteOldIncomeBlocked = e instanceof InsufficientFundsError;
    }
    const [afterBlockedDelete] = await db.select().from(accountBalances).where(eq(accountBalances.accountId, depositId));
    check(
      'deleting an old income that later expenses now depend on is rejected',
      deleteOldIncomeBlocked && afterBlockedDelete?.balance === 4000,
      `rejected=${deleteOldIncomeBlocked}, balance still ${afterBlockedDelete?.balance} (expected 4000, unchanged) -- the "used it already" edge case`
    );

    await updateTransaction(getDb(), expenseTx.id, {
      date: expenseTx.date,
      amount: 2000,
      type: 'expense',
      accountId: depositId,
      categoryId: productsCategory.id,
    });
    const [afterGoodUpdate] = await db.select().from(accountBalances).where(eq(accountBalances.accountId, depositId));
    check('update that stays within balance succeeds', afterGoodUpdate?.balance === 8000, `balance = ${afterGoodUpdate?.balance} (expected 8000)`);

    await deleteTransaction(getDb(), expenseTx.id);
    const [afterGoodDelete] = await db.select().from(accountBalances).where(eq(accountBalances.accountId, depositId));
    check('deleting an expense (always safe) succeeds', afterGoodDelete?.balance === 10000, `balance = ${afterGoodDelete?.balance} (expected 10000)`);

    // updateAccount: converting an already-negative cash account to deposit must be rejected
    const [negCashAcc] = await db
      .insert(accounts)
      .values({ name: '__dl_test_negcash__', type: 'cash', openingBalance: 0 })
      .returning();
    negCashId = negCashAcc.id;
    await createTransaction(getDb(), { date: '2026-01-01', amount: 500, type: 'expense', accountId: negCashId, categoryId: productsCategory.id });

    let typeChangeBlocked = false;
    try {
      await updateAccount(getDb(), negCashId, { type: 'deposit' });
    } catch (e) {
      typeChangeBlocked = e instanceof InsufficientFundsError;
    }
    const [negCashAfter] = await db.select().from(accounts).where(eq(accounts.id, negCashId));
    check(
      'converting a negative account to deposit type is rejected',
      typeChangeBlocked && negCashAfter?.type === 'cash',
      `rejected=${typeChangeBlocked}, type still "${negCashAfter?.type}" (expected "cash", unchanged)`
    );

    // === Scenario B: query correctness (independent test data) ===
    const [queryCashAcc] = await db
      .insert(accounts)
      .values({ name: '__dl_test_query_cash__', type: 'cash', openingBalance: 0 })
      .returning();
    queryCashId = queryCashAcc.id;

    const netWorthBefore = await getNetWorth(getDb());
    await createTransaction(getDb(), {
      date: '2026-02-10',
      amount: 7500,
      type: 'expense',
      accountId: queryCashId,
      categoryId: productsCategory.id,
      isUnplanned: true,
    });
    await createTransaction(getDb(), {
      date: '2026-02-15',
      amount: 2500,
      type: 'expense',
      accountId: queryCashId,
      categoryId: productsCategory.id,
      isUnplanned: false,
    });
    const queryTxRows = await db.select().from(transactions).where(eq(transactions.accountId, queryCashId));
    queryTxIds = queryTxRows.map((r) => r.id);

    const netWorthAfter = await getNetWorth(getDb());
    check(
      'getNetWorth reflects new expenses',
      netWorthAfter - netWorthBefore === -10000,
      `delta = ${netWorthAfter - netWorthBefore} (expected -10000)`
    );

    const accountsWithBalances = await getAccountsWithBalances(getDb());
    const queryCashRow = accountsWithBalances.find((a) => a.id === queryCashId);
    check(
      'getAccountsWithBalances reports the correct balance',
      queryCashRow?.balance === -10000,
      `balance = ${queryCashRow?.balance} (expected -10000)`
    );

    await upsertBudget(getDb(), productsCategory.id, BUDGET_MONTH, 5000);
    await upsertBudget(getDb(), productsCategory.id, BUDGET_MONTH, 8000);
    budgetInserted = true;
    const budgetRows = await db
      .select()
      .from(budgets)
      .where(and(eq(budgets.categoryId, productsCategory.id), eq(budgets.month, BUDGET_MONTH)));
    check(
      'upsertBudget updates in place, no duplicate row',
      budgetRows.length === 1 && budgetRows[0].plannedAmount === 8000,
      `${budgetRows.length} row(s), plannedAmount = ${budgetRows[0]?.plannedAmount} (expected 1 row, 8000)`
    );

    const planVsActual = await getPlanVsActual(getDb(), BUDGET_MONTH);
    const productsRow = planVsActual.find((r) => r.categoryId === productsCategory.id);
    check(
      'getPlanVsActual computes planned/actual/delta/unplanned correctly',
      productsRow?.planned === 8000 &&
        productsRow?.actual === 10000 &&
        productsRow?.delta === 2000 &&
        productsRow?.unplannedActual === 7500,
      `planned=${productsRow?.planned}, actual=${productsRow?.actual}, delta=${productsRow?.delta}, unplannedActual=${productsRow?.unplannedActual} (expected 8000/10000/2000/7500)`
    );

    const monthTx = await getTransactionsForMonth(getDb(), { month: BUDGET_MONTH, accountId: queryCashId });
    const unplannedTx = await getTransactionsForMonth(getDb(), { month: BUDGET_MONTH, unplannedOnly: true });
    check(
      'getTransactionsForMonth filters by account and unplanned-only',
      monthTx.length === 2 && unplannedTx.some((t) => t.accountId === queryCashId && t.amount === 7500),
      `month+account filter: ${monthTx.length} rows (expected 2); unplanned filter includes our 7500 row: ${unplannedTx.some((t) => t.accountId === queryCashId && t.amount === 7500)}`
    );

    const pass = results.every((r) => r.pass);
    console.log(`--- data-layer verification ${pass ? 'PASS' : 'FAIL'} ---`);
    return { pass, results };
  } catch (e) {
    check('unexpected exception during verification', false, String(e));
    return { pass: false, results };
  } finally {
    try {
      const cleanupDb = getDb();
      if (queryTxIds.length) {
        for (const id of queryTxIds) {
          await cleanupDb.delete(transactions).where(eq(transactions.id, id));
        }
      }
      if (budgetInserted) {
        const [productsCategory] = await cleanupDb.select().from(categories).where(eq(categories.name, 'Продукты'));
        if (productsCategory) {
          await cleanupDb
            .delete(budgets)
            .where(and(eq(budgets.categoryId, productsCategory.id), eq(budgets.month, BUDGET_MONTH)));
        }
      }
      if (depositId !== null) {
        await cleanupDb.delete(transactions).where(eq(transactions.accountId, depositId));
        await cleanupDb.delete(accounts).where(eq(accounts.id, depositId));
      }
      if (negCashId !== null) {
        await cleanupDb.delete(transactions).where(eq(transactions.accountId, negCashId));
        await cleanupDb.delete(accounts).where(eq(accounts.id, negCashId));
      }
      if (queryCashId !== null) {
        await cleanupDb.delete(accounts).where(eq(accounts.id, queryCashId));
      }
    } catch (cleanupError) {
      console.log('⚠️ [datalayer] cleanup failed (non-fatal):', cleanupError);
    }
  }
}
