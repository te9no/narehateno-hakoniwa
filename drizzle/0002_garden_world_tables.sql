DROP TABLE entries;
--> statement-breakpoint
CREATE TABLE residents (
  id TEXT PRIMARY KEY,
  hunger INTEGER NOT NULL DEFAULT 70,
  energy INTEGER NOT NULL DEFAULT 80,
  mood INTEGER NOT NULL DEFAULT 65
);
--> statement-breakpoint
CREATE TABLE affinities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  value INTEGER NOT NULL DEFAULT 60
);
--> statement-breakpoint
CREATE TABLE world_state (
  id INTEGER PRIMARY KEY,
  last_tick_at INTEGER NOT NULL,
  last_event_at INTEGER NOT NULL,
  pending_reconcile TEXT,
  night_key TEXT,
  night_owls TEXT NOT NULL DEFAULT '[]'
);
--> statement-breakpoint
CREATE TABLE world_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  narration TEXT NOT NULL DEFAULT '',
  lines TEXT NOT NULL DEFAULT '[]',
  participants TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE gifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  character_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  is_food INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
