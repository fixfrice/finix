CREATE TABLE `savings_settings` (
	`id` integer PRIMARY KEY DEFAULT 1 NOT NULL,
	`cushion_months` integer DEFAULT 3 NOT NULL,
	`remind_days_before` integer DEFAULT 3 NOT NULL,
	CONSTRAINT "savings_settings_single_row_check" CHECK("savings_settings"."id" = 1),
	CONSTRAINT "savings_settings_cushion_months_check" CHECK("savings_settings"."cushion_months" BETWEEN 1 AND 24),
	CONSTRAINT "savings_settings_remind_days_before_check" CHECK("savings_settings"."remind_days_before" BETWEEN 0 AND 30)
);
--> statement-breakpoint
ALTER TABLE `deposit_terms` ADD `term_months` integer CONSTRAINT "deposit_terms_term_months_check" CHECK("term_months" > 0);--> statement-breakpoint
ALTER TABLE `deposit_terms` ADD `auto_renew` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `deposit_terms` ADD `forfeits_interest` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `deposit_terms` ADD `withdraw_fee_bps` integer DEFAULT 0 NOT NULL CONSTRAINT "deposit_terms_withdraw_fee_bps_check" CHECK("withdraw_fee_bps" BETWEEN 0 AND 10000);--> statement-breakpoint
ALTER TABLE `deposit_terms` ADD `fee_free_days` integer DEFAULT 0 NOT NULL CONSTRAINT "deposit_terms_fee_free_days_check" CHECK("fee_free_days" >= 0);--> statement-breakpoint
ALTER TABLE `deposit_terms` ADD `min_opening_amount` integer CONSTRAINT "deposit_terms_min_opening_amount_check" CHECK("min_opening_amount" >= 0);--> statement-breakpoint
ALTER TABLE `transactions` ADD `withdrawal_id` integer REFERENCES transactions(id) ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX `transactions_withdrawal_source_unique` ON `transactions` (`withdrawal_id`,`source`);