CREATE TABLE `accounts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL CHECK (`type` IN ('cash','card','deposit')),
	`opening_balance` integer DEFAULT 0 NOT NULL,
	`is_archived` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `budgets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`category_id` integer NOT NULL,
	`month` text NOT NULL,
	`planned_amount` integer NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `budgets_category_month_unique` ON `budgets` (`category_id`,`month`);--> statement-breakpoint
CREATE TABLE `categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL CHECK (`type` IN ('income','expense')),
	`icon` text,
	`color` text,
	`is_system` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`amount` integer NOT NULL,
	`type` text NOT NULL CHECK (`type` IN ('income','expense','transfer')),
	`category_id` integer,
	`account_id` integer NOT NULL,
	`to_account_id` integer,
	`is_unplanned` integer DEFAULT false NOT NULL,
	`note` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`to_account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_tx_date` ON `transactions` (`date`);--> statement-breakpoint
CREATE INDEX `idx_tx_category` ON `transactions` (`category_id`);--> statement-breakpoint
CREATE INDEX `idx_tx_account` ON `transactions` (`account_id`);--> statement-breakpoint
-- Computed balance: opening_balance + signed sum of every transaction touching the account.
-- Overdraft policy (deposit accounts must not go negative) is enforced at the write path,
-- not here -- this view just reports the number.
CREATE VIEW `account_balances` AS
SELECT
  a.id AS account_id,
  a.opening_balance + COALESCE(SUM(
    CASE
      WHEN t.type = 'income'   AND t.account_id    = a.id THEN  t.amount
      WHEN t.type = 'expense'  AND t.account_id    = a.id THEN -t.amount
      WHEN t.type = 'transfer' AND t.account_id    = a.id THEN -t.amount
      WHEN t.type = 'transfer' AND t.to_account_id = a.id THEN  t.amount
      ELSE 0
    END
  ), 0) AS balance
FROM accounts a
LEFT JOIN transactions t ON t.account_id = a.id OR t.to_account_id = a.id
GROUP BY a.id;