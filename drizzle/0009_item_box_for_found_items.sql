CREATE TABLE `item_box` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`item_name` text NOT NULL,
	`qty` integer DEFAULT 1 NOT NULL,
	`is_food` integer DEFAULT 0 NOT NULL,
	`found_by` text DEFAULT '' NOT NULL,
	`found_where` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL
);
