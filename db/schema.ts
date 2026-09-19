import { sql } from 'drizzle-orm';
import { sqliteTable, sqliteView, integer, text, uniqueIndex, index } from 'drizzle-orm/sqlite-core';

export const accounts = sqliteTable('accounts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  type: text('type', { enum: ['cash', 'card', 'deposit'] }).notNull(),
  openingBalance: integer('opening_balance').notNull().default(0),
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
});

export const budgets = sqliteTable('budgets', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  categoryId: integer('category_id').notNull().references(() => categories.id),
  month: text('month').notNull(), // 'YYYY-MM'
  plannedAmount: integer('planned_amount').notNull(),
}, (table) => ({
  categoryMonthUnique: uniqueIndex('budgets_category_month_unique').on(table.categoryId, table.month),
}));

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
}, (table) => ({
  dateIdx: index('idx_tx_date').on(table.date),
  categoryIdx: index('idx_tx_category').on(table.categoryId),
  accountIdx: index('idx_tx_account').on(table.accountId),
}));

// The view's DDL lives in a raw-SQL migration (CASE-based aggregation isn't
// something the query builder should express for a view definition).
// `.existing()` tells drizzle-kit not to try to manage/push this view itself —
// it only gives you typed reads against something a migration already created.
export const accountBalances = sqliteView('account_balances', {
  accountId: integer('account_id'),
  balance: integer('balance'),
}).existing();
