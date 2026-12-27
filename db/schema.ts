import { sql } from 'drizzle-orm';
import { sqliteTable, sqliteView, integer, text, uniqueIndex, index, check, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import type { DayCount } from '../features/deposits/interest';

export const accounts = sqliteTable('accounts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  type: text('type', { enum: ['cash', 'card', 'deposit'] }).notNull(),
  openingBalance: integer('opening_balance').notNull().default(0),
  cardLast4: text('card_last4'), // cards only
  isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
});

export const categories = sqliteTable('categories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  type: text('type', { enum: ['income', 'expense'] }).notNull(),
  icon: text('icon'),
  color: text('color'),
  isSystem: integer('is_system', { mode: 'boolean' }).notNull().default(false),
  isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  // Stable id of a category the app itself relies on ('deposit_interest'); the name is the user's to change.
  systemKey: text('system_key'),
}, (table) => [uniqueIndex('categories_system_key_unique').on(table.systemKey)]);

export const budgets = sqliteTable('budgets', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  categoryId: integer('category_id').notNull().references(() => categories.id),
  month: text('month').notNull(), // 'YYYY-MM'
  plannedAmount: integer('planned_amount').notNull(),
}, (table) => ({
  categoryMonthUnique: uniqueIndex('budgets_category_month_unique').on(table.categoryId, table.month),
}));

// One imported bank statement; undoing the import removes the row and what it brought.
export const importBatches = sqliteTable('import_batches', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  accountId: integer('account_id').notNull().references(() => accounts.id),
  fileName: text('file_name').notNull(),
  periodStart: text('period_start').notNull(), // 'YYYY-MM-DD'
  periodEnd: text('period_end').notNull(),
  rowCount: integer('row_count').notNull(),
  createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
});

export const transactions = sqliteTable('transactions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  date: text('date').notNull(), // 'YYYY-MM-DD'
  amount: integer('amount').notNull(),
  type: text('type', { enum: ['income', 'expense', 'transfer'] }).notNull(),
  categoryId: integer('category_id').references(() => categories.id),
  accountId: integer('account_id').notNull().references(() => accounts.id),
  toAccountId: integer('to_account_id').references(() => accounts.id),
  isUnplanned: integer('is_unplanned', { mode: 'boolean' }).notNull().default(false),
  note: text('note'),
  createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
  // No CHECK on source: SQLite can only change a CHECK by rebuilding the table.
  source: text('source', { enum: ['manual', 'interest', 'import', 'interest_loss', 'withdrawal_fee'] }).notNull().default('manual'),
  // 'YYYY-MM' of an interest accrual; NULL on every other row, and NULLs never collide in a unique index.
  period: text('period'),
  edited: integer('edited', { mode: 'boolean' }).notNull().default(false),
  // Both are also set on a hand-entered row that a statement row was recognised in; its source stays 'manual'.
  importBatchId: integer('import_batch_id').references(() => importBatches.id),
  importHash: text('import_hash'),
  // Taken from a deposit as cash: only then does the bank's withdrawal fee apply.
  isCash: integer('is_cash', { mode: 'boolean' }).notNull().default(false),
  // What an early withdrawal cost the deposit ('interest_loss', 'withdrawal_fee'): goes away with the withdrawal.
  withdrawalId: integer('withdrawal_id').references((): AnySQLiteColumn => transactions.id, { onDelete: 'cascade' }),
}, (table) => ({
  dateIdx: index('idx_tx_date').on(table.date),
  categoryIdx: index('idx_tx_category').on(table.categoryId),
  accountIdx: index('idx_tx_account').on(table.accountId),
  toAccountIdx: index('idx_tx_to_account').on(table.toAccountId),
  importBatchIdx: index('idx_tx_import_batch').on(table.importBatchId),
  importHashUnique: uniqueIndex('transactions_import_hash_unique').on(table.importHash),
  accrualUnique: uniqueIndex('transactions_account_period_unique').on(table.accountId, table.period),
  withdrawalCostUnique: uniqueIndex('transactions_withdrawal_source_unique').on(table.withdrawalId, table.source),
}));

export const depositTerms = sqliteTable('deposit_terms', {
  accountId: integer('account_id').primaryKey().references(() => accounts.id),
  openedAt: text('opened_at').notNull(), // 'YYYY-MM-DD'
  maturesAt: text('matures_at'),
  capitalization: text('capitalization', { enum: ['monthly', 'none'] }).notNull(),
  accrualDay: integer('accrual_day').notNull(),
  canWithdraw: integer('can_withdraw', { mode: 'boolean' }).notNull().default(true),
  minBalance: integer('min_balance'),
  // Days in the bank's year: a day earns balance × rate / dayCount.
  dayCount: integer('day_count').$type<DayCount>().notNull().default(360),
  termMonths: integer('term_months'), // NULL: open-ended, or an end date set by hand
  // Renewals are counted from openedAt; maturesAt stays NULL, as the deposit never ends by itself.
  autoRenew: integer('auto_renew', { mode: 'boolean' }).notNull().default(false),
  // A withdrawal between renewals burns the interest of the current term.
  forfeitsInterest: integer('forfeits_interest', { mode: 'boolean' }).notNull().default(false),
  withdrawFeeBps: integer('withdraw_fee_bps').notNull().default(0),
  // Charged on cash only. The fee is taken from money topped up less than this many days ago.
  feeFreeDays: integer('fee_free_days').notNull().default(0),
  minOpeningAmount: integer('min_opening_amount'),
}, (table) => [
  check('deposit_terms_capitalization_check', sql`${table.capitalization} IN ('monthly', 'none')`),
  check('deposit_terms_accrual_day_check', sql`${table.accrualDay} BETWEEN 1 AND 31`),
  check('deposit_terms_min_balance_check', sql`${table.minBalance} >= 0`),
  check('deposit_terms_day_count_check', sql`${table.dayCount} IN (360, 365)`),
  check('deposit_terms_term_months_check', sql`${table.termMonths} > 0`),
  check('deposit_terms_withdraw_fee_bps_check', sql`${table.withdrawFeeBps} BETWEEN 0 AND 10000`),
  check('deposit_terms_fee_free_days_check', sql`${table.feeFreeDays} >= 0`),
  check('deposit_terms_min_opening_amount_check', sql`${table.minOpeningAmount} >= 0`),
]);

