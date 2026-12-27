CREATE TABLE `import_batches` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` integer NOT NULL,
	`file_name` text NOT NULL,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL,
	`row_count` integer NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `merchant_rules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`merchant_key` text NOT NULL,
	`direction` text NOT NULL,
	`type` text NOT NULL,
	`category_id` integer,
	`to_account_id` integer,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`to_account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "merchant_rules_target_check" CHECK(("merchant_rules"."type" = 'transfer') = ("merchant_rules"."to_account_id" IS NOT NULL) AND ("merchant_rules"."type" = 'transfer') = ("merchant_rules"."category_id" IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `merchant_rules_key_direction_unique` ON `merchant_rules` (`merchant_key`,`direction`);--> statement-breakpoint
ALTER TABLE `transactions` ADD `import_batch_id` integer REFERENCES import_batches(id);--> statement-breakpoint
ALTER TABLE `transactions` ADD `import_hash` text;--> statement-breakpoint
CREATE INDEX `idx_tx_import_batch` ON `transactions` (`import_batch_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `transactions_import_hash_unique` ON `transactions` (`import_hash`);