ALTER TABLE `categories` ADD `system_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `categories_system_key_unique` ON `categories` (`system_key`);--> statement-breakpoint
UPDATE `categories` SET `system_key` = 'deposit_interest' WHERE `id` = COALESCE(
	(SELECT `category_id` FROM `transactions` WHERE `source` = 'interest' AND `category_id` IS NOT NULL ORDER BY `id` LIMIT 1),
	(SELECT MIN(`id`) FROM `categories` WHERE `name` = 'Проценты по депозиту' AND `type` = 'income' AND `is_system` = 1)
);