export const depositRates = sqliteTable('deposit_rates', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  accountId: integer('account_id').notNull().references(() => accounts.id),
  validFrom: text('valid_from').notNull(), // 'YYYY-MM-DD'
  annualRateBps: integer('annual_rate_bps').notNull(), // nominal annual rate, 15% = 1500
}, (table) => [
  uniqueIndex('deposit_rates_account_valid_from_unique').on(table.accountId, table.validFrom),
  check('deposit_rates_annual_rate_bps_check', sql`${table.annualRateBps} >= 0`),
]);

// A payment that repeats every month; `amount` is what is expected, the transaction holds what was paid.
export const recurringExpenses = sqliteTable('recurring_expenses', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  amount: integer('amount').notNull(),
  dayOfMonth: integer('day_of_month').notNull(),
  accountId: integer('account_id').notNull().references(() => accounts.id),
  categoryId: integer('category_id').notNull().references(() => categories.id),
  isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
}, (table) => [
  check('recurring_expenses_amount_check', sql`${table.amount} > 0`),
  check('recurring_expenses_day_of_month_check', sql`${table.dayOfMonth} BETWEEN 1 AND 31`),
]);

// Marks a month of a template as paid by an ordinary expense; deleting the expense takes the mark back.
export const recurringPayments = sqliteTable('recurring_payments', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  recurringId: integer('recurring_id').notNull().references(() => recurringExpenses.id),
  month: text('month').notNull(), // 'YYYY-MM' the payment is for; the transaction's date may be in another month
  transactionId: integer('transaction_id').notNull().references(() => transactions.id, { onDelete: 'cascade' }),
}, (table) => [
  uniqueIndex('recurring_payments_recurring_month_unique').on(table.recurringId, table.month),
  uniqueIndex('recurring_payments_transaction_unique').on(table.transactionId),
]);

// How rows of a merchant (or a person, or an own account) are filed. Money in and out are separate:
// the same person may both send and receive.
export const merchantRules = sqliteTable('merchant_rules', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  merchantKey: text('merchant_key').notNull(),
  direction: text('direction', { enum: ['in', 'out'] }).notNull(),
  type: text('type', { enum: ['income', 'expense', 'transfer'] }).notNull(),
  categoryId: integer('category_id').references(() => categories.id, { onDelete: 'cascade' }),
  // The other own account of a transfer, whichever way the money goes.
  toAccountId: integer('to_account_id').references(() => accounts.id),
  updatedAt: text('updated_at').notNull().default(sql`(datetime('now'))`),
}, (table) => [
  uniqueIndex('merchant_rules_key_direction_unique').on(table.merchantKey, table.direction),
  check(
    'merchant_rules_target_check',
    sql`(${table.type} = 'transfer') = (${table.toAccountId} IS NOT NULL) AND (${table.type} = 'transfer') = (${table.categoryId} IS NULL)`
  ),
]);

// One row: where the Google Sheets copy goes and how the last sync went.
export const sheetsSettings = sqliteTable('sheets_settings', {
  id: integer('id').primaryKey().default(1),
  url: text('url').notNull().default(''),
  secret: text('secret').notNull(),
  syncedAt: text('synced_at'), // ISO timestamp
  // Hash of the data last written to the sheet; NULL means the sheet's state is unknown.
  syncedHash: text('synced_hash'),
  lastError: text('last_error'),
}, (table) => [check('sheets_settings_single_row_check', sql`${table.id} = 1`)]);

// One row, absent until the user changes a default. In the database, not AsyncStorage, so backups keep it.
export const savingsSettings = sqliteTable('savings_settings', {
  id: integer('id').primaryKey().default(1),
  cushionMonths: integer('cushion_months').notNull().default(3),
  remindDaysBefore: integer('remind_days_before').notNull().default(3),
}, (table) => [
  check('savings_settings_single_row_check', sql`${table.id} = 1`),
  check('savings_settings_cushion_months_check', sql`${table.cushionMonths} BETWEEN 1 AND 24`),
  check('savings_settings_remind_days_before_check', sql`${table.remindDaysBefore} BETWEEN 0 AND 30`),
]);

// Progress is the balance of the account, so an account serves one goal.
export const savingsGoals = sqliteTable('savings_goals', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  targetAmount: integer('target_amount').notNull(),
  targetDate: text('target_date').notNull(), // 'YYYY-MM-DD'
  accountId: integer('account_id').notNull().references(() => accounts.id),
  createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
}, (table) => [
  uniqueIndex('savings_goals_account_unique').on(table.accountId),
  check('savings_goals_target_amount_check', sql`${table.targetAmount} > 0`),
]);

// The view's DDL lives in a raw-SQL migration (CASE-based aggregation isn't
// something the query builder should express for a view definition).
// `.existing()` tells drizzle-kit not to try to manage/push this view itself —
// it only gives you typed reads against something a migration already created.
export const accountBalances = sqliteView('account_balances', {
  accountId: integer('account_id'),
  balance: integer('balance'),
}).existing();
