CREATE TABLE `savings_goals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`target_amount` integer NOT NULL,
	`target_date` text NOT NULL,
	`account_id` integer NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "savings_goals_target_amount_check" CHECK("savings_goals"."target_amount" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `savings_goals_account_unique` ON `savings_goals` (`account_id`);