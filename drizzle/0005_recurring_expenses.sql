CREATE TABLE `recurring_expenses` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`amount` integer NOT NULL,
	`day_of_month` integer NOT NULL,
	`account_id` integer NOT NULL,
	`category_id` integer NOT NULL,
	`is_archived` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "recurring_expenses_amount_check" CHECK("recurring_expenses"."amount" > 0),
	CONSTRAINT "recurring_expenses_day_of_month_check" CHECK("recurring_expenses"."day_of_month" BETWEEN 1 AND 31)
);
--> statement-breakpoint
CREATE TABLE `recurring_payments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`recurring_id` integer NOT NULL,
	`month` text NOT NULL,
	`transaction_id` integer NOT NULL,
	FOREIGN KEY (`recurring_id`) REFERENCES `recurring_expenses`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `recurring_payments_recurring_month_unique` ON `recurring_payments` (`recurring_id`,`month`);--> statement-breakpoint
CREATE UNIQUE INDEX `recurring_payments_transaction_unique` ON `recurring_payments` (`transaction_id`);