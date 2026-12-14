import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// One row per resident: live simulation stats (0-100).
export const residents = sqliteTable("residents", {
  id: text("id").primaryKey(), // mekabu | mozuku | rakasha | mitora | nox
  hunger: integer("hunger").notNull().default(70), // 100 = 満腹
  energy: integer("energy").notNull().default(80), // 100 = 元気いっぱい
  mood: integer("mood").notNull().default(65), // 100 = ごきげん
  bond: integer("bond").notNull().default(50), // なつき度: 100 = べったり懐いている
  // 体温 (body temperature barometer): stored as hundredths of a
  // degree (3650 = 36.50℃) so the slow per-tick drift (max
  // 0.5℃/hour, 1.0℃/hour while resting at home) accumulates
  // exactly in integer math; the API exposes
  // it rounded to 0.1℃. Baseline 36.5℃, clamped to 34.0–38.5℃.
  temperature: integer("temperature").notNull().default(3650),
});

// Pairwise affinity (仲の良さ), one row per unordered pair.
export const affinities = sqliteTable("affinities", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  a: text("a").notNull(),
  b: text("b").notNull(),
  value: integer("value").notNull().default(60),
});

// Singleton simulation clock / event flags (id = 1).
export const worldState = sqliteTable("world_state", {
  id: integer("id").primaryKey(),
  lastTickAt: integer("last_tick_at", { mode: "timestamp_ms" }).notNull(),
  lastEventAt: integer("last_event_at", { mode: "timestamp_ms" }).notNull(),
  pendingReconcile: text("pending_reconcile"), // JSON {a,b,shape?,theme?,trigger?,mediator?,teary?} | null
  nightKey: text("night_key"), // viewer-local date string of the current night roll
  nightOwls: text("night_owls").notNull().default("[]"), // JSON array of resident ids
  weather: text("weather"), // sunny | rain | snow — rolled once per viewer-local date
  weatherKey: text("weather_key"), // the localDate the weather was rolled for
  snowmanDate: text("snowman_date"), // localDate a snowman was built on (snow days)
  weatherOverride: text("weather_override"), // debug: sunny | rain | snow | null (auto)
  phaseOverride: text("phase_override"), // debug: morning | day | evening | night | null (auto)
  blizzardOverride: integer("blizzard_override"), // debug: 1 = blizzard forced on (snow land), null = auto (the daily roll)
  sleepSpots: text("sleep_spots"), // JSON {residentId: "indoor" | "outdoor"} for the current night
  healthState: text("health_state"), // JSON {caughtKey, caughtIds, coldDay, coldIds, care, rolledDay} — rain-caught sleepers and next-day colds
  miscState: text("misc_state"), // JSON {fishMisses, prevWeather, rainbowDay, wakeDay} — fishing rescue counter, rainbow transition, wake-greeting guard
  // Building stages （更地リスタート）: how many of the 10 build projects
  // are complete, the current project's progress 0-100, and whether the
  // bare-ground restart has been applied to this world yet (0 = the next
  // tick performs the restart and logs the arrival day).
  buildStage: integer("build_stage").notNull().default(0),
  buildProgress: integer("build_progress").notNull().default(0),
  buildInitialized: integer("build_initialized").notNull().default(0),
  // Design meetings （設計会議）: proposals for the current project
  // (JSON {forStage, proposals:[{name, desc, proposer}], adopted}) and
  // the adopted design per completed stage (JSON {stage: {name, desc,
  // proposer, by}}). Null until the first project becomes current.
  buildDesign: text("build_design"),
  buildDesigns: text("build_designs"),
  // Generated stage paintings (JSON {keys, pending, candidate, failed,
  // retryMissing}): keys maps a stage to the blob key of its verified
  // generated painting; pending is a stage whose painting still has to
  // be generated + vision-checked before it may replace the built-in
  // painting. The built-in paintings are never overwritten.
  buildBg: text("build_bg"),
  // Generated interior paintings, same preservation shape as buildBg
  // but keyed by furnishing slot ("tent-1" | "house-2" …): when a
  // furnishing level rises, a chained candidate is generated from the
  // current interior and adopted only after a vision check confirms
  // every existing furnishing survived.
  interiorBg: text("interior_bg"),
  // 開拓編: which land the residents live on (cycle 0 = the original
  // garden), plus the frontier's materials, tool tiers, cave finds,
  // journal milestones and small daily states (JSON, see
  // KaitakuState in actions.ts). Null until the frontier is first
  // unlocked / touched — a null row is the original garden.
  kaitakuState: text("kaitaku_state"),
});

