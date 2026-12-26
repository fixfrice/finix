CREATE TABLE `sheets_settings` (
	`id` integer PRIMARY KEY DEFAULT 1 NOT NULL,
	`url` text DEFAULT '' NOT NULL,
	`secret` text NOT NULL,
	`synced_at` text,
	`synced_hash` text,
	`last_error` text,
	CONSTRAINT "sheets_settings_single_row_check" CHECK("sheets_settings"."id" = 1)
);
