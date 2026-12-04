ALTER TABLE `residents` ADD COLUMN `bond` integer DEFAULT 50 NOT NULL;
--> statement-breakpoint
ALTER TABLE `world_state` ADD COLUMN `weather` text;
--> statement-breakpoint
ALTER TABLE `world_state` ADD COLUMN `weather_key` text;
--> statement-breakpoint
ALTER TABLE `world_state` ADD COLUMN `snowman_date` text;
--> statement-breakpoint
CREATE TABLE `pantry` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `item_name` text NOT NULL,
  `kind` text NOT NULL,
  `qty` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `farm_plots` (
  `id` integer PRIMARY KEY NOT NULL,
  `crop_name` text NOT NULL,
  `stage` integer DEFAULT 0 NOT NULL,
  `watered_key` text
);
--> statement-breakpoint
CREATE TABLE `touch_counts` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `character_id` text NOT NULL,
  `kind` text NOT NULL,
  `count` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `memories` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `kind` text NOT NULL,
  `title` text NOT NULL,
  `caption` text NOT NULL DEFAULT '',
  `snapshot` text NOT NULL DEFAULT '{}',
  `created_at` integer NOT NULL
);
