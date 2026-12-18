CREATE TABLE `deposit_rates` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` integer NOT NULL,
	`valid_from` text NOT NULL,
	`annual_rate_bps` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "deposit_rates_annual_rate_bps_check" CHECK("deposit_rates"."annual_rate_bps" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `deposit_rates_account_valid_from_unique` ON `deposit_rates` (`account_id`,`valid_from`);--> statement-breakpoint
CREATE TABLE `deposit_terms` (
	`account_id` integer PRIMARY KEY NOT NULL,
	`opened_at` text NOT NULL,
	`matures_at` text,
	`capitalization` text NOT NULL,
	`accrual_day` integer NOT NULL,
	`can_withdraw` integer DEFAULT true NOT NULL,
	`min_balance` integer,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "deposit_terms_capitalization_check" CHECK("deposit_terms"."capitalization" IN ('monthly', 'none')),
	CONSTRAINT "deposit_terms_accrual_day_check" CHECK("deposit_terms"."accrual_day" BETWEEN 1 AND 31),
	CONSTRAINT "deposit_terms_min_balance_check" CHECK("deposit_terms"."min_balance" >= 0)
);
--> statement-breakpoint
ALTER TABLE `transactions` ADD `source` text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE `transactions` ADD `period` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `edited` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_tx_to_account` ON `transactions` (`to_account_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `transactions_account_period_unique` ON `transactions` (`account_id`,`period`);