# なれはての箱庭 — Design Overview

A small life-simulation space: five chibi residents live in a miniature
garden that advances in real time. They eat, sleep, work, quarrel, make up,
build facilities, and keep a diary of everything that happens. The visitor
plays the role of "せんせい" (the teacher) — talking to residents, giving
gifts, touching them directly on the canvas, posting one-line prompts to
the world, and cheering on construction projects.

The app is a TypeScript full-stack web artifact (React client + server
actions + SQLite via Drizzle ORM), built with Bun.

## Layout

- `client/` — React client. The whole UI lives mainly in
  `client/src/App.tsx`: the garden view (layered background painting +
  pixel-art resident sprites on a canvas-like stage), interior scenes
  (tent / house), and panels for the diary, album, item box, encyclopedia,
  and an owner-only debug console. Sprites come from hand-made pixel
  atlases; backgrounds are watercolor-style paintings bundled as WebP.
- `server/src/actions.ts` — all server actions and the simulation itself:
  resident personas, the event engine, dialogue generation, gift review,
  building / frontier systems, and the debug operations.
- `server/src/schema.ts` — the Drizzle schema (see Data model).
- `drizzle/` — SQL migrations. All migrations are additive
  (CREATE TABLE / ADD COLUMN with defaults).
- `space.json` — space runtime metadata, including the managed daily cron
  job that adds one diary moment per day.

## Simulation model

### Ticks

The world advances in **ticks**. A tick runs whenever the garden is opened
(`getWorld`) and inside most interaction actions. All ticks are serialized
through a single module-level promise chain, so a tick always reads the
state committed by the previous tick.

Each tick is given the viewer's local wall clock (`localHour`,
`localDate`). From the elapsed real time since the previous tick
(server clock, clamped to at most 12 hours) it apportions time across
sleep / wake boundaries, decays or restores stats, rolls the day's weather
(sunny / rain / snow, once per local date), runs the night roll (who
sleeps where, night owls, next-day colds), and may fire one autonomous
event (conversation, cooking, fishing, a fight and later reconciliation,
a party, farm work, …). Once a day it also writes a digest of yesterday.

### Residents and stats

Each of the five residents has four stats in the range 0–100:

- **hunger** （お腹）, **energy** （元気）, **mood** （機嫌）, and
  **bond** （なつき度, affection toward せんせい）.

Energy is restored only by sleep; hunger is restored by meals cooked from
the shared pantry (fish and crops). Pairwise **affinity** （仲の良さ） is
tracked for all ten resident pairs. Residents also carry short-lived
status effects (e.g. あったか warmed, さむい chilled, 💢ぷんぷん sulking
after repeated rough handling) and **episodic memories** — up to eight
short notes per resident about memorable things that happened to them,
which fade over days and are passed to dialogue generation as context.

### Generated dialogue with fixed fallbacks

Scene dialogue is produced by an LLM through the platform inference
service, from personas + current stats + affinities + phase + weather +
episodic memories. Every inference call site is wrapped so that a
failure, timeout, or empty answer falls back to fixed in-character lines:
the world keeps turning with no blank scenes. Ordinary viewer ticks run
under an inference budget (call count, per-call timeout, and a total
window); write actions additionally require the space owner, and
non-owner visitors have a per-day inference allowance.

### Building and the frontier

The garden grows through ten construction projects (bonfire camp,
workbench, kitchen, pond, farm, house, …). Residents propose designs,
one is adopted, and the stage background painting is regenerated as a
chained edit of the previous painting; a candidate is adopted only after
a vision check confirms that existing landmarks survived, and layout
anchors are re-measured from the adopted painting.

After the garden is complete, the residents can depart for a **frontier**
cycle: the same residents, stats, affinities, album, diary, and item box
carry over, while construction, facilities, pantry, and materials reset.
The frontier adds its own project line (forge, cave depths, tool tiers,
cloth weaving, exploration) on the same single map.

## Data model

SQLite, accessed through Drizzle. The world is a single shared instance
(one row per table set, `world_state.id = 1`).

| Table | Contents |
| --- | --- |
| `residents` | One row per resident: hunger / energy / mood / bond (0–100). |
| `affinities` | Pairwise affinity values. |
| `world_state` | Singleton: simulation clock, weather and night rolls, health state, building progress and designs, generated-painting registry, frontier state (several as JSON columns). |
| `world_log` | The garden diary: every event, conversation, gift, letter, and debug operation, with kind, narration, and dialogue lines. |
| `memories` | Album keepsakes: scene snapshots and the visitor's photos. |
| `resident_memories` | Per-resident episodic memories (see above). |
| `gifts` | Gift history per resident. |
| `pantry` | Shared food stock (fish / crops) with quantities. |
| `item_box` | Found items with provenance (who found it, where). |
| `farm_plots` | The three farm plots: crop, growth stage, last-watered date. |
| `touch_counts` | Per-resident, per-gesture interaction counts for the touch encyclopedia. |

Generated paintings are stored as platform blobs and referenced from
`world_state`; the bundled paintings are built-in fallbacks and are never
overwritten.

## Platform notes

The server runs on a hosted space runtime and uses its services through
the `@hatch/space-sdk` package: `ctx.db` (SQLite/Drizzle), `ctx.inference`
(LLM completion and vision), `ctx.blobs` (binary storage), and
`ctx.tool.generate_media` (image generation). Live world data
(`app.db`, blobs, audit artifacts) is runtime state and is not part of
this repository.
