CREATE TABLE `resident_memories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`resident_id` text NOT NULL,
	`actor` text DEFAULT '' NOT NULL,
	`text` text NOT NULL,
	`feeling` text DEFAULT '' NOT NULL,
	`strength` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL
);
