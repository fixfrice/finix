ALTER TABLE `deposit_terms` ADD `day_count` integer DEFAULT 360 NOT NULL CONSTRAINT "deposit_terms_day_count_check" CHECK("day_count" IN (360, 365));
