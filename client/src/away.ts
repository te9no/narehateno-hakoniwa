// 探検に出ている子は庭にいない (せんせい, 2026-12-14).
//
// Two things put a resident out on an expedition, away from the
// garden itself:
//   - a gathering work job せんせい asked for whose kind is an
//     expedition （洞窟探検 cave / 探検 explore): the crew is out
//     until the job's dueAt, when the haul and the diary entry land;
//   - a live expedition event (cave / explore / hunt) inside the
//     same 4-minute window the scenes use for bubbles and gathering
//     spots: the diary entry says they went out, and the expedition
//     scene is where they are — so the garden must not also show
//     them standing at the cave mouth or wandering the lawn.
// Bathing is deliberately not an expedition here: the onsen /
// pondside is part of the garden, and bathers stay visible there.
//
// A third thing takes a resident out of the garden the same way: a
// resident who has taken shelter from the cold / the blizzard in the
// cave (residents[].shelter.spot === "cave"). They are inside the
// cave, so the garden hides them and the cave scene shows them —
// listed in `sheltering` so labels can say 避難中 instead of 探検中.
// (Fire / onsen shelterers stay in the garden, at those spots.)
//
// The returned ids are the single source both scenes read: the
// garden (and the widget band) hides them, the expedition scene
// shows exactly them. A resident who is frozen or under a roof is
// never "away" — whatever the event list says, their body is here
// and the rescue / sleep placement owns them. The one exception
// is the cave itself: a collapsed / sleeping resident a companion
// carried into the cave （気絶・外寝の運搬, shelter.spot "cave"
// with carriedBy) really is in there, asleep — the garden hides
// them and the cave scene shows them sleeping, not exploring.

export interface AwayWorld {
  residents: { id: string; location: string; state: string; frozen?: unknown; shelter?: { spot: string } | null }[];
  collapsed: { id: string }[];
  kaitaku: {
    workJob: { kind: string; label: string; crew: string[]; dueAt: number } | null;
  };
  latestSpeech?: { kind: string; participants: string[]; created_at: string } | null;
}

export const EXPEDITION_KINDS = new Set(["cave", "explore", "hunt"]);

// The live-event window every scene shares (bubbles, gathering
// spots, the expedition party).
export const LIVE_EVENT_MS = 4 * 60_000;

export interface ExpeditionAway {
  ids: string[];
  // The expedition kind to present (the work job's kind wins: it is
  // the one still in progress), "shelter" when the only ones away are
  // sheltering in the cave, or null when nobody is out.
  kind: string | null;
  // Those of `ids` who are in the cave sheltering from the cold (not
  // exploring).
  sheltering: string[];
  // True while the party is a work crew still out on the job (as
  // opposed to a live event being presented).
  working: boolean;
  dueAt: number | null;
}

export function expeditionAway(world: AwayWorld, now: number = Date.now()): ExpeditionAway {
  const job = world.kaitaku.workJob;
  const jobOut = job && EXPEDITION_KINDS.has(job.kind) && job.dueAt > now ? job : null;
  const latest = world.latestSpeech ?? undefined;
  const live =
    latest &&
    EXPEDITION_KINDS.has(latest.kind) &&
    now - new Date(latest.created_at).getTime() < LIVE_EVENT_MS
      ? latest
      : null;
  const inCave = new Set(world.residents.filter((r) => r.shelter?.spot === "cave").map((r) => r.id));
  if (!jobOut && !live && inCave.size === 0) return NOBODY_AWAY;
  const wanted = new Set<string>([...(jobOut?.crew ?? []), ...(live?.participants ?? []), ...inCave]);
  const collapsed = new Set(world.collapsed.map((c) => c.id));
  const ids = world.residents
    .filter(
      (r) =>
        wanted.has(r.id) &&
        r.location === "outdoor" &&
        !r.frozen &&
        // In the cave sheltering (awake, or carried in asleep /
        // collapsed): away whatever their state. Everyone else
        // asleep or collapsed is here, never away.
        (inCave.has(r.id) || (r.state !== "asleep" && !collapsed.has(r.id))),
    )
    .map((r) => r.id);
  if (ids.length === 0) return NOBODY_AWAY;
  const sheltering = ids.filter((id) => inCave.has(id));
  const exploring = ids.length > sheltering.length;
  return {
    ids,
    kind: exploring ? (jobOut?.kind ?? live?.kind ?? null) : "shelter",
    sheltering,
    working: exploring && !!jobOut,
    dueAt: exploring ? (jobOut?.dueAt ?? null) : null,
  };
}

export const NOBODY_AWAY: ExpeditionAway = { ids: [], kind: null, sheltering: [], working: false, dueAt: null };

// Whereabouts label for an away resident (status cards / counts).
export function expeditionLabel(kind: string | null): string {
  return kind === "shelter" ? "⛄ 洞窟に避難中" : kind === "cave" ? "⛏️ 洞窟探検中" : kind === "hunt" ? "🏹 狩り中" : "🧭 探検中";
}