// The garden diary. kind: conversation | cooking | fight | reconcile |
// party | sleep | nightowl | talk | gift | world | genesis
export const worldLog = sqliteTable("world_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  narration: text("narration").notNull().default(""),
  lines: text("lines").notNull().default("[]"), // JSON [{speaker, text}]
  participants: text("participants").notNull().default("[]"), // JSON [residentId]
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  // Lookups by kind (the newest illustration request) no longer walk
  // the whole diary.
  index("world_log_kind_idx").on(t.kind),
]);

export const gifts = sqliteTable("gifts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  characterId: text("character_id").notNull(),
  itemName: text("item_name").notNull(),
  isFood: integer("is_food").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Shared food stock: fish caught at the pond and crops harvested from the
// farm live here until a cooking event uses them.
export const pantry = sqliteTable("pantry", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  itemName: text("item_name").notNull(),
  kind: text("kind").notNull(), // fish | crop
  qty: integer("qty").notNull().default(1),
});

// The item box （持ち物箱）: things residents found and brought back
// (pickup events), plus leftovers routed here. Gifts to residents are
// drawn from this box (or the pantry for food); provenance — who
// found it and where — travels with the row so a gift can say
// 「○○が拾ってきた△△」.
export const itemBox = sqliteTable("item_box", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  itemName: text("item_name").notNull(),
  qty: integer("qty").notNull().default(1),
  isFood: integer("is_food").notNull().default(0),
  foundBy: text("found_by").notNull().default(""), // resident id | "" (せんせいのお届け物・デバッグ等)
  foundWhere: text("found_where").notNull().default(""), // place label
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Farm plots beside the flower beds. stage: 0 = 種, 1 = 芽, 2 = 実り.
export const farmPlots = sqliteTable("farm_plots", {
  id: integer("id").primaryKey(), // 1..3
  cropName: text("crop_name").notNull(),
  stage: integer("stage").notNull().default(0),
  wateredKey: text("watered_key"), // localDate last watered (growth needs one watering per stage per day)
});

// Per-resident, per-gesture interaction counts for the ふれあい図鑑.
export const touchCounts = sqliteTable("touch_counts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  characterId: text("character_id").notNull(),
  kind: text("kind").notNull(), // poke | pet | lift | tickle | hug | jump | talk | gift | found …
  count: integer("count").notNull().default(0),
});

// Episodic memories （覚えていること）: one short note per memorable
// thing that happened TO a resident — who did it (a resident id,
// "sensei", or "" for the world itself), a one-line description, a
// feeling tag, and a strength (1 = fades in ~2 days, 2 = ~5 days,
// 3 = ~14 days). At most 8 are kept per resident; pruning and fading
// happen in actions.ts. These are the residents' own recollections —
// separate from the world diary (world_log) and the album (memories),
// which are never rewritten by this system.
export const residentMemories = sqliteTable("resident_memories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  residentId: text("resident_id").notNull(),
  actor: text("actor").notNull().default(""), // resident id | "sensei" | ""
  text: text("text").notNull(),
  feeling: text("feeling").notNull().default(""), // うれしい | かなしい | びっくり | ありがたい | すねてる | たのしい | はずかしい | こわい
  strength: integer("strength").notNull().default(1), // 1..3 — stronger lasts longer
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Keepsake moments (party, reconcile, tower collapse, big catch, snowman…).
// Album retention is applied at read time: scene memories leave the
// album after 7 days; せんせい's photos (kind "photo") are kept forever.
// The snapshot JSON also records the build stage and scene location at
// filing time, so a card can show the garden as it was then.
export const memories = sqliteTable("memories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  caption: text("caption").notNull().default(""),
  snapshot: text("snapshot").notNull().default("{}"), // JSON {scene:[{id,x,y,state}], weather, phase}
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  // The album reads its keepsake kinds (photo / illustration / kaitaku /
  // prevgarden) by kind, in full.
  index("memories_kind_idx").on(t.kind),
]);
