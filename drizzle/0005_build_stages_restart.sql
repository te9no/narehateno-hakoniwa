ALTER TABLE `world_state` ADD COLUMN `build_stage` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `world_state` ADD COLUMN `build_progress` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `world_state` ADD COLUMN `build_initialized` integer DEFAULT 0 NOT NULL;
