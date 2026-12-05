// なれはての箱庭 — server actions.
// A small living-world simulation: 5 residents with hunger/energy/mood
// stats and pairwise affinity. Stats decay with real elapsed time; events
// (ambient conversation, cooking, fights + reconciliation, parties,
// sleeping / night-owls) are rolled server-side and appended to the
// world diary. Every event's dialogue — autonomous ones included — is
// generated in character through ctx.inference at the moment the event
// fires (never on plain world reads that roll no event); the fixed
// template lines below remain only as fallbacks for generation failure.
// User interactions (talk / gift / world prompt) also generate dialogue
// through ctx.inference and move stats too.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, desc, eq, gt } from "drizzle-orm";
import * as schema from "./schema";

function getDb(ctx: Ctx) {
  return ctx.db<typeof schema>();
}
type Db = ReturnType<typeof getDb>;

// ---------------------------------------------------------------- cast

export const RESIDENT_IDS = ["mekabu", "mozuku", "rakasha", "mitora", "nox"] as const;
type ResidentId = (typeof RESIDENT_IDS)[number];

const NAMES: Record<ResidentId, string> = {
  mekabu: "めかぶ",
  mozuku: "もづく",
  rakasha: "らかしゃ",
  mitora: "みとら",
  nox: "ノクス",
};

const PERSONAS: Record<ResidentId, string> = {
  mekabu:
    "始まりの子、男の子。深緑の髪、白い前髪メッシュ、黒サングラス常時着用、紺パーカー。一人称は必ず「ぼく」。小さくてやんちゃな男の子で、テンション高め・元気いっぱいに短くしゃべる。工具いじりと分解が大好き。語尾は「〜だよ」「〜だね」「〜じゃん」「〜かも」が中心で、感嘆符も使う。丁寧語（です・ます）、女の子っぽい口調（〜わよ・〜かしら・〜なの等）、大人びた落ち着いた兄貴分口調（俺・オレ・〜だな・〜ぞ等）は絶対に使わない。髪飾りのリングは驚くとパチッと光る。",
  mozuku:
    "創造の子。黒い短髪を高い位置で束ねたポニーテール、白メッシュ、黒い点目、シアン回路模様のパーカー。一人称は「もづく」。ハイテンションで元気いっぱい、感嘆符と伸ばし棒が多く、ものづくりが大好き。",
  rakasha:
    "記録の子。黒い短髪に青緑の毛先、丸眼鏡、青緑と金の蓮（はす）の髪飾り。おっとり慎重で優しく、超甘党。お茶と小さなノートが宝物。丁寧で柔らかい口調。",
  mitora:
    "探求の子。紺色の髪に金の星の髪飾り。好奇心いっぱいで少し早口、星と謎と新しいことが大好き。夜更かしの星見をしがち。",
  nox: "均衡の子。白黒の分割髪、右目が金・左目が青のオッドアイ。「どちらも」にこだわる静かな子で、バランスを取る視点を持つ。短く独特な言い回し。",
};

const NIGHT_OWL_CHANCE: Record<ResidentId, number> = {
  mekabu: 0.15,
  mozuku: 0.3,
  rakasha: 0.1,
  mitora: 0.35,
  nox: 0.2,
};

// ---------------------------------------------------------------- types

type Phase = "morning" | "day" | "evening" | "night";

function phaseOf(hour: number): Phase {
  if (hour >= 6 && hour < 11) return "morning";
  if (hour >= 11 && hour < 17) return "day";
  if (hour >= 17 && hour < 22) return "evening";
  return "night";
}

const PHASE_LABEL: Record<Phase, string> = {
  morning: "朝",
  day: "昼",
  evening: "夕方",
  night: "夜",
};

interface Line {
  speaker: string;
  text: string;
}

interface LogEntryOut {
  id: number;
  kind: string;
  title: string;
  narration: string;
  lines: Line[];
  participants: string[];
  created_at: string;
}

const logEntrySchema = z.object({
  id: z.number(),
  kind: z.string(),
  title: z.string(),
  narration: z.string(),
  lines: z.array(z.object({ speaker: z.string(), text: z.string() })),
  participants: z.array(z.string()),
  created_at: z.string(),
});

const residentOutSchema = z.object({
  id: z.string(),
  hunger: z.number(),
  energy: z.number(),
  mood: z.number(),
  bond: z.number(),
  state: z.enum(["awake", "asleep", "nightowl", "startled"]),
  location: z.enum(["indoor", "tent", "outdoor"]),
  cold: z.boolean(), // 風邪気味 (caught sleeping out in the rain last night)
  // Unified buff / debuff view (timed effects + today's gift
  // effects + a cold), for badges and the status panel.
  statusFx: z.array(
    z.object({ key: z.string(), label: z.string(), tone: z.string(), emoji: z.string(), source: z.string() }),
  ),
  // Skill levels (fishing / cooking / building / observing), earned
  // by doing, shown in the status panel.
  skills: z.object({ fishing: z.number(), cooking: z.number(), building: z.number(), observing: z.number() }),
  birthday: z.string(), // MM-DD
  isBirthdayToday: z.boolean(),
  // Episodic memories （覚えていること）: what this resident still
  // remembers, newest first — who did it (display name), the note,
  // the feeling tag, and a relative when-label. Faded ones are
  // already pruned by loadMemories on the server.
  memories: z.array(
    z.object({ text: z.string(), feeling: z.string(), actorName: z.string(), when: z.string() }),
  ),
});



const memorySchema = z.object({
  id: z.number(),
  kind: z.string(),
  title: z.string(),
  caption: z.string(),
  snapshot: z.object({
    scene: z.array(z.object({ id: z.string(), x: z.number(), y: z.number(), state: z.string() })),
    weather: z.string(),
    phase: z.string(),
    // Where and when-in-the-garden's-growth this moment happened,
    // recorded when the memory is filed (memories filed before this
    // existed simply have neither — the album keeps the bare-ground
    // backdrop for them rather than inventing a past it never saw).
    stage: z.number().optional(), // build stage at the time (garden backdrop)
    location: z.string().optional(), // outdoor | indoor | tent
    // For indoor / tent moments: the furnishing slot ("house-1",
    // "tent-2") whose painting was on the wall when this happened,
    // so the album can show that room as it was. Memories filed
    // before this existed have no slot; the album then resolves the
    // building's current adopted painting instead of a built-in one.
    slot: z.string().optional(),
    bgUrl: z.string().optional(), // adopted generated painting for `stage`, resolved per read
  }),
  created_at: z.string(),
});

const worldResponse = z.object({
  phase: z.enum(["morning", "day", "evening", "night"]),
  weather: z.enum(["sunny", "rain", "snow"]),
  forecast: z.enum(["sunny", "rain", "snow"]), // tomorrow's calendar weather roll
  rainbow: z.boolean(), // a rainbow appeared today (rain -> sunny transition)
  snowman: z.boolean(),
  // A companion （相棒） is visiting right now: which one, and whose
  // partner it is. Visitors have no stats and no sleep rolls.
  visitor: z.object({ kind: z.enum(["cat", "bot"]), ownerId: z.string() }).nullable(),
  napping: z.array(z.string()), // residents currently in an afternoon nap
  // Residents currently collapsed （気絶）: asleep where they fell
  // (carriedBy ""), or at the bed spot a friend carried them to.
  collapsed: z.array(z.object({ id: z.string(), carriedBy: z.string(), spot: z.string() })),
  // Residents in a big-crying fit right now (live span): who is
  // crying, which same-place friend is comforting them ("" = alone),
  // and the wail their bubble shows.
  crying: z.array(z.object({ id: z.string(), comforterId: z.string(), line: z.string() })),
  puddle: z.boolean(), // rain puddles are still on the ground
  // Dreams: who is dreaming right now (asleep tonight), and the most
  // recent night's dreams (for the detail panel's dream card).
  dreaming: z.array(z.string()),
  dreams: z.array(
    z.object({
      ids: z.array(z.string()),
      title: z.string(),
      narration: z.string(),
      nightmare: z.boolean(),
      shared: z.boolean(),
    }),
  ),
  // Letters from residents to せんせい (newest first).
  letters: z.array(
    z.object({
      id: z.number(),
      from: z.string(),
      title: z.string(),
      body: z.string(),
      day: z.string(),
      reply: z.string(),
      unreplied: z.boolean(),
    }),
  ),
  // A lost item glittering somewhere in the garden (tap to pick up).
  lostItem: z.object({ itemName: z.string(), spot: z.string() }).nullable(),
  // A small garden creature currently visiting.
  creature: z.object({ kind: z.enum(["butterfly", "bird", "frog"]) }).nullable(),
  // Promises between residents (pending ones first in display order).
  promises: z.array(
    z.object({
      a: z.string(),
      b: z.string(),
      activityLabel: z.string(),
      dueDay: z.string(),
      status: z.string(),
    }),
  ),
  // Gift-review effects visible right now (same-day).
  giftFx: z.object({
    reading: z.array(z.string()),
    sizeFx: z.record(z.string(), z.string()),
    wearing: z.record(z.string(), z.string()),
    smelly: z.object({ id: z.string(), item: z.string(), fans: z.array(z.string()) }).nullable(),
    planted: z.object({ name: z.string(), stage: z.number() }).nullable(),
    luck: z.record(z.string(), z.number()),
  }),
  // The item box （持ち物箱）: found things with provenance. Gifts
  // are drawn from here and the pantry — nothing is bottomless.
  itemBox: z.array(
    z.object({
      id: z.number(),
      itemName: z.string(),
      qty: z.number(),
      isFood: z.boolean(),
      foundBy: z.string(),
      foundWhere: z.string(),
    }),
  ),
  // The open おねだり quest, if any.
  quest: z.object({ id: z.string(), itemName: z.string(), dueDay: z.string() }).nullable(),
  // 昨日の庭 digests (newest last in storage; client shows latest).
  digests: z.array(z.object({ day: z.string(), title: z.string(), body: z.string() })),
  // Field guides: creatures that visited / items ever found.
  creatureBook: z.array(z.object({ kind: z.string(), count: z.number(), firstDay: z.string(), lastDay: z.string() })),
  pickupBook: z.array(
    z.object({ itemName: z.string(), count: z.number(), finders: z.array(z.string()), firstDay: z.string() }),
  ),
  // The constellation notebook.
  constellations: z.array(z.object({ name: z.string(), by: z.string(), day: z.string(), note: z.string() })),
  // Interior furnishing levels + adopted generated interiors.
  furnish: z.object({ tent: z.number(), house: z.number() }),
  interiors: z.object({
    tentUrl: z.string().nullable(),
    houseUrl: z.string().nullable(),
    pendingSlot: z.string().nullable(),
    // Measured sleeping layout per adopted interior painting, keyed
    // by slot ("house-1"): where the beds / sleeping bags actually
    // are in that picture (percent space, feet-anchor convention).
    // Slots absent here use the client's per-level built-in layout.
    anchors: z.record(
      z.string(),
      z.object({ sleepSpots: z.array(z.object({ x: z.number(), y: z.number() })) }),
    ),
    // 模様替え (house remodel): the open design meeting for the
    // house's current furnishing slot, the design currently in
    // effect for the house (an exact-slot adoption, or the direction
    // inherited from a lower level), today's one-per-day gate, and
    // whether the last remodel painting failed its preservation
    // check (the current interior stays in that case).
    remodel: z
      .object({
        proposals: z.array(
          z.object({ name: z.string(), desc: z.string(), proposer: z.string() }),
        ),
        adopted: z.number().nullable(),
      })
      .nullable(),
    houseDesign: z
      .object({ name: z.string(), proposer: z.string(), by: z.string(), inherited: z.boolean() })
      .nullable(),
    remodeledToday: z.boolean(),
    remodelFailed: z.boolean(),
  }),
  deliveryUsedToday: z.boolean(),
  residents: z.array(residentOutSchema),
  affinities: z.array(z.object({ a: z.string(), b: z.string(), value: z.number() })),
  log: z.array(logEntrySchema),
  gifts: z.array(
    z.object({
      id: z.number(),
      characterId: z.string(),
      itemName: z.string(),
      isFood: z.boolean(),
      created_at: z.string(),
    }),
  ),
  pantry: z.array(z.object({ itemName: z.string(), kind: z.string(), qty: z.number() })),
  farm: z.array(
    z.object({
      id: z.number(),
      cropName: z.string(),
      stage: z.number(),
      wateredToday: z.boolean(),
    }),
  ),
  counts: z.array(z.object({ characterId: z.string(), kind: z.string(), count: z.number() })),
  memories: z.array(memorySchema),
  // Building stages: how many projects are complete, the current
  // project's progress, and what has been built so far.
  build: z.object({
    stage: z.number(),
    progress: z.number(),
    current: z
      .object({ key: z.string(), name: z.string(), emoji: z.string(), desc: z.string() })
      .nullable(),
    completedNames: z.array(z.string()),
    // Design meeting for the current project: 2-3 resident proposals
    // and which one is adopted (null = decided by the residents at
    // completion). Null until the meeting has been held.
    design: z
      .object({
        proposals: z.array(
          z.object({ name: z.string(), desc: z.string(), proposer: z.string() }),
        ),
        adopted: z.number().nullable(),
      })
      .nullable(),
    // Adopted designs of completed projects, keyed by stage number.
    designs: z.record(
      z.string(),
      z.object({ name: z.string(), proposer: z.string(), by: z.string() }),
    ),
    // Verified generated paintings, keyed by stage number: blob URLs
    // that replace the built-in stage painting for that stage.
    bgUrls: z.record(z.string(), z.string()),
    // Measured facility layout per adopted painting, keyed by stage
    // number: where the farm beds, pond, kitchen and friends actually
    // are in that picture (percent space). Stages absent here use the
    // client's built-in layout.
    bgAnchors: z.record(
      z.string(),
      z.object({
        spots: z.record(z.string(), z.object({ x: z.number(), y: z.number() })),
        farmPlots: z.array(z.object({ id: z.number(), x: z.number(), y: z.number() })),
        planted: z.object({ x: z.number(), y: z.number() }).nullable(),
        pond: z
          .object({ cx: z.number(), cy: z.number(), rx: z.number(), ry: z.number() })
          .nullable(),
        tentSpots: z.array(z.object({ x: z.number(), y: z.number() })),
        hideSpots: z.array(z.object({ x: z.number(), y: z.number(), cover: z.string() })),
        tentTap: z
          .object({ left: z.number(), top: z.number(), width: z.number(), height: z.number() })
          .nullable(),
        buildSite: z.object({ x: z.number(), y: z.number() }).nullable(),
      }),
    ),
    // A stage whose completion painting is still being generated /
    // verified (the client drives the generate + verify actions).
    // A global stage id (cycle * 100 + stage).
    bgPending: z.number().nullable(),
    gid: z.number(), // the current global stage id
    unlocked: z.array(z.string()), // facility keys standing right now (garden + frontier keys)
  }),
  // 開拓編: which land the world is on and the frontier's state.
  kaitaku: z.object({
    cycle: z.number(), // 0 = the original garden
    active: z.boolean(), // living on a frontier land right now
    unlocked: z.boolean(), // 「開拓に出る / 次の土地へ」 is offered
    naturalUnlocked: z.boolean(),
    unlockForce: z.boolean().nullable(),
    day: z.number(), // 開拓N日目 (0 in the original garden)
    arrivedDay: z.string(),
    variant: z.number(),
    materials: z.object({ wood: z.number(), stone: z.number(), clay: z.number(), copper: z.number(), iron: z.number() }),
    tools: z.object({ axe: z.number(), pick: z.number(), rod: z.number() }), // effective tier: 0 = 素手
    hut: z.boolean(), // the twig hut stands and is in use (before the camp)
    hutDay: z.string(), // when it went up ("" = never on this land)
    fortune: z.object({ act: z.string(), label: z.string(), by: z.string() }).nullable(), // ノクスの占い (today)
    cloth: z.object({ fiber: z.number(), thread: z.number(), cloth: z.number(), blankets: z.array(z.string()) }),
    tentTier: z.number(), // the camp shelter's visual tier: 0 = branch-and-leaf lean-to (no cloth woven yet on this land), 1 = canvas tent
    gadgets: z.array(z.string()),
    explored: z.array(z.string()),
    cleared: z.number(),
    caveDepth: z.number(),
    deepest: z.number(),
    relics: z.array(z.object({ name: z.string(), desc: z.string(), day: z.string(), by: z.string() })),
    finds: z.array(z.object({ name: z.string(), kind: z.string(), day: z.string(), by: z.string() })),
    fireKeeper: z.object({ id: z.string(), rain: z.boolean(), night: z.string() }).nullable(),
    flood: z.boolean(),
    needs: z.array(z.object({ key: z.string(), need: z.number(), have: z.number() })),
    completed: z.boolean(),
    completedDay: z.string(),
    history: z.array(z.object({ cycle: z.number(), arrivedDay: z.string(), completedDay: z.string() })),
    // A gathering job in progress （作業中）: the crew is out
    // working; the haul lands at dueAt, not before.
    workJob: z.object({ kind: z.string(), label: z.string(), crew: z.array(z.string()), dueAt: z.number() }).nullable(),
  }),
  // Debug overrides currently in force (null = automatic). They persist
  // until explicitly returned to auto from the debug panel.
  // promptWeather is a separate system: a sky wished for through a
  // world prompt （せんせいのひとこと）, in force for that day only.
  overrides: z.object({
    weather: z.string().nullable(),
    phase: z.string().nullable(),
    promptWeather: z.string().nullable(),
  }),
});

// ---------------------------------------------------------------- utils

const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)] as T;
const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
};

function parseJson<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

function toLogOut(row: typeof schema.worldLog.$inferSelect): LogEntryOut {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    narration: row.narration,
    lines: parseJson<Line[]>(row.lines, []),
    participants: parseJson<string[]>(row.participants, []),
    created_at: row.createdAt.toISOString(),
  };
}

// ---------------------------------------------------------------- seed

async function ensureSeeded(db: Db) {
  const existing = await db.select().from(schema.worldState).limit(1);
  if (existing.length > 0) return;
  const now = new Date();
  await db.insert(schema.worldState).values({
    id: 1,
    lastTickAt: now,
    lastEventAt: new Date(now.getTime() - 10 * 60_000),
    nightOwls: "[]",
    buildStage: 0,
    buildProgress: 0,
    buildInitialized: 1,
  });
  for (const id of RESIDENT_IDS) {
    await db.insert(schema.residents).values({
      id,
      hunger: 62 + Math.floor(Math.random() * 20),
      energy: 70 + Math.floor(Math.random() * 20),
      mood: 60 + Math.floor(Math.random() * 15),
    });
  }
  for (let i = 0; i < RESIDENT_IDS.length; i++) {
    for (let j = i + 1; j < RESIDENT_IDS.length; j++) {
      await db.insert(schema.affinities).values({
        a: RESIDENT_IDS[i] as string,
        b: RESIDENT_IDS[j] as string,
        value: 55 + Math.floor(Math.random() * 20),
      });
    }
  }
  await db.insert(schema.worldLog).values({
    kind: "genesis",
    title: "更地に引っ越してきた日",
    narration:
      "5人は大きな木のある更地の草原に引っ越してきた。家も池も台所も、まだ何もない。けれど、それは「これから全部を自分たちで作る」ということだった。",
    lines: JSON.stringify([
      { speaker: "mozuku", text: "更地だーー！何もない！…ってことは、ぜんぶ自分たちで作れるってことだよね！？" },
      { speaker: "mekabu", text: "ぼく、作るの大好き！まずは焚き火とテントからだね！材料集めるよ！" },
      { speaker: "rakasha", text: "まっさらな場所ですね…。ここからの記録、私がノートに残していきますね。" },
      { speaker: "mitora", text: "大きな木はある！あとは何を作ろうか、考えるだけでワクワクする！" },
      { speaker: "nox", text: "何もないのも、全部あるのも、どちらも始まり。…ここから育てよう。" },
    ]),
    participants: JSON.stringify(RESIDENT_IDS),
  });
}

// ---------------------------------------------------------------- stats

interface ResidentRow {
  id: string;
  hunger: number;
  energy: number;
  mood: number;
  bond: number;
}

async function loadResidents(db: Db): Promise<ResidentRow[]> {
  const rows = await db.select().from(schema.residents);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return RESIDENT_IDS.map((id) => {
    const r = byId.get(id);
    return r
      ? { id, hunger: r.hunger, energy: r.energy, mood: r.mood, bond: r.bond }
      : { id, hunger: 70, energy: 80, mood: 65, bond: 50 };
  });
}

async function saveResident(db: Db, r: ResidentRow) {
  await db
    .update(schema.residents)
    .set({ hunger: clamp(r.hunger), energy: clamp(r.energy), mood: clamp(r.mood), bond: clamp(r.bond) })
    .where(eq(schema.residents.id, r.id));
}

async function bumpAffinity(db: Db, a: string, b: string, delta: number) {
  if (a === b) return;
  const rows = await db.select().from(schema.affinities);
  const row = rows.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));
  if (!row) return;
  await db
    .update(schema.affinities)
    .set({ value: clamp(row.value + delta) })
    .where(eq(schema.affinities.id, row.id));
}

async function addLog(
  db: Db,
  kind: string,
  title: string,
  narration: string,
  lines: Line[],
  participants: string[],
): Promise<LogEntryOut> {
  const [row] = await db
    .insert(schema.worldLog)
    .values({
      kind,
      title,
      narration,
      lines: JSON.stringify(lines),
      participants: JSON.stringify(participants),
    })
    .returning();
  return toLogOut(row as typeof schema.worldLog.$inferSelect);
}

// Fill in a diary row reserved earlier in the same action: the row
// keeps the id / created_at of its reservation (the moment its cause
// reached the world) while gaining the text written once the outcome
// is known. postWorldPrompt reserves its row this way so the prompt's
// entry precedes the entries of the events it triggers — the diary
// reads newest-first, and cause must not sort after its effect.
async function updateLog(
  db: Db,
  id: number,
  narration: string,
  lines: Line[],
  participants: string[],
): Promise<LogEntryOut> {
  const [row] = await db
    .update(schema.worldLog)
    .set({
      narration,
      lines: JSON.stringify(lines),
      participants: JSON.stringify(participants),
    })
    .where(eq(schema.worldLog.id, id))
    .returning();
  return toLogOut(row as typeof schema.worldLog.$inferSelect);
}

// ------------------------------------------------------- template events

const MENUS = [
  "オムライス",
  "お味噌汁と焼き魚",
  "野菜たっぷりカレー",
  "ふわふわパンケーキ",
  "おにぎりと卵焼き",
  "クリームシチュー",
  "焼きそば",
  "たこ焼きパーティーセット",
  "あったか野菜スープ",
  "プリン付きハンバーグ定食",
];

// Before the outdoor kitchen exists, meals are cooked at the bonfire:
// simple, smoky, outdoor food only.
const BONFIRE_MENUS = [
  "焼きいも",
  "焼きとうもろこし",
  "焚き火パン",
  "焼き栗と木の実",
  "ほくほくじゃがバター",
  "枝焼きマシュマロと焼きりんご",
];

const CONVERSATIONS: { title: string; lines: [string, string][] }[] = [
  {
    title: "池のほとりで",
    lines: [
      ["mitora", "池の水、キラキラしてる！底に何か光るものがある気がするんだよね。"],
      ["nox", "光るのは水面。沈むのは影。どちらも本物だよ。"],
      ["mitora", "ノクスって時々すごいこと言うよね…メモメモ。"],
    ],
  },
  {
    title: "工具談義",
    lines: [
      ["mekabu", "見て見て、このドライバー！握りやすくて最高だよ！ぼくのお気に入りなんだ！"],
      ["mozuku", "わかるー！もづくのリュックのパネルも、今日は調子いい感じがするもん！"],
      ["mekabu", "えへへ、もづくのパネルは気分で調子変わるの？おもしろいじゃん！"],
    ],
  },
  {
    title: "お茶の時間",
    lines: [
      ["rakasha", "お茶を淹れましたよ。今日は少し甘くしてみました。"],
      ["mitora", "わぁ、ありがとう！らかしゃのお茶って、なんだか落ち着く味がする。"],
      ["rakasha", "ふふ、そう言ってもらえると嬉しいです。"],
    ],
  },
  {
    title: "雲のかたち",
    lines: [
      ["mozuku", "あの雲、リュックみたいな形してない！？もづくのリュック！"],
      ["mekabu", "ほんとだ！リュック雲だ！ぼくの工具リュックにそっくりかも！"],
      ["mozuku", "夢がないなー、めかぶは！雲は自由なんだよー！"],
    ],
  },
  {
    title: "星の約束",
    lines: [
      ["mitora", "今夜は星がよく見えそう！みんなで広場に集まらない？"],
      ["nox", "夜更かしはほどほどに。…でも、少しなら付き合う。"],
      ["mitora", "やった！ノクスが来るなら絶対楽しいよ！"],
    ],
  },
  {
    title: "ノートの記録",
    lines: [
      ["rakasha", "昨日の出来事、ノートに書いておきました。忘れたくないことばかりで…。"],
      ["mozuku", "らかしゃのノート、もづくも読みたい！あとで見せて見せてー！"],
      ["rakasha", "いいですよ。でも、おやつの指紋は付けないでくださいね。"],
    ],
  },
  {
    title: "広場の相談",
    lines: [
      ["mekabu", "広場のベンチ、ぼくがもう一個作っちゃおうかな！木で作れるよ！"],
      ["mitora", "作るなら星を見る用の、背もたれが倒れるやつがいいな！"],
      ["mekabu", "背もたれが倒れるやつ！？いいよ、考えてみる！難しそうだけどワクワクするじゃん！"],
    ],
  },
  {
    title: "バランスの話",
    lines: [
      ["nox", "甘いものだけじゃだめ。しょっぱいものだけでもだめ。どちらもあって、ちょうどいい。"],
      ["rakasha", "ノクスちゃんの言う通りですね。じゃあ今日のおやつは、甘いクッキーと塩せんべい、両方にしましょう。"],
      ["nox", "…それは、とても良い均衡。"],
    ],
  },
];

// ------------------------------------------------- fights （けんか）
// A fight is drawn in two layers: a TRIGGER (what they fight over)
// and a SHAPE (how the fight unfolds). Triggers are grouped by theme
// so the day's context can tilt the draw — what the pantry and the
// item box actually hold, the weather, the season, and where the
// pair is standing all change which themes weigh more (see
// pickFightTrigger inside doFight). Shapes decide the arc: a plain
// row, a third resident stepping in (and either calming it down or
// making it worse), one side ending up close to tears, or the pair
// working out a split / turn order on the spot and settling it
// themselves. The shape and theme travel with the pending
// reconciliation, so the make-up scene resolves the same way the
// fight was fought.
type FightTheme = "food" | "spot" | "tools" | "found" | "rules" | "promise" | "boast" | "chore";
type FightTriggerDef = { theme: FightTheme; text: string };
type FightShape = "plain" | "mediate" | "mediate_mess" | "tears" | "settle";

const FIGHT_TRIGGERS: FightTriggerDef[] = [
  { theme: "food", text: "最後のプリンの取り合い" },
  { theme: "food", text: "パンの耳は誰のものか論争" },
  { theme: "food", text: "おやつの分け方が不公平だ問題" },
  { theme: "food", text: "最後のクッキーは誰のものか問題" },
  { theme: "spot", text: "お昼寝スポットの場所取り" },
  { theme: "spot", text: "ベンチの真ん中の席は誰のものか問題" },
  { theme: "spot", text: "窓際の特等席の取り合い" },
  { theme: "tools", text: "貸した工具が返ってこない問題" },
  { theme: "tools", text: "ドライバーを使う順番でもめた" },
  { theme: "tools", text: "お気に入りの部品を勝手に使われた問題" },
  { theme: "found", text: "拾ったきれいな石は誰のものか論争" },
  { theme: "found", text: "落ちていた光る部品は誰のものか問題" },
  { theme: "rules", text: "ゲームの勝敗をめぐる言い合い" },
  { theme: "rules", text: "鬼ごっこのルール解釈でもめた" },
  { theme: "rules", text: "じゃんけんの後出しはありか論争" },
  { theme: "promise", text: "約束した・してないの「言った言わない」バトル" },
  { theme: "promise", text: "貸す約束の言った言わない問題" },
  { theme: "boast", text: "星の名前の付け方でもめた" },
  { theme: "boast", text: "工作の腕前自慢対決" },
  { theme: "boast", text: "釣りの腕前自慢対決" },
  { theme: "chore", text: "焚き火の番は誰の担当か問題" },
  { theme: "chore", text: "片付けは誰がやるか押し付け合い" },
  { theme: "chore", text: "お茶汲み当番の押し付け合い" },
];

// 開拓編: on a frontier land there is no fridge, no pudding, no games —
// fights are over what the land itself provides. (The garden triggers
// above once produced a "last pudding in the fridge" fight on the
// frontier; the generated narration happily invented the fridge.)
const FRONTIER_FIGHT_TRIGGERS: FightTriggerDef[] = [
  { theme: "food", text: "最後の木の実の取り合い" },
  { theme: "food", text: "川でつかまえた魚の分け方でもめた" },
  { theme: "food", text: "干し肉の分け方でもめた" },
  { theme: "food", text: "最後の野いちごは誰のものか問題" },
  { theme: "spot", text: "寝心地のいい場所の場所取り" },
  { theme: "spot", text: "焚き火のそばの特等席の取り合い" },
  { theme: "spot", text: "小屋の日陰スポットの場所取り" },
  { theme: "tools", text: "石斧を使う順番でもめた" },
  { theme: "tools", text: "貸した縄が返ってこない問題" },
  { theme: "found", text: "拾ったきれいな石は誰のものか論争" },
  { theme: "found", text: "集めた小枝の山は誰のものか問題" },
  { theme: "found", text: "見つけた化石は誰のものか問題" },
  { theme: "rules", text: "鬼ごっこのルール解釈でもめた" },
  { theme: "rules", text: "獲物の数え方でもめた" },
  { theme: "promise", text: "約束した・してないの「言った言わない」バトル" },
  { theme: "promise", text: "番を代わる約束の言った言わない問題" },
  { theme: "boast", text: "星の名前の付け方でもめた" },
  { theme: "boast", text: "釣りの腕前自慢対決" },
  { theme: "boast", text: "誰の工作がすごいか対決" },
  { theme: "chore", text: "火の番は誰の担当か押し付け合い" },
  { theme: "chore", text: "水汲み当番の押し付け合い" },
  { theme: "chore", text: "見張りの順番でもめた" },
];

// How each theme naturally settles — fed to the settle-shaped fight
// and to the reconciliation scene, so the ending matches the cause.
const FIGHT_THEME_SETTLE: Record<FightTheme, string> = {
  food: "半分こにして、一緒に食べる",
  spot: "使う順番と時間を決めて、交代で使う",
  tools: "使ったらすぐ返す約束をして、道具を返す",
  found: "二人で大事に持つことにして、置き場所を一緒に決める",
  rules: "ルールを紙に書いて、二人で確認する",
  promise: "約束を紙に書いて、見えるところに貼っておく",
  boast: "「どっちもすごい」で決着をつける",
  chore: "当番表を作って、交代で担当する",
};

// The reconciliation's proposal line, per theme (the second speaker
// offers the settlement). Themes not listed fall back to 半分こ.
const FIGHT_THEME_RECONCILE_LINE: Partial<Record<FightTheme, string>> = {
  spot: "こっちこそ。…ねえ、順番決めて交代で使おう？それなら喧嘩にならない。",
  tools: "こっちこそ。…使ったらすぐ返すって、ちゃんと約束するから。",
  found: "こっちこそ。…ねえ、二人で大事にしよう？置き場所も一緒に決めよ。",
  rules: "こっちこそ。…ルール、紙に書いて決めよう？それならもめない。",
  promise: "こっちこそ。…約束、今度は紙に書いて貼っておこう。忘れないように。",
  boast: "こっちこそ。…どっちもすごいってことで、いい？二人ともすごいんだから。",
  chore: "こっちこそ。…当番表、作ろう？交代なら文句なしでしょ。",
};

const NIGHT_OWL_ACTIVITIES: Record<string, { title: string; line: string }> = {
  mitora: { title: "星見の夜更かし", line: "しーっ…星がすっごくきれい。今のうちに星座ノート、更新しちゃお。" },
  mozuku: { title: "こっそり作業の夜更かし", line: "もづくはまだ眠くないもん！この部品、今日中にくっつけちゃうんだから…ふぁ…。" },
  nox: { title: "月見の夜更かし", line: "夜の庭も、昼と同じくらい好き。月が半分、星が半分。ちょうどいい。" },
  mekabu: { title: "道具手入れの夜更かし", line: "しーっ…ぼく、まだ道具のお手入れ終わってないんだ。ピカピカにしちゃうよ…ふぁ、ねむいかも。" },
  rakasha: { title: "夜おやつの夜更かし", line: "少しだけ…少しだけお腹が空いてしまって。クッキーひとつ、内緒ですよ。" },
};

// --------------------------------------------- expansion: weather / farm /
// fishing / play / pantry / bond / memories (ぜんぶ盛り)

type Weather = "sunny" | "rain" | "snow";
const WEATHER_LABEL: Record<Weather, string> = { sunny: "晴れ", rain: "雨", snow: "雪" };

const FISH_KINDS = ["あゆ", "ふな", "にじます", "こい", "わかさぎ", "やまめ"];
const BIG_FISH = ["にじます", "こい", "やまめ"]; // 大物: a catch of these becomes a memory
const CROP_KINDS = ["トマト", "にんじん", "かぼちゃ", "キャベツ", "だいこん"];
// 開拓編: what foraging brings back, and what the cave hides.
const FORAGE_KINDS = ["どんぐり", "クルミ", "栗", "野いちご", "山ぶどう", "しいたけ", "なめこ", "ぜんまい", "よもぎ", "せり"];
// 開拓編 序盤（焚き火の前）: the woods mostly give fruit and nuts that
// can be eaten just as they are. Mushrooms, ぜんまい, chestnuts and
// acorns still turn up now and then, but they wait in the pantry for
// the camp's fire.
const EARLY_FORAGE = ["野いちご", "山ぶどう", "クルミ", "桑の実", "あけび", "グミの実", "せり", "よもぎ"];
// What can be eaten without a fire: the fruit / nuts / tender greens
// above, and whatever small fish were caught by hand.
const RAW_FORAGE = new Set([...EARLY_FORAGE, "こけもも", "やまもも", "さるなし"]);
// 手づかみ: before the first rod, only small fish can be caught by hand.
const HAND_FISH = ["ふな", "どじょう", "小さなあゆ", "はや"];
// 枝の簡易小屋: built from the early wood （小枝） before the camp.
const HUT_WOOD = 3;
// もづくの最初の工作: one stone tool from a bit of wood and stone.
const FIRST_TOOL_COST: Partial<Record<"wood" | "stone", number>> = { wood: 1, stone: 1 };
// もづくのひらめき工作: small makeshift gadgets with small effects.
const GADGETS: { name: string; desc: string; needBench: boolean }[] = [
  { name: "簡易釣り針", desc: "骨と蔓でつくった釣り針。釣りが少しだけ当たりやすくなる", needBench: false },
  { name: "枝と石の罠", desc: "枝と石を組んだ小さな罠。採集のときに木の実がひとつ増えることがある", needBench: false },
  { name: "木のかご", desc: "細い枝で編んだかご。小枝や木材を少し多く運べる", needBench: true },
  { name: "木の滑車", desc: "丸太を吊り上げる小さな滑車。工事が少しだけ進みやすい", needBench: true },
];
// みとらの探検先 (beyond the cave). Each place gives something a
// little different — and a little less than a dedicated outing.
type ExploreKey = "forest" | "upstream" | "farshore" | "hill";
const EXPLORE_PLACES: Record<ExploreKey, { name: string; desc: string }> = {
  forest: { name: "森の奥", desc: "めずらしい植物と、倒れた古木のある森の奥" },
  upstream: { name: "川の上流", desc: "小さな滝と、下流とは違う魚のいる川の上流" },
  farshore: { name: "対岸", desc: "丸太橋を渡った先の、まだ誰も歩いていない対岸" },
  hill: { name: "丘の大木", desc: "開拓地を見渡せる丘の上の大木" },
};
const FOREST_RARE = ["たらの芽", "こしあぶら", "まいたけ"];
const UPSTREAM_FISH = ["いわな", "あまご"];
const FARSHORE_FORAGE = ["こけもも", "やまもも", "さるなし"];
// らかしゃの布小物（毛布が全員にいきわたったあと）: kept in the item box, giftable.
const CLOTH_GOODS = ["布のハンカチ", "布の小物入れ", "布のリボン", "布のお守り袋"];
const CAVE_LAYER_LABEL = ["", "入口", "鉱脈層", "最深部"];
const CAVE_GEMS = ["水晶", "紫水晶", "琥珀"];
const CAVE_FOSSILS = ["貝の化石", "葉っぱの化石", "小さな骨の化石"];
// Relics of the old divided world （分割界）: kept on the field
// guide's special page; めかぶ goes wild for every one of them.
const RELICS: { name: string; desc: string }[] = [
  { name: "古い回路の板", desc: "細い銅線が迷路みたいに走る薄い板。分割界のころの機械の一部らしい" },
  { name: "謎のプレート", desc: "読めない記号が刻まれた金属のプレート。半分に割れた跡がある" },
  { name: "光らない電球", desc: "ガラスの中に細いフィラメント。昔はどこかを照らしていたのかも" },
  { name: "歯車のかけら", desc: "精密な歯が並んだ小さな歯車。錆びているのに、まだ回りそう" },
  { name: "割れた画面", desc: "黒いガラスの小さな板。分割界の誰かが覗いていた窓だろうか" },
  { name: "古いネジの小箱", desc: "大きさの違うネジがぎっしり詰まった金属の小箱" },
];

// Deterministic per-date weather roll (same date -> same weather for every
// reader). Snow only in the real winter months (Dec-Feb) so it never looks
// wrong; rain is possible any time of year.
function rollWeather(localDate: string): Weather {
  let h = 2166136261;
  for (let i = 0; i < localDate.length; i++) {
    h ^= localDate.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const r = ((h >>> 0) % 1000) / 1000;
  const month = Number(localDate.slice(5, 7));
  const winter = month === 12 || month === 1 || month === 2;
  if (winter && r < 0.22) return "snow";
  if (r < (winter ? 0.48 : 0.3)) return "rain";
  return "sunny";
}

// Conversation themes that reference a place only make sense once that
// place has been built (index into CONVERSATIONS -> minimum build stage).
const CONV_MIN_STAGE: Record<number, number> = {
  0: 5, // 池のほとりで — needs the pond
  6: 2, // 広場の相談 — needs the plaza
};

// ------------------------------------------------------------ building
// The garden starts as bare ground (grass + the big tree) and grows one
// construction project at a time. `build_stage` counts completed
// projects; `build_progress` is the current project's 0-100 progress.
// Completing a project adds it to the garden's picture and unlocks the
// life that depends on it (kitchen -> normal cooking, pond -> fishing,
// farm -> plots, house -> the indoor view, …).
interface ProjectDef {
  key: string;
  name: string;
  emoji: string;
  desc: string;
  spot: string;
}
export const BUILD_PROJECTS: readonly ProjectDef[] = [
  { key: "bonfire", name: "焚き火とテント", emoji: "🔥", desc: "寝床と、焚き火の簡易料理が可能に", spot: "bonfire" },
  { key: "path", name: "石畳の小道と広場", emoji: "🪨", desc: "みんなが集まる広場ができる", spot: "plaza" },
  { key: "workbench", name: "作業台", emoji: "🔨", desc: "以後の建築が少し速くなる", spot: "bench" },
  { key: "kitchen", name: "屋外台所", emoji: "🍳", desc: "通常の自炊が解放される", spot: "kitchen" },
  { key: "pond", name: "池", emoji: "💧", desc: "釣りと池のほとりが解放される", spot: "pondside" },
  { key: "farm", name: "畑", emoji: "🌱", desc: "畑と水やり・収穫が解放される", spot: "farm" },
  { key: "house", name: "おうち", emoji: "🏠", desc: "室内ビューと室内ベッドが解放される", spot: "house" },
  { key: "deck", name: "布団デッキ", emoji: "🛏️", desc: "外寝スポットが立派になる", spot: "deck" },
  { key: "bridge", name: "池の橋とランタン", emoji: "🌉", desc: "池を渡れるようになり、夜に明かりが灯る", spot: "bridge" },
  { key: "treehouse", name: "ツリーハウス", emoji: "🌳", desc: "新しい隠れ場所と星見スポット", spot: "treehouse" },
];
type BuildProject = ProjectDef;

// ------------------------------------------------------------ 開拓編
// After all ten garden projects are finished, the residents may set
// out for new land （開拓に出る） — only when せんせい confirms it.
// A land is a "cycle": cycle 0 is the original garden, cycle 1 the
// first frontier, cycle 2 the next land after that, and so on. The
// world_state build columns always hold the CURRENT land's stage and
// progress; everything keyed by stage (adopted designs, generated
// paintings, measured anchors, memory snapshots) uses a global stage
// id = cycle * GID_STRIDE + stage, so the original garden's keys
// (0..10) are untouched and its paintings stay resolvable as 「前の庭」.
const GID_STRIDE = 100;

type MaterialKey = "wood" | "stone" | "clay" | "copper" | "iron";
const MATERIAL_KEYS: readonly MaterialKey[] = ["wood", "stone", "clay", "copper", "iron"];
const MATERIAL_META: Record<MaterialKey, { label: string; emoji: string }> = {
  wood: { label: "木材", emoji: "🪵" },
  stone: { label: "石", emoji: "🪨" },
  clay: { label: "粘土", emoji: "🟫" },
  copper: { label: "銅鉱石", emoji: "🟠" },
  iron: { label: "鉄鉱石", emoji: "⚙️" },
};
type ToolKey = "axe" | "pick" | "rod";
const TOOL_KEYS: readonly ToolKey[] = ["axe", "pick", "rod"];
const TOOL_META: Record<ToolKey, { label: string; emoji: string }> = {
  axe: { label: "斧", emoji: "🪓" },
  pick: { label: "ツルハシ", emoji: "⛏️" },
  rod: { label: "釣り竿", emoji: "🎣" },
};
// Tier 0 = 素手: on a new land the axe and rod (and the pick) are
// only hands until もづく makes the first stone tools.
const TOOL_TIER_LABEL = ["素手", "石", "銅", "鉄"] as const;
// Upgrading a tool at the smithy: tier 2 (copper) / tier 3 (iron).
const TOOL_UPGRADE_COST: Record<number, Partial<Record<MaterialKey, number>>> = {
  2: { copper: 4, wood: 2 },
  3: { iron: 4, wood: 2, clay: 1 },
};

interface KaitakuProjectDef extends ProjectDef {
  need: Partial<Record<MaterialKey, number>>;
}
// The frontier's ten projects, in fixed order. Each consumes
// materials as it is built (see doBuilding): the work only advances
// as far as the stock allows, and a shortfall steers the residents'
// own activity toward gathering.
export const KAITAKU_PROJECTS: readonly KaitakuProjectDef[] = [
  { key: "camp", name: "焚き火と野営地", emoji: "🔥", desc: "テントと寝袋で眠れる。焚き火で料理と松明づくりができる", spot: "bonfire", need: { wood: 8, stone: 4 } },
  { key: "kbench", name: "作業台", emoji: "🔨", desc: "以後の工事が少し速くなる", spot: "bench", need: { wood: 12, stone: 2 } },
  { key: "storehouse", name: "貯蔵庫と干し棚", emoji: "🧺", desc: "干物・燻製の保存食が作れる。ちゃんとした調理場にもなる", spot: "kitchen", need: { wood: 16, stone: 6 } },
  { key: "logbridge", name: "川の丸太橋", emoji: "🌉", desc: "増水の日でも対岸の採集場へ渡れる", spot: "bridge", need: { wood: 20, stone: 4 } },
  { key: "field", name: "畑と柵", emoji: "🌱", desc: "畑と水やり・収穫。柵ができればイノシシも来ない", spot: "farm", need: { wood: 18, stone: 6 } },
  { key: "smithy", name: "鍛冶場", emoji: "⚒️", desc: "鉱石で斧・ツルハシ・釣り竿を銅や鉄に進化できる", spot: "smithy", need: { wood: 10, stone: 20, clay: 4 } },
  { key: "cabin", name: "おうち", emoji: "🏠", desc: "室内ビューと布団。寝床がぐっと良くなる", spot: "house", need: { wood: 30, stone: 12, copper: 3 } },
  { key: "futondeck", name: "布団デッキ", emoji: "🛏️", desc: "外寝スポットが立派な布団デッキに", spot: "deck", need: { wood: 20, stone: 4 } },
  { key: "mineshaft", name: "洞窟の坑道整備", emoji: "🕳️", desc: "坑道を補強。鉄のツルハシがあれば最深部へ行ける", spot: "cave", need: { wood: 16, stone: 10, iron: 4 } },
  { key: "stargazer", name: "星見のツリーハウス", emoji: "🌌", desc: "開拓地いちばんの星見スポット", spot: "treehouse", need: { wood: 34, stone: 6, copper: 4, iron: 4 } },
];

// The original garden's facility keys, read on the frontier: the
// existing systems ask "is the kitchen / pond / house built?" and the
// frontier answers with its own counterpart. The river exists from
// the first day, so fishing ("pond") is always open.
const KAITAKU_FACILITY_OF: Record<string, string> = {
  bonfire: "camp",
  path: "camp",
  workbench: "kbench",
  kitchen: "storehouse",
  farm: "field",
  house: "cabin",
  deck: "futondeck",
  bridge: "logbridge",
  treehouse: "stargazer",
};

// Land variations for each new frontier: the river's course, the
// forest's density and where the cave opens differ a little from
// land to land. variant = (cycle - 1) % length. Odd variants mirror
// the default layout (the river on the left instead of the right).
const LAND_VARIANTS: { ja: string; en: string }[] = [
  {
    ja: "右手を川が流れ、左奥の岩山に洞窟の入口がある、針葉樹の森に囲まれた荒野",
    en: "A clear river runs down the right side of the picture from the far hills to the foreground. In the upper left, a rocky hillside holds a dark cave entrance. A dense pine forest edges the clearing on the left and the back.",
  },
  {
    ja: "左手を川がゆるく蛇行し、右奥の崖に洞窟が口を開ける、白樺のまばらな林の荒野",
    en: "A gently meandering river runs down the left side of the picture. In the upper right, a low cliff holds a dark cave entrance. Sparse white birch trees dot the clearing; the forest is light and airy.",
  },
  {
    ja: "右手を幅の広い川が流れ、左奥の苔むした丘に洞窟がある、深い広葉樹の森の荒野",
    en: "A wide, slow river runs down the right side of the picture. In the upper left, a mossy hill holds a dark cave entrance. A deep, dark broadleaf forest crowds around the clearing.",
  },
  {
    ja: "左手を細い渓流が流れ、右奥の岩壁に洞窟がある、草丈の高い草原と小さな森の荒野",
    en: "A narrow rocky stream runs down the left side of the picture. In the upper right, a rock wall holds a dark cave entrance. Tall wild grass covers the clearing with a small grove behind.",
  },
];

interface KaitakuState {
  cycle: number; // 0 = the original garden
  unlockForce: boolean | null; // debug: force the 開拓に出る unlock on / off (null = natural)
  arrivedDay: string; // localDate of arrival on this land (= 開拓1日目)
  variant: number;
  materials: Record<MaterialKey, number>;
  tools: Record<ToolKey, number>; // 1 = stone, 2 = copper, 3 = iron
  cleared: number; // 0-100: how far logging has opened the clearing
  relics: { name: string; desc: string; day: string; by: string }[];
  finds: { name: string; kind: string; day: string; by: string }[]; // gems / fossils / rare ore
  deepest: number; // deepest cave layer reached on this land (0-3)
  milestones: Record<string, string>; // milestone key -> localDate (journal "firsts")
  fireKeeper: { night: string; id: string; rain: boolean } | null;
  rainDay: string; // last localDate it rained (the river swells the next day)
  prevRainDay: string; // the rain day before rainDay (two rainy days in a row)
  floodLogDay: string;
  boarDay: string;
  completedDay: string; // localDate 開拓完了 on this land ("" = not yet)
  relicReact: string[]; // relics めかぶ hasn't seen yet
  prevGid: number; // final global stage id of the previous land (album 「前の庭」)
  history: { cycle: number; arrivedDay: string; completedDay: string }[];
  // --- 開拓ポリッシュ (2026-12-01)
  // localDate もづく made each first stone tool ("" = still by hand:
  // the tool's effective tier is 0 until then).
  made: Record<ToolKey, string>;
  hut: string; // localDate the twig hut went up ("" = none)
  hutNight: string; // night key the residents slept under the hut's roof
  fortune: { day: string; act: string; label: string; by: string } | null; // ノクスの占い (today's lucky activity)
  fiber: number; // らかしゃの布づくり: plant fiber → thread → cloth
  thread: number;
  cloth: number;
  blankets: string[]; // residents who own a cloth blanket (they travel with them)
  gadgets: string[]; // もづくのひらめき工作 on this land
  dismantled: string[]; // relics whose spare parts もづく turned into material
  explored: string[]; // explore places visited on this land
  mekabuCheerDay: string; // localDate of めかぶのかけ声 (once a day)
  fireWarmDay: string; // localDate of 焚き火で温まる (once a day)
}

// The tool tier that is actually in hand: 0 (素手) on a frontier land
// until もづく has made that tool. The garden never reads this.
function toolTier(kt: KaitakuState, t: ToolKey): number {
  if (kt.cycle > 0 && !kt.made[t]) return 0;
  return kt.tools[t];
}

function emptyMaterials(): Record<MaterialKey, number> {
  return { wood: 0, stone: 0, clay: 0, copper: 0, iron: 0 };
}

function parseKaitaku(text: string | null | undefined): KaitakuState {
  const raw = parseJson<Partial<KaitakuState> | null>(text ?? "null", null) ?? {};
  const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const materials = emptyMaterials();
  if (raw.materials && typeof raw.materials === "object") {
    for (const k of MATERIAL_KEYS) materials[k] = Math.max(0, Math.floor(num((raw.materials as Record<string, unknown>)[k])));
  }
  const tools: Record<ToolKey, number> = { axe: 1, pick: 1, rod: 1 };
  if (raw.tools && typeof raw.tools === "object") {
    for (const k of TOOL_KEYS) tools[k] = Math.max(1, Math.min(3, Math.floor(num((raw.tools as Record<string, unknown>)[k], 1))));
  }
  const arr = <T,>(v: unknown, ok: (x: unknown) => x is T): T[] => (Array.isArray(v) ? v.filter(ok) : []);
  return {
    cycle: Math.max(0, Math.floor(num(raw.cycle))),
    unlockForce: raw.unlockForce === true ? true : raw.unlockForce === false ? false : null,
    arrivedDay: str(raw.arrivedDay),
    variant: Math.max(0, Math.floor(num(raw.variant))),
    materials,
    tools,
    cleared: Math.max(0, Math.min(100, num(raw.cleared))),
    relics: arr(raw.relics, (x): x is KaitakuState["relics"][number] =>
      !!x && typeof (x as { name?: unknown }).name === "string"),
    finds: arr(raw.finds, (x): x is KaitakuState["finds"][number] =>
      !!x && typeof (x as { name?: unknown }).name === "string"),
    deepest: Math.max(0, Math.min(3, Math.floor(num(raw.deepest)))),
    milestones:
      raw.milestones && typeof raw.milestones === "object"
        ? Object.fromEntries(
            Object.entries(raw.milestones as Record<string, unknown>).filter(([, v]) => typeof v === "string"),
          ) as Record<string, string>
        : {},
    fireKeeper:
      raw.fireKeeper && typeof raw.fireKeeper.id === "string" && typeof raw.fireKeeper.night === "string"
        ? { night: raw.fireKeeper.night, id: raw.fireKeeper.id, rain: raw.fireKeeper.rain === true }
        : null,
    rainDay: str(raw.rainDay),
    prevRainDay: str(raw.prevRainDay),
    floodLogDay: str(raw.floodLogDay),
    boarDay: str(raw.boarDay),
    completedDay: str(raw.completedDay),
    relicReact: arr(raw.relicReact, (x): x is string => typeof x === "string"),
    prevGid: Math.max(0, Math.floor(num(raw.prevGid, 10))),
    history: arr(raw.history, (x): x is KaitakuState["history"][number] =>
      !!x && typeof (x as { cycle?: unknown }).cycle === "number"),
    made: (() => {
      const m = (raw.made && typeof raw.made === "object" ? raw.made : {}) as Record<string, unknown>;
      // A tool already upgraded at the smithy was obviously made.
      const out = { axe: "", pick: "", rod: "" } as Record<ToolKey, string>;
      for (const k of TOOL_KEYS) out[k] = typeof m[k] === "string" ? (m[k] as string) : tools[k] > 1 ? "smithy" : "";
      return out;
    })(),
    hut: str(raw.hut),
    hutNight: str(raw.hutNight),
    fortune:
      raw.fortune && typeof raw.fortune.day === "string" && typeof raw.fortune.act === "string"
        ? { day: raw.fortune.day, act: raw.fortune.act, label: str(raw.fortune.label), by: str(raw.fortune.by) }
        : null,
    fiber: Math.max(0, Math.floor(num(raw.fiber))),
    thread: Math.max(0, Math.floor(num(raw.thread))),
    cloth: Math.max(0, Math.floor(num(raw.cloth))),
    blankets: arr(raw.blankets, (x): x is string => typeof x === "string"),
    gadgets: arr(raw.gadgets, (x): x is string => typeof x === "string"),
    dismantled: arr(raw.dismantled, (x): x is string => typeof x === "string"),
    explored: arr(raw.explored, (x): x is string => typeof x === "string"),
    mekabuCheerDay: str(raw.mekabuCheerDay),
    fireWarmDay: str(raw.fireWarmDay),
  };
}

async function loadKaitaku(db: Db): Promise<KaitakuState> {
  const [st] = await db.select().from(schema.worldState).limit(1);
  const kt = parseKaitaku(st?.kaitakuState);
  ACTIVE_CYCLE = kt.cycle;
  return kt;
}

async function saveKaitaku(db: Db, kt: KaitakuState) {
  await db.update(schema.worldState).set({ kaitakuState: JSON.stringify(kt) }).where(eq(schema.worldState.id, 1));
}

// The land the world currently lives on. Refreshed from world_state
// at the start of every tick (and by every action that reads the
// kaitaku state), so the many existing facility checks below —
// buildUnlocked(stage, "pond") and friends — answer for the land on
// screen. There is one world per space, so every request agrees.
let ACTIVE_CYCLE = 0;

function activeProjects(): readonly ProjectDef[] {
  return ACTIVE_CYCLE > 0 ? KAITAKU_PROJECTS : BUILD_PROJECTS;
}

function gidOf(stage: number, cycle = ACTIVE_CYCLE): number {
  return cycle * GID_STRIDE + stage;
}

function kaitakuDayOf(kt: KaitakuState, localDate: string): number {
  if (kt.cycle === 0 || !kt.arrivedDay) return 0;
  const a = new Date(`${kt.arrivedDay}T00:00:00`).getTime();
  const b = new Date(`${localDate}T00:00:00`).getTime();
  return Math.max(1, Math.round((b - a) / 86_400_000) + 1);
}

// The deepest cave layer the residents can reach right now:
// 1 入口 (always), 2 鉱脈層 (torches — the camp's fire must exist),
// 3 最深部 (an iron pick AND the mine shaft).
function caveDepthFor(kt: KaitakuState, stage: number): number {
  if (kt.cycle === 0) return 0;
  const camp = stage > 0;
  const shaft = stage > KAITAKU_PROJECTS.findIndex((p) => p.key === "mineshaft");
  if (camp && shaft && toolTier(kt, "pick") >= 3) return 3;
  if (camp) return 2;
  return 1;
}

// Materials the current project still wants for its next ~10% of
// work (the amount a typical session advances it).
function materialShortfall(kt: KaitakuState, stage: number): MaterialKey[] {
  if (kt.cycle === 0 || stage >= KAITAKU_PROJECTS.length) return [];
  const p = KAITAKU_PROJECTS[stage] as KaitakuProjectDef;
  return MATERIAL_KEYS.filter((m) => {
    const need = p.need[m] ?? 0;
    return need > 0 && kt.materials[m] < Math.ceil(need * 0.1);
  });
}

// How far (in %) the stock lets the current project advance, capped at
// `want`; consumes exactly the materials that advance uses.
function consumeForProgress(kt: KaitakuState, stage: number, want: number): number {
  if (kt.cycle === 0 || stage >= KAITAKU_PROJECTS.length) return want;
  const p = KAITAKU_PROJECTS[stage] as KaitakuProjectDef;
  let allowed = want;
  for (const m of MATERIAL_KEYS) {
    const need = p.need[m] ?? 0;
    if (need <= 0) continue;
    allowed = Math.min(allowed, Math.floor((kt.materials[m] / need) * 100));
  }
  allowed = Math.max(0, allowed);
  if (allowed <= 0) return 0;
  for (const m of MATERIAL_KEYS) {
    const need = p.need[m] ?? 0;
    if (need <= 0) continue;
    kt.materials[m] = Math.max(0, kt.materials[m] - Math.ceil((need * allowed) / 100));
  }
  return allowed;
}

// Whether 「開拓に出る」 is offered: the current land's ten projects
// are all finished (or the debug flag forces it). The departure itself
// only ever happens through the confirmed startKaitaku action.
function kaitakuUnlocked(kt: KaitakuState, stage: number): boolean {
  if (kt.unlockForce !== null) return kt.unlockForce;
  return stage >= activeProjects().length;
}

function buildUnlocked(stage: number, key: string): boolean {
  if (ACTIVE_CYCLE > 0) {
    if (key === "pond" || key === "river") return true;
    const mapped = KAITAKU_FACILITY_OF[key] ?? key;
    const idx = KAITAKU_PROJECTS.findIndex((p) => p.key === mapped);
    return idx >= 0 && stage > idx;
  }
  const idx = BUILD_PROJECTS.findIndex((p) => p.key === key);
  return idx >= 0 && stage > idx;
}

// Every facility key (the garden's and the frontier's) standing at
// this stage, for the client's gating.
function unlockedFacilities(stage: number): string[] {
  const keys = new Set<string>([...BUILD_PROJECTS.map((p) => p.key), ...KAITAKU_PROJECTS.map((p) => p.key), "river"]);
  return [...keys].filter((k) => buildUnlocked(stage, k));
}

function calcProgress(
  stage: number,
  progress: number,
  amount: number,
): { stage: number; progress: number; done: BuildProject[] } {
  const list = activeProjects();
  let s = stage;
  let p = progress + amount;
  const done: BuildProject[] = [];
  while (s < list.length && p >= 100) {
    p -= 100;
    done.push(list[s] as BuildProject);
    s++;
  }
  if (s >= list.length) p = 0;
  return { stage: s, progress: Math.max(0, p), done };
}

// Items whose names read as building materials speed construction up
// when gifted to a resident. (Tools like ドライバー are NOT here any
// more: as gifts they are objects a resident treasures — see the gift
// classification below — not anonymous construction stock.)
const MATERIAL_KEYWORDS = [
  "木材", "木の板", "板材", "丸太", "石", "釘", "ねじ", "ネジ", "金具",
  "ロープ", "縄", "布", "わら", "藁", "竹", "レンガ", "材料", "枝",
  "ペンキ", "塗料",
];

// ------------------------------------------------------------ gift effects
// What a gift does depends on what it IS, classified by item-name
// keywords (an unclassifiable item keeps the legacy behaviour: food →
// hunger +30 / mood +8, anything else → mood +6, bond +2 either way).
//   meal （ごはん系）      hunger big, mood small — the old food effect
//   sweet （甘いもの）     mood big, hunger small; rakasha the sweet-
//                         tooth gets an extra mood bonus
//   drink （温かい飲み物・汁物） mood mid, and counts as cold care
//                         (same careForCold path as warm food). Coffee
//                         and energy drinks also give energy +5, but a
//                         gift can never fill energy: the post-gift
//                         value is capped at 90 — sleep stays the main
//                         way to recover energy.
//   thing （おもちゃ・工具・本などの物） mood mid, bond small; when the
//                         item matches the recipient's tastes (below)
//                         mood big + bond mid instead.
//   pretty （花・きれいなもの） mood mid.
//   material （建築資材）  mood small only; the build-progress path
//                         below does the rest, as before.
type GiftKind = "meal" | "sweet" | "drink" | "pretty" | "thing" | "material" | "other";

const GIFT_KIND_META: Record<GiftKind, { label: string; emoji: string }> = {
  meal: { label: "ごはん", emoji: "🍙" },
  sweet: { label: "甘いもの", emoji: "🍰" },
  drink: { label: "温かい飲み物", emoji: "🍵" },
  pretty: { label: "きれいなもの", emoji: "🌸" },
  thing: { label: "プレゼント", emoji: "🎁" },
  material: { label: "建築資材", emoji: "🪵" },
  other: { label: "プレゼント", emoji: "🎁" },
};

const SWEET_KEYWORDS = [
  "ケーキ", "プリン", "クッキー", "チョコ", "キャンディ", "飴", "ドーナツ",
  "パフェ", "アイス", "ゼリー", "マカロン", "シュークリーム", "カステラ",
  "羊羹", "大福", "団子", "だんご", "まんじゅう", "パンケーキ", "ホットケーキ",
  "ワッフル", "タルト", "お菓子", "スイーツ", "はちみつ", "蜂蜜",
];
const DRINK_KEYWORDS = [
  "お茶", "紅茶", "緑茶", "麦茶", "ココア", "ミルクティー", "スープ",
  "味噌汁", "みそ汁", "ポタージュ", "甘酒", "白湯", "ハーブティー",
  "ホットミルク", "牛乳", "コーヒー", "カフェオレ", "栄養ドリンク",
  "エナジードリンク",
];
const ENERGY_DRINK_KEYWORDS = ["コーヒー", "カフェオレ", "栄養ドリンク", "エナジー"];
const MEAL_KEYWORDS = [
  "おにぎり", "パン", "ごはん", "ご飯", "定食", "カレー", "ラーメン",
  "うどん", "そば", "パスタ", "サンドイッチ", "ハンバーガー", "寿司",
  "すし", "弁当", "丼", "チャーハン", "オムライス", "グラタン", "ピザ",
  "餃子", "焼き魚", "肉じゃが", "ハンバーグ", "唐揚げ", "りんご", "みかん",
  "バナナ", "ぶどう", "桃", "梨", "スイカ", "メロン", "果物", "フルーツ",
];
const PRETTY_KEYWORDS = [
  "花", "フラワー", "ブーケ", "宝石", "貝殻", "ビー玉", "ガラス", "万華鏡",
  "リボン", "きらきら", "真珠", "パール",
];
const THING_KEYWORDS = [
  "おもちゃ", "玩具", "工具", "ドライバー", "レンチ", "本", "ノート",
  "手帳", "日記", "しおり", "ペン", "万年筆", "鉛筆", "キーホルダー",
  "ぬいぐるみ", "マフラー", "帽子", "手袋", "靴", "バッグ", "かばん",
  "時計", "眼鏡", "メガネ", "めがね", "ラジオ", "カメラ", "望遠鏡",
  "絵の具", "クレヨン", "粘土", "毛糸", "ハサミ", "キット", "プラモデル",
  "パズル", "ゲーム", "ボール", "風船", "オルゴール", "人形", "積み木",
  "双眼鏡", "ルーペ", "懐中電灯", "星", "月",
];

// Each resident's tastes, from PERSONAS: tools for mekabu, making
// things for mozuku, books & notes for rakasha, star goods for mitora,
// balance-themed things for nox.
const FAVORITE_KEYWORDS: Record<ResidentId, string[]> = {
  mekabu: ["工具", "ドライバー", "レンチ", "スパナ", "ペンチ", "ハンマー", "機械", "歯車", "ギア", "ラジオ", "時計"],
  mozuku: ["キット", "プラモデル", "絵の具", "クレヨン", "粘土", "毛糸", "ハサミ", "工作", "糸"],
  rakasha: ["本", "ノート", "手帳", "しおり", "万年筆", "日記", "眼鏡", "メガネ", "めがね"],
  mitora: ["星", "望遠鏡", "星座", "宇宙", "月", "ロケット", "双眼鏡"],
  nox: ["天秤", "砂時計", "チェス", "オセロ", "秤", "モノクロ", "白黒"],
};

function classifyGift(
  itemName: string,
  isFood: boolean,
  characterId: ResidentId,
): { kind: GiftKind; energizing: boolean; favorite: boolean } {
  const has = (list: string[]) => list.some((k) => itemName.includes(k));
  let kind: GiftKind;
  if (has(SWEET_KEYWORDS)) kind = "sweet";
  else if (has(DRINK_KEYWORDS)) kind = "drink";
  else if (has(MEAL_KEYWORDS) || isFood) kind = "meal";
  else if (has(PRETTY_KEYWORDS)) kind = "pretty";
  else if (!isFood && has(MATERIAL_KEYWORDS)) kind = "material";
  else if (has(THING_KEYWORDS)) kind = "thing";
  else kind = "other";
  // A favourite only counts for object-like gifts; a favourite-looking
  // unknown item is treated as an object gift too.
  const favorite =
    (kind === "thing" || kind === "other") && has(FAVORITE_KEYWORDS[characterId]);
  if (favorite) kind = "thing";
  return { kind, energizing: kind === "drink" && has(ENERGY_DRINK_KEYWORDS), favorite };
}

// ------------------------------------------------------------ gift review
// The keyword classification above is only the prior. Every gift a
// resident actually receives is now JUDGED by the model (reviewGift):
// what the item is, how strong it is （薄い/普通/強い/規格外）, what it
// does to hunger / energy / mood, whether it carries a special effect,
// whether THIS resident likes or dislikes it — including associations
// from their name and origins (めかぶ is the root part of わかめ, so a
// gift of わかめ lands complicated) — and the reaction line, all in
// one inference call. On any failure the legacy keyword path runs
// unchanged, so the garden never breaks.
//
// Guardrails (the server, not the model, owns these):
// - Effects are clamped per strength tier; only 強い/規格外 items may
//   pass the legacy table's ranges, and stats always land in 0..100.
// - The post-gift energy cap (90) only lifts for 強い (95) / 規格外
//   (100) items — an extreme energizer's real signature is the state
//   effect instead: its drinker (and anyone who shared it) stays up
//   as a night owl tonight, riding the existing owl machinery.
// - Two dislike floors are deterministic, because the user named
//   them: めかぶ × わかめ (name-origin association) and らかしゃ ×
//   激辛 (the sweet tooth's opposite). The review can find more
//   dislikes on its own; it cannot talk its way out of these.
// - Strength floors from the item's own modifiers （〜倍， 濃縮， 激辛…)
//   raise the judged tier, so "100倍濃縮コーヒー" is extreme even if
//   the model undersells it.
type GiftStrength = "weak" | "normal" | "strong" | "extreme";
const STRENGTH_ORDER: GiftStrength[] = ["weak", "normal", "strong", "extreme"];
const STRENGTH_LABEL: Record<GiftStrength, string> = {
  weak: "薄い",
  normal: "普通",
  strong: "強い",
  extreme: "規格外",
};
// Per-tier effect clamps [min, max] for the judged deltas.
const TIER_CLAMPS: Record<GiftStrength, { hunger: [number, number]; energy: [number, number]; mood: [number, number] }> = {
  weak: { hunger: [0, 15], energy: [0, 8], mood: [-15, 10] },
  normal: { hunger: [0, 35], energy: [0, 10], mood: [-20, 18] },
  strong: { hunger: [0, 45], energy: [0, 35], mood: [-25, 24] },
  extreme: { hunger: [0, 60], energy: [0, 70], mood: [-30, 30] },
};
const TIER_ENERGY_CAP: Record<GiftStrength, number> = { weak: 90, normal: 90, strong: 95, extreme: 100 };

function strengthFloorOf(itemName: string): GiftStrength {
  let tier = 1; // normal
  const mult = itemName.match(/(\d+)\s*倍/);
  if (mult) {
    const n = Number(mult[1]);
    if (n >= 30) tier = 3;
    else if (n >= 5) tier = 2;
  }
  if (["濃縮", "高カフェイン", "激辛", "特大", "大量", "超濃厚", "鬼盛り", "メガ盛り", "大盛り"].some((k) => itemName.includes(k))) {
    tier = Math.max(tier, 2);
  }
  return STRENGTH_ORDER[tier] as GiftStrength;
}

// Deterministic dislikes: { match, reason } per resident. The review
// judges everything else; these two always land.
const DISLIKE_FLOORS: Record<ResidentId, { keywords: string[]; reason: string }[]> = {
  mekabu: [
    {
      keywords: ["わかめ", "ワカメ"],
      reason: "めかぶはワカメの根元（付け根）の部分の名前。自分の名前の由来そのものを渡されて、複雑な気持ちになってしまった",
    },
  ],
  mozuku: [],
  rakasha: [
    {
      keywords: ["激辛", "唐辛子", "とうがらし", "ハバネロ", "デスソース"],
      reason: "超甘党のらかしゃには辛すぎるものが苦手。甘いものの対極で、舌がびっくりしてしまった",
    },
  ],
  mitora: [],
  nox: [],
};

function dislikeFloorOf(itemName: string, characterId: ResidentId): string | null {
  for (const f of DISLIKE_FLOORS[characterId]) {
    if (f.keywords.some((k) => itemName.includes(k))) return f.reason;
  }
  return null;
}

// Tastes and name-origin associations the review judges by, beyond
// the keyword favourites: likes, dislikes, and the associations a
// resident's name carries.
const GIFT_TASTES: Record<ResidentId, string> = {
  mekabu:
    "好き: 工具・機械・分解できるもの。苦手: 自分の名前の由来であるワカメ（めかぶはワカメの根元部分）や海藻そのものを食べ物として渡されると、しょんぼりする。じっと待つだけの退屈なものも少し苦手。",
  mozuku:
    "好き: 工作材料・キット・作れるもの。苦手: 自分と同名の海藻「もずく」を食べ物として渡されると、ちょっと複雑な気持ちになる。壊れたもの・ぐちゃぐちゃなものは平気（直したくなる）。",
  rakasha:
    "好き: 本・ノート・お茶・甘いもの全般（超甘党）。苦手: 激辛など辛いもの全般、大きな音の出るもの、苦い薬。",
  mitora:
    "好き: 星・宇宙・謎・新しいもの。苦手: 退屈で変化のないもの、苦いもの。曇り空の日は星が見えず少し残念がる。",
  nox: "好き: 天秤・砂時計など左右や半分が釣り合うもの、白黒のもの。苦手: 極端に片方へ偏ったもの（片方だけ大きい・片方だけしかない等）。",
};

const GIFT_SPECIALS = [
  "nightowl", "share", "sleepy", "spicy", "size-big", "size-small",
  "smelly", "concert", "feast", "alarm", "reading", "seed", "fortune", "wear",
] as const;
type GiftSpecial = (typeof GIFT_SPECIALS)[number];
const SPECIAL_LABEL: Record<GiftSpecial, string> = {
  nightowl: "🌙 今夜は夜更かし確定",
  share: "🤲 みんなに波及",
  sleepy: "😴 眠くなる",
  spicy: "🌶 辛すぎる！",
  "size-big": "🔍 大きくなった！",
  "size-small": "🔎 小さくなった！",
  smelly: "👃 においが広がる",
  concert: "🎵 即席演奏会",
  feast: "🍽 みんなでごちそう",
  alarm: "⏰ 明日は早起き",
  reading: "📖 読書に没頭",
  seed: "🌱 種を植えた",
  fortune: "🔮 今日の運勢",
  wear: "🎽 身につけた",
};

const giftReviewSchema = z.object({
  category: z.enum(["meal", "sweet", "drink", "pretty", "thing", "material", "other"]),
  strength: z.enum(["weak", "normal", "strong", "extreme"]),
  verdict: z.enum(["liked", "neutral", "disliked"]),
  hunger: z.number().int().min(-10).max(60),
  energy: z.number().int().min(-10).max(70),
  mood: z.number().int().min(-35).max(35),
  specials: z.array(z.enum(GIFT_SPECIALS)).max(4),
  luck: z.number().int().min(-2).max(2),
  alsoLikes: z.array(z.string()).max(4),
  reason: z.string().max(90),
  reaction: z.string().max(120),
});
type GiftReview = z.infer<typeof giftReviewSchema>;

function seasonOf(localDate: string): string {
  const m = Number(localDate.slice(5, 7));
  if (m >= 3 && m <= 5) return "春";
  if (m >= 6 && m <= 8) return "夏";
  if (m >= 9 && m <= 11) return "秋";
  return "冬";
}

// The night a gift given at (localDate, localHour) belongs to: before
// 6am it is the night already running; from 6am on it is tonight.
function tonightKeyFor(localDate: string, localHour: number): string {
  return localHour < 6 ? nightKeyFor(localDate, localHour) : `n-${localDate}`;
}

// One judged review of a gift. Returns null on any failure — the
// caller then runs the legacy keyword path unchanged.
async function reviewGift(
  ctx: Ctx,
  args: {
    itemName: string;
    isFood: boolean;
    characterId: ResidentId;
    pre: { kind: GiftKind; energizing: boolean; favorite: boolean };
    me: ResidentRow;
    phase: Phase;
    weather: Weather;
    localDate: string;
  },
): Promise<GiftReview | null> {
  const { itemName, characterId } = args;
  try {
    // What the recipient remembers — a previously disliked gift of
    // the same kind should make this reaction brace a little; a
    // beloved one, brighten. Context for the judgment, not a rule.
    const memLines = await memoryLinesFor(getDb(ctx), characterId, ["sensei"]).catch(() => [] as string[]);
    const out = await ctx.inference.complete(
      [
        `登場キャラ:\n${personaBlock([characterId])}`,
        ...(memLines.length > 0
          ? [`${NAMES[characterId]}が覚えていること（反応の寄りにさりげなく反映してよい）:\n${memLines.map((l) => `・${l}`).join("\n")}`]
          : []),
        `受け取る子の好み・苦手・名前の由来:\n・${NAMES[characterId]}: ${GIFT_TASTES[characterId]}`,
        `他の住民の好み（alsoLikesの判断材料）:\n${RESIDENT_IDS.filter((id) => id !== characterId).map((id) => `・${NAMES[id]}（id: ${id}）: ${GIFT_TASTES[id]}`).join("\n")}`,
        `今の状態:\n${statLine(args.me)}\n時間帯: ${PHASE_LABEL[args.phase]}・天気: ${WEATHER_LABEL[args.weather]}・季節: ${seasonOf(args.localDate)}`,
        `庭を見守るせんせいが${NAMES[characterId]}に「${itemName}」を贈った（食べ物として渡された: ${args.isFood ? "はい" : "いいえ"}）。事前のキーワード判定では「${GIFT_KIND_META[args.pre.kind].label}」${args.pre.favorite ? "・好物の可能性あり" : ""}${args.pre.energizing ? "・覚醒系" : ""}だった。`,
        [
          "この贈り物を審査してください:",
          "- category: アイテムそのものの分類（meal ごはん / sweet 甘いもの / drink 飲み物 / pretty きれいなもの / thing 物 / material 建築資材 / other その他）。",
          "- strength: 薄い weak / 普通 normal / 強い strong / 規格外 extreme。「100倍濃縮」「激辛」「特大」「大量」「高カフェイン」のような極端な修飾があれば、それに見合う強さにすること。",
          "- hunger / energy / mood: 受け取った子への効果量（整数）。目安は普通の強さで meal は hunger 30 前後、sweet は mood 14 前後、drink は mood 10 前後（コーヒー等の覚醒系は energy 5 前後）。強さが上がれば増え、規格外なら枠を大きく超えてよい。苦手なものなら mood はマイナスにする。",
          "- verdict: その子の好み・苦手・名前や由来の連想から判定（liked / neutral / disliked）。名前の由来にまつわる連想（例: めかぶはワカメの根元部分→わかめは複雑、もずくは海藻の名前→同名の食べ物は複雑）は必ず拾うこと。disliked の場合はしょんぼりした反応になる。",
          "- specials: 当てはまる特殊効果を全部（なければ空）。nightowl=カフェイン等で今夜眠れなくなる / share=量や性質上みんなに分け合える / sleepy=ホットミルクやハーブティー等で眠くなる / spicy=辛すぎて水が欲しくなる / size-big・size-small=ファンタジー系で体が大きく・小さくなる / smelly=納豆やくさや等においが強い / concert=鈴や楽器など音の出るもの / feast=ホールケーキや鍋など大人数で食べる大きな共有食 / alarm=目覚まし時計など翌朝の起床に関わるもの / reading=本やマンガなど読み物 / seed=植物の種 / fortune=おみくじやフォーチュンクッキーなど運勢が決まるもの / wear=帽子やマントなど身につけるもの。",
          "- luck: fortune の場合のみ、その日の運勢を -2（凶）〜+2（大吉）で。それ以外は 0。",
          "- alsoLikes: このアイテム（におい・味・性質）を他の住民のうち好みそうな子の id を最大2人まで（いなければ空）。",
          "- reason: なぜその効果になったか、記録に残す短い理由（40字程度）。連想が理由なら、その連想を書くこと。",
          "- reaction: 受け取った子本人らしい口調の反応セリフ1行。disliked ならしょんぼり、liked なら嬉しそうに。季節や天気で効果が変わるもの（夏のかき氷は大喜び・冬は震える、雨の日の傘は感謝・晴れの日は微妙）は、その条件を効果と反応に反映すること。",
        ].join("\n"),
      ].join("\n\n"),
      {
        system:
          "あなたは小さな箱庭への贈り物を審査する目利きです。アイテムそのものと受け取る子の性格・好み・名前の由来を材料に、効果を公正に判定してください。日本語で答えてください。",
        schema: giftReviewSchema,
      },
    );
    return {
      ...out,
      alsoLikes: out.alsoLikes.filter((id) => (RESIDENT_IDS as readonly string[]).includes(id) && id !== characterId),
      specials: [...new Set(out.specials)],
      reaction: out.reaction.slice(0, 120),
      reason: out.reason.slice(0, 90),
    };
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ status fx
// The shared buff / debuff base. Definitions for the timed effects;
// day-scoped gift effects (luck / smelly / wearing / reading / size)
// and colds join the same presented view in statusFxView below.
const STATUS_FX_DEFS: Record<string, { label: string; emoji: string; tone: "buff" | "debuff" | "neutral" }> = {
  focus: { label: "集中", emoji: "🎯", tone: "buff" },
  inspiration: { label: "ひらめき", emoji: "💡", tone: "buff" },
  warm: { label: "あったか", emoji: "🧣", tone: "buff" },
  refreshed: { label: "スッキリ", emoji: "✨", tone: "buff" },
  fragrant: { label: "いい香り", emoji: "🌸", tone: "buff" },
  sleepy: { label: "眠気", emoji: "🥱", tone: "debuff" },
  tummy: { label: "お腹の不調", emoji: "😣", tone: "debuff" },
  sulky: { label: "しょんぼり", emoji: "😞", tone: "debuff" },
  grumpy: { label: "ぷんぷん", emoji: "💢", tone: "debuff" },
  crash: { label: "カフェイン切れ", emoji: "😩", tone: "debuff" },
  chilly: { label: "さむい", emoji: "🥶", tone: "debuff" },
};

type StatusFxOut = { key: string; label: string; tone: string; emoji: string; source: string };

// Grant (or refresh) a timed status effect: same key never stacks,
// it only extends.
function grantStatusFx(misc: MiscState, id: string, key: string, hours: number, source: string) {
  const def = STATUS_FX_DEFS[key];
  if (!def) return;
  const untilMs = Date.now() + hours * 3_600_000;
  const list = misc.statusFx[id] ?? [];
  const existing = list.find((e) => e.key === key);
  if (existing) {
    existing.untilMs = Math.max(existing.untilMs, untilMs);
    existing.source = source;
  } else {
    list.push({ key, label: def.label, tone: def.tone, emoji: def.emoji, untilMs, source });
  }
  misc.statusFx[id] = list;
}

function hasStatusFx(misc: MiscState, id: string, key: string): boolean {
  return (misc.statusFx[id] ?? []).some((e) => e.key === key && e.untilMs > Date.now());
}

function removeStatusFx(misc: MiscState, id: string, key: string) {
  if (misc.statusFx[id]) misc.statusFx[id] = misc.statusFx[id].filter((e) => e.key !== key);
}

// The unified "what's on this resident right now" view: timed
// effects + today's gift effects + a cold, one list for badges and
// the status panel.
function statusFxView(
  misc: MiscState,
  id: string,
  localDate: string,
  cold: boolean,
): StatusFxOut[] {
  const nowMs = Date.now();
  const out: StatusFxOut[] = (misc.statusFx[id] ?? [])
    .filter((e) => e.untilMs > nowMs)
    .map((e) => ({ key: e.key, label: e.label, tone: e.tone, emoji: e.emoji, source: e.source }));
  const fx = misc.fxDay === localDate ? misc.fx[id] : undefined;
  if (fx) {
    if (fx.luck) {
      out.push({
        key: "luck",
        label: fx.luck > 0 ? "幸運" : "不運",
        tone: fx.luck > 0 ? "buff" : "debuff",
        emoji: "🍀",
        source: "おみくじ等",
      });
    }
    if (fx.smellyItem) out.push({ key: "smelly", label: "くさい", tone: "neutral", emoji: "👃", source: fx.smellyItem });
    if (fx.wearing) out.push({ key: "wearing", label: "ごっこ", tone: "neutral", emoji: "🎽", source: fx.wearing });
    if (fx.readingUntil && fx.readingUntil > nowMs) {
      out.push({ key: "reading", label: "没頭", tone: "neutral", emoji: "📖", source: fx.readingItem ?? "本" });
    }
    if (fx.size) {
      out.push({
        key: "size",
        label: fx.size === "big" ? "大きくなった" : "小さくなった",
        tone: "neutral",
        emoji: fx.size === "big" ? "🔍" : "🔎",
        source: "ファンタジー系の贈り物",
      });
    }
  }
  if (cold) out.push({ key: "cold", label: "風邪気味", tone: "debuff", emoji: "🤧", source: "雨に濡れた夜" });
  return out;
}

// ------------------------------------------------------------ item box
// What each resident tends to find and bring back on their rounds —
// a tendency, not a rule: sometimes they bring something off-type.
const PICKUP_POOLS: Record<ResidentId, string[]> = {
  mekabu: ["面白い形の石", "ネジ", "小さな歯車", "曲がった釘", "金属の部品", "光る小石"],
  mozuku: ["工具の欠片", "色つきガラス片", "変な形の木の実", "毛糸の切れ端", "発明の種になりそうな部品", "丸い石"],
  rakasha: ["本の栞", "きれいな葉っぱ", "押し花にできそうな花", "甘い香りの木の実", "小さな貝殻", "真珠みたいな小石"],
  mitora: ["星型の石", "光る小石", "謎の欠片", "青い羽根", "白い小石", "面白い形の雲みたいな石"],
  nox: ["釣り餌に使えそうな木の実", "天秤に乗りそうな小石", "白い小石", "黒い小石", "木の実", "半分だけ白い石"],
};
const PICKUP_OFFTYPE = ["どんぐり", "まつぼっくり", "四つ葉のクローバー", "古いボタン", "ビー玉", "鳥の羽根", "小さなランタン", "クッション"];

// One-off travelers who sometimes stop by the garden (guests, never
// residents) and the souvenirs they leave in the item box.
const TRAVELERS: { name: string; gifts: string[] }[] = [
  { name: "行商人のタビ", gifts: ["遠い町の飴", "真鍮の鈴", "旅の地図の切れ端"] },
  { name: "吟遊詩人のルル", gifts: ["小さなハーモニカ", "詩集の切れ端", "鳥の羽根ペン"] },
  { name: "山歩きの老人ボン", gifts: ["山の木の実", "温泉の素", "手編みのマフラー"] },
  { name: "船乗りのミオ", gifts: ["遠い港の砂", "大きな貝殻", "船の形の小瓶"] },
];

// Fictional constellations a star-watcher may "find" on a clear
// night; they collect in the constellation notebook.
const CONSTELLATION_NAMES = [
  "ねじまき座", "ティーカップ座", "おやすみ帽子座", "小さなランタン座", "まんまるパン座",
  "糸巻き座", "紙飛行機座", "猫の足あと座", "三日月はしご座", "星屑ポット座",
];

type ItemBoxRow = typeof schema.itemBox.$inferSelect;

async function itemBoxAdd(
  db: Db,
  itemName: string,
  opts: { isFood?: boolean; foundBy?: string; foundWhere?: string } = {},
): Promise<void> {
  const rows = await db.select().from(schema.itemBox);
  const existing = rows.find((r) => r.itemName === itemName);
  if (existing) {
    await db.update(schema.itemBox)
      .set({ qty: existing.qty + 1 })
      .where(eq(schema.itemBox.id, existing.id));
  } else {
    await db.insert(schema.itemBox).values({
      itemName,
      qty: 1,
      isFood: opts.isFood ? 1 : 0,
      foundBy: opts.foundBy ?? "",
      foundWhere: opts.foundWhere ?? "",
    });
  }
}

// Take one of an item out of the box; returns the row taken (with
// its provenance) or null when the box has none.
async function itemBoxTake(db: Db, itemName: string): Promise<ItemBoxRow | null> {
  const rows = await db.select().from(schema.itemBox);
  const row = rows.find((r) => r.itemName === itemName && r.qty > 0);
  if (!row) return null;
  if (row.qty <= 1) {
    await db.delete(schema.itemBox).where(eq(schema.itemBox.id, row.id));
  } else {
    await db.update(schema.itemBox).set({ qty: row.qty - 1 }).where(eq(schema.itemBox.id, row.id));
  }
  return row;
}

async function pantryTakeOne(db: Db, itemName: string): Promise<boolean> {
  const rows = await db.select().from(schema.pantry);
  const row = rows.find((r) => r.itemName === itemName && r.qty > 0);
  if (!row) return false;
  if (row.qty <= 1) {
    await db.delete(schema.pantry).where(eq(schema.pantry.id, row.id));
  } else {
    await db.update(schema.pantry).set({ qty: row.qty - 1 }).where(eq(schema.pantry.id, row.id));
  }
  return true;
}

const GIFT_STAT_META = {
  hunger: { icon: "🍙", label: "お腹" },
  energy: { icon: "⚡", label: "元気" },
  mood: { icon: "💗", label: "機嫌" },
  bond: { icon: "🌸", label: "なつき" },
} as const;
type GiftStat = keyof typeof GIFT_STAT_META;

const CHEER_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "おう！応援ありがと！ぼく、もっと頑張るよ！",
  mozuku: "応援ありがとー！もづく、やる気出てきたー！",
  rakasha: "応援、ありがとうございます。少しずつ、形にしていきますね。",
  mitora: "ありがとう！完成したら何ができるか、楽しみにしてて！",
  nox: "応援は力になる。…ありがとう。静かに、着実に進める。",
};

// ------------------------------------------------------------ locations
// Every resident has a whereabouts: "indoor" (inside the house),
// "tent" (inside the tent — the shelter before the house exists) or
// "outdoor" (in the garden). Sleepers are indoors in bed by default — the
// night roll occasionally leaves one or two sleeping outside (see
// OUTDOOR_SLEEP_WEIGHT). Before the house exists, wet-night sleepers are
// in the tent instead of lying out in the rain, and the tent scene shows
// them there. Night owls are placed by their activity (star-
// gazing outside, a secret snack at the indoor kitchen…). Awake residents
// are placed by a deterministic hash of (date, 2-hour block, id) biased
// by phase and weather — rain and evenings pull everyone inside — so the
// split is stable within a block and never flickers between reads.
// A night's rolled sleeping place: a bed indoors, the tent, or outside.
type SleepSpot = "indoor" | "tent" | "outdoor";
const OWL_SPOTS: Record<ResidentId, "indoor" | "outdoor"> = {
  mekabu: "outdoor", // 道具手入れは作業台で
  mozuku: "indoor", // こっそり作業は家の中
  rakasha: "indoor", // 夜おやつは台所
  mitora: "outdoor", // 星見
  nox: "outdoor", // 月見
};
const OUTDOOR_SLEEP_WEIGHT: Record<ResidentId, number> = {
  mekabu: 0.2,
  mozuku: 0.2,
  rakasha: 0.08,
  mitora: 0.4,
  nox: 0.12,
};

// ------------------------------------------------------------ colds
// The one gap in the weather gate: someone fell asleep outside on a
// clear night and the weather (or a debug override) turned wet while
// they slept. The tick moves them under a roof right away and records
// them here as "caught"; the next morning each caught resident has a
// modest chance of waking with a cold. A cold lasts the rest of that
// day (energy recovers slowly), never blocks events, and clears on its
// own the next day — being petted / hugged or eating warm food counts
// as care and two care actions cure it early.
interface HealthState {
  caughtKey: string; // nightKey the caught ids belong to
  caughtIds: string[]; // slept outside when the rain/snow arrived
  rolledDay: string; // localDate the morning cold roll already ran for
  coldDay: string; // localDate the current coldIds apply to
  coldIds: string[];
  care: Record<string, number>; // care actions received per cold resident today
}

function parseHealth(text: string | null | undefined): HealthState {
  const raw = parseJson<Partial<HealthState> | null>(text ?? "null", null) ?? {};
  return {
    caughtKey: typeof raw.caughtKey === "string" ? raw.caughtKey : "",
    caughtIds: Array.isArray(raw.caughtIds) ? raw.caughtIds.filter((x): x is string => typeof x === "string") : [],
    rolledDay: typeof raw.rolledDay === "string" ? raw.rolledDay : "",
    coldDay: typeof raw.coldDay === "string" ? raw.coldDay : "",
    coldIds: Array.isArray(raw.coldIds) ? raw.coldIds.filter((x): x is string => typeof x === "string") : [],
    care: raw.care && typeof raw.care === "object" ? (raw.care as Record<string, number>) : {},
  };
}

// ------------------------------------------------------------ misc state
// Small cross-cutting counters/flags that don't deserve their own
// columns: the fishing no-catch streak (rescue timer), the previous
// tick's effective weather (rainbow transition detection), the day the
// rainbow already appeared, and the day the wake-up greeting ran.
interface MiscState {
  fishMisses: number; // consecutive no-catch fishing events
  prevWeather: string; // effective weather seen on the previous tick ("" = none yet)
  rainbowDay: string; // localDate a rainbow already appeared (once per day max)
  // World-prompt weather （せんせいのひとこと）: a sky wished for in a
  // world prompt, in force for that localDate only — the next day the
  // daily roll decides again. A separate system from the debug
  // override: effective weather priority is debug override >
  // world-prompt weather > daily roll.
  promptWeather: { weather: string; day: string } | null;
  wakeDay: string; // localDate the morning wake-up greeting already ran
  // Companion visits （相棒）: which partner is visiting and until when
  // (epoch ms). visitorPlayed marks that this visit's play moment fired.
  visitorKind: string; // "" | "cat" （くろねこ） | "bot" （つくろボット）
  visitorUntil: number; // epoch ms the visit ends
  visitorPlayed: boolean;
  // Shooting star: starPending is the epoch ms a star falls tonight
  // (rolled at the night roll); starNight is the nightKey it fired for.
  starPending: number;
  starNight: string;
  // Afternoon nap: who is napping and until when (epoch ms), once a day.
  napDay: string;
  napIds: string[];
  napUntil: number;
  // Startled awake （びっくり覚醒）: real-time spans during which a
  // sleeping resident has actually been woken by a big world event
  // (a せんせいのひとこと earthquake-class prompt). While a span is
  // live the resident is awake everywhere at once — the scene state,
  // event casting and the energy apportionment (the span bills as
  // awake time, not sleep) — and when it lapses they drift back to
  // sleep on their own. Dialogue and narration must never claim a
  // resident woke up unless a span was actually recorded for them.
  startled: { id: string; fromMs: number; untilMs: number }[];
  // Outings （おでかけ）: spans during which a resident is out of
  // the tent / house on an activity that actually fired (gathering,
  // exploring, building…). While a span is live the resident's
  // place is outdoors everywhere at once — scene placement, event
  // casting, the world-prompt reaction — so a diary that says they
  // went out and the figure standing in the garden agree. Recorded
  // from the participants of outdoor events when they fire.
  outings: { id: string; untilMs: number }[];
  // Work jobs （作業）: a gathering job せんせい asked for through a
  // world prompt （伐採・採集・洞窟探検・釣り・探検）. Asking starts
  // the job; the haul — materials, pantry food, finds — and the
  // job's own diary entry exist only once the work has actually
  // been done, when a tick at or after dueAt runs the event for
  // real (see the completion step in runTick). One job at a time:
  // while one is pending, another gathering prompt finds the crew
  // already out working. crew is who set out (the finishing event
  // re-casts by the usual rules, as any outing does).
  workJob: WorkJob | null;
  // Thrown outside （外へ放り投げ）: spans during which a resident
  // せんせい carried out of the tent / house and tossed (or gently
  // set down) into the garden stays outdoors — scene placement,
  // event casting and the chill judgement all agree, exactly like
  // an outing span, except this one also beats the wet-day shelter
  // split (a resident put outside on purpose does not instantly
  // drift back in). Night / morning sleepers are moved through
  // sleepSpots instead (see touchCharacter); this span covers the
  // awake, the owls and the nappers.
  thrownOut: { id: string; untilMs: number }[];
  // One-time repair stamp for the pre-house tent-sleep fix: nights
  // rolled before the fix put every sleeper "outdoor" on clear
  // nights even though the tent / lean-to stood and the night's
  // diary entry said everyone went inside. The first night tick
  // after the fix moves the current night's already-rolled outdoor
  // sleepers into the tent and stamps this true (see runTick).
  tentSleepRepairDone: boolean;
  // Wet-nap rescue: a napper a friend has carried in out of the
  // rain/snow (see the rescue block in runTick). While a span is
  // live their place is the indoor sleeping spot, even if the
  // outing that took them outside is still running.
  napShelter: { id: string; untilMs: number }[];
  // Cold exposure （🥶 さむい）: minutes spent awake outdoors in
  // cold conditions (snow, rain — wet cold — or a winter day) on
  // chillDay. Crossing the grant threshold applies the chilly
  // status; a heavy day (or going to bed still chilly) joins the
  // existing morning cold roll — one path to a cold, never two.
  chillDay: string;
  chillMins: Record<string, number>;
  // Collapses （気絶）: spans during which a resident whose energy
  // sat at 0 too long is asleep where they fell (see CollapseSpan).
  // A span is removed once a tick has observed its end — or the
  // resident's recovery past COLLAPSE_WAKE_ENERGY (the decay
  // apportionment bills it as sleep up to that tick) — which arms
  // the post-wake grace window. collapseZeroSince is the sustained-zero
  // countdown per resident. There is deliberately no once-a-day stamp:
  // せんせい asked for it to go (2026-12-04) — the post-wake grace and
  // the garden-wide spacing gate are the anti-loop guards.
  collapses: CollapseSpan[];
  collapseZeroSince: Record<string, number>; // id -> epoch ms energy first hit 0 while awake
  collapseGraceUntil: Record<string, number>; // id -> epoch ms: no new collapse before this
  collapseLastAt: number; // epoch ms of the most recent fall, garden-wide (spacing guard)
  // Puddles after the rain: visible until puddleUntil (epoch ms); the
  // puddle-play moment fires at most once per clearing (puddleFiredAt).
  puddleUntil: number;
  puddleFiredAt: number;
  // The viewer's wall-clock offset (wall time = epoch + shift), learned
  // from real viewer ticks. Caller-less ticks (the daily cron) rebuild
  // the viewer's local time from this instead of inventing a clock —
  // a fabricated clock makes the decay apportionment bill the small
  // hours of the night as awake time and eats the sleep recovery.
  wallShiftMs: number | null;
  // Dreams （夢）: the dreams rolled for the current / most recent
  // night (dreamNight is that night's nightKey). Each entry is one
  // dream: one dreamer, or two for a shared dream （同じ夢）. The
  // morning follow-ups (the dream retold over breakfast, the
  // nightmare's mood dip + a worried friend) are tracked per entry so
  // they fire at most once and only face-to-face.
  dreamNight: string;
  dreams: DreamEntry[];
  // Letters （お手紙）: letters residents wrote to せんせい. A reply
  // raises the writer's bond; the writer's reaction to a reply can
  // fire as a small event the next day (reacted flag).
  letterDay: string; // localDate a letter was last written (once a day max)
  letters: LetterEntry[];
  // Lost items （落とし物）: on some mornings something glitters at a
  // random garden spot until a resident finds it (or せんせい picks
  // it up). lostDay is the localDate the spawn roll last ran.
  lostDay: string;
  lostItem: LostItemState | null;
  // Seasonal events （季節の行事）: once-a-day roll stamp.
  seasonalDay: string;
  // Garden creatures （庭のいきもの）: a small non-resident visitor
  // (butterfly / bird / pond frog) and when it leaves.
  creatureKind: string; // "" | "butterfly" | "bird" | "frog"
  creatureUntil: number;
  creatureReacted: boolean;
  // Exchange diary （交換日記）: localDate the last entry was written.
  diaryDay: string;
  // Promises （約束）: pairs who promised to do something together
  // tomorrow, and how it turned out.
  promiseDay: string; // localDate a promise was last born (once a day max)
  promises: PromiseEntry[];
  // Gift review effects （贈り物の審査）: state left behind by a judged
  // gift. fxDay/fx hold the SAME-DAY effects per resident (display
  // size, a smelly item others keep away from, a worn item, today's
  // luck, an absorbing book, a sleepy-drink nap invitation).
  // fxTonight steers tonight's sleep roll (forced owls from a strong
  // energizer, guaranteed sleepers from a sleepy drink); fxMorning
  // lands the next-morning consequences (deep-sleep mood bonus,
  // possible spicy stomach trouble); fxAlarm pulls one morning's
  // wake-up earlier; fxPlanted is a gifted seed growing by the farm.
  fxDay: string;
  fx: Record<string, ResidentFx>;
  fxTonight: { night: string; owlIds: string[]; sleepIds: string[] };
  fxMorning: { day: string; sleepyIds: string[]; spicyIds: string[]; applied: boolean };
  fxAlarm: { day: string; ids: string[] };
  fxPlanted: { name: string; plantedDay: string } | null;
  // Buff / debuff base （状態効果）: timed status effects per resident,
  // granted by judged gifts, events and the weather chains. Same-key
  // effects refresh instead of stacking; expiry is noted in the
  // diary. Day-scoped gift effects above (luck, smelly, wearing…)
  // are presented through the same unified status view.
  statusFx: Record<string, StatusFxEntry[]>;
  // Rough-handling streak （積み重ね）: how many times せんせい has
  // dropped / swung / dunked this resident inside a rolling window,
  // and when the last one landed. The grievance escalates by tier in
  // touchCharacter (bigger mood cost, crosser lines, and a ぷんぷん
  // status at the top tier); kind touches talk the count back down
  // one level at a time, and the window lapsing resets it. A rough
  // touch reaching tier 2+ also sets off a sulk tantrum there; a
  // rampage vents the count one level on the spot (see the tantrum
  // block), a stomp leaves it standing.
  roughStreak: Record<string, { count: number; lastMs: number }>;
  // Big crying （大泣き）: live spans of a resident whose mood hit
  // rock bottom and who broke down sobbing where they stood (see
  // CrySpan), plus the per-resident cooldown after a fit ends —
  // 30 minutes in which the tears do not start again, however low
  // the mood sinks. There is deliberately NO daily cap (せんせい
  // asked for it that way: some days are just like that).
  crySpans: CrySpan[];
  cryCooldownUntil: Record<string, number>; // id -> epoch ms
  owlDebuffDay: string; // localDate the post-night-owl 眠気 was applied
  // Item box （持ち物箱）: the shared stock of things residents found
  // and brought back. Gifts are drawn from here (and the pantry);
  // provenance (who found it, where) travels with the row.
  itemBoxDay: string; // localDate the pickup roll last ran (chain guard)
  peerGiftDay: string; // localDate peer gifts last happened
  peerGiftCount: number; // peer gifts already given that day (max 2)
  deliveryDay: string; // localDate せんせい last used the お届け物 route
  // Skills （特技）: experience per resident per skill, earned only by
  // doing (fishing / cooking / building / observing). Levels derive
  // from xp; nothing writes levels directly.
  skills: Record<string, Record<string, number>>;
  // Traveler & shop days (once-a-day stamps).
  travelerDay: string;
  shopDay: string;
  birthdayDay: string; // localDate a birthday celebration already fired
  // おねだりクエスト: one resident asking for one specific item.
  quest: { id: string; itemName: string; day: string; dueDay: string } | null;
  // 昨日の庭ダイジェスト: short generated readings of past days.
  digests: { day: string; title: string; body: string }[];
  digestDay: string; // latest localDate a digest was generated for
  digestEntryId: number; // world_log id the digests have covered up to
  // Field guides （図鑑）: creatures that visited, items ever found.
  creatureBook: Record<string, { count: number; firstDay: string; lastDay: string }>;
  pickupBook: Record<string, { count: number; finders: string[]; firstDay: string }>;
  // 星座ノート: fictional constellations found on clear nights.
  constellations: { name: string; by: string; day: string; note: string }[];
  // Interior furnishing levels （備品レベル）: tent / house interiors
  // start minimal and gain furnishings through the world's item
  // flow. -1 = not yet derived from the build stage.
  furnish: { tent: number; house: number };
  // Visitor inference meter （来訪者の生成回数）: how many inference
  // calls ticks driven by non-owner viewers started today, per viewer
  // key (see VISITOR_INFERENCE_DAILY_CAP). day is the server UTC date
  // the counts belong to; a new day starts from empty counts.
  visitorInference: { day: string; counts: Record<string, number> };
}

// One collapse （気絶）: a resident who ran out of energy fell
// asleep where they stood. The span bills as sleep in the decay
// apportionment. A same-place friend with energy to spare may carry
// them to a bed spot (carriedBy / carriedSpot) — an act of 助け合い
// recorded in the diary under its own kind, never as a night sleep.
// One big-crying fit （大泣き）: the resident sits down where they
// are and sobs (the cry atlas row) until the span runs out — sooner
// when a friend is with them, longer alone. comforterId is the
// same-place friend who came to comfort them ("" = nobody was
// there); line is the wail the scene bubble shows.
interface CrySpan {
  id: string;
  fromMs: number;
  untilMs: number;
  comforterId: string; // resident id | "" (cries alone)
  line: string;
}

interface CollapseSpan {
  id: string;
  fromMs: number;
  untilMs: number;
  spot: string; // SleepSpot where they fell
  carriedBy: string; // rescuer id, "" = nobody carried them
  carriedSpot: string; // SleepSpot they were carried to ("" until carried)
}

// One timed buff / debuff on a resident.
interface StatusFxEntry {
  key: string; // focus | inspiration | warm | refreshed | fragrant | sleepy | tummy | sulky | crash …
  label: string;
  tone: "buff" | "debuff" | "neutral";
  emoji: string;
  untilMs: number; // epoch ms the effect expires
  source: string; // what granted it (item / event name)
}

// Same-day per-resident effects left by a judged gift (see MiscState).
interface ResidentFx {
  size?: "big" | "small"; // fantasy food: sprite scale for the day
  smellyItem?: string; // item name others keep their distance from
  smellyFans?: string[]; // resident ids who don't mind the smell
  wearing?: string; // item name worn today （ごっこ状態）
  luck?: number; // -2..+2 fortune for the day (fishing etc. lean on it)
  sleepyNap?: boolean; // a sleepy drink invites an afternoon nap today
  readingUntil?: number; // epoch ms: absorbed in a book until then
  readingItem?: string; // the book being read (for the diary impression)
  readingDone?: boolean; // the post-reading diary impression already rolled
  crashAt?: number; // epoch ms an extreme energizer's rebound lands
  crashDone?: boolean; // the caffeine crash already landed
}

interface LetterEntry {
  id: number;
  from: string; // resident id of the writer
  title: string;
  body: string;
  day: string; // localDate written
  reply: string; // せんせい's reply ("" = not yet)
  replyDay: string;
  reacted: boolean; // the writer's next-day reaction event has fired
}

interface LostItemState {
  itemName: string;
  category: "part" | "food" | "trinket";
  ownerId: string; // for parts: whose part it is ("" otherwise)
  spot: string; // garden spot key the item glitters at
  day: string;
}

interface PromiseEntry {
  a: string;
  b: string;
  activity: string; // fishing | cooking | stargazing | farm | play
  activityLabel: string;
  madeDay: string; // localDate the promise was made
  dueDay: string; // localDate it should happen (the next day)
  status: "pending" | "kept" | "forgotten";
}

// One gathering job in progress (see MiscState.workJob).
interface WorkJob {
  kind: string; // forceKind: logging | forage | cave | fishing | explore
  label: string; // the activity label せんせい asked for （伐採・採集…)
  crew: string[]; // resident ids who set out to work
  startedAt: number; // epoch ms the job was asked for
  dueAt: number; // epoch ms the work is done (the haul lands then, not before)
  natural: boolean; // fishing: roll at natural odds, as a prompted trip does
}

interface DreamEntry {
  ids: string[]; // dreamer(s): 1 = solo dream, 2 = shared dream
  shared: boolean;
  nightmare: boolean;
  title: string; // the diary title of the dream entry (for the client's dream card)
  narration: string; // what the dream was (the diary narration)
  entryId: number; // world_log id of the kind "dream" entry
  talkRolled: boolean; // the "will they tell it in the morning" coin has been flipped
  willTell: boolean;
  told: boolean; // the morning retelling has fired (or been given up on)
  moodApplied: boolean; // a nightmare's next-morning mood dip has been applied
  comforted: boolean; // the nightmare comfort moment has fired (or had nobody to fire with)
}

function parseMisc(text: string | null | undefined): MiscState {
  const raw = parseJson<Partial<MiscState> | null>(text ?? "null", null) ?? {};
  return {
    fishMisses: typeof raw.fishMisses === "number" && raw.fishMisses > 0 ? Math.floor(raw.fishMisses) : 0,
    prevWeather: typeof raw.prevWeather === "string" ? raw.prevWeather : "",
    rainbowDay: typeof raw.rainbowDay === "string" ? raw.rainbowDay : "",
    wakeDay: typeof raw.wakeDay === "string" ? raw.wakeDay : "",
    visitorKind: raw.visitorKind === "cat" || raw.visitorKind === "bot" ? raw.visitorKind : "",
    visitorUntil: typeof raw.visitorUntil === "number" && raw.visitorUntil > 0 ? raw.visitorUntil : 0,
    visitorPlayed: raw.visitorPlayed === true,
    starPending: typeof raw.starPending === "number" && raw.starPending > 0 ? raw.starPending : 0,
    starNight: typeof raw.starNight === "string" ? raw.starNight : "",
    napDay: typeof raw.napDay === "string" ? raw.napDay : "",
    napIds: Array.isArray(raw.napIds) ? raw.napIds.filter((x): x is string => typeof x === "string") : [],
    napUntil: typeof raw.napUntil === "number" && raw.napUntil > 0 ? raw.napUntil : 0,
    startled: Array.isArray(raw.startled)
      ? raw.startled
          .filter(
            (s): s is { id: string; fromMs: number; untilMs: number } =>
              !!s &&
              typeof s === "object" &&
              typeof (s as { id: unknown }).id === "string" &&
              (RESIDENT_IDS as readonly string[]).includes((s as { id: string }).id) &&
              typeof (s as { fromMs: unknown }).fromMs === "number" &&
              typeof (s as { untilMs: unknown }).untilMs === "number" &&
              (s as { untilMs: number }).untilMs > (s as { fromMs: number }).fromMs,
          )
          .slice(-10)
      : [],
    outings: Array.isArray(raw.outings)
      ? raw.outings
          .filter(
            (o): o is { id: string; untilMs: number } =>
              !!o &&
              typeof o === "object" &&
              typeof (o as { id: unknown }).id === "string" &&
              (RESIDENT_IDS as readonly string[]).includes((o as { id: string }).id) &&
              typeof (o as { untilMs: unknown }).untilMs === "number",
          )
          .slice(-10)
      : [],
    tentSleepRepairDone: raw.tentSleepRepairDone === true,
    thrownOut: Array.isArray(raw.thrownOut)
      ? raw.thrownOut
          .filter(
            (o): o is { id: string; untilMs: number } =>
              !!o &&
              typeof o === "object" &&
              typeof (o as { id: unknown }).id === "string" &&
              (RESIDENT_IDS as readonly string[]).includes((o as { id: string }).id) &&
              typeof (o as { untilMs: unknown }).untilMs === "number",
          )
          .slice(-10)
      : [],
    napShelter: Array.isArray(raw.napShelter)
      ? raw.napShelter
          .filter(
            (o): o is { id: string; untilMs: number } =>
              !!o &&
              typeof o === "object" &&
              typeof (o as { id: unknown }).id === "string" &&
              (RESIDENT_IDS as readonly string[]).includes((o as { id: string }).id) &&
              typeof (o as { untilMs: unknown }).untilMs === "number",
          )
          .slice(-10)
      : [],
    chillDay: typeof raw.chillDay === "string" ? raw.chillDay : "",
    chillMins:
      raw.chillMins && typeof raw.chillMins === "object"
        ? Object.fromEntries(
            Object.entries(raw.chillMins as Record<string, unknown>).filter(
              (e): e is [string, number] => typeof e[1] === "number" && e[1] > 0,
            ),
          )
        : {},
    collapses: Array.isArray(raw.collapses)
      ? raw.collapses
          .filter(
            (c): c is CollapseSpan =>
              !!c &&
              typeof c === "object" &&
              typeof (c as CollapseSpan).id === "string" &&
              (RESIDENT_IDS as readonly string[]).includes((c as CollapseSpan).id) &&
              typeof (c as CollapseSpan).fromMs === "number" &&
              typeof (c as CollapseSpan).untilMs === "number" &&
              (c as CollapseSpan).untilMs > (c as CollapseSpan).fromMs,
          )
          .map((c) => ({
            id: c.id,
            fromMs: c.fromMs,
            untilMs: c.untilMs,
            spot: typeof c.spot === "string" ? c.spot : "outdoor",
            carriedBy: typeof c.carriedBy === "string" ? c.carriedBy : "",
            carriedSpot: typeof c.carriedSpot === "string" ? c.carriedSpot : "",
          }))
          .slice(-10)
      : [],
    collapseZeroSince:
      raw.collapseZeroSince && typeof raw.collapseZeroSince === "object"
        ? Object.fromEntries(
            Object.entries(raw.collapseZeroSince).filter(
              ([k, v]) => (RESIDENT_IDS as readonly string[]).includes(k) && typeof v === "number" && (v as number) > 0,
            ),
          )
        : {},
    collapseGraceUntil:
      raw.collapseGraceUntil && typeof raw.collapseGraceUntil === "object"
        ? Object.fromEntries(
            Object.entries(raw.collapseGraceUntil).filter(
              ([k, v]) => (RESIDENT_IDS as readonly string[]).includes(k) && typeof v === "number" && (v as number) > 0,
            ),
          )
        : {},
    collapseLastAt: typeof raw.collapseLastAt === "number" && raw.collapseLastAt > 0 ? raw.collapseLastAt : 0,
    puddleUntil: typeof raw.puddleUntil === "number" && raw.puddleUntil > 0 ? raw.puddleUntil : 0,
    puddleFiredAt: typeof raw.puddleFiredAt === "number" && raw.puddleFiredAt > 0 ? raw.puddleFiredAt : 0,
    wallShiftMs: typeof raw.wallShiftMs === "number" && Number.isFinite(raw.wallShiftMs) ? raw.wallShiftMs : null,
    dreamNight: typeof raw.dreamNight === "string" ? raw.dreamNight : "",
    dreams: Array.isArray(raw.dreams)
      ? raw.dreams
          .filter((d): d is DreamEntry => !!d && typeof d === "object" && Array.isArray((d as DreamEntry).ids))
          .map((d) => ({
            ids: d.ids.filter((x): x is string => typeof x === "string" && (RESIDENT_IDS as readonly string[]).includes(x)).slice(0, 2),
            shared: d.shared === true,
            nightmare: d.nightmare === true,
            title: typeof d.title === "string" ? d.title : "",
            narration: typeof d.narration === "string" ? d.narration : "",
            entryId: typeof d.entryId === "number" ? d.entryId : 0,
            talkRolled: d.talkRolled === true,
            willTell: d.willTell === true,
            told: d.told === true,
            moodApplied: d.moodApplied === true,
            comforted: d.comforted === true,
          }))
          .filter((d) => d.ids.length > 0)
      : [],
    letterDay: typeof raw.letterDay === "string" ? raw.letterDay : "",
    letters: Array.isArray(raw.letters)
      ? raw.letters
          .filter((l): l is LetterEntry => !!l && typeof l === "object" && typeof (l as LetterEntry).from === "string")
          .map((l) => ({
            id: typeof l.id === "number" ? l.id : 0,
            from: l.from,
            title: typeof l.title === "string" ? l.title : "お手紙",
            body: typeof l.body === "string" ? l.body : "",
            day: typeof l.day === "string" ? l.day : "",
            reply: typeof l.reply === "string" ? l.reply : "",
            replyDay: typeof l.replyDay === "string" ? l.replyDay : "",
            reacted: l.reacted === true,
          }))
          .slice(-30)
      : [],
    lostDay: typeof raw.lostDay === "string" ? raw.lostDay : "",
    lostItem:
      raw.lostItem && typeof raw.lostItem === "object" && typeof (raw.lostItem as LostItemState).itemName === "string"
        ? {
            itemName: (raw.lostItem as LostItemState).itemName,
            category: (raw.lostItem as LostItemState).category === "part" || (raw.lostItem as LostItemState).category === "food" ? (raw.lostItem as LostItemState).category : "trinket",
            ownerId: typeof (raw.lostItem as LostItemState).ownerId === "string" ? (raw.lostItem as LostItemState).ownerId : "",
            spot: typeof (raw.lostItem as LostItemState).spot === "string" ? (raw.lostItem as LostItemState).spot : "plaza",
            day: typeof (raw.lostItem as LostItemState).day === "string" ? (raw.lostItem as LostItemState).day : "",
          }
        : null,
    seasonalDay: typeof raw.seasonalDay === "string" ? raw.seasonalDay : "",
    creatureKind: raw.creatureKind === "butterfly" || raw.creatureKind === "bird" || raw.creatureKind === "frog" ? raw.creatureKind : "",
    creatureUntil: typeof raw.creatureUntil === "number" && raw.creatureUntil > 0 ? raw.creatureUntil : 0,
    creatureReacted: raw.creatureReacted === true,
    diaryDay: typeof raw.diaryDay === "string" ? raw.diaryDay : "",
    promiseDay: typeof raw.promiseDay === "string" ? raw.promiseDay : "",
    promises: Array.isArray(raw.promises)
      ? raw.promises
          .filter((p): p is PromiseEntry => !!p && typeof p === "object" && typeof (p as PromiseEntry).a === "string" && typeof (p as PromiseEntry).b === "string")
          .map((p): PromiseEntry => ({
            a: p.a,
            b: p.b,
            activity: typeof p.activity === "string" ? p.activity : "play",
            activityLabel: typeof p.activityLabel === "string" ? p.activityLabel : "いっしょに遊ぶ",
            madeDay: typeof p.madeDay === "string" ? p.madeDay : "",
            dueDay: typeof p.dueDay === "string" ? p.dueDay : "",
            status: p.status === "kept" || p.status === "forgotten" ? p.status : "pending",
          }))
          .slice(-12)
      : [],
    fxDay: typeof raw.fxDay === "string" ? raw.fxDay : "",
    fx:
      raw.fx && typeof raw.fx === "object"
        ? Object.fromEntries(
            Object.entries(raw.fx as Record<string, ResidentFx>)
              .filter(([id, v]) => (RESIDENT_IDS as readonly string[]).includes(id) && v && typeof v === "object")
              .map(([id, v]) => [
                id,
                {
                  ...(v.size === "big" || v.size === "small" ? { size: v.size } : {}),
                  ...(typeof v.smellyItem === "string" ? { smellyItem: v.smellyItem } : {}),
                  ...(Array.isArray(v.smellyFans)
                    ? { smellyFans: v.smellyFans.filter((x): x is string => typeof x === "string") }
                    : {}),
                  ...(typeof v.wearing === "string" ? { wearing: v.wearing } : {}),
                  ...(typeof v.luck === "number" && Number.isFinite(v.luck)
                    ? { luck: Math.max(-2, Math.min(2, Math.round(v.luck))) }
                    : {}),
                  ...(v.sleepyNap === true ? { sleepyNap: true } : {}),
                  ...(typeof v.readingUntil === "number" && v.readingUntil > 0
                    ? { readingUntil: v.readingUntil }
                    : {}),
                  ...(typeof v.readingItem === "string" ? { readingItem: v.readingItem } : {}),
                  ...(v.readingDone === true ? { readingDone: true } : {}),
                  ...(typeof v.crashAt === "number" && v.crashAt > 0 ? { crashAt: v.crashAt } : {}),
                  ...(v.crashDone === true ? { crashDone: true } : {}),
                } satisfies ResidentFx,
              ]),
          )
        : {},
    fxTonight:
      raw.fxTonight && typeof raw.fxTonight === "object"
        ? {
            night: typeof raw.fxTonight.night === "string" ? raw.fxTonight.night : "",
            owlIds: Array.isArray(raw.fxTonight.owlIds)
              ? raw.fxTonight.owlIds.filter((x): x is string => typeof x === "string")
              : [],
            sleepIds: Array.isArray(raw.fxTonight.sleepIds)
              ? raw.fxTonight.sleepIds.filter((x): x is string => typeof x === "string")
              : [],
          }
        : { night: "", owlIds: [], sleepIds: [] },
    fxMorning:
      raw.fxMorning && typeof raw.fxMorning === "object"
        ? {
            day: typeof raw.fxMorning.day === "string" ? raw.fxMorning.day : "",
            sleepyIds: Array.isArray(raw.fxMorning.sleepyIds)
              ? raw.fxMorning.sleepyIds.filter((x): x is string => typeof x === "string")
              : [],
            spicyIds: Array.isArray(raw.fxMorning.spicyIds)
              ? raw.fxMorning.spicyIds.filter((x): x is string => typeof x === "string")
              : [],
            applied: raw.fxMorning.applied === true,
          }
        : { day: "", sleepyIds: [], spicyIds: [], applied: false },
    fxAlarm:
      raw.fxAlarm && typeof raw.fxAlarm === "object"
        ? {
            day: typeof raw.fxAlarm.day === "string" ? raw.fxAlarm.day : "",
            ids: Array.isArray(raw.fxAlarm.ids)
              ? raw.fxAlarm.ids.filter((x): x is string => typeof x === "string")
              : [],
          }
        : { day: "", ids: [] },
    fxPlanted:
      raw.fxPlanted && typeof raw.fxPlanted === "object" && typeof raw.fxPlanted.name === "string"
        ? {
            name: raw.fxPlanted.name,
            plantedDay: typeof raw.fxPlanted.plantedDay === "string" ? raw.fxPlanted.plantedDay : "",
          }
        : null,
    statusFx:
      raw.statusFx && typeof raw.statusFx === "object"
        ? Object.fromEntries(
            Object.entries(raw.statusFx as Record<string, StatusFxEntry[]>)
              .filter(([id, v]) => (RESIDENT_IDS as readonly string[]).includes(id) && Array.isArray(v))
              .map(([id, v]) => [
                id,
                v
                  .filter((e): e is StatusFxEntry => !!e && typeof e === "object" && typeof e.key === "string")
                  .map((e) => ({
                    key: e.key,
                    label: typeof e.label === "string" ? e.label : e.key,
                    tone: e.tone === "debuff" || e.tone === "neutral" ? e.tone : "buff",
                    emoji: typeof e.emoji === "string" ? e.emoji : "✨",
                    untilMs: typeof e.untilMs === "number" && e.untilMs > 0 ? e.untilMs : 0,
                    source: typeof e.source === "string" ? e.source : "",
                  })),
              ]),
          )
        : {},
    roughStreak:
      raw.roughStreak && typeof raw.roughStreak === "object"
        ? Object.fromEntries(
            Object.entries(raw.roughStreak as Record<string, unknown>)
              .filter(
                (e): e is [string, { count: number; lastMs: number }] =>
                  (RESIDENT_IDS as readonly string[]).includes(e[0]) &&
                  !!e[1] &&
                  typeof e[1] === "object" &&
                  typeof (e[1] as { count: unknown }).count === "number" &&
                  (e[1] as { count: number }).count > 0 &&
                  typeof (e[1] as { lastMs: unknown }).lastMs === "number" &&
                  (e[1] as { lastMs: number }).lastMs > 0,
              )
              .map(([id, v]) => [id, { count: Math.floor(v.count), lastMs: v.lastMs }]),
          )
        : {},
    crySpans: Array.isArray(raw.crySpans)
      ? raw.crySpans
          .filter(
            (s): s is CrySpan =>
              !!s &&
              typeof s === "object" &&
              typeof (s as CrySpan).id === "string" &&
              (RESIDENT_IDS as readonly string[]).includes((s as CrySpan).id) &&
              typeof (s as CrySpan).fromMs === "number" &&
              typeof (s as CrySpan).untilMs === "number" &&
              (s as CrySpan).untilMs > (s as CrySpan).fromMs,
          )
          .map((s) => ({
            id: s.id,
            fromMs: s.fromMs,
            untilMs: s.untilMs,
            comforterId: typeof s.comforterId === "string" ? s.comforterId : "",
            line: typeof s.line === "string" ? s.line : "",
          }))
          .slice(-10)
      : [],
    cryCooldownUntil:
      raw.cryCooldownUntil && typeof raw.cryCooldownUntil === "object"
        ? Object.fromEntries(
            Object.entries(raw.cryCooldownUntil as Record<string, unknown>).filter(
              (e): e is [string, number] =>
                (RESIDENT_IDS as readonly string[]).includes(e[0]) && typeof e[1] === "number" && e[1] > 0,
            ),
          )
        : {},
    owlDebuffDay: typeof raw.owlDebuffDay === "string" ? raw.owlDebuffDay : "",
    itemBoxDay: typeof raw.itemBoxDay === "string" ? raw.itemBoxDay : "",
    peerGiftDay: typeof raw.peerGiftDay === "string" ? raw.peerGiftDay : "",
    peerGiftCount: typeof raw.peerGiftCount === "number" && raw.peerGiftCount > 0 ? Math.floor(raw.peerGiftCount) : 0,
    deliveryDay: typeof raw.deliveryDay === "string" ? raw.deliveryDay : "",
    skills:
      raw.skills && typeof raw.skills === "object"
        ? Object.fromEntries(
            Object.entries(raw.skills as Record<string, Record<string, number>>)
              .filter(([id]) => (RESIDENT_IDS as readonly string[]).includes(id))
              .map(([id, v]) => [
                id,
                Object.fromEntries(
                  Object.entries(v ?? {}).filter(
                    (e): e is [string, number] => typeof e[1] === "number" && e[1] > 0,
                  ),
                ),
              ]),
          )
        : {},
    travelerDay: typeof raw.travelerDay === "string" ? raw.travelerDay : "",
    shopDay: typeof raw.shopDay === "string" ? raw.shopDay : "",
    birthdayDay: typeof raw.birthdayDay === "string" ? raw.birthdayDay : "",
    quest:
      raw.quest && typeof raw.quest === "object" && typeof raw.quest.id === "string" && typeof raw.quest.itemName === "string"
        ? {
            id: raw.quest.id,
            itemName: raw.quest.itemName,
            day: typeof raw.quest.day === "string" ? raw.quest.day : "",
            dueDay: typeof raw.quest.dueDay === "string" ? raw.quest.dueDay : "",
          }
        : null,
    digests: Array.isArray(raw.digests)
      ? raw.digests
          .filter((d): d is { day: string; title: string; body: string } => !!d && typeof d === "object" && typeof d.day === "string")
          .map((d) => ({ day: d.day, title: typeof d.title === "string" ? d.title : "", body: typeof d.body === "string" ? d.body : "" }))
          .slice(-7)
      : [],
    digestDay: typeof raw.digestDay === "string" ? raw.digestDay : "",
    digestEntryId: typeof raw.digestEntryId === "number" && raw.digestEntryId > 0 ? Math.floor(raw.digestEntryId) : 0,
    creatureBook:
      raw.creatureBook && typeof raw.creatureBook === "object"
        ? Object.fromEntries(
            Object.entries(raw.creatureBook as Record<string, { count: number; firstDay: string; lastDay: string }>).map(([k, v]) => [
              k,
              {
                count: typeof v?.count === "number" ? v.count : 0,
                firstDay: typeof v?.firstDay === "string" ? v.firstDay : "",
                lastDay: typeof v?.lastDay === "string" ? v.lastDay : "",
              },
            ]),
          )
        : {},
    pickupBook:
      raw.pickupBook && typeof raw.pickupBook === "object"
        ? Object.fromEntries(
            Object.entries(raw.pickupBook as Record<string, { count: number; finders: string[]; firstDay: string }>).map(([k, v]) => [
              k,
              {
                count: typeof v?.count === "number" ? v.count : 0,
                finders: Array.isArray(v?.finders) ? v.finders.filter((x): x is string => typeof x === "string") : [],
                firstDay: typeof v?.firstDay === "string" ? v.firstDay : "",
              },
            ]),
          )
        : {},
    constellations: Array.isArray(raw.constellations)
      ? raw.constellations
          .filter((c): c is { name: string; by: string; day: string; note: string } => !!c && typeof c === "object" && typeof c.name === "string")
          .map((c) => ({ name: c.name, by: typeof c.by === "string" ? c.by : "", day: typeof c.day === "string" ? c.day : "", note: typeof c.note === "string" ? c.note : "" }))
          .slice(-24)
      : [],
    furnish:
      raw.furnish && typeof raw.furnish === "object"
        ? {
            tent: typeof raw.furnish.tent === "number" ? raw.furnish.tent : -1,
            house: typeof raw.furnish.house === "number" ? raw.furnish.house : -1,
          }
        : { tent: -1, house: -1 },
    promptWeather:
      raw.promptWeather &&
      typeof raw.promptWeather === "object" &&
      ["sunny", "rain", "snow"].includes((raw.promptWeather as { weather?: unknown }).weather as string) &&
      typeof (raw.promptWeather as { day?: unknown }).day === "string"
        ? {
            weather: (raw.promptWeather as { weather: string }).weather,
            day: (raw.promptWeather as { day: string }).day,
          }
        : null,
    workJob:
      raw.workJob &&
      typeof raw.workJob === "object" &&
      typeof (raw.workJob as WorkJob).kind === "string" &&
      typeof (raw.workJob as WorkJob).dueAt === "number" &&
      (raw.workJob as WorkJob).dueAt > 0
        ? {
            kind: (raw.workJob as WorkJob).kind,
            label: typeof (raw.workJob as WorkJob).label === "string" ? (raw.workJob as WorkJob).label : "作業",
            crew: Array.isArray((raw.workJob as WorkJob).crew)
              ? (raw.workJob as WorkJob).crew.filter(
                  (x): x is string => typeof x === "string" && (RESIDENT_IDS as readonly string[]).includes(x),
                )
              : [],
            startedAt: typeof (raw.workJob as WorkJob).startedAt === "number" ? (raw.workJob as WorkJob).startedAt : 0,
            dueAt: (raw.workJob as WorkJob).dueAt,
            natural: (raw.workJob as WorkJob).natural === true,
          }
        : null,
    visitorInference:
      raw.visitorInference &&
      typeof raw.visitorInference === "object" &&
      typeof raw.visitorInference.day === "string" &&
      raw.visitorInference.counts &&
      typeof raw.visitorInference.counts === "object"
        ? {
            day: raw.visitorInference.day,
            counts: Object.fromEntries(
              Object.entries(raw.visitorInference.counts).filter(
                (e): e is [string, number] => typeof e[1] === "number" && Number.isFinite(e[1]) && e[1] > 0,
              ),
            ),
          }
        : { day: "", counts: {} },
  };
}

// Skill levels derive from experience only (level = floor(sqrt(xp)),
// capped at 5): doing the thing is the only way up.
const SKILL_KEYS = ["fishing", "cooking", "building", "observing"] as const;
type SkillKey = (typeof SKILL_KEYS)[number];
function skillLevel(misc: MiscState, id: string, skill: SkillKey): number {
  const xp = misc.skills[id]?.[skill] ?? 0;
  return Math.min(5, Math.floor(Math.sqrt(xp)));
}
function gainSkillXp(misc: MiscState, id: string, skill: SkillKey, amount = 1) {
  const cur = misc.skills[id] ?? {};
  cur[skill] = (cur[skill] ?? 0) + amount;
  misc.skills[id] = cur;
}

// Birthdays (month-day). みとら on 七夕 for the star kid, ノクス on the
// autumn equinox for the balance kid, the rest in their seasons.
const BIRTHDAYS: Record<ResidentId, string> = {
  mekabu: "03-21",
  mozuku: "04-15",
  rakasha: "07-16",
  mitora: "07-07",
  nox: "09-23",
};
function birthdayOf(localDate: string): ResidentId | null {
  const md = localDate.slice(5);
  for (const id of RESIDENT_IDS) if (BIRTHDAYS[id] === md) return id;
  return null;
}

// Interior furnishing items: gifting / finding one of these raises
// the tent (later the house) furnishing level by one.
const FURNISH_KEYWORDS = ["ランタン", "クッション", "敷物", "マット", "棚", "飾り", "インテリア", "ラグ", "カーペット", "花瓶", "額縁", "モビール", "座布団", "毛布", "ブランケット"];
const FURNISH_MAX = 3;
function furnishLevelFor(misc: MiscState, buildStage: number, which: "tent" | "house"): number {
  const stored = misc.furnish[which];
  if (stored >= 0) return Math.min(FURNISH_MAX, stored);
  // First derivation for an existing world: a plausible middle stage
  // from how far the garden itself has grown — never the final form.
  if (which === "tent") return buildStage >= 6 ? 2 : buildStage >= 3 ? 1 : buildStage >= 1 ? 1 : 0;
  return buildStage >= 9 ? 2 : buildStage >= 7 ? 1 : 0;
}

// ------------------------------------------------------- companions （相棒）
// めかぶ's partner is the black cat くろねこ; もづく's is the little
// repair robot つくろボット. They are visitors, not residents: no stats,
// no sleep rolls — they show up, stay near their partner for a while,
// play once, and wander off again.
export const COMPANIONS = {
  cat: { owner: "mekabu", name: "くろねこ", spriteId: "kuroneko" },
  bot: { owner: "mozuku", name: "つくろボット", spriteId: "tsukurobot" },
} as const;
export type CompanionKind = keyof typeof COMPANIONS;
const VISIT_MINUTES = 25;

const COMPANION_ARRIVE_FALLBACKS: Record<CompanionKind, { narration: string; line: string }> = {
  cat: {
    narration: "庭の入口から、黒い影がするりと入ってきた。めかぶの相棒、くろねこだ。まっすぐめかぶのそばまで来ると、くるんと尻尾を巻いて座った。",
    line: "くろねこ！来てくれたんだ！ぼく、今日はね、すごいもの作ってるんだよ。見てて！",
  },
  bot: {
    narration: "カタカタと小さな音を立てて、つくろボットが庭にやってきた。もづくの相棒の修理ロボットだ。もづくの足元で止まると、レンチをちょこんと掲げた。",
    line: "つくろボットー！来てくれたの！？もづくね、今すっごいもの作ってる途中なんだー！",
  },
};

const COMPANION_PLAY_FALLBACKS: Record<CompanionKind, { chase: string; rest: string }> = {
  cat: {
    chase: "くろねこが急に走り出した！ぼくも追いかけるー！待って待ってー！",
    rest: "くろねこと並んで、木の下でごろん…。あったかくて、眠くなっちゃうね。",
  },
  bot: {
    chase: "つくろボットがカタカタ走る！もづくも追いかけっこ、まけないよー！",
    rest: "つくろボットの隣でひと休み。カタッて音が、子守歌みたいだねー。",
  },
};

const COMPANION_BYE_FALLBACKS: Record<CompanionKind, string> = {
  cat: "くろねこ、もう帰るの？…うん、また遊びに来てね。ぼく、ここにいるから。",
  bot: "つくろボット、帰っちゃうのー？また修理しに来てね！もづく、待ってるからー！",
};

const STAR_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "流れ星！見た！？ぼくのお願いはね…内緒！言ったら叶わないんだって！",
  mozuku: "流れ星ー！お願いお願い！みんながずっと笑ってますようにー！",
  rakasha: "流れ星…！記録する間もなく消えてしまいました。でも、目に焼き付けましたよ。",
  mitora: "流れ星だーー！願い事、3回唱える前に消えちゃった！でも大丈夫、星は聞いてるはず！",
  nox: "流れ星。始まりと終わり、どちらも一瞬。…願いは、もう決まっている。",
};

const DREAM_FALLBACKS: Record<ResidentId, { narration: string; line: string }> = {
  mekabu: {
    narration: "めかぶの夢の中では、空飛ぶ工具箱が庭の上をぐるぐる回っていた。ドライバーが自分でネジを締めに飛んでいく、不思議で楽しい夢。",
    line: "…ぼくの工具…空飛んでる…すごい…すー…。",
  },
  mozuku: {
    narration: "もづくの夢の中では、庭いっぱいに大きなケーキの家が建っていた。ドアも窓もクリームでできていて、みんなで少しずつつまみ食いする夢。",
    line: "…ケーキのおうち…もづくが作ったの…すごいでしょ…すー…。",
  },
  rakasha: {
    narration: "らかしゃの夢の中では、蓮（はす）の花が一面に咲く静かな池があった。花の上に小さなノートが浮かんでいて、開くたびに今日の出来事が書かれている夢。",
    line: "…はすの花…記録しなきゃ…すー…。",
  },
  mitora: {
    narration: "みとらの夢の中では、星空をそのまま歩ける道があった。一歩ごとに星がチカッと光って、知らない星座が次々に見つかる夢。",
    line: "…星の道…あたらしい星座…みつけた…すー…。",
  },
  nox: {
    narration: "ノクスの夢の中では、白い昼と黒い夜が半分ずつの不思議な庭があった。どちら側にいても居心地がよくて、真ん中でみんながお茶を飲む夢。",
    line: "…昼と夜…どちらも…ここちいい…すー…。",
  },
};

const NIGHTMARE_FALLBACKS: Record<ResidentId, { narration: string; line: string }> = {
  mekabu: {
    narration: "めかぶは少し怖い夢を見ていた。大事な工具が全部バラバラになって、組み立て直そうとしても手が届かない夢。",
    line: "…やだ…バラバラになっちゃう…ぼくの工具…うぅ…。",
  },
  mozuku: {
    narration: "もづくは少し怖い夢を見ていた。作っていたものが目の前でふわっと消えてしまって、追いかけても届かない夢。",
    line: "…まって…消えちゃやだ…もづくの…うぅ…。",
  },
  rakasha: {
    narration: "らかしゃは少し怖い夢を見ていた。大切なノートの文字が全部滲んで読めなくなってしまう夢。",
    line: "…文字が…読めない…どうしよう…うぅ…。",
  },
  mitora: {
    narration: "みとらは少し怖い夢を見ていた。星が一つずつ消えていく空の下で、帰り道が分からなくなる夢。",
    line: "…星が…消える…かえりみち…うぅ…。",
  },
  nox: {
    narration: "ノクスは少し怖い夢を見ていた。昼と夜の境目がぐらぐら揺れて、どちらにも立てなくなる夢。",
    line: "…ゆれる…どちらにも…立てない…うぅ…。",
  },
};

const DREAM_TALK_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "ねえ聞いて！ぼく夢でね、工具が空飛んでたんだよ！すごくない！？",
  mozuku: "もづくね、夢でケーキのおうち作ったのー！みんなで食べたんだよ！",
  rakasha: "昨夜、蓮の花の夢を見ました。なんだか良いことがありそうな、静かな夢でした。",
  mitora: "聞いて聞いて！星の道を歩く夢を見たの！新しい星座、見つけたんだよ！",
  nox: "…夢の話。白い昼と黒い夜、半分ずつの庭。真ん中でお茶を飲んだ。…悪くない夢だった。",
};

const DREAM_COMFORT_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "だいじょうぶ？ぼくがいるよ。怖い夢は、分解してポイだよ！",
  mozuku: "だいじょうぶー？もづくがそばにいるからね。あったかいもの飲も！",
  rakasha: "まあ…怖い夢でしたか。温かいお茶をどうぞ。もう大丈夫ですよ。",
  mitora: "だいじょうぶ？今夜は星が守ってくれるよ。怖い夢、星に預けちゃお！",
  nox: "…怖い夢は、夜の方に置いてこよう。昼は昼の顔をすればいい。",
};

const NAP_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "…ぼく、ちょっとだけ…木の下でごろん…すー…。",
  mozuku: "ふぁ〜…もづく、ちょっとだけお昼寝…すー…。",
  rakasha: "少しだけ、目を閉じますね…。お茶のあとって、眠くなります…。",
  mitora: "星は夜までお休み…ぼくも、ちょっとだけ…すー…。",
  nox: "…昼の静けさ。少しだけ、目を閉じよう…。",
};

const PUDDLE_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "見て！水たまりに空が映ってる！ぼく、雲の上を歩いてるみたい！",
  mozuku: "水たまり、きらきらー！雨のあとの庭は、宝探しみたいだね！",
  rakasha: "水たまりに映る空…。雨上がりだけの、小さな池ですね。",
  mitora: "水たまりジャンプ！…あ、靴が濡れた。でも楽しいから、よし！",
  nox: "水たまり。雨と晴れ、どちらも映る場所。…きれいだね。",
};

// Shared by the tick's visit roll and the debug "call a companion"
// action: the arrival moment (generated line from the partner, the
// companion itself never speaks in the dialogue schema).
async function logCompanionArrival(
  ctx: Ctx,
  db: Db,
  kind: CompanionKind,
  residents: ResidentRow[],
  phase: Phase,
  weather: Weather,
  friendId?: string,
): Promise<LogEntryOut> {
  const comp = COMPANIONS[kind];
  const owner = residents.find((r) => r.id === comp.owner) as ResidentRow;
  // The "nearby resident who smiles along" must actually be nearby:
  // callers that know the locations pass a co-located friend's id —
  // or "" to say there is none, in which case the owner greets the
  // companion alone. Only callers without location knowledge (the
  // debug button) fall back to any resident.
  const friend =
    friendId !== undefined
      ? residents.find((r) => r.id === friendId)
      : residents.find((r) => r.id !== comp.owner && r.id !== "nox") ?? residents.find((r) => r.id !== comp.owner);
  const fb = COMPANION_ARRIVE_FALLBACKS[kind];
  const out = await genEventDialogue(ctx, {
    participants: friend ? [owner, friend as ResidentRow] : [owner],
    situation:
      kind === "cat"
        ? `めかぶの相棒の黒猫「くろねこ」が、庭へ遊びに来た場面。くろねこは鳴くだけで言葉は話さない。めかぶが大喜びで迎えて、近くの子も微笑む。短く2行ほど。`
        : `もづくの相棒の小さな修理ロボット「つくろボット」が、庭へ遊びに来た場面。つくろボットはカタカタと音を立てるだけで言葉は話さない。もづくが大喜びで迎えて、近くの子も微笑む。短く2行ほど。`,
    phase,
    weather,
    fallback: {
      narration: fb.narration,
      lines: [{ speaker: comp.owner, text: fb.line }],
    },
  });
  return addLog(db, "companion", `${comp.name}が遊びに来た！`, out.narration, out.lines, [comp.owner]);
}

async function logCompanionGoodbye(
  ctx: Ctx,
  db: Db,
  kind: CompanionKind,
  residents: ResidentRow[],
  phase: Phase,
  weather: Weather,
): Promise<LogEntryOut> {
  const comp = COMPANIONS[kind];
  const owner = residents.find((r) => r.id === comp.owner) as ResidentRow;
  const out = await genEventDialogue(ctx, {
    participants: [owner],
    situation:
      kind === "cat"
        ? `遊びに来ていた相棒の黒猫「くろねこ」が、そろそろ帰っていく場面。めかぶが見送る短い一言を1行。`
        : `遊びに来ていた相棒の修理ロボット「つくろボット」が、そろそろ帰っていく場面。もづくが見送る短い一言を1行。`,
    phase,
    weather,
    fallback: {
      narration: `${comp.name}は名残惜しそうに振り返って、庭の入口の方へ去っていった。`,
      lines: [{ speaker: comp.owner, text: COMPANION_BYE_FALLBACKS[kind] }],
    },
  });
  return addLog(db, "companion", `${comp.name}が帰っていった`, out.narration, out.lines, [comp.owner]);
}

// A shooting star over the night garden: whoever is awake (the
// stargazer みとら first) makes a wish. Diary + album memory.
async function logShootingStar(
  ctx: Ctx,
  db: Db,
  watchers: ResidentRow[],
  phase: Phase,
  weather: Weather,
  wokeUp = false,
  stage = 0,
): Promise<LogEntryOut> {
  const lead = watchers.find((r) => r.id === "mitora") ?? watchers[0] as ResidentRow;
  const cast = [lead, ...watchers.filter((r) => r.id !== lead.id)].slice(0, 3);
  const out = await genEventDialogue(ctx, {
    participants: cast,
    situation: wokeUp
      ? `静かな夜。${NAMES[lead.id as ResidentId]}がたまたま目を覚まして外に出たところ、夜空を流れ星が横切った場面。驚きと、願い事をする短い一言を1〜2行。`
      : `静かな夜更け、夜空を流れ星がすっと横切った場面。起きていた子たちが空を見上げて、願い事をする短い一言を1〜2行。星見をしていた子がいれば、その子を中心に。`,
    phase,
    weather,
    fallback: {
      narration: "夜空を、流れ星がすっと横切った。起きていた子たちが、思わず空を見上げて手を合わせた。",
      lines: cast.map((r) => ({ speaker: r.id, text: STAR_FALLBACKS[r.id as ResidentId] })),
    },
  });
  const entry = await addLog(db, "shootingstar", "流れ星の夜", out.narration, out.lines, cast.map((r) => r.id));
  await addMemory(
    db, "shootingstar", "流れ星の夜",
    out.lines[0]?.text ?? "流れ星に、願い事をした。",
    snapScene(cast.map((r, i) => ({ id: r.id, spot: i === 0 ? "tree" : "meadow", state: "happy", dx: (i - 1) * 5, dy: 2 }))),
    weather, phase,
    // Callers pass the land-local build stage; the album stores the
    // global id (land * 100 + stage) so a frontier moment can never
    // be mistaken for the original garden's same-numbered stage.
    { stage: gidOf(stage), location: "outdoor" },
  );
  return entry;
}

// ------------------------------------------------------------ dreams
// A sleeping resident sometimes dreams. The dream's content is
// generated from the dreamer's persona, the day's diary (what actually
// happened today becomes dream material), and the weather; the fixed
// texts above are only the generation-failure fallback. A dream is a
// diary entry (kind "dream") only — it never files an album memory.
async function todaysDiarySummary(db: Db): Promise<string> {
  const rows = await db.select().from(schema.worldLog).orderBy(desc(schema.worldLog.id)).limit(10);
  const titles = rows
    .filter((r) => r.kind !== "debug" && r.kind !== "sleep")
    .slice(0, 6)
    .map((r) => r.title);
  return titles.length > 0 ? titles.join("／") : "のんびりした一日";
}

async function logDream(
  ctx: Ctx,
  db: Db,
  args: {
    dreamers: ResidentRow[];
    shared: boolean;
    nightmare: boolean;
    phase: Phase;
    weather: Weather;
    daySummary: string;
  },
): Promise<{ entry: LogEntryOut; narration: string }> {
  const { dreamers, shared, nightmare } = args;
  const lead = dreamers[0] as ResidentRow;
  const leadId = lead.id as ResidentId;
  const names = dreamers.map((r) => NAMES[r.id as ResidentId]).join("と");
  const fbSolo = nightmare ? NIGHTMARE_FALLBACKS[leadId] : DREAM_FALLBACKS[leadId];
  const fallback = shared
    ? {
        narration: nightmare
          ? `${names}は、同じ少し怖い夢を見ていた。大きな影が庭を横切って、二人で手をつないで逃げる夢。目覚めたら、きっと二人で顔を見合わせるはず。`
          : `${names}は、不思議なことに同じ夢を見ていた。空に浮かぶ小さな庭で、二人で雲のブランコに乗る夢。`,
        lines: dreamers.map((r) => ({
          speaker: r.id,
          text: nightmare ? "…こわい…にげなきゃ…すー…。" : "…雲のブランコ…たのしい…すー…。",
        })),
      }
    : { narration: fbSolo.narration, lines: [{ speaker: lead.id, text: fbSolo.line }] };
  const out = await genEventDialogue(ctx, {
    participants: dreamers,
    situation: shared
      ? nightmare
        ? `${names}が同じ夜に、まったく同じ少し怖い夢を見ている場面（夢の中の出来事）。夢の内容を narration で描写し、二人の寝言を1行ずつ。怖さはほのぼのした範囲で、最後は少し安心できる余韻を。今日の出来事（${args.daySummary}）の要素が夢に混ざると自然。`
        : `${names}が同じ夜に、まったく同じ不思議で楽しい夢を見ている場面（夢の中の出来事）。「同じ夢」であることが伝わる内容を narration で描写し、二人の寝言を1行ずつ。今日の出来事（${args.daySummary}）の要素が夢に混ざると自然。`
      : nightmare
        ? `${NAMES[leadId]}が眠っている間に見ている、少し怖い夢の場面（夢の中の出来事）。その子の性格や好きなものに結びついた怖さで、夢の内容を narration で描写し、うなされる寝言を1行。怖さはほのぼのした範囲で。今日の出来事（${args.daySummary}）の要素が夢に混ざると自然。`
        : `${NAMES[leadId]}が眠っている間に見ている夢の場面（夢の中の出来事）。その子の性格や好きなものが色濃く出た、楽しくて不思議な夢の内容を narration で描写し、幸せそうな寝言を1行。今日の出来事（${args.daySummary}）の要素が夢に混ざると自然。`,
    phase: args.phase,
    weather: args.weather,
    fallback,
  });
  const title = shared
    ? `💭 ${names}の同じ夢`
    : nightmare
      ? `💭 ${NAMES[leadId]}の悪夢`
      : `💭 ${NAMES[leadId]}の夢`;
  const entry = await addLog(db, "dream", title, out.narration, out.lines, dreamers.map((r) => r.id));
  return { entry, narration: out.narration };
}

// A resident writes a letter to せんせい: recent events and the
// writer's personality shape it (generated; the fixed letter is the
// fallback). Stored in misc.letters AND in the diary (kind "letter").
async function writeLetter(
  ctx: Ctx,
  db: Db,
  writer: ResidentRow,
  phase: Phase,
  weather: Weather,
  misc: MiscState,
  localDate: string,
  newEvents?: LogEntryOut[],
): Promise<LogEntryOut> {
  const daySummary = await todaysDiarySummary(db);
  const fb = LETTER_FALLBACKS[writer.id as ResidentId];
  let title = fb.title;
  let body = fb.body;
  try {
    const out = await ctx.inference.complete(
      [
        `小さな箱庭で暮らす子が、庭を見守る「せんせい」に手紙を書いた。`,
        `書き手:\n${personaBlock([writer.id])}`,
        `今の状態: ${statLine(writer)}`,
        `最近の庭の出来事: ${daySummary}`,
        `時間帯: ${PHASE_LABEL[phase]} / 天気: ${WEATHER_LABEL[weather]}`,
        `手紙の短いタイトルと、本文（100〜160文字ほど、近況報告や小さなお願い、その子らしい手紙文）を書いてください。`,
      ].join("\n\n"),
      { schema: z.object({ title: z.string(), body: z.string() }) },
    );
    if (out.title.trim()) title = out.title.trim().slice(0, 40);
    if (out.body.trim()) body = out.body.trim().slice(0, 300);
  } catch {
    // The fixed letter above stands in.
  }
  const id = misc.letters.reduce((m, l) => Math.max(m, l.id), 0) + 1;
  misc.letters.push({ id, from: writer.id, title, body, day: localDate, reply: "", replyDay: "", reacted: false });
  const entry = await addLog(
    db, "letter", `✉️ ${NAMES[writer.id as ResidentId]}からの手紙`,
    `ポストに、${NAMES[writer.id as ResidentId]}からせんせい宛の手紙「${title}」が届いていた。`,
    [{ speaker: writer.id, text: body.slice(0, 120) }],
    [writer.id],
  );
  newEvents?.push(entry);
  return entry;
}

// One page of the shared exchange diary: today's writer reflects on
// the day (generated; fixed page as fallback). Diary kind "diary".
async function writeDiaryEntry(
  ctx: Ctx,
  db: Db,
  writer: ResidentRow,
  phase: Phase,
  weather: Weather,
  newEvents?: LogEntryOut[],
): Promise<LogEntryOut> {
  const daySummary = await todaysDiarySummary(db);
  const out = await genEventDialogue(ctx, {
    participants: [writer],
    situation: `みんなで回し書きしている「交換日記」に、${NAMES[writer.id as ResidentId]}が今日のページを書く場面。今日の出来事（${daySummary}）への感想や、誰かへの小さなツッコミを、その子らしい文体で。linesの1行が日記の本文そのものになるように書いて。`,
    phase,
    weather,
    fallback: {
      narration: `交換日記に、${NAMES[writer.id as ResidentId]}が今日のページを書いた。`,
      lines: [{ speaker: writer.id, text: DIARY_FALLBACKS[writer.id as ResidentId] }],
    },
  });
  const entry = await addLog(db, "diary", "交換日記", out.narration, out.lines, [writer.id]);
  newEvents?.push(entry);
  return entry;
}

// Small fish for the no-catch rescue: after a streak of empty fishing
// trips the next cast always lands one of these (never a big fish —
// the big-catch roll stays a separate lottery).
const SMALL_FISH = ["あゆ", "ふな", "わかさぎ"];
const FISH_RESCUE_STREAK = 3;

const WAKE_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "んーーっ！よく寝た！ぼく、今日も元気いっぱいでいくよ！",
  mozuku: "ふぁ〜〜…もづく起きたー。もうちょっと寝たかったけど、起きたー！",
  rakasha: "ふぁ…おはようございます。よく眠れました。お茶を淹れましょうか。",
  mitora: "んんーっ！おはよー！今日はどんな発見があるかな！",
  nox: "…ふぁ。朝の静けさも、夜の静けさも、どちらもいい。おはよう。",
};

const RAINBOW_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "見て見て！虹だ！ぼく、あんなに大きな橋みたいなの初めて見た！",
  mozuku: "わぁー…虹だー！雨のあとの空って、ご褒美みたいだね！",
  rakasha: "まあ…雨上がりの虹。記録に残しておきたい景色ですね。",
  mitora: "虹だー！あの先まで行ったら、何があるんだろう！？",
  nox: "雨と晴れ、どちらの空もあってこその虹だね。…きれいだ。",
};

// Per-resident wake-up stagger: on a morning, a resident is still in
// bed until 6:00 + this many minutes (0-15, deterministic per date), so
// the garden never wakes up all at once.
function wakeOffsetMin(id: string, localDate: string): number {
  return hashStr(`${localDate}|wake|${id}`) % 16;
}

const CHILLY_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "さ、さむい…！ぼく、手がかじかんできたじゃん…。",
  mozuku: "さむーい…！もづく、指先がちべたいよー…。",
  rakasha: "寒いですね…。指先が冷えて、ノートの字が震えてしまいます…。",
  mitora: "さむいよぉ…星を見る前に、手が凍っちゃう…。",
  nox: "…寒い。白い方も、黒い方も、どちらも冷えた…。",
};

const FIRE_WARM_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "ふー、あったかーい！ぼくの手、やっと動くようになったじゃん！",
  mozuku: "はぁ〜、火ってあったかいねー！もづく、生き返ったー！",
  rakasha: "ああ、温かい…。指先の感覚が戻ってきました。",
  mitora: "あったかーい！これでまた星を見に行けるよ！",
  nox: "…火はいい。冷えた体に、静かに沁みていく。",
};

const SNEEZE_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "くしゅん！…ぼく、鼻がむずむずする…雨に濡れたからかなぁ。",
  mozuku: "へっくしゅん！…もづく、頭がぼーっとするー…。",
  rakasha: "くしゅん…。あら、風邪をひいてしまったみたいです…。",
  mitora: "はっくしゅん！…星じゃなくて、鼻がチカチカするよぉ…。",
  nox: "…くしゅん。右も左も、どちらも寒い日だ…。",
};

const WORRY_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "だいじょうぶ！？ぼくが温かい飲み物、持ってくるよ！",
  mozuku: "だいじょうぶー？もづくがそばにいるから、あったかくしよ！",
  rakasha: "まあ、大変…。温かいお茶を淹れますね。今日はゆっくり休んでください。",
  mitora: "だいじょうぶ？あったかい毛布、星の形に折ってあげる！",
  nox: "…無理はしないで。温かい方も、休む方も、どちらも大事だから。",
};

const CURE_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "くしゅん…あれ、鼻がすっきりしてきた！ぼく、もう大丈夫！",
  mozuku: "へへ…温かくて、もづくの風邪どっか行っちゃったー！",
  rakasha: "おかげさまで、だいぶ楽になりました。ありがとうございます。",
  mitora: "鼻が通ったー！星もよく見える！ありがとう！",
  nox: "…治った。心配と温かさ、どちらも効いたみたい。",
};

// ------------------------------------------------------------ collapses
// Energy at 0 used to be a dead end — nothing happened. Now a tank
// that stays empty has a gentle consequence: after a sustained-zero
// grace (never the instant it hits 0), the resident falls asleep
// where they stand for about an hour (billed as sleep, so the rest
// itself is the recovery), a same-place friend may carry them to a
// bed, and waking arms a long grace window so the garden never
// turns into a fainting loop.
// There is deliberately NO cap on how many residents may be down at
// once: a "max 2 down" rule starved whoever hit zero third — with
// two friends already asleep for an hour, a third resident (rakasha,
// in the reported case) stayed pinned at energy 0, awake, forever
// short of fainting while the garden was open, and by the time a
// slot freed she had usually slept the night off and reset. A whole
// garden napping at once is not a deadlock — spans expire on their
// own and bill as sleep — and the post-wake grace is the anti-loop
// guard that actually matters (there used to be a once-a-day stamp
// too; せんせい had it removed on 2026-12-04, same as the big-cry
// design: no daily cap, only the recovery-side guards).
const COLLAPSE_SUSTAIN_MS = 20 * 60_000; // energy pinned at 0 this long → fall
const COLLAPSE_SPAN_MS = 60 * 60_000; // asleep where they fell (sleep-rate recovery ≈ +16)
const COLLAPSE_GRACE_MS = 2 * 3_600_000; // after waking, no re-collapse for this long
// Garden-wide spacing between falls: when several residents run dry
// in the same stretch (an evening of logging, say), their countdowns
// mature together and — without a shared gate — the diary stacked a
// 「倒れた○○を運んでくれた」for each of them inside the same minute.
// One fall per COLLAPSE_GAP_MS, garden-wide: a resident whose
// countdown has matured simply stays down-but-standing (energy still
// pinned at 0, countdown kept) until the gap since the last fall has
// passed, then falls on a later tick. The post-wake grace still
// applies per resident on top of this.
const COLLAPSE_GAP_MS = 10 * 60_000;
// A span also ends early once the resident has plainly recovered:
// energy at or above this at a tick closes the span on the spot.
// The span's own rest can grant at most ≈+16 (less with a cold), so
// crossing 30 means the energy came from outside the collapse — a
// debug preset, a strong energizer — and keeping the resident down
// at full energy until the clock ran out read as "the faint never
// clears": the badge and the energy bar flatly contradicted each
// other. An ordinary collapse never trips this and sleeps its hour.
const COLLAPSE_WAKE_ENERGY = 30;

const COLLAPSE_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "…ぼく、もう…目が…すー…。",
  mozuku: "…もづく、もう限界かも…ぱた…すー…。",
  rakasha: "…ごめんなさい、少しだけ…目を、閉じ…すー…。",
  mitora: "…星が…まわって見える…すー…。",
  nox: "…限界、か。少しだけ、休ませて…すー…。",
};

const CARRY_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "わっ、倒れちゃった！？だいじょうぶ！？ぼくが寝るところまで運ぶよ！",
  mozuku: "わわっ！だいじょうぶー！？もづくがよいしょって運ぶからねー！",
  rakasha: "まあ…！無理しすぎですよ。私が寝床まで運びますね。ゆっくり休んでください。",
  mitora: "わわっ、大変！あたしが運ぶ！星見もいいけど、あったかい布団が先だよ！",
  nox: "…倒れたね。ほら、運ぶから。休むのも、均衡のうちだよ。",
};

const RELOCATE_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "…雨の音…？ぼく、おうちの中で寝るー…。",
  mozuku: "…ぬれちゃう…おうち、おうち…すー…。",
  rakasha: "…雨…このままでは風邪を…お布団へ…。",
  mitora: "…星、雨で見えない…おうちで寝る…すー…。",
  nox: "…雨か。濡れる前に、中へ…。",
};

const SNOW_RELOCATE_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "…雪だ…ぼく、おうちの中で寝るー…。",
  mozuku: "…つめたい…おうち、おうち…すー…。",
  rakasha: "…雪…このままでは凍えてしまいます…お布団へ…。",
  mitora: "…雪で星が見えない…おうちで寝る…すー…。",
  nox: "…雪か。凍える前に、中へ…。",
};

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Roll where tonight's sleepers sleep: indoors by default; ~half of
// nights, one resident (weighted by character — みとら most often) falls
// asleep outside, and rarely a second one joins them. Weather is a hard
// gate: on rain / snow nights the outdoor roll does not happen at all —
// everyone sleeps under a roof (house beds, or the tent / big tree
// before the house exists), because sleeping out in the rain is how
// you catch a cold.
function rollSleepSpots(sleepers: string[], weather: Weather): Record<string, SleepSpot> {
  const spots: Record<string, SleepSpot> = {};
  for (const id of sleepers) spots[id] = "indoor";
  if (sleepers.length === 0 || weather !== "sunny") return spots;
  const pickWeighted = (pool: string[]): string => {
    const total = pool.reduce((s, id) => s + (OUTDOOR_SLEEP_WEIGHT[id as ResidentId] ?? 0.1), 0);
    let r = Math.random() * total;
    for (const id of pool) {
      r -= OUTDOOR_SLEEP_WEIGHT[id as ResidentId] ?? 0.1;
      if (r <= 0) return id;
    }
    return pool[pool.length - 1] as string;
  };
  if (Math.random() < 0.55) {
    const first = pickWeighted(sleepers);
    spots[first] = "outdoor";
    const rest = sleepers.filter((id) => id !== first);
    if (rest.length > 0 && Math.random() < 0.15) {
      spots[pickWeighted(rest)] = "outdoor";
    }
  }
  return spots;
}

function locateResident(
  id: string,
  args: {
    state: "awake" | "asleep" | "nightowl";
    phase: Phase;
    weather: Weather;
    hour: number;
    localDate: string;
    sleepSpots: Record<string, SleepSpot>;
    buildStage: number;
    napping?: boolean;
    outing?: boolean; // out on an activity that fired: the place is outdoors
    shelteredNap?: boolean; // carried in out of the wet by a friend: the place is the indoor bed
    thrownOut?: boolean; // carried out of the tent / house by せんせい and put down in the garden
  },
): SleepSpot {
  const houseBuilt = buildUnlocked(args.buildStage, "house");
  const tentBuilt = buildUnlocked(args.buildStage, "bonfire");
  if (args.state === "asleep") {
    if (houseBuilt) return args.sleepSpots[id] === "outdoor" ? "outdoor" : "indoor";
    // Before the house: a rolled tent spot wins, and on a wet night the
    // tent is where sleepers are even when tonight's roll never ran
    // (e.g. the night was forced from the debug panel) — nobody sleeps
    // out in the rain while a tent stands.
    if (args.sleepSpots[id] === "tent") return "tent";
    if (tentBuilt && args.weather !== "sunny") return "tent";
    return "outdoor";
  }
  // A resident せんせい carried out of the tent / house and put
  // down in the garden is outdoors while the span lives — owls,
  // nappers and the awake alike, and ahead of the wet-day shelter
  // split below (they were put outside on purpose). Sleepers are
  // not routed here: their place follows sleepSpots, which the
  // throw itself rewrites to "outdoor".
  if (args.thrownOut) return "outdoor";
  // A napper a friend has carried in out of the rain or snow (the
  // wet-nap rescue in runTick) is at the indoor sleeping spot —
  // even while the outing span that took them outside is live.
  if (args.napping && args.shelteredNap) {
    if (houseBuilt) return "indoor";
    if (tentBuilt) return "tent";
    return "outdoor";
  }
  // An outing that actually fired beats the shelter split: the
  // resident really is outside (activity first, cold or not) —
  // even when they have fallen asleep out there in wet weather.
  // That exposed napper is the wet-nap rescue's job: a friend
  // carries them in, and the shelter span above takes over from
  // there. The branches below shelter every wet nap that is NOT
  // out on an outing (the tent before the house, the house
  // after); with no roof at all the napper stays outdoors, and
  // the chill block judges that exposure.
  if (args.state === "awake" && args.outing) return "outdoor";
  if (!houseBuilt) {
    if (args.state === "nightowl") {
      // Indoor-type owls (こっそり作業・夜おやつ) work inside the tent
      // on wet nights; star- and moon-gazers stay outside.
      if (tentBuilt && args.weather !== "sunny" && OWL_SPOTS[id as ResidentId] === "indoor") return "tent";
      return "outdoor";
    }
    // A wet-day nap before the house is a nap in the tent, never out
    // on the rainy lawn.
    if (args.napping) return tentBuilt && args.weather !== "sunny" ? "tent" : "outdoor";
    // Daytime rain shelter: with a tent and no house, some residents
    // duck into the tent while it rains (same stable hash as the
    // house's indoor split, so it never flickers between reads).
    if (tentBuilt && args.weather !== "sunny") {
      let p = args.weather === "rain" ? 0.6 : 0.45;
      if (id === "rakasha") p += 0.12;
      if (id === "mitora") p -= 0.08;
      const block = Math.floor(args.hour / 2);
      return hashStr(`${args.localDate}|${block}|${id}`) % 100 < p * 100 ? "tent" : "outdoor";
    }
    return "outdoor";
  }
  if (args.state === "nightowl") return OWL_SPOTS[id as ResidentId] ?? "indoor";
  // An afternoon nap on a wet day is taken under the roof, never out
  // on the rainy lawn.
  if (args.napping && args.weather !== "sunny") return "indoor";
  let p = 0.12;
  if (args.phase === "morning") p = 0.2;
  if (args.phase === "evening") p = 0.5;
  if (args.weather === "rain") p = Math.max(p, 0.6);
  if (args.weather === "snow") p = Math.max(p, 0.45);
  if (id === "rakasha") p += 0.12;
  if (id === "mitora") p -= 0.08;
  const block = Math.floor(args.hour / 2);
  return hashStr(`${args.localDate}|${block}|${id}`) % 100 < p * 100 ? "indoor" : "outdoor";
}

// Percent-space anchor spots (mirrors the client's SPOTS) used to compose
// memory-album snapshots server-side.
const SNAP_SPOTS: Record<string, { x: number; y: number }> = {
  house: { x: 22, y: 42 },
  kitchen: { x: 38, y: 40 },
  tree: { x: 70, y: 39 },
  pondside: { x: 64, y: 63 },
  plaza: { x: 50, y: 56 },
  flowers: { x: 41, y: 69 },
  bench: { x: 59, y: 84 },
  gate: { x: 43, y: 90 },
  farm: { x: 30, y: 76 },
  bonfire: { x: 24, y: 54 },
  meadow: { x: 50, y: 56 },
  deck: { x: 16, y: 80 },
  bridge: { x: 76, y: 60 },
  treehouse: { x: 68, y: 46 },
  // 開拓編 (default frontier layout)
  cave: { x: 22, y: 40 },
  forest: { x: 12, y: 62 },
  smithy: { x: 36, y: 52 },
  farshore: { x: 93, y: 70 },
};

interface SnapFigure { id: string; x: number; y: number; state: string }

function snapScene(figures: { id: string; spot: string; state: string; dx?: number; dy?: number }[]): SnapFigure[] {
  return figures.map((f) => {
    const s = SNAP_SPOTS[f.spot] ?? SNAP_SPOTS.plaza as { x: number; y: number };
    return { id: f.id, x: s.x + (f.dx ?? 0), y: s.y + (f.dy ?? 0), state: f.state };
  });
}

async function addMemory(
  db: Db,
  kind: string,
  title: string,
  caption: string,
  scene: SnapFigure[],
  weather: Weather,
  phase: Phase,
  // The garden as it was at this moment: which build stage stood
  // (so the album card can show that stage's painting, not today's
  // and not bare ground) and which scene it happened in.
  place?: { stage?: number; location?: SleepSpot; slot?: string },
) {
  await db.insert(schema.memories).values({
    kind,
    title,
    caption: caption.slice(0, 120),
    snapshot: JSON.stringify({
      scene,
      weather,
      phase,
      ...(place?.stage != null ? { stage: place.stage } : {}),
      ...(place?.location ? { location: place.location } : {}),
      ...(place?.slot ? { slot: place.slot } : {}),
    }),
  });
}

// A project completion is a celebration: generated lines, a diary entry
// (kind "building"), an album memory, and a mood lift for the builders.
// This only writes the celebration — build state itself is saved by the
// caller (runTick persists it at the end of the tick; direct actions use
// applyBuildProgress below).
async function celebrateCompletion(
  ctx: Ctx,
  db: Db,
  project: BuildProject,
  participants: ResidentRow[],
  phase: Phase,
  weather: Weather,
  // 開拓編: the tick's live kaitaku state (mutated in place; the tick
  // persists it) — or omitted outside a tick, where the completion
  // reads and writes the stored state itself.
  ktLive?: KaitakuState,
  localDate?: string,
) {
  const cast = participants.length > 0 ? participants : [];
  // Settle the design meeting for this project: the adopted proposal
  // (せんせい's pick, or the residents' vote) is named in the
  // celebration and the album, and queues the painting regeneration.
  const projectIndex = activeProjects().findIndex((p) => p.key === project.key);
  const design = projectIndex >= 0 ? await settleDesignOnCompletion(db, projectIndex) : null;
  const designSentence = design
    ? `完成した姿は、${design.by === "sensei" ? "せんせいが選んだ" : "みんなの多数決で決まった"}${NAMES[design.proposer as ResidentId]}案『${design.name}』（${design.desc}）そのもの。設計が形になった喜びも込めて。`
    : "";
  const out = await genEventDialogue(ctx, {
    participants: cast.slice(0, 4),
    situation: `${ACTIVE_CYCLE > 0 ? "開拓地で、" : ""}みんなで作っていた「${project.name}」が、ついに完成した場面。${project.desc}。${designSentence}苦労が実った喜びと、これから始まる新しい暮らしへのワクワクを込めて、お祝いの会話を2〜3行。`,
    phase,
    weather,
    fallback: {
      narration: design
        ? `みんなの工事が実を結んで、${NAMES[design.proposer as ResidentId]}案『${design.name}』の${project.name}が完成した。庭の景色が、またひとつ育った。`
        : `みんなの工事が実を結んで、${project.name}が完成した。庭の景色が、またひとつ育った。`,
      lines: [
        { speaker: "mozuku", text: `できたーー！${project.name}、完成だよー！みんなで作ったんだよ！` },
        { speaker: "mekabu", text: "やったー！ぼくも材料運んだんだよ！すごいじゃん！" },
      ],
    },
  });
  await addLog(db, "building", `🎉 ${project.name}が完成！`, out.narration, out.lines, cast.map((r) => r.id));
  await addMemory(
    db, "building", design ? `${NAMES[design.proposer as ResidentId]}案の${project.name}が完成！` : `${project.name}が完成！`,
    out.lines[0]?.text ?? `${project.name}が完成した日。`,
    snapScene(cast.slice(0, 3).map((r, i) => ({ id: r.id, spot: project.spot, state: "celebrate", dx: (i - 1) * 5, dy: 2 }))),
    weather, phase,
    // The completion moment is the first moment of the NEW stage:
    // the album shows the garden with this project standing in it.
    { stage: projectIndex >= 0 ? gidOf(projectIndex + 1) : undefined, location: "outdoor" },
  );
  for (const r of cast) {
    r.mood = clamp(r.mood + 10);
    r.energy = clamp(r.energy - 4);
    await saveResident(db, r);
  }
  // 開拓編: らかしゃ's journal marks every completion, and finishing
  // the land's last project is the 開拓完了 ceremony.
  if (ACTIVE_CYCLE > 0 && projectIndex >= 0) {
    const kt = ktLive ?? (await loadKaitaku(db));
    const day = localDate ?? todayGuess();
    const all = await loadResidents(db);
    await writeKaitakuJournal(ctx, db, kt, day, `${project.name}が完成`, `「${project.name}」が完成した。${project.desc}。`, phase, weather);
    if (projectIndex === KAITAKU_PROJECTS.length - 1 && !kt.completedDay) {
      kt.completedDay = day;
      const h = kt.history.find((x) => x.cycle === kt.cycle);
      if (h) h.completedDay = day;
      const n = kaitakuDayOf(kt, day);
      const out = await genEventDialogue(ctx, {
        participants: all,
        situation: `開拓地の工事が10件すべて完成し、開拓${n}日目に「開拓完了」のお祝いをする場面。荒野だった土地が暮らせる場所になった達成感と、ここまでの思い出、そして「また次の土地へ行ってもいいね」という少しの旅心を、5人それぞれの声で1行ずつ。`,
        phase,
        weather,
        fallback: {
          narration: `開拓${n}日目、最後の工事が終わった。川と洞窟しかなかった荒野は、5人の暮らす場所になった。焚き火を囲んで、みんなで「開拓完了」を祝った。`,
          lines: [
            { speaker: "mozuku", text: "ぜんぶ完成ーー！荒野だったのに、もう立派なおうちだよー！" },
            { speaker: "mekabu", text: "やったー！ぼくの道具、鉄までピカピカになったんだよ！すごいじゃん！" },
            { speaker: "rakasha", text: "日誌も、こんなに厚くなりました。…最初のページ、読み返したくなりますね。" },
            { speaker: "mitora", text: "ねえ、まだ見たことない土地、きっとあるよね！" },
            { speaker: "nox", text: "終わりと始まりは、どちらも同じ場所にある。…いい開拓だった。" },
          ],
        },
      });
      await addLog(db, "kaitaku", "🏕️ 開拓完了！", out.narration, out.lines, [...RESIDENT_IDS]);
      await addMemory(
        db, "kaitaku", "開拓完了の日",
        out.lines[0]?.text ?? "開拓地の工事が、ぜんぶ完成した。",
        snapScene(all.map((r, i) => ({ id: r.id, spot: "plaza", state: "celebrate", dx: (i - 2) * 6 }))),
        weather, phase,
        { stage: gidOf(KAITAKU_PROJECTS.length), location: "outdoor" },
      );
    }
    if (!ktLive) await saveKaitaku(db, kt);
  }
}

// A localDate stand-in for completion paths that have no caller date
// (only used for journal stamps; the tick always passes the real one).
function todayGuess(): string {
  return new Date().toISOString().slice(0, 10);
}

// 開拓日誌: らかしゃ writes a page at each milestone (arrival, each
// completion, the first harvest, the first relic, tool upgrades …).
// Diary kind "kaitaku"; the title carries the frontier day count.
async function writeKaitakuJournal(
  ctx: Ctx,
  db: Db,
  kt: KaitakuState,
  localDate: string,
  topic: string,
  facts: string,
  phase: Phase,
  weather: Weather,
): Promise<LogEntryOut> {
  const n = kaitakuDayOf(kt, localDate);
  const rakasha = (await loadResidents(db)).find((r) => r.id === "rakasha") as ResidentRow;
  const out = await genEventDialogue(ctx, {
    participants: [rakasha],
    situation: `記録の子らかしゃが、小さなノートの「開拓日誌」に開拓${n}日目のページを書いている場面。書く内容は「${topic}」（${facts}）。linesの1行が日誌の本文そのものになるように、らかしゃらしい丁寧で柔らかい文体で短く。`,
    phase,
    weather,
    fallback: {
      narration: `らかしゃが開拓日誌に、開拓${n}日目のことを書きとめた。`,
      lines: [{ speaker: "rakasha", text: `開拓${n}日目。${facts}…忘れないように、書いておきますね。` }],
    },
  });
  return addLog(db, "kaitaku", `開拓日誌 ${n}日目：${topic}`, out.narration, out.lines, ["rakasha"]);
}

// Apply progress from outside the tick (cheering, material gifts, debug):
// reads and writes world_state directly and celebrates any completion.
// Returns the completed project, or null.
async function applyBuildProgress(
  ctx: Ctx,
  db: Db,
  amount: number,
  participants: ResidentRow[],
  phase: Phase,
  weather: Weather,
  localDate?: string,
): Promise<BuildProject | null> {
  const [st] = await db.select().from(schema.worldState).limit(1);
  if (!st || (st.buildInitialized ?? 0) === 0) return null;
  ACTIVE_CYCLE = parseKaitaku(st.kaitakuState).cycle;
  const stage = st.buildStage ?? 0;
  if (stage >= activeProjects().length) return null;
  const calc = calcProgress(stage, st.buildProgress ?? 0, amount);
  await db
    .update(schema.worldState)
    .set({ buildStage: calc.stage, buildProgress: calc.progress })
    .where(eq(schema.worldState.id, 1));
  const done = calc.done[0] ?? null;
  if (done) await celebrateCompletion(ctx, db, done, participants, phase, weather, undefined, localDate);
  return done;
}

// 開拓編: a building-material gift also lands in the frontier's
// material stock (on top of the usual build progress), read from the
// item's name. Nothing happens in the original garden.
async function addGiftMaterials(db: Db, itemName: string) {
  const kt = await loadKaitaku(db);
  if (kt.cycle === 0) return;
  const add: Partial<Record<MaterialKey, number>> = {};
  if (/木材|木の板|板材|丸太|枝|竹|薪/.test(itemName)) add.wood = 6;
  if (/石|レンガ/.test(itemName)) add.stone = 6;
  if (/粘土|土/.test(itemName)) add.clay = 3;
  if (/銅/.test(itemName)) add.copper = 3;
  if (/鉄|釘|金具|ネジ|ねじ/.test(itemName)) add.iron = 2;
  if (Object.keys(add).length === 0) {
    add.wood = 3;
    add.stone = 3;
  }
  for (const m of MATERIAL_KEYS) kt.materials[m] += add[m] ?? 0;
  await saveKaitaku(db, kt);
}

// ------------------------------------------------------- design meetings
// When a project becomes the current one, its builders hold a design
// meeting （設計会議）: three residents each propose a design — a short
// name plus a one-line visual description — in character, and the
// meeting joins the diary. せんせい can adopt a proposal from the
// build panel; otherwise the residents vote at completion time. The
// adopted design is named in the completion celebration and memory,
// and is woven into the regenerated stage painting (below).
interface DesignProposal {
  name: string;
  desc: string;
  proposer: string;
}
interface BuildDesignState {
  forStage: number;
  proposals: DesignProposal[];
  adopted: number | null;
}
interface AdoptedDesign {
  name: string;
  desc: string;
  proposer: string;
  by: "sensei" | "vote";
}
// Generated stage paintings. Preservation rule: a generated painting
// NEVER replaces a built-in one directly. Completion only marks the
// stage `pending`; the client then drives generateStagePainting →
// verifyStagePainting, and the candidate is adopted only when a vision
// check confirms every landmark that already stood in the garden is
// still there. A rejected candidate is retried once with the missing
// landmarks emphasized, then the stage is marked failed and the
// built-in painting stays — a broken picture can never become the
// garden.
interface BuildBgState {
  keys: Record<string, string>; // stage -> adopted painting blob key
  pending: number | null; // stage awaiting generate + verify
  candidate: { stage: number; key: string; attempt: number } | null;
  failed: Record<string, boolean>; // stage -> verification gave up
  retryMissing: string[]; // landmark keys the last candidate lacked
  anchors: Record<string, BgAnchors>; // stage -> measured layout of its adopted painting
  // 開拓編: the tent tier (0 = branch-and-leaf lean-to, 1 = canvas
  // tent — see tentTierOf) each adopted frontier painting was
  // verified at, keyed by global stage id. A painting whose tier no
  // longer matches the land's current tier shows the wrong shelter
  // (a finished canvas tent before any cloth exists), so the live
  // garden stops using it and the tick re-queues a repaint. Paintings
  // adopted before this record existed are all canvas tents (tier 1).
  tentTiers: Record<string, number>; // global stage id -> 0 | 1
  // The tent tier at which a stage's painting verification last gave
  // up (the `failed` record above): a tier flip after a failure is a
  // new painting job and may retry; a failure at the current tier
  // stays given up, so a tier repaint can never loop forever.
  tentFailedTier: Record<string, number>; // global stage id -> 0 | 1
}

// Painting-anchored layout: where each facility actually sits in an
// adopted generated painting, in percent of the picture (x right,
// y down, feet/ground points like the client's SPOTS). Generated
// paintings are composed freely around the adopted designs, so their
// layout drifts from the built-in paintings the client's default
// coordinates were tuned to — with the stage-6 painting the farm beds
// moved to the upper left while the farm chips stayed at the built-in
// painting's lower-left beds, floating over the path. At adoption time
// the layout is measured with a vision pass and stored here; the
// client lays its chips, tap targets, wander spots and the pond
// keep-out over an adopted painting with these anchors instead of the
// built-in defaults. A stage without anchors keeps the built-in
// layout, so a failed measurement can never break the garden.
interface BgAnchors {
  spots: Record<string, { x: number; y: number }>;
  farmPlots: { id: number; x: number; y: number }[];
  planted: { x: number; y: number } | null;
  pond: { cx: number; cy: number; rx: number; ry: number } | null;
  tentSpots: { x: number; y: number }[];
  hideSpots: { x: number; y: number; cover: string }[];
  tentTap: { left: number; top: number; width: number; height: number } | null;
  // Open ground in this painting where the NEXT project's
  // construction sign can stand while this painting is on screen.
  buildSite: { x: number; y: number } | null;
}

const ANCHOR_SPOT_KEYS = [
  "house", "kitchen", "tree", "pondside", "plaza", "flowers", "bench",
  "gate", "meadow", "bonfire", "farm", "deck", "bridge", "treehouse",
  // 開拓編: the frontier's own places.
  "cave", "forest", "smithy", "farshore",
];

// Validate + clamp an untrusted anchors record (vision output or a
// stored JSON blob). Each field is sanitized independently; a record
// with nothing usable in it is no anchors at all.
function sanitizeAnchors(raw: unknown): BgAnchors | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<BgAnchors>;
  const num = (v: unknown, lo: number, hi: number): number | null =>
    typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null;
  const pt = (v: unknown): { x: number; y: number } | null => {
    if (!v || typeof v !== "object") return null;
    const x = num((v as { x?: unknown }).x, 0, 100);
    const y = num((v as { y?: unknown }).y, 0, 100);
    return x != null && y != null ? { x, y } : null;
  };
  const spots: Record<string, { x: number; y: number }> = {};
  if (r.spots && typeof r.spots === "object") {
    for (const k of ANCHOR_SPOT_KEYS) {
      const p = pt((r.spots as Record<string, unknown>)[k]);
      if (p) spots[k] = p;
    }
  }
  const farmPlots: { id: number; x: number; y: number }[] = [];
  if (Array.isArray(r.farmPlots)) {
    for (const e of r.farmPlots.slice(0, 3)) {
      const p = pt(e);
      const id = (e as { id?: unknown } | null)?.id;
      if (p && typeof id === "number") farmPlots.push({ id, x: p.x, y: p.y });
    }
  }
  let pond: BgAnchors["pond"] = null;
  if (r.pond && typeof r.pond === "object") {
    const cx = num(r.pond.cx, 0, 100);
    const cy = num(r.pond.cy, 0, 100);
    const rx = num(r.pond.rx, 4, 40);
    const ry = num(r.pond.ry, 3, 30);
    if (cx != null && cy != null && rx != null && ry != null) pond = { cx, cy, rx, ry };
  }
  const tentSpots = Array.isArray(r.tentSpots)
    ? r.tentSpots.map(pt).filter((p): p is { x: number; y: number } => p != null).slice(0, 5)
    : [];
  const hideSpots = Array.isArray(r.hideSpots)
    ? r.hideSpots
        .map((e) => {
          const p = pt(e);
          if (!p) return null;
          const cover = (e as { cover?: unknown } | null)?.cover;
          return { ...p, cover: typeof cover === "string" && cover.length > 0 ? cover : "🌿" };
        })
        .filter((p): p is { x: number; y: number; cover: string } => p != null)
        .slice(0, 4)
    : [];
  const planted = pt(r.planted);
  const buildSite = pt(r.buildSite);
  let tentTap: BgAnchors["tentTap"] = null;
  if (r.tentTap && typeof r.tentTap === "object") {
    const left = num(r.tentTap.left, 0, 100);
    const top = num(r.tentTap.top, 0, 100);
    const width = num(r.tentTap.width, 2, 60);
    const height = num(r.tentTap.height, 2, 60);
    if (left != null && top != null && width != null && height != null) {
      tentTap = { left, top, width, height };
    }
  }
  if (
    Object.keys(spots).length === 0 && farmPlots.length === 0 && !pond &&
    tentSpots.length === 0 && hideSpots.length === 0 && !planted && !tentTap && !buildSite
  ) {
    return null;
  }
  return { spots, farmPlots, planted, pond, tentSpots, hideSpots, tentTap, buildSite };
}

// Hand-measured anchors for the paintings this world has already
// adopted, keyed by their exact blob keys (measured off the stored
// paintings themselves: farm beds, pond water, kitchen / workbench /
// plaza / tent / campfire positions). seedStageAnchors writes these
// into the world state once; paintings adopted afterwards get their
// anchors measured by the vision pass in verifyStagePainting.
const KNOWN_BG_ANCHORS: Record<string, BgAnchors> = {
  "stage-bg-2-a1-1795490798708": {
    spots: {
      plaza: { x: 48, y: 60 }, bonfire: { x: 33, y: 76 }, tree: { x: 72, y: 60 },
      flowers: { x: 30, y: 93 }, gate: { x: 24, y: 95 }, meadow: { x: 55, y: 40 },
    },
    farmPlots: [],
    planted: null,
    pond: null,
    tentSpots: [
      { x: 4, y: 76 }, { x: 13, y: 74 }, { x: 5, y: 82 }, { x: 14, y: 80 }, { x: 22, y: 84 },
    ],
    hideSpots: [
      { x: 84, y: 58, cover: "🌳" }, { x: 14, y: 50, cover: "🌿" },
      { x: 60, y: 80, cover: "🌿" }, { x: 30, y: 95, cover: "🌷" },
    ],
    tentTap: { left: 3, top: 55, width: 19, height: 18 },
    buildSite: { x: 62, y: 80 },
  },
  "stage-bg-3-a1-1795520322562": {
    spots: {
      bench: { x: 66, y: 88 }, plaza: { x: 50, y: 60 }, bonfire: { x: 27, y: 58 },
      tree: { x: 72, y: 60 }, flowers: { x: 30, y: 93 }, gate: { x: 24, y: 95 },
      meadow: { x: 55, y: 40 },
    },
    farmPlots: [],
    planted: null,
    pond: null,
    tentSpots: [
      { x: 5, y: 64 }, { x: 15, y: 62 }, { x: 25, y: 65 }, { x: 10, y: 69 }, { x: 20, y: 68 },
    ],
    hideSpots: [
      { x: 84, y: 58, cover: "🌳" }, { x: 14, y: 50, cover: "🌿" },
      { x: 66, y: 80, cover: "🪑" }, { x: 30, y: 95, cover: "🌷" },
    ],
    tentTap: { left: 0, top: 33, width: 20, height: 21 },
    buildSite: { x: 30, y: 44 },
  },
  "stage-bg-5-a1-1795617166903": {
    spots: {
      kitchen: { x: 29, y: 54 }, bench: { x: 60, y: 88 }, plaza: { x: 42, y: 62 },
      pondside: { x: 55, y: 64 }, bonfire: { x: 22, y: 66 }, tree: { x: 70, y: 54 },
      flowers: { x: 30, y: 93 }, gate: { x: 24, y: 95 }, meadow: { x: 55, y: 40 },
    },
    farmPlots: [],
    planted: null,
    pond: { cx: 78, cy: 66, rx: 20, ry: 16 },
    tentSpots: [
      { x: 5, y: 74 }, { x: 15, y: 72 }, { x: 25, y: 75 }, { x: 10, y: 79 }, { x: 20, y: 78 },
    ],
    hideSpots: [
      { x: 82, y: 52, cover: "🌳" }, { x: 24, y: 50, cover: "🌿" },
      { x: 60, y: 80, cover: "🪑" }, { x: 30, y: 95, cover: "🌷" },
    ],
    tentTap: { left: 0, top: 37, width: 18, height: 24 },
    buildSite: { x: 10, y: 48 },
  },
  "stage-bg-6-a2-1795763529152": {
    spots: {
      kitchen: { x: 35, y: 58 }, bench: { x: 56, y: 88 }, plaza: { x: 50, y: 60 },
      pondside: { x: 58, y: 68 }, farm: { x: 20, y: 57 }, bonfire: { x: 25, y: 80 },
      tree: { x: 74, y: 58 }, flowers: { x: 35, y: 92 }, gate: { x: 24, y: 95 },
      meadow: { x: 55, y: 40 },
    },
    farmPlots: [
      { id: 1, x: 19, y: 35 }, { id: 2, x: 9, y: 39 }, { id: 3, x: 16, y: 51 },
    ],
    planted: { x: 21, y: 46 },
    pond: { cx: 79, cy: 69, rx: 19, ry: 15 },
    tentSpots: [
      { x: 5, y: 86 }, { x: 15, y: 84 }, { x: 25, y: 87 }, { x: 10, y: 91 }, { x: 20, y: 90 },
    ],
    hideSpots: [
      { x: 80, y: 57, cover: "🌳" }, { x: 30, y: 52, cover: "🌿" },
      { x: 56, y: 80, cover: "🪑" }, { x: 35, y: 95, cover: "🌷" },
    ],
    tentTap: { left: 0, top: 55, width: 17, height: 23 },
    buildSite: { x: 54, y: 34 },
  },
};

function parseDesignState(text: string | null | undefined): BuildDesignState | null {
  const raw = parseJson<Partial<BuildDesignState> | null>(text ?? "null", null);
  if (!raw || typeof raw.forStage !== "number" || !Array.isArray(raw.proposals)) return null;
  const proposals = raw.proposals
    .filter(
      (p): p is DesignProposal =>
        !!p && typeof p.name === "string" && typeof p.desc === "string" && typeof p.proposer === "string",
    )
    .slice(0, 3);
  if (proposals.length < 2) return null;
  return {
    forStage: raw.forStage,
    proposals,
    adopted: typeof raw.adopted === "number" && raw.adopted >= 0 && raw.adopted < proposals.length ? raw.adopted : null,
  };
}

function parseDesigns(text: string | null | undefined): Record<string, AdoptedDesign> {
  const raw = parseJson<Record<string, Partial<AdoptedDesign>> | null>(text ?? "null", null) ?? {};
  const out: Record<string, AdoptedDesign> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v && typeof v.name === "string" && typeof v.proposer === "string") {
      out[k] = {
        name: v.name,
        desc: typeof v.desc === "string" ? v.desc : "",
        proposer: v.proposer,
        by: v.by === "sensei" ? "sensei" : "vote",
      };
    }
  }
  return out;
}

function parseBgState(text: string | null | undefined): BuildBgState {
  const raw = parseJson<Partial<BuildBgState> | null>(text ?? "null", null) ?? {};
  return {
    keys: raw.keys && typeof raw.keys === "object" ? (raw.keys as Record<string, string>) : {},
    pending: typeof raw.pending === "number" ? raw.pending : null,
    candidate:
      raw.candidate && typeof raw.candidate.stage === "number" && typeof raw.candidate.key === "string"
        ? { stage: raw.candidate.stage, key: raw.candidate.key, attempt: typeof raw.candidate.attempt === "number" ? raw.candidate.attempt : 1 }
        : null,
    failed: raw.failed && typeof raw.failed === "object" ? (raw.failed as Record<string, boolean>) : {},
    retryMissing: Array.isArray(raw.retryMissing) ? raw.retryMissing.filter((x): x is string => typeof x === "string") : [],
    tentTiers: ((): Record<string, number> => {
      const out: Record<string, number> = {};
      if (raw.tentTiers && typeof raw.tentTiers === "object") {
        for (const [k, v] of Object.entries(raw.tentTiers as Record<string, unknown>)) {
          if (v === 0 || v === 1) out[k] = v;
        }
      }
      return out;
    })(),
    tentFailedTier: ((): Record<string, number> => {
      const out: Record<string, number> = {};
      if (raw.tentFailedTier && typeof raw.tentFailedTier === "object") {
        for (const [k, v] of Object.entries(raw.tentFailedTier as Record<string, unknown>)) {
          if (v === 0 || v === 1) out[k] = v;
        }
      }
      return out;
    })(),
    anchors: ((): Record<string, BgAnchors> => {
      const out: Record<string, BgAnchors> = {};
      if (raw.anchors && typeof raw.anchors === "object") {
        for (const [k, v] of Object.entries(raw.anchors as Record<string, unknown>)) {
          const a = sanitizeAnchors(v);
          if (a) out[k] = a;
        }
      }
      return out;
    })(),
  };
}

// ------------------------------------------------------------ interiors
// Furnishing levels for the tent / house interiors. Level 0 is the
// bare minimum (sleeping bags on the ground / futons in an empty
// room); each level adds furnishings. Built-in paintings exist per
// level; on top of them, a world's own chained candidate can be
// generated + vision-verified per slot, exactly like the garden's
// stage paintings — the built-in (or previously adopted) interior
// is displayed until a candidate passes, so a broken interior can
// never get in.
interface InteriorAnchors {
  sleepSpots: { x: number; y: number }[]; // one per bed / sleeping bag, back-to-front (house) or left-to-right (tent)
}

interface InteriorRemodelState {
  forSlot: string; // slot the meeting is about ("house-2")
  proposals: DesignProposal[];
  adopted: number | null;
}

interface InteriorBgState {
  keys: Record<string, string>; // slot ("tent-1") -> adopted blob key
  pending: string | null; // slot awaiting generate + verify
  candidate: { slot: string; key: string; attempt: number } | null;
  failed: Record<string, boolean>;
  retryMissing: string[];
  // Measured sleeping layout per adopted painting, keyed by slot —
  // the interior counterpart of the garden's bgAnchors. A generated
  // interior puts its beds / sleeping bags where it likes; without
  // this, sleepers were placed by the built-in paintings' layout and
  // floated in mid-air over the adopted picture.
  anchors: Record<string, InteriorAnchors>;
  // 模様替え (interior remodel): the design-meeting machinery of the
  // garden, applied indoors. `remodel` is the open meeting for one
  // slot; `designs` remembers the adopted design per slot (the exact
  // slot's design drives a redecoration painting; a lower slot's
  // design is inherited as the direction when the level rises);
  // `remodelDay` is the localDate of the last adopted remodel (the
  // one-per-day gate); `remodelSlot` marks a pending painting whose
  // adoption is a remodel completion (celebration + album memory),
  // as opposed to a plain furnishing level-up.
  remodel: InteriorRemodelState | null;
  designs: Record<string, AdoptedDesign>;
  remodelDay: string | null;
  remodelSlot: string | null;
  // Blob key of the candidate whose remodel completion has already
  // been celebrated (diary entry + album memory + mood). Recorded in
  // the same atomic state write that adopts the painting, so one
  // remodel cycle — identified by its candidate painting — can never
  // be celebrated twice, however many verify invocations race it.
  remodelCelebratedKey: string | null;
}

function parseInteriorBg(text: string | null | undefined): InteriorBgState {
  const raw = parseJson<Partial<InteriorBgState> | null>(text ?? "null", null) ?? {};
  const anchors: Record<string, InteriorAnchors> = {};
  if (raw.anchors && typeof raw.anchors === "object") {
    for (const [slot, a] of Object.entries(raw.anchors as Record<string, Partial<InteriorAnchors>>)) {
      if (a && Array.isArray(a.sleepSpots)) {
        const sleepSpots = a.sleepSpots
          .filter((p): p is { x: number; y: number } => !!p && typeof p.x === "number" && typeof p.y === "number")
          .slice(0, 5);
        if (sleepSpots.length > 0) anchors[slot] = { sleepSpots };
      }
    }
  }
  const proposalsOf = (v: unknown): DesignProposal[] =>
    Array.isArray(v)
      ? v
          .filter(
            (p): p is DesignProposal =>
              !!p &&
              typeof p === "object" &&
              typeof (p as DesignProposal).name === "string" &&
              typeof (p as DesignProposal).desc === "string" &&
              typeof (p as DesignProposal).proposer === "string",
          )
          .slice(0, 3)
      : [];
  const designs: Record<string, AdoptedDesign> = {};
  if (raw.designs && typeof raw.designs === "object") {
    for (const [slot, d] of Object.entries(raw.designs as Record<string, Partial<AdoptedDesign>>)) {
      if (d && typeof d.name === "string" && typeof d.desc === "string" && typeof d.proposer === "string") {
        designs[slot] = { name: d.name, desc: d.desc, proposer: d.proposer, by: d.by === "vote" ? "vote" : "sensei" };
      }
    }
  }
  const remodelRaw = raw.remodel as Partial<InteriorRemodelState> | null | undefined;
  return {
    keys: raw.keys && typeof raw.keys === "object" ? (raw.keys as Record<string, string>) : {},
    pending: typeof raw.pending === "string" ? raw.pending : null,
    candidate:
      raw.candidate && typeof raw.candidate.slot === "string" && typeof raw.candidate.key === "string"
        ? { slot: raw.candidate.slot, key: raw.candidate.key, attempt: typeof raw.candidate.attempt === "number" ? raw.candidate.attempt : 1 }
        : null,
    failed: raw.failed && typeof raw.failed === "object" ? (raw.failed as Record<string, boolean>) : {},
    retryMissing: Array.isArray(raw.retryMissing) ? raw.retryMissing.filter((x): x is string => typeof x === "string") : [],
    anchors,
    remodel:
      remodelRaw && typeof remodelRaw.forSlot === "string" && proposalsOf(remodelRaw.proposals).length >= 2
        ? {
            forSlot: remodelRaw.forSlot,
            proposals: proposalsOf(remodelRaw.proposals),
            adopted: typeof remodelRaw.adopted === "number" ? remodelRaw.adopted : null,
          }
        : null,
    designs,
    remodelDay: typeof raw.remodelDay === "string" ? raw.remodelDay : null,
    remodelSlot: typeof raw.remodelSlot === "string" ? raw.remodelSlot : null,
    remodelCelebratedKey: typeof raw.remodelCelebratedKey === "string" ? raw.remodelCelebratedKey : null,
  };
}

// What each furnishing level adds, and what must survive a chained
// regeneration (the vision check's landmarks per slot).
const FURNISH_STEPS: Record<"tent" | "house", { add: string; landmarks: { key: string; desc: string }[] }[]> = {
  tent: [
    { add: "", landmarks: [{ key: "sleeping-bags", desc: "sleeping bags laid out on the bare ground inside the tent" }] },
    {
      add: "a warm hanging lantern and a woven rug under the sleeping bags",
      landmarks: [
        { key: "sleeping-bags", desc: "the sleeping bags still laid out inside the tent" },
        { key: "lantern", desc: "a hanging lantern glowing warmly" },
        { key: "rug", desc: "a woven rug on the tent floor" },
      ],
    },
    {
      add: "soft cushions, a small low shelf with folded blankets and tiny treasures",
      landmarks: [
        { key: "sleeping-bags", desc: "the sleeping bags still laid out inside the tent" },
        { key: "lantern", desc: "a hanging lantern glowing warmly" },
        { key: "rug", desc: "a woven rug on the tent floor" },
        { key: "cushions", desc: "soft cushions near the sleeping bags" },
        { key: "shelf", desc: "a small low shelf with folded blankets" },
      ],
    },
    {
      add: "wall decorations, a string of small flags, a kettle corner and potted herbs — the finished cozy tent",
      landmarks: [
        { key: "sleeping-bags", desc: "the sleeping bags still laid out inside the tent" },
        { key: "lantern", desc: "a hanging lantern glowing warmly" },
        { key: "shelf", desc: "a small low shelf with folded blankets" },
        { key: "flags", desc: "a string of small decorative flags" },
      ],
    },
  ],
  house: [
    { add: "", landmarks: [{ key: "futons", desc: "futons laid out in the otherwise bare room" }] },
    {
      add: "a woven rug in the living area and a warm ceiling lantern",
      landmarks: [
        { key: "futons", desc: "the futons / beds still in the room" },
        { key: "rug", desc: "a woven rug in the living area" },
        { key: "lantern", desc: "a warm ceiling lantern" },
      ],
    },
    {
      add: "a low table with cushions, a bookshelf and a small kitchen shelf with jars",
      landmarks: [
        { key: "futons", desc: "the futons / beds still in the room" },
        { key: "rug", desc: "a woven rug in the living area" },
        { key: "table", desc: "a low table with cushions" },
        { key: "bookshelf", desc: "a bookshelf with books" },
      ],
    },
    {
      add: "wall art, potted plants, a reading lamp and homey decorations — the finished lived-in house",
      landmarks: [
        { key: "futons", desc: "the futons / beds still in the room" },
        { key: "table", desc: "a low table with cushions" },
        { key: "bookshelf", desc: "a bookshelf with books" },
        { key: "plants", desc: "potted plants by the window" },
      ],
    },
  ],
};

function interiorLandmarks(slot: string): { key: string; desc: string }[] {
  const [which, lvl] = slot.split("-");
  const steps = FURNISH_STEPS[which as "tent" | "house"];
  const step = steps?.[Number(lvl) || 0];
  return step ? step.landmarks : [];
}

// The design in effect for a slot: the design adopted for this exact
// slot (a redecoration), else the design of the highest lower slot of
// the same building, inherited as the room's design direction when
// the furnishing level rises.
function interiorDesignFor(bg: InteriorBgState, slot: string): { design: AdoptedDesign; inherited: boolean } | null {
  const exact = bg.designs[slot];
  if (exact) return { design: exact, inherited: false };
  const [which, lvlStr] = slot.split("-");
  const level = Number(lvlStr) || 0;
  for (let l = level - 1; l >= 0; l--) {
    const d = bg.designs[`${which}-${l}`];
    if (d) return { design: d, inherited: true };
  }
  return null;
}

function interiorPaintingPrompt(
  slot: string,
  retryMissing: string[],
  design: AdoptedDesign | null = null,
  designInherited = false,
): string {
  const [which, lvlStr] = slot.split("-");
  const level = Number(lvlStr) || 0;
  const steps = FURNISH_STEPS[which as "tent" | "house"];
  const step = steps?.[level];
  const prev = steps?.[level - 1];
  const missingNote =
    retryMissing.length > 0
      ? ` IMPORTANT: a previous attempt lost these existing things — draw them clearly this time: ${retryMissing.join(", ")}.`
      : "";
  const base =
    which === "tent"
      ? "A small canvas tent interior seen from the entrance: warm beige canvas walls sloping up to a peak, five small sleeping bags laid in a gentle row on the ground, a little entrance flap on the right, soft light leaking in from the campfire outside."
      : "A cozy small house interior in storybook watercolor: a tiny kitchen on the left with a stove and shelves, a living area in the center with a low table, and five small beds/futons in a row on the right, one round window above the beds.";
  if (design && !designInherited) {
    // A redecoration: same furnishings, same places — only the
    // colors, patterns, fabrics and small decorations change.
    return [
      `Paint this storybook watercolor interior illustration: ${base}`,
      `This is furnishing level ${level} of ${FURNISH_MAX}: every furnishing of this level is already here${prev ? ` (the latest step added: ${prev.add || "just the sleeping arrangements"})` : ""} and must stay exactly in place.`,
      `This painting is a redecoration to an adopted design, "${design.name}": ${design.desc} Restyle the room to that design — colors, patterns, fabrics, wall decorations and small ornaments follow it. Do not add or remove furniture, and do not move or resize the beds / futons / sleeping bags.${missingNote}`,
      `Warm, gentle picture-book style, no characters, no text.`,
    ].join(" ");
  }
  return [
    `Paint this storybook watercolor interior illustration: ${base}`,
    `This is furnishing level ${level} of ${FURNISH_MAX}: everything from the earlier levels is already here${prev ? ` (previous step added: ${prev.add || "just the sleeping arrangements"})` : ""}.`,
    `The furnishing has grown by one step: add ${step?.add ?? "a few homey furnishings"}. Nothing that already exists may disappear or move.${missingNote}`,
    ...(design
      ? [
          `Keep the room's established design direction, "${design.name}": ${design.desc} The same colors, patterns and mood carry over from the previous level into this one.`,
        ]
      : []),
    `Warm, gentle picture-book style, no characters, no text.`,
  ].join(" ");
}

// Mark a furnishing slot as needing a chained painting (called when
// a level rises). An already-pending slot is left alone.
async function markInteriorPending(db: Db, slot: string) {
  const [st] = await db.select().from(schema.worldState).limit(1);
  const bg = parseInteriorBg(st?.interiorBg);
  if (bg.pending === slot || bg.failed[slot] || bg.keys[slot]) return;
  if (bg.pending) return; // one at a time; the client drives it
  bg.pending = slot;
  await db.update(schema.worldState).set({ interiorBg: JSON.stringify(bg) }).where(eq(schema.worldState.id, 1));
}

// Fallback interior designs per building, used only when proposal
// generation fails. Persona-neutral; the meeting assigns them to the
// three proposers of the day.
const INTERIOR_DESIGN_FEATURES: Record<"tent" | "house", { name: string; desc: string }[]> = {
  house: [
    { name: "星降るリビング", desc: "紺と金の星模様のラグとクッションで統一した部屋。壁には小さな星図を掛け、窓辺に金色のランプを置く。" },
    { name: "森の木漏れ日ルーム", desc: "緑と生成りの布でまとめた部屋。壁に葉っぱのガーランドを巡らせ、台所の棚にはハーブの鉢を並べる。" },
    { name: "まんまる月夜ルーム", desc: "白と水色の丸いモチーフでそろえた部屋。丸い壁掛けと月模様の布団カバーで、静かな夜の雰囲気にする。" },
  ],
  tent: [
    { name: "焚き火色テント", desc: "オレンジと茶色の温かい色でまとめたテントの中。寝袋は色違いのチェック柄で、入口に小さな旗を吊るす。" },
    { name: "星降るテント", desc: "紺色の寝袋と星模様の敷物で、夜空みたいなテントの中。ランタンの明かりが星の代わりに瞬く。" },
    { name: "森の苔むしテント", desc: "緑と生成りで森の中みたいに。葉っぱ柄の敷物を敷いて、木の実のモビールを天井から吊るす。" },
  ],
};

// Hold the remodel design meeting for one interior slot: three
// residents each propose a redecoration design (colors / patterns /
// mood only — the furnishing set of the level never changes), the
// meeting joins the diary as kind "design", and the proposals are
// stored until せんせい adopts one. Mirrors ensureDesignProposals,
// but a remodel meeting is opened on demand (せんせい's button or a
// debug force), not by the tick.
async function holdInteriorRemodelMeeting(
  ctx: Ctx,
  db: Db,
  args: {
    which: "tent" | "house";
    level: number;
    residents: ResidentRow[];
    phase: Phase;
    weather: Weather;
    localDate: string;
  },
): Promise<DesignProposal[]> {
  const slot = `${args.which}-${args.level}`;
  const roomName = args.which === "house" ? "おうちの中" : "テントの中";
  const start = hashStr(`${args.localDate}|${slot}`) % RESIDENT_IDS.length;
  const proposers = [0, 2, 4].map((off) => RESIDENT_IDS[(start + off) % RESIDENT_IDS.length] as string);
  let proposals: DesignProposal[] = [];
  try {
    const out = await ctx.inference.complete(
      [
        `小さな箱庭の住民たちが、「${roomName}」の模様替え（内装デザインの変更）の会議を開いている。`,
        `部屋には備品レベル${args.level}までの家具と寝具がそろっている。備品の数・種類・配置は変えられない。変えられるのは、色・柄・素材・壁の飾り・小物・全体の雰囲気だけ。`,
        `提案者と性格:\n${personaBlock(proposers)}`,
        `各提案者が1案ずつ、自分の性格や好きなものが滲む内装デザイン案を出してください。`,
        `name: 短いデザイン名（12文字以内。例「星降るリビング」）。`,
        `desc: 色・柄・素材・雰囲気が絵に描ける一文（60文字以内）。備品を増やしたり減らしたりする内容は入れない。`,
        `proposer: 提案者のid。提案は全部で${proposers.length}件、提案者ごとに1件ずつ。`,
      ].join("\n"),
      { schema: designProposalsSchema },
    );
    proposals = out.proposals
      .map((p, i) => ({
        name: p.name.trim().slice(0, 24),
        desc: p.desc.trim().slice(0, 90),
        proposer: RESIDENT_IDS.includes(p.proposer as ResidentId) ? p.proposer : (proposers[i] ?? proposers[0] as string),
      }))
      .filter((p) => p.name && p.desc)
      .slice(0, 3);
  } catch {
    proposals = [];
  }
  if (proposals.length < 2) {
    const feats = INTERIOR_DESIGN_FEATURES[args.which];
    proposals = feats.map((f, i) => ({ name: f.name, desc: f.desc, proposer: proposers[i] ?? proposers[0] as string }));
  }
  const [st] = await db.select().from(schema.worldState).limit(1);
  const bg = parseInteriorBg(st?.interiorBg);
  bg.remodel = { forSlot: slot, proposals, adopted: null };
  await db.update(schema.worldState).set({ interiorBg: JSON.stringify(bg) }).where(eq(schema.worldState.id, 1));
  const cast = proposers
    .map((id) => args.residents.find((r) => r.id === id))
    .filter((r): r is ResidentRow => !!r);
  const out = await genEventDialogue(ctx, {
    participants: cast,
    situation:
      `${roomName}の模様替え会議。備品はそのままに、色や雰囲気を変える案として` +
      proposals.map((p) => `${NAMES[p.proposer as ResidentId]}案『${p.name}』（${p.desc}）`).join("、") +
      `が出そろった。提案者たちが自分の案を推し合う、わくわくした会話を2〜3行。`,
    phase: args.phase,
    weather: args.weather,
    fallback: {
      narration: `${roomName}の模様替えに向けて会議が開かれた。${proposals.map((p) => `${NAMES[p.proposer as ResidentId]}案『${p.name}』`).join("、")}の${proposals.length}案が出て、部屋の生まれ変わりが楽しみになった。気に入った案があれば、せんせいが選ぶこともできる。`,
      lines: proposals.slice(0, 3).map((p) => ({
        speaker: p.proposer,
        text: `『${p.name}』はどう？ ${p.desc}`,
      })),
    },
  });
  await addLog(db, "design", `${roomName}の模様替え会議`, out.narration, out.lines, proposers);
  return proposals;
}

// Fallback proposals per project, used only when generation fails.
// Persona-neutral visual designs; the meeting assigns them to the
// three proposers of the day.
const PROJECT_DESIGN_FEATURES: Record<string, { name: string; desc: string }[]> = {
  bonfire: [
    { name: "星空テント", desc: "紺色のキャンバスに小さな星模様を縫い付けたテント。焚き火は石を円く並べた素朴な炉で、夜は星と火の両方が灯る。" },
    { name: "まんまるテント", desc: "丸みのあるドーム型のテントで、入口には小さな軒とランタンフック。焚き火のそばに丸太の腰掛けを並べる。" },
    { name: "森の隠れ家テント", desc: "緑のキャンバスに木の枝の骨組みを見せた、森に溶け込むテント。焚き火には吊り鍋をかけられる三脚つき。" },
  ],
  path: [
    { name: "渦巻き広場", desc: "丸い石を渦巻き模様に敷いた広場。小道は花畑を縫うようにゆるく曲がり、真ん中に小さな日時計を置く。" },
    { name: "星降る広場", desc: "濃い石と白い石で星の形を描いた広場。小道の縁には小さな野花を植え、夜は星が二重に瞬く。" },
    { name: "木漏れ日広場", desc: "大小の平たい石を飛び石のように散らした広場。隅に腰掛け用の大きな切り株をひとつ置く。" },
  ],
  workbench: [
    { name: "ごつごつ作業台", desc: "太い角材を組んだ無骨な作業台。天板には傷と測り跡がいっぱいで、横に工具掛けの板がつく。" },
    { name: "緑の屋根の作業台", desc: "小さな片流れ屋根つきの作業台。屋根には蔦が這い、雨の日でも少しだけ作業ができる。" },
    { name: "並べ上手な作業台", desc: "引き出しと小箱がいっぱいの作業台。材料ごとに居場所が決まっていて、探し物ゼロを目指す。" },
  ],
  kitchen: [
    { name: "煙突かまど台所", desc: "石組みのかまどに小さな煙突つき。横に吊り棚と水瓶を置いて、煙がまっすぐ空へ抜ける。" },
    { name: "青いタイルの台所", desc: "かまどの前に青いタイルを貼った台所。調理台は白木で明るく、ハーブの鉢が並ぶ。" },
    { name: "焚き火キッチン", desc: "焚き火を囲む半円の調理場。吊り鍋と焼き網が主役で、みんなで囲んで作れる。" },
  ],
  pond: [
    { name: "蓮の池", desc: "水面に蓮の葉と淡いピンクの花が浮かぶ静かな池。縁は丸い石で囲み、カエルが一匹住みつく。" },
    { name: "飛び込み池", desc: "平らな大岩が水に張り出した池。岩の上から飛び込める深さで、水は澄んで底の小石が見える。" },
    { name: "星映しの池", desc: "縁を低く滑らかに整えた池。風のない夜は水面が鏡になって、星空がそのまま映る。" },
  ],
  farm: [
    { name: "三日月畑", desc: "三日月の形に区切った畑。曲線の畝に沿って野菜が並び、真ん中に案山子が立つ。" },
    { name: "色とりどり畑", desc: "畝ごとに違う色の野菜を植えた畑。実りの季節は畑そのものがパッチワークみたいになる。" },
    { name: "水路の畑", desc: "小さな水路を引いた畑。水の音を聞きながら育てる、涼しげな畝と丸太の水門つき。" },
  ],
  house: [
    { name: "丸太の小屋", desc: "丸太を積んだ壁と赤い三角屋根の小屋。窓辺に花箱、玄関に小さな明かりが灯る。" },
    { name: "白壁の家", desc: "白い漆喰の壁に青い窓枠の家。屋根には小さな煙突と風見鶏がついている。" },
    { name: "蔦の家", desc: "壁一面に蔦が這う、森に溶け込む家。丸い窓と丸いドアで、物語の中みたいな佇まい。" },
  ],
  deck: [
    { name: "星見デッキ", desc: "一段低く広げた木のデッキ。布団を並べるとちょうど星空が正面に来る、寝転び専用の設計。" },
    { name: "屋根つきデッキ", desc: "半分だけ小さな屋根のあるデッキ。急な小雨なら布団を寄せるだけでしのげる。" },
    { name: "段々デッキ", desc: "二段の段差があるデッキ。上の段は枕元、下の段は足元に、星を見る特等席つき。" },
  ],
  bridge: [
    { name: "太鼓橋と灯籠", desc: "緩やかな太鼓橋に、両岸に石灯籠をひとつずつ。夜は灯りが水面に揺れる。" },
    { name: "まっすぐ橋と吊りランタン", desc: "実直なまっすぐの木橋。欄干から小さなランタンを吊るして、夜の渡りも安心。" },
    { name: "飛び石橋", desc: "橋の代わりに大きな飛び石を並べた渡り。そばの杭にランタンを掛けて足元を照らす。" },
  ],
  treehouse: [
    { name: "見晴らしツリーハウス", desc: "幹を囲む展望デッキつきの小屋。はしごはロープ式で、窓からは庭が全部見渡せる。" },
    { name: "まんまるツリーハウス", desc: "丸い壁と丸窓の小屋。屋根には小さな天窓があって、寝転んで星が見える。" },
    { name: "秘密基地ツリーハウス", desc: "合言葉で開く小さなドアつき。旗を立てるポールと、伝言用の滑車バケツがある。" },
  ],
  // 開拓編
  camp: [
    { name: "丸太囲いの野営地", desc: "焚き火を丸太のベンチで囲んだ野営地。テントは川風を避けて岩陰に張る。" },
    { name: "星見の野営地", desc: "空が広く見える開けた場所に張ったテント。焚き火は平たい石で囲む。" },
    { name: "木陰の野営地", desc: "大木の根元に寄せたテントと、枝に吊るしたランタン。焚き火に吊り鍋。" },
  ],
  kbench: [
    { name: "切り株作業台", desc: "大きな切り株を天板にした作業台。横の枝に道具をぶら下げる。" },
    { name: "丸太組み作業台", desc: "割った丸太を組んだ頑丈な作業台。下に木っ端の箱つき。" },
  ],
  storehouse: [
    { name: "高床の貯蔵庫", desc: "ネズミよけの高床にした小さな貯蔵庫。軒下に干し魚がずらり。" },
    { name: "燻製小屋つき貯蔵庫", desc: "石組みの燻製かまどを抱いた貯蔵庫。煙がいい匂いを運ぶ。" },
    { name: "干し棚の並ぶ蔵", desc: "日当たりのいい斜面に干し棚を三段並べた、明るい蔵。" },
  ],
  logbridge: [
    { name: "一本丸太の橋", desc: "太い丸太を一本渡し、ロープの手すりを張った素朴な橋。" },
    { name: "二本丸太の広い橋", desc: "丸太を二本並べて板を打った、荷物も運べる広めの橋。" },
  ],
  field: [
    { name: "石垣の畑", desc: "拾った石で低い石垣を積み、その上に杭の柵を立てた畑。" },
    { name: "枝編みの柵の畑", desc: "しなる枝を編んだ柵でぐるりと囲んだ、丸っこい畑。" },
  ],
  smithy: [
    { name: "煙突鍛冶場", desc: "石を積んだ炉と高い煙突。金床は川原の大石を磨いたもの。" },
    { name: "ふいごの鍛冶場", desc: "大きな革のふいごが自慢の鍛冶場。壁に道具がずらりと掛かる。" },
  ],
  cabin: [
    { name: "丸太小屋", desc: "自分たちで伐った丸太を積んだ小屋。窓辺に干し草の花かご。" },
    { name: "石と木の家", desc: "下半分を川原の石、上を板張りにした家。煙突から細い煙。" },
  ],
  futondeck: [
    { name: "川見デッキ", desc: "川のせせらぎが聞こえる向きに張り出した布団デッキ。" },
    { name: "屋根つき布団デッキ", desc: "半分だけ板屋根をかけたデッキ。夜露をしのげる。" },
  ],
  mineshaft: [
    { name: "ランタン坑道", desc: "太い梁で入口を補強し、奥までランタンを点々と吊るした坑道。" },
    { name: "トロッコ坑道", desc: "木のレールと小さなトロッコを据えた、探検気分の坑道。" },
  ],
  stargazer: [
    { name: "天窓のツリーハウス", desc: "屋根に大きな天窓。寝転ぶと星がまるごと見える。" },
    { name: "展望台ツリーハウス", desc: "てっぺんに丸い展望台つき。星座盤を刻んだ手すり。" },
  ],
};

// English scene description per project, mirroring the built-in stage
// paintings; used to compose painting prompts and the vision checklist.
const PROJECT_SCENE_DESC: Record<string, string> = {
  bonfire: "a khaki canvas tent and a small stone-ringed campfire on the left side of the meadow",
  path: "a winding stepping-stone path leading to a round flat-stone plaza at the center",
  workbench: "a sturdy wooden workbench with tools on it at the lower center-right",
  kitchen: "a small outdoor kitchen shelter with a stone stove and hanging pans at the center-left",
  pond: "a pond with lily pads at the base of the big tree on the right",
  farm: "three small farm plots with neat crop rows at the left-center",
  house: "a small cozy cottage with a round window in the left background",
  deck: "a low wooden deck with folded futons at the lower-left",
  bridge: "a small arched wooden bridge over the pond and two stone lanterns",
  treehouse: "a small wooden treehouse with a rope ladder in the big tree's branches",
};

// 開拓編: English scene description per frontier project (painting
// prompts + the vision checklist), and the frontier's own landmarks.
const KAITAKU_SCENE_DESC: Record<string, string> = {
  camp: "a small campsite with a khaki canvas tent and a stone-ringed campfire",
  kbench: "a rough wooden workbench made of split logs with tools on it",
  storehouse: "a small wooden storehouse with a drying rack hung with fish and nuts beside it",
  logbridge: "a simple log bridge crossing the river",
  field: "a small tilled vegetable field enclosed by a wooden fence",
  smithy: "a small stone smithy with a chimney and an anvil",
  cabin: "a small cozy log cabin with a round window",
  futondeck: "a low wooden deck with folded futons",
  mineshaft: "wooden support beams framing the cave entrance like a mine shaft, with a lantern",
  stargazer: "a small wooden treehouse with a rope ladder, built in a tall tree for stargazing",
};
const KAITAKU_BASE_LANDMARKS = [
  { key: "river", desc: "a river flowing through the picture" },
  { key: "cave", desc: "a dark cave entrance in a rocky hillside" },
];

// 開拓編: the camp's shelter is STAGED by cloth. Until the first
// cloth is woven on a land there is no cloth to pitch a tent with,
// so the camp's shelter is a makeshift lean-to of lashed branches
// and broad leaves （仮ごしらえ）; the first woven cloth upgrades it
// to the proper canvas tent (the design meeting's adopted design is
// the tent's design, realised at that moment). Tier 0 = lean-to,
// tier 1 = canvas tent. The original garden has no cloth economy and
// keeps its canvas tent from the start (tier 1).
function tentTierOf(kt: KaitakuState): 0 | 1 {
  if (kt.cycle === 0) return 1;
  return kt.cloth >= 1 ? 1 : 0;
}
function campSceneDesc(tier: 0 | 1): string {
  return tier === 1
    ? (KAITAKU_SCENE_DESC.camp as string)
    : "a small campsite with a makeshift lean-to shelter of lashed branches and broad green leaves (clearly handmade, no cloth or canvas anywhere) beside a stone-ringed campfire";
}

function landOfGid(gid: number): { cycle: number; stage: number } {
  return { cycle: Math.floor(gid / GID_STRIDE), stage: gid % GID_STRIDE };
}

// Everything that must still be visible in a stage painting: the big
// tree plus one landmark per completed project — or, on a frontier
// land, the river and the cave plus each completed frontier project.
// Takes the global stage id.
function stageLandmarks(gid: number, tentTier: 0 | 1 = 1): { key: string; desc: string }[] {
  const { cycle, stage } = landOfGid(gid);
  if (cycle > 0) {
    const out = [...KAITAKU_BASE_LANDMARKS];
    for (let i = 0; i < stage && i < KAITAKU_PROJECTS.length; i++) {
      const p = KAITAKU_PROJECTS[i] as KaitakuProjectDef;
      out.push({ key: p.key, desc: p.key === "camp" ? campSceneDesc(tentTier) : (KAITAKU_SCENE_DESC[p.key] ?? p.name) });
    }
    return out;
  }
  const out = [{ key: "tree", desc: "a very large tree with a thick trunk on the right side" }];
  for (let i = 0; i < stage && i < BUILD_PROJECTS.length; i++) {
    const p = BUILD_PROJECTS[i] as BuildProject;
    out.push({ key: p.key, desc: PROJECT_SCENE_DESC[p.key] ?? p.name });
  }
  return out;
}

// Vision layout pass for a painting that just passed verification:
// measure where the facilities actually are in THIS picture, so the
// client can anchor its chips / spots / pond keep-out to the painting
// on screen instead of the built-in paintings' layout. Best-effort —
// any failure returns null and the stage simply keeps the built-in
// layout.
const paintingLayoutSchema = z.object({
  spots: z.array(z.object({ key: z.string(), x: z.number(), y: z.number() })),
  farmPlots: z.array(z.object({ x: z.number(), y: z.number() })),
  planted: z.object({ x: z.number(), y: z.number() }).nullable(),
  pond: z.object({ cx: z.number(), cy: z.number(), rx: z.number(), ry: z.number() }).nullable(),
  tentSpots: z.array(z.object({ x: z.number(), y: z.number() })),
  hideSpots: z.array(z.object({ x: z.number(), y: z.number(), cover: z.string() })),
  tentTap: z.object({ left: z.number(), top: z.number(), width: z.number(), height: z.number() }).nullable(),
  buildSite: z.object({ x: z.number(), y: z.number() }).nullable(),
});

async function measurePaintingLayout(
  ctx: Ctx,
  image: { dataBase64: string; mimeType: "image/jpeg" | "image/png" },
  frontier = false,
): Promise<BgAnchors | null> {
  try {
    const out = await ctx.inference.complete(
      frontier
        ? [
            `Measure where things are in this watercolor illustration of a small frontier clearing with a river and a cave. Every coordinate is a percentage of the picture: x = 0 at the left edge, 100 at the right edge; y = 0 at the top edge, 100 at the bottom edge.`,
            `- spots: for each place that is actually drawn, the ground point where a small person would stand (their feet on the ground). Keys: "pondside" (on the near river bank, on land), "farshore" (on the far river bank, on land), "cave" (on the ground just in front of the cave entrance), "forest" (at the edge of the trees where wood could be cut), "plaza" (the open center of the clearing), "meadow" (open grass), "bonfire" (beside the campfire), "bench" (in front of the workbench), "kitchen" (in front of the storehouse / drying rack), "bridge" (on the log bridge), "farm" (in front of the fenced field), "smithy" (in front of the smithy), "house" (in front of the cabin), "deck" (on the futon deck), "treehouse" (at the foot of the treehouse ladder), "tree" (at the base of the nearest big tree). Include only places that exist in the picture.`,
            `- farmPlots: the center of each tilled bed inside the fenced field (up to 3). Empty when there is no field.`,
            `- planted: one spare corner of the field. Null when there is no field.`,
            `- pond: the river's water in the open middle of the clearing, approximated as ONE ellipse covering the stretch of water a person walking around the clearing would have to avoid (center cx/cy and radii rx/ry, in percent).`,
            `- tentSpots: five ground points in a staggered row on open ground beside the tent (or beside the branch-and-leaf lean-to shelter, if that is what the camp has instead of a cloth tent), spaced so five small sleepers could lie side by side. Empty when there is no tent or lean-to.`,
            `- hideSpots: up to four hiding places — behind a tree (cover "🌳"), behind a rock ("🪨"), inside tall grass ("🌿"), behind the cabin ("🏠").`,
            `- tentTap: the tent's bounding box as left/top/width/height in percent (the lean-to shelter's bounding box when the camp has a lean-to instead of a cloth tent). Null when there is neither.`,
            `- buildSite: one ground point on open ground, clear of everything, where a small construction sign could stand.`,
          ].join("\n")
        : [
        `Measure where things are in this watercolor illustration of a small garden. Every coordinate is a percentage of the picture: x = 0 at the left edge, 100 at the right edge; y = 0 at the top edge, 100 at the bottom edge.`,
        `- spots: for each facility that is actually drawn, the ground point where a small person would stand in front of it (their feet on the ground). Keys: "kitchen" (the outdoor kitchen shelter), "pondside" (the west shore of the pond), "plaza" (the center of the round plaza paving), "bench" (in front of the wooden workbench), "bonfire" (beside the campfire), "tree" (at the base of the big tree), "farm" (on the ground in front of the farm plots), "house" (in front of the cottage), "deck" (on the low wooden deck), "bridge" (on the pond bridge), "treehouse" (at the foot of the treehouse ladder). Include only facilities that exist in the picture.`,
        `- farmPlots: the center of each tilled farm bed / vegetable plot (up to 3). Empty when the picture has no farm.`,
        `- planted: one spare corner of the farm area where a single extra seed could grow. Null when there is no farm.`,
        `- pond: the pond's water surface as an ellipse (center cx/cy and radii rx/ry, all in percent). Null when there is no pond.`,
        `- tentSpots: five ground points in a staggered row on open grass in front of or beside the tent, spaced so five small sleepers could lie side by side without overlapping anything. Empty when there is no tent.`,
        `- hideSpots: up to four hiding places that exist in the picture — behind the big tree (cover "🌳"), in the house's shadow ("🏠"), behind the workbench ("🪑"), inside the flower beds ("🌷"); use "🌿" for any other leafy hiding place.`,
        `- tentTap: the tent's bounding box as left/top/width/height in percent. Null when there is no tent.`,
        `- buildSite: one ground point on open grass, clear of every facility, where a small construction sign for the next project could stand.`,
      ].join("\n"),
      {
        schema: paintingLayoutSchema,
        images: [{ dataBase64: image.dataBase64, mimeType: image.mimeType, caption: "adopted garden painting" }],
      },
    );
    const spots: Record<string, { x: number; y: number }> = {};
    for (const s of out.spots) {
      if (ANCHOR_SPOT_KEYS.includes(s.key)) spots[s.key] = { x: s.x, y: s.y };
    }
    const farmPlots = [...out.farmPlots]
      .sort((a, b) => a.y + a.x - (b.y + b.x))
      .map((p, i) => ({ id: i + 1, x: p.x, y: p.y }));
    return sanitizeAnchors({
      spots,
      farmPlots,
      planted: out.planted,
      pond: out.pond,
      tentSpots: out.tentSpots,
      hideSpots: out.hideSpots,
      tentTap: out.tentTap,
      buildSite: out.buildSite,
    });
  } catch {
    return null;
  }
}

// Vision layout pass for an interior painting that just passed
// verification — the interior counterpart of measurePaintingLayout.
// Measures where the beds / sleeping bags actually are in THIS
// picture so sleepers (and residents carried to bed after a collapse)
// lie on them instead of floating where the built-in paintings keep
// theirs. The model reports, per bed, the center of its front
// (viewer-side) bottom edge; the stored anchor lifts that point by
// 3.5% — the same feet-anchor convention the hand-measured built-in
// interior tables use (bbox bottom − 3.5). Best-effort: any failure
// returns null and the slot keeps the built-in per-level layout.
const interiorLayoutSchema = z.object({
  sleepSpots: z.array(z.object({ x: z.number(), y: z.number() })),
});

async function measureInteriorLayout(
  ctx: Ctx,
  image: { dataBase64: string; mimeType: "image/jpeg" | "image/png" },
  slot: string,
): Promise<InteriorAnchors | null> {
  const which = slot.split("-")[0] === "tent" ? "tent" : "house";
  try {
    const out = await ctx.inference.complete(
      [
        `Measure where the sleeping places are in this watercolor illustration of a small ${which === "tent" ? "tent interior" : "house interior"}. Every coordinate is a percentage of the picture: x = 0 at the left edge, 100 at the right edge; y = 0 at the top edge, 100 at the bottom edge.`,
        which === "tent"
          ? `- sleepSpots: the five sleeping bags laid out inside the tent, ordered left to right. For each bag give ONE point: the center of its front (closest-to-viewer) bottom edge — where the bag's underside meets the ground at its nearest end.`
          : `- sleepSpots: the five beds / futons in the room, ordered from the back of the room to the front (farthest from the viewer first). For each bed give ONE point: the center of its front (closest-to-viewer) bottom edge — where the bed's underside meets the floor at its nearest end.`,
        `Give exactly five points when five sleeping places are drawn; if fewer are visible, give one point per sleeping place that exists.`,
      ].join("\n"),
      {
        schema: interiorLayoutSchema,
        images: [{ dataBase64: image.dataBase64, mimeType: image.mimeType, caption: "adopted interior painting" }],
      },
    );
    const rawPts = out.sleepSpots
      .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
      .slice(0, 5);
    if (rawPts.length === 0) return null;
    // Scale guard: the model sometimes answers in a 0-1000 coordinate
    // system despite the percent instruction. Clamping those values
    // would pile every sleeper onto the picture's right / bottom edge,
    // so rescale to percent first; anything still out of range after
    // that is not a measurement at all.
    const maxCoord = Math.max(...rawPts.map((p) => Math.max(p.x, p.y)));
    const scale = maxCoord > 100 ? 10 : 1;
    if (maxCoord / scale > 100) return null;
    const pts = rawPts.map((p) => ({
      x: Math.max(4, Math.min(96, Math.round((p.x / scale) * 10) / 10)),
      y: Math.max(12, Math.min(95, Math.round((p.y / scale - 3.5) * 10) / 10)),
    }));
    // Degeneracy guard: a row of beds / bags spans the room. Points
    // that all land in the same small patch do not describe it —
    // reject the measurement and keep the built-in per-level layout
    // rather than stacking every sleeper on one spot.
    if (pts.length >= 2) {
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const spreadX = Math.max(...xs) - Math.min(...xs);
      const spreadY = Math.max(...ys) - Math.min(...ys);
      if (spreadX < 8 && spreadY < 8) return null;
    }
    // Canonical order: house beds back-to-front (rising y), tent bags
    // left-to-right (rising x) — the client's bed dealing expects it.
    pts.sort((a, b) => (which === "tent" ? a.x - b.x : a.y - b.y));
    return { sleepSpots: pts };
  } catch {
    return null;
  }
}

const designProposalsSchema = z.object({
  proposals: z
    .array(z.object({ name: z.string(), desc: z.string(), proposer: z.string() }))
    .min(2)
    .max(3),
});

// Hold the design meeting for the project that is currently being
// built, once per project. Called from the tick (never at night —
// the residents are asleep then; the meeting waits for morning).
async function ensureDesignProposals(
  ctx: Ctx,
  db: Db,
  stage: number,
  residents: ResidentRow[],
  phase: Phase,
  weather: Weather,
  awakeLocOf?: (id: string) => SleepSpot,
): Promise<void> {
  if (stage >= activeProjects().length) return;
  const [st] = await db.select().from(schema.worldState).limit(1);
  if (!st || (st.buildInitialized ?? 0) === 0) return;
  const cur = parseDesignState(st.buildDesign);
  // The meeting is keyed by the global stage id, so the frontier's
  // first project never collides with the garden's first one.
  if (cur && cur.forStage === gidOf(stage)) return;
  const project = activeProjects()[stage] as BuildProject;
  const start = stage % RESIDENT_IDS.length;
  // The meeting is a face-to-face gathering: the three proposers must
  // be in the same place (garden / tent / house). Walk the usual
  // rotation (offsets 0, 2, 4 first, then the rest) and take the first
  // location whose rotation-ordered members reach three; when the
  // residents are split so no place holds three, the meeting simply
  // waits for a later tick instead of convening across scenes.
  const rotation = [0, 2, 4, 1, 3].map((off) => RESIDENT_IDS[(start + off) % RESIDENT_IDS.length] as string);
  let proposers = rotation.slice(0, 3);
  if (awakeLocOf) {
    const byLoc = new Map<SleepSpot, string[]>();
    for (const id of rotation) {
      const loc = awakeLocOf(id);
      const arr = byLoc.get(loc) ?? [];
      arr.push(id);
      byLoc.set(loc, arr);
    }
    const group = [...byLoc.values()].find((g) => g.length >= 3);
    if (!group) return;
    proposers = group.slice(0, 3);
  }
  let proposals: DesignProposal[] = [];
  try {
    const out = await ctx.inference.complete(
      [
        `小さな箱庭の住民たちが、${ACTIVE_CYCLE > 0 ? "川と洞窟のある開拓地で、" : ""}次の建築「${project.name}」（${project.desc}）の設計会議を開いている。`,
        `提案者と性格:\n${personaBlock(proposers)}`,
        `各提案者が1案ずつ、自分の性格や好きなものが滲むデザイン案を出してください。`,
        `name: 短い設計名（12文字以内。例「蓮の池」「飛び込み池」）。`,
        `desc: 形・色・素材・雰囲気が絵に描ける一文（60文字以内）。`,
        `proposer: 提案者のid。提案は全部で${proposers.length}件、提案者ごとに1件ずつ。`,
      ].join("\n"),
      { schema: designProposalsSchema },
    );
    proposals = out.proposals
      .map((p, i) => ({
        name: p.name.trim().slice(0, 24),
        desc: p.desc.trim().slice(0, 90),
        proposer: RESIDENT_IDS.includes(p.proposer as ResidentId) ? p.proposer : (proposers[i] ?? proposers[0] as string),
      }))
      .filter((p) => p.name && p.desc)
      .slice(0, 3);
  } catch {
    proposals = [];
  }
  if (proposals.length < 2) {
    const feats = PROJECT_DESIGN_FEATURES[project.key] ?? [];
    proposals = feats.map((f, i) => ({ name: f.name, desc: f.desc, proposer: proposers[i] ?? proposers[0] as string }));
  }
  if (proposals.length < 2) return;
  const state: BuildDesignState = { forStage: gidOf(stage), proposals, adopted: null };
  await db
    .update(schema.worldState)
    .set({ buildDesign: JSON.stringify(state) })
    .where(eq(schema.worldState.id, 1));
  const cast = proposers
    .map((id) => residents.find((r) => r.id === id))
    .filter((r): r is ResidentRow => !!r);
  const out = await genEventDialogue(ctx, {
    participants: cast,
    situation:
      `次の建築「${project.name}」の設計会議。` +
      proposals.map((p) => `${NAMES[p.proposer as ResidentId]}案『${p.name}』（${p.desc}）`).join("、") +
      `という案が出そろった。提案者たちが自分の案を推し合う、わくわくした会話を2〜3行。`,
    phase,
    weather,
    fallback: {
      narration: `次の工事「${project.name}」に向けて設計会議が開かれた。${proposals.map((p) => `${NAMES[p.proposer as ResidentId]}案『${p.name}』`).join("、")}の${proposals.length}案が出て、完成がますます楽しみになった。気に入った案があれば、せんせいが選ぶこともできる。`,
      lines: proposals.slice(0, 3).map((p) => ({
        speaker: p.proposer,
        text: `『${p.name}』はどう？ ${p.desc}`,
      })),
    },
  });
  await addLog(db, "design", `${project.name}の設計会議`, out.narration, out.lines, proposers);
}

// The residents' vote: everyone backs their own proposal first; the
// rest back the proposal whose proposer they are closest to (hash
// jitter breaks exact ties deterministically).
async function voteForDesign(db: Db, proposals: DesignProposal[]): Promise<number> {
  const affRows = await db.select().from(schema.affinities);
  const aff = (x: string, y: string) =>
    affRows.find((p) => (p.a === x && p.b === y) || (p.a === y && p.b === x))?.value ?? 60;
  const tally = proposals.map(() => 0);
  for (const r of RESIDENT_IDS) {
    let best = -1;
    let bestScore = -Infinity;
    proposals.forEach((p, i) => {
      const score = p.proposer === r ? 1000 : aff(r, p.proposer) + (hashStr(`${r}|${p.proposer}`) % 7);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    });
    if (best >= 0) tally[best] = (tally[best] ?? 0) + 1;
  }
  let winner = 0;
  for (let i = 1; i < tally.length; i++) if ((tally[i] ?? 0) > (tally[winner] ?? 0)) winner = i;
  return winner;
}

// Settle the design of a project that just completed: adopt the chosen
// proposal (or hold the vote), remember it under the completed stage,
// clear the meeting, and queue the stage's painting regeneration.
// Returns the adopted design, or null when no meeting was held.
async function settleDesignOnCompletion(db: Db, projectIndex: number): Promise<AdoptedDesign | null> {
  const [st] = await db.select().from(schema.worldState).limit(1);
  if (!st) return null;
  ACTIVE_CYCLE = parseKaitaku(st.kaitakuState).cycle;
  const cur = parseDesignState(st.buildDesign);
  if (!cur || cur.forStage !== gidOf(projectIndex) || cur.proposals.length < 2) return null;
  let idx = cur.adopted;
  let by: "sensei" | "vote" = "sensei";
  if (idx == null || !cur.proposals[idx]) {
    idx = await voteForDesign(db, cur.proposals);
    by = "vote";
  }
  const w = cur.proposals[idx] as DesignProposal;
  const winner: AdoptedDesign = { name: w.name, desc: w.desc, proposer: w.proposer, by };
  const designs = parseDesigns(st.buildDesigns);
  designs[String(gidOf(projectIndex))] = winner;
  const bg = parseBgState(st.buildBg);
  bg.pending = gidOf(projectIndex + 1);
  bg.candidate = null;
  bg.retryMissing = [];
  await db
    .update(schema.worldState)
    .set({ buildDesign: null, buildDesigns: JSON.stringify(designs), buildBg: JSON.stringify(bg) })
    .where(eq(schema.worldState.id, 1));
  return winner;
}

// Compose the painting prompt for a stage: the whole garden as it
// stands at that stage, in the built-in paintings' watercolor style,
// with every adopted design woven into its object's description.
function stagePaintingPrompt(
  stage: number,
  designs: Record<string, AdoptedDesign>,
  missing: string[],
  frontier?: { variant: number; cleared: number; tentTier?: 0 | 1 },
): string {
  const land = landOfGid(stage);
  if (land.cycle > 0) {
    const tentTier = frontier?.tentTier ?? 1;
    // 開拓編: the frontier's own chain — a wild clearing with a river
    // and a cave, varied per land, opening up as logging clears it and
    // gaining each finished frontier project.
    const v = LAND_VARIANTS[(frontier?.variant ?? land.cycle - 1) % LAND_VARIANTS.length] as { en: string };
    const cleared = frontier?.cleared ?? 0;
    const parts: string[] = [
      "Watercolor storybook illustration of a small wild frontier clearing, wide landscape view.",
      v.en,
      cleared >= 60
        ? "Much of the near woods has been logged: a wide, open clearing of trampled grass with a few stumps."
        : cleared >= 25
          ? "Part of the woods has been logged: a modest clearing with some fresh stumps and stacked logs."
          : "The land is still wild: tall grass, bushes and rocks, only a small trampled patch in the middle.",
      "No people, no animals, no text.",
    ];
    for (let i = 0; i < land.stage && i < KAITAKU_PROJECTS.length; i++) {
      const p = KAITAKU_PROJECTS[i] as KaitakuProjectDef;
      const d = designs[String(gidOf(i, land.cycle))];
      if (p.key === "camp" && tentTier === 0) {
        // No cloth has been woven on this land yet: the shelter is
        // the branch-and-leaf lean-to. The adopted design describes
        // the cloth tent to come, so it is NOT woven in here.
        parts.push(`Include ${campSceneDesc(0)}.`);
      } else {
        parts.push(
          d
            ? `Include ${KAITAKU_SCENE_DESC[p.key] ?? p.name}, designed as "${d.name}": ${d.desc}`
            : `Include ${KAITAKU_SCENE_DESC[p.key] ?? p.name}.`,
        );
      }
    }
    if (missing.length > 0) {
      const names = missing
        .map((k) => (k === "camp" ? campSceneDesc(tentTier) : (KAITAKU_SCENE_DESC[k] ?? KAITAKU_BASE_LANDMARKS.find((l) => l.key === k)?.desc ?? k)))
        .join("; ");
      parts.push(`Very important, do not omit: ${names}.`);
    }
    parts.push("Soft painterly brushstrokes, calm and adventurous, the same picture-book frontier seen from the same viewpoint as before.");
    return parts.join(" ");
  }
  const parts: string[] = [
    "Watercolor storybook illustration of a small garden clearing in a forest, wide landscape view.",
    "A very large tree with a thick trunk stands on the right side; soft green meadow with wildflowers in the foreground and a distant forest line behind. No people, no animals, no text.",
  ];
  for (let i = 0; i < stage && i < BUILD_PROJECTS.length; i++) {
    const p = BUILD_PROJECTS[i] as BuildProject;
    const d = designs[String(i)];
    parts.push(
      d
        ? `Include ${PROJECT_SCENE_DESC[p.key] ?? p.name}, designed as "${d.name}": ${d.desc}`
        : `Include ${PROJECT_SCENE_DESC[p.key] ?? p.name}.`,
    );
  }
  if (missing.length > 0) {
    const names = missing
      .map((k) => (k === "tree" ? "the very large tree on the right" : PROJECT_SCENE_DESC[k] ?? k))
      .join("; ");
    parts.push(`Very important, do not omit: ${names}.`);
  }
  parts.push("Soft painterly brushstrokes, calm and cozy, the same picture-book garden seen from the same viewpoint as before.");
  return parts.join(" ");
}

type PantryKind = "fish" | "crop" | "forage" | "preserved";
async function pantryAdd(db: Db, itemName: string, kind: PantryKind, qty = 1) {
  const rows = await db.select().from(schema.pantry);
  const row = rows.find((r) => r.itemName === itemName && r.kind === kind);
  if (row) {
    await db.update(schema.pantry).set({ qty: row.qty + qty }).where(eq(schema.pantry.id, row.id));
  } else {
    await db.insert(schema.pantry).values({ itemName, kind, qty });
  }
}

// Take one unit of a pantry kind (oldest stock first); returns its name.
async function pantryTake(db: Db, kind: PantryKind): Promise<string | null> {
  const rows = await db.select().from(schema.pantry);
  const row = rows.find((r) => r.kind === kind && r.qty > 0);
  if (!row) return null;
  if (row.qty <= 1) await db.delete(schema.pantry).where(eq(schema.pantry.id, row.id));
  else await db.update(schema.pantry).set({ qty: row.qty - 1 }).where(eq(schema.pantry.id, row.id));
  return row.itemName;
}

async function ensureFarm(db: Db) {
  const rows = await db.select().from(schema.farmPlots);
  if (rows.length > 0) return;
  for (let i = 1; i <= 3; i++) {
    await db.insert(schema.farmPlots).values({
      id: i,
      cropName: CROP_KINDS[(i - 1) % CROP_KINDS.length] as string,
      stage: 0,
    });
  }
}

async function bumpCount(db: Db, characterId: string, kind: string, by = 1) {
  const rows = await db.select().from(schema.touchCounts);
  const row = rows.find((r) => r.characterId === characterId && r.kind === kind);
  if (row) {
    await db.update(schema.touchCounts).set({ count: row.count + by }).where(eq(schema.touchCounts.id, row.id));
  } else {
    await db.insert(schema.touchCounts).values({ characterId, kind, count: by });
  }
}

async function bumpBond(db: Db, r: ResidentRow, delta: number) {
  r.bond = clamp(r.bond + delta);
  await saveResident(db, r);
}

// ------------------------------------------------- touch (ふれあい) lines
// Fallback lines for direct-touch gestures (つつく/持ち上げ/撫で/くすぐり/
// 抱っこ/ジャンプ/振り回し). The generated path (genDialogue with PERSONAS
// + live stats) is primary; these fixed lines are per-character so even a
// fallback stays in voice — めかぶ is always 「ぼく」.
export const TOUCH_KINDS = [
  "poke", "angry", "lift", "landGentle", "landHard", "pet", "dizzyPet",
  "tickle", "hug", "jump", "dizzy", "sleepyTouch", "found",
  "splash", "splashWake",
] as const;
export type TouchKind = (typeof TOUCH_KINDS)[number];

const TOUCH_FALLBACKS: Record<ResidentId, Record<TouchKind, string>> = {
  mekabu: {
    poke: "わっ！？なになに、ぼくのことつついた！？",
    angry: "もうー！つつきすぎだよ、ぼくだって怒るんだから！",
    lift: "わわわ、つままれた！？ぼく浮いてる！？",
    landGentle: "そっと置いてくれてありがと！助かったー！",
    landHard: "いててて…高いとこから落とすのはなしだよー！",
    pet: "えへへ、なでなで…気持ちいいかも。",
    dizzyPet: "うー…なでてくれたら、ちょっと楽になったかも。ありがと。",
    tickle: "あははは！やめてやめて、くすぐったいってー！",
    hug: "わー、抱っこだ！せんせいの手、あったかいね。",
    jump: "ぴょーん！ぼく今、空飛んだ！？",
    dizzy: "うぅ…目が回るー…世界がぐるぐるしてる…。",
    sleepyTouch: "んん…あした…さわるのは…あした…。",
    found: "わっ、見つかっちゃった！？ぼく隠れるの上手いはずだったのにー！",
    splash: "ぼしゃっ！？み、水！？ぼく池に落ちた！？…びしょびしょだよー…。",
    splashWake: "すやぁ…ぼしゃっ！？つめたっ！？ぼく起きた！水の中！？びっくりしたー…。",
  },
  mozuku: {
    poke: "きゃっ！？つついたでしょー！もづく気づいたよー！",
    angry: "もー！つつきすぎはダメだよー！もづく怒っちゃうよ！？",
    lift: "わーわー！つままれてるー！もづくが浮いてるー！",
    landGentle: "ふわっと着地！せんせい優しいね、ありがとー！",
    landHard: "どすん！…いったーい！もうちょっと優しくしてよー！",
    pet: "えへへへー、なでなで大好き！もっとー！",
    dizzyPet: "うぅ…ありがと、なでてもらったら落ち着いてきた…。",
    tickle: "あっはははは！くすぐったいー！もづく笑い死んじゃうー！",
    hug: "抱っこー！もづく、せんせいの抱っこ好きー！",
    jump: "とーん！見て見て、今のジャンプすごくない！？",
    dizzy: "ふらふら…もづくの目がぐるぐるしてるー…。",
    sleepyTouch: "ん…もづく、ねむい…おやすみ…。",
    found: "えー！見つかっちゃったー！もづくの隠れ場所、バレてた！？",
    splash: "ぼしゃーん！？もづく池に落ちちゃったー！びしょ濡れだよー…。",
    splashWake: "むにゃ…ぼしゃっ！？つめたーい！もづく起きたよー！水の中だったー！",
  },
  rakasha: {
    poke: "わっ…！びっくりしました…つつかれたんですね。",
    angry: "あの…何度もつつかれると、少し困ってしまいます…。",
    lift: "きゃっ、つ、つままれて…浮いています…！",
    landGentle: "そっと置いてくださって、ありがとうございます…。",
    landHard: "きゃっ…！大丈夫です、けど…少し驚きました…。",
    pet: "ふふ…なでなで、落ち着きますね…ありがとうございます。",
    dizzyPet: "ありがとうございます…撫でてもらうと、目まいが和らぎます…。",
    tickle: "きゃっ、ふふ、あはは…！くすぐったいですよぅ…。",
    hug: "抱っこ…あったかいですね。少しだけ、このままで…。",
    jump: "わっ…！今、跳ねましたね…ふふ、なんだか楽しいです。",
    dizzy: "うぅ…目が回って…少し、休ませてください…。",
    sleepyTouch: "んん…おやすみなさい…明日、また…。",
    found: "きゃっ…見つかってしまいましたね。ふふ、さすがです。",
    splash: "ぼしゃっ…！？み、水の中…！？…は、恥ずかしい…びしょ濡れです…。",
    splashWake: "んん…ぼしゃっ！？冷たっ…！はっ、起きました…水の中でした…。",
  },
  mitora: {
    poke: "わっ！？なに今の！つついた！？びっくりしたー！",
    angry: "もー！つつきすぎ！みとらだって怒るんだよ！",
    lift: "わわわ！つままれて浮いてる！高いー！",
    landGentle: "ふわっ、着地成功！優しく置いてくれてありがと！",
    landHard: "どてっ！…いったぁ…星が見えた気がする…。",
    pet: "えへへ、なでなで！みとら、もっと撫でてほしいな！",
    dizzyPet: "うー…ありがと。撫でてもらうと目まいが引いてく…。",
    tickle: "あはははは！やだ、くすぐったい！笑いすぎて苦しいー！",
    hug: "抱っこだー！せんせい、ありがと！ぎゅってして！",
    jump: "ぴょーん！今の、星に届きそうだったでしょ！？",
    dizzy: "ぐるぐる…星が回って見える…本物じゃないやつ…。",
    sleepyTouch: "ん…星…数えてる途中…おやすみ…。",
    found: "あー！見つかったー！あと少しで勝てたのにー！",
    splash: "ぼしゃーん！？池に落ちた！？…みとら、びしょびしょだよー…。",
    splashWake: "すや…ぼしゃっ！？わーっ冷たい！起きた！水に落ちて起きたー！",
  },
  nox: {
    poke: "…つついたね。驚くのも、慣れるのも、どちらも。",
    angry: "…何度もは、よくない。静かな時間も、騒がしい時間も、どちらも大事。",
    lift: "…浮いている。掴むのも、離すのも、そちらの手の中。",
    landGentle: "…そっと置いてくれた。ありがとう。静かに着地できた。",
    landHard: "…どすん。高く落とすのは、均衡が崩れる。次は、そっと。",
    pet: "…悪くない。撫でる手は、静かで、ちょうどいい。",
    dizzyPet: "…撫でてもらうと、回る世界が静かになる。ありがとう。",
    tickle: "…ふっ、はは…や、やめ…くすぐるのは、均衡が…はは。",
    hug: "…抱っこ。温かいのも、静かなのも、どちらもここにある。",
    jump: "…跳んだ。高く跳ぶのも、静かに着地するのも、どちらもいい。",
    dizzy: "…世界が回る。均衡が、取れない…少し、休む。",
    sleepyTouch: "…ん。夜は静か。触れるなら、そっと…。",
    found: "…見つかった。隠れるのも、見つかるのも、どちらも遊び。",
    splash: "…ぼしゃん。水の中も、岸の上も、どちらも冷たい。…濡れてしまった。",
    splashWake: "…眠りの中から、水の冷たさで目覚めた。…落ちたのか。びしょ濡れだ。",
  },
};

// 寝たまま振り回し: fallback lines for a normally-sleeping resident
// swung dizzy — carried around still asleep, then set down and
// startled awake straight into the dizziness. One line mixing the
// sleep-talk and the shock. (Collapsed residents never get these:
// unconscious is not sleep, and they stay unswingable.)
const DIZZY_WAKE_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "むにゃ…うわっ！？ぼく寝てたのに、目がぐるぐる…起きたけど回ってるー…。",
  mozuku: "むにゃむにゃ…うわーっ！？もづく起きた！寝たまま回されてたの！？目がぐるぐるだよー…。",
  rakasha: "んん…はっ！？ね、寝たまま振り回されて…目が回っています…びっくりしました…。",
  mitora: "すやぁ…わっ！？寝てたのに！目がぐるぐる…回る星が見える…本物じゃないやつ…。",
  nox: "…眠ったまま回され、置かれて目覚めた。…世界が回る。均衡が、取れない。",
};

const DIZZY_WAKE_SITUATION =
  "ぐっすり眠っているところを、せんせいに持ち上げられて寝たままぶんぶん振り回され、地面に置かれた拍子にびっくりして目を覚ました場面。寝言まじりの驚きから、目がぐるぐる回る一言を1行だけ。";

const DIZZY_WAKE_TITLE = (n: string) => `${n}、寝たまま振り回されて目覚める`;

// 水落下 （池・川）: a sleeper dropped on the water wakes with the
// cold shock — its own situation and record, never the dizziness.
const SPLASH_WAKE_SITUATION =
  "ぐっすり眠っているところを、せんせいに持ち上げられて運ばれ、池（川）の水の上に落とされてしまった場面。水の冷たさにびっくりして目を覚まし、バシャバシャ岸に這い上がった直後の一言を1行だけ。びしょ濡れで情けないけれど、怪我はしていないコミカルな驚きで。";

const SPLASH_WAKE_TITLE = (n: string) => `${n}、水に落ちて目覚める`;
const SPLASH_TITLE = (n: string) => `${n}、水に落ちてびしょ濡れ`;
const THROWN_OUT_TITLES: Partial<Record<TouchKind, (n: string) => string>> = {
  landGentle: (n) => `${n}を外へそっと運び出した`,
  landHard: (n) => `${n}、外へ放り投げられた`,
};

// Fixed startled-awake lines: a sleeper genuinely woken by a big
// world event (see postWorldPrompt). Used as the generation fallback
// for the woken — by the time a line like this is spoken, the state
// has actually changed, so a wide-awake reaction is the truth.
const STARTLED_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "うわっ、びっくりした！ぼく、目ぱっちりだよ！",
  mozuku: "うわーー！もづく起きたーー！すっごい音だったねー！",
  rakasha: "…っ！びっくりしました…。みなさん、だいじょうぶですか…？",
  mitora: "わっ！目が覚めちゃった！何か起きたの！？",
  nox: "…驚いた。静かな夜が、少しだけ騒がしくなった。",
};

// Situation prompts for the generated touch lines, per gesture kind.
const TOUCH_SITUATIONS: Record<TouchKind, string> = {
  poke: "庭を見守るせんせいが、指でちょんとつついた。驚いて小さく跳ねる反応を1行だけ。",
  angry: "庭を見守るせんせいに短時間で何度もつつかれて、とうとう文句を言う場面。怒りつつも根は可愛い小さな抗議を1行だけ。",
  lift: "庭を見守るせんせいに、指でつままれて宙に持ち上げられた瞬間。浮いていることに驚く一言を1行だけ。",
  landGentle: "つままれて運ばれたあと、地面の近くまでゆっくり下ろされて、そっと着地した場面。ほっとして「ありがとう」が伝わる一言を1行だけ。",
  landHard: "つままれて高いところから落とされて、どすんと着地した場面。少し痛がって抗議する一言を1行だけ（重傷ではなくコミカルに）。",
  pet: "庭を見守るせんせいに、頭を優しくなでなでされている場面。気持ちよくて嬉しい一言を1行だけ。",
  dizzyPet: "目が回ってよろよろしているところを、せんせいに頭を撫でてもらって少し楽になった場面。感謝の一言を1行だけ。",
  tickle: "庭を見守るせんせいに体をくすぐられて、笑い転げている場面。笑いながらの一言を1行だけ。",
  hug: "庭を見守るせんせいに、両手でそっと抱っこされた場面。温かさに喜ぶ一言を1行だけ。",
  jump: "庭を見守るせんせいの合図で、その場で大きくジャンプした場面。跳んだ喜びの一言を1行だけ。",
  dizzy: "持ち上げられたまま振り回されて、目がぐるぐる回っている場面。よろよろしながらの一言を1行だけ。",
  sleepyTouch: "ぐっすり眠っているところを、せんせいがそっと触れた場面。起きずに寝言のような短い反応を1行だけ。",
  found: "かくれんぼで隠れているところを、庭を見守るせんせいにタップで見つけられた場面。びっくりしつつも嬉しそうな一言を1行だけ。",
  splash: "せんせいに持ち上げられて運ばれ、池（川）の水の上に置かれて、そのまま水の中に落ちてしまった場面。バシャバシャ慌てて岸に這い上がった直後の、びしょ濡れで驚き＋情けない一言を1行だけ。怪我はしていないコミカルな調子で。",
  splashWake: SPLASH_WAKE_SITUATION,
};

// Which touches leave a memory, and how strongly. Being dropped from
// a height, swung dizzy, or dunked awake stay longest; a gentle
// carry, a hug and being comforted while dizzy are warm mid-tier
// memories; a lift, a petting, a tickle or a jump are light ones.
// A plain poke leaves nothing (its memorable end is `angry`), and a
// sleeping touch is never remembered — they were asleep for it.
const TOUCH_MEMORY: Partial<Record<TouchKind, { text: string; feeling: MemoryFeeling; strength: 1 | 2 | 3 }>> = {
  landHard: { text: "せんせいに高いところから落とされた", feeling: "かなしい", strength: 3 },
  dizzy: { text: "せんせいに振り回されて、目がぐるぐるになった", feeling: "びっくり", strength: 3 },
  splashWake: { text: "寝ている間にせんせいに水の中へ落とされて目が覚めた", feeling: "びっくり", strength: 3 },
  splash: { text: "せんせいに水の中へ落とされた", feeling: "びっくり", strength: 2 },
  landGentle: { text: "せんせいにそっと運ばれて、優しく置いてもらった", feeling: "ありがたい", strength: 2 },
  hug: { text: "せんせいに抱っこしてもらった", feeling: "うれしい", strength: 2 },
  dizzyPet: { text: "目が回ってつらいとき、せんせいに撫でて楽にしてもらった", feeling: "ありがたい", strength: 2 },
  angry: { text: "せんせいに何度もつつかれて、むっとした", feeling: "すねてる", strength: 2 },
  lift: { text: "せんせいにつまんで持ち上げられた", feeling: "びっくり", strength: 1 },
  pet: { text: "せんせいに頭をなでなでしてもらった", feeling: "うれしい", strength: 1 },
  tickle: { text: "せんせいにくすぐられて笑い転げた", feeling: "たのしい", strength: 1 },
  jump: { text: "せんせいの合図で大きくジャンプした", feeling: "たのしい", strength: 1 },
  found: { text: "かくれんぼでせんせいに見つけてもらった", feeling: "たのしい", strength: 1 },
};

const TOUCH_TITLES: Record<TouchKind, (name: string) => string> = {
  poke: (n) => `${n}をつついた`,
  angry: (n) => `${n}、つつきすぎて怒る`,
  lift: (n) => `${n}をつまんで持ち上げた`,
  landGentle: (n) => `${n}をそっと下ろした`,
  landHard: (n) => `${n}、高いところから落下`,
  pet: (n) => `${n}の頭をなでなで`,
  dizzyPet: (n) => `${n}を撫でて介抱`,
  tickle: (n) => `${n}をくすぐった`,
  hug: (n) => `${n}を抱っこ`,
  jump: (n) => `${n}の大ジャンプ`,
  dizzy: (n) => `${n}、振り回されて目が回る`,
  sleepyTouch: (n) => `眠る${n}にそっと触れた`,
  found: (n) => `かくれんぼで${n}を見つけた`,
  splash: SPLASH_TITLE,
  splashWake: SPLASH_WAKE_TITLE,
};

// Small stat effects per gesture (機嫌). landHard / dizzy / angry cost a
// little mood; gentle touches give a little. All deliberately small.
const TOUCH_MOOD: Partial<Record<TouchKind, number>> = {
  splash: -4, splashWake: -3,
  poke: 2, angry: -6, landGentle: 3, landHard: -3, pet: 3, dizzyPet: 2,
  tickle: 2, hug: 4, jump: 2, dizzy: -4, found: 3,
};

// なつき度 deltas per interaction kind. Warm touches raise it, rough ones
// lower it; it also drifts back toward 50 slowly in the tick.
const TOUCH_BOND: Partial<Record<TouchKind, number>> = {
  poke: 1, pet: 2, dizzyPet: 2, tickle: 1, hug: 2, jump: 1, landGentle: 1,
  found: 2, angry: -3, landHard: -1, dizzy: -1,
};

// ------------------------------------------------- rough streak （積み重ね）
// Being dropped from a height, swung dizzy or dunked in the pond once
// is an ouch; the same again ten minutes later is a pattern. Rough
// kinds landing inside a rolling 2-hour window pile onto a per-
// resident streak, and the streak's tier (1..3) escalates the touch:
// the mood cost multiplies by the tier, the generated reaction is
// told the resident is getting fed up (tier 2) or has gone properly
// ぷんぷん (tier 3, with the timed grumpy status to show for it),
// and crossing into tier 3 is remembered as sulking. Kind touches —
// a petting, a hug, being comforted while dizzy, a gentle set-down —
// each talk the streak one level back down (and lift the grumpy
// status below tier 3); the window lapsing resets it entirely.
const ROUGH_TOUCH_KINDS: readonly TouchKind[] = ["landHard", "dizzy", "splash", "splashWake"];
const COMFORT_TOUCH_KINDS: readonly TouchKind[] = ["pet", "hug", "dizzyPet", "landGentle"];
const ROUGH_STREAK_WINDOW_MS = 2 * 3_600_000;

// Fallback lines for a resident who has been roughed up once too
// often (streak tier 3): the protest is real, the sulking is cute.
const GRUMPY_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "もうー！ぼくのこと何回落とせば気がすむのー！？ぷんぷんだよ、ぷんぷん！",
  mozuku: "もー！！もづく、ぷんぷんなんだから！何回も落とすなんて、ひどーい！",
  rakasha: "あの…もう、すねてしまいます…。何度も乱暴にされるのは、悲しいです…。",
  mitora: "もー！みとら、ぷんぷん！何回落とすの！星の数ほどって言っても、これは多すぎ！",
  nox: "…何度も、か。均衡は、とうに崩れた。…しばらく、静かにさせて。",
};

// ------------------------------------------------- sulk tantrum （大暴れ）
// A rough touch that lands on a streak already piling up does not
// just sting — at the tier it reaches, the resident blows off steam.
// Tier 2 flails and stamps on the spot （ジタバタ); tier 3 （ぷんぷん)
// tears around the garden at full tilt. A rampage vents the streak
// one level (the same step a kind touch talks down, grumpy badge
// included): the fury burns itself out and they settle. A stomp
// does NOT vent — it is the warning flail, and the sulk stays at
// tier 2 so the next rough touch is what tips them over (venting
// at tier 2 as well would cancel every increment out, and tier 3
// could never be reached at all). The outburst costs a little
// extra energy on top of the rough landing's own, is remembered,
// and always files its own diary entry. The client plays the
// outburst from the touch response's tantrum field; the server
// owns the state, as everywhere else.
const TANTRUM_ENERGY: Record<"stomp" | "rampage", number> = { stomp: 1, rampage: 2 };

// Fallback lines for the on-the-spot flail (the tier 2 tantrum).
const STOMP_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "やだやだやだー！ぼく、ジタバタしちゃうからね！もう知らない！",
  mozuku: "やーだー！もづく、ジタバタしちゃうもん！もう知らない！",
  rakasha: "も、もう…！わたし、ジタバタしてしまいます…！やめてください…！",
  mitora: "やだー！みとらジタバタするー！もう、ほんとにやだー！",
  nox: "…やめろ、と言っている。…この均衡の乱し方は、許容を超えた…！",
};

// Fallback lines for the full rampage (the tier 3 tantrum).
const TANTRUM_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "うわーーん！もう知らない！ぼく走っちゃうからねーー！",
  mozuku: "もう知らないーー！もづく大暴れしちゃうんだからーー！",
  rakasha: "も、もう限界です…！わたし、走ってしまいます…！わーん！",
  mitora: "知らない知らないー！みとら、庭じゅう走っちゃうもんねー！",
  nox: "…もう、知らない。均衡など、捨てた。走る…走ってやる…！",
};

// ------------------------------------------------- big crying （大泣き）
// When a resident's mood sinks to the threshold while they are
// awake and free, they sit down where they stand and sob (the cry
// atlas row) until the fit is cried out. A friend in the same place
// comes to comfort them — the pair grow closer (+3 affinity), both
// remember it, and the crier recovers to around the comforted mood
// level; alone, the fit runs longer and the recovery is smaller.
// せんせい's own pet / hug also ends a fit (see touchCharacter).
// There is NO daily cap — only a 30-minute cooldown after a fit
// ends, during which the mood and energy still fall as usual.
const CRY_MOOD_THRESHOLD = 15;
const CRY_COMFORTED_MS = 120_000; // ~2 min with a friend beside them
const CRY_SOLO_MS = 210_000; // ~3.5 min alone — a little longer
const CRY_COOLDOWN_MS = 30 * 60_000;
const CRY_COMFORTED_MOOD = 32; // recovered to around here when comforted
const CRY_SOLO_MOOD = 24; // …and only around here when alone

// Fallback wails (generation failure): each resident's own big cry.
const CRY_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "うわーーん！もうやだー！ぼく、こんなのやだーー！",
  mozuku: "うわぁーーん！ひどいよぉ…もづく、もうやだぁ…！",
  rakasha: "うぅ…うわぁん…！ご、ごめんなさい、涙が止まらなくて…",
  mitora: "うわーーん！やだやだー！みとら、もうやだー！",
  nox: "…うぅ…あ、あぁ…止まらない…こんなの、均衡じゃない…",
};

// Fallback lines for the friend doing the comforting.
const CRY_COMFORT_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "だ、大丈夫！？ぼくがいるよ、ここにいるからね！",
  mozuku: "よしよし、よしよし〜。もづくがそばにいるよ、大丈夫だよ〜",
  rakasha: "大丈夫ですよ…そばにいますからね。ゆっくり泣いていいんですよ",
  mitora: "わ、泣いてる！？だいじょうぶ？みとらがついてるよ！",
  nox: "…そばにいる。泣き止むまで、ここにいるよ",
};

// ------------------------------------------------- letters / lost items /
// seasonal events / creatures / exchange diary / promises (batch 2)
// All of this state lives in world_state.misc_state (see MiscState);
// every moment is a world_log entry, generated in character with the
// fixed texts here only as generation-failure fallbacks.

const LETTER_FALLBACKS: Record<ResidentId, { title: string; body: string }> = {
  mekabu: {
    title: "ぼくからのお手紙",
    body: "せんせいへ。ぼくね、今日は作業台で新しいものを作ったよ！まだ内緒だけど、完成したら一番に見せたいな。いつも見ててくれてありがとう！",
  },
  mozuku: {
    title: "もづくからのおてがみ",
    body: "せんせいへー！もづく、今日も元気にものづくりしたよ！庭がどんどん出来てきて、わくわくが止まらないの。こんど一緒に何か作りたいなー！",
  },
  rakasha: {
    title: "らかしゃからのお手紙",
    body: "せんせいへ。今日の出来事は、ノートに大切に記録しました。庭の毎日は小さな宝物みたいです。今度、温かいお茶を淹れますね。よかったら飲みに来てください。",
  },
  mitora: {
    title: "みとらからのお手紙",
    body: "せんせいへ！今日はね、新しい発見があったよ！庭って毎日ちょっとずつ違うんだね。星のことも、もっと調べたいな。応援してくれると嬉しいな！",
  },
  nox: {
    title: "ノクスからの手紙",
    body: "せんせいへ。庭は昼も夜も、それぞれの静けさで満ちています。どちらも見守ってくれて、ありがとう。…たまには、静かな方のお茶にも付き合ってください。",
  },
};

const LETTER_REACTION_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "せんせい、お手紙の返事くれたんだ！ぼく、嬉しくて工具箱まで踊っちゃいそう！",
  mozuku: "返事きたーー！もづくのお手紙、読んでくれたんだね！嬉しい嬉しいー！",
  rakasha: "お返事、ありがとうございます…。大切にノートにはさんでおきますね。",
  mitora: "返事もらえた！せんせいと文通みたいで、なんだか探検の仲間みたい！",
  nox: "…返事が届いた。言葉は短くても、届くものは大きい。ありがとう。",
};

const LOST_TRINKETS = ["光るビー玉", "小さな鈴", "きれいな羽根", "星型のボタン", "青いガラス玉", "小さな鍵"];
const LOST_FOODS = ["落としたクッキー", "包みのおにぎり", "小さなチーズ", "干しぶどうの袋"];
const LOST_PARTS: { item: string; owner: ResidentId }[] = [
  { item: "小さなネジ", owner: "mekabu" },
  { item: "回路の部品", owner: "mozuku" },
  { item: "ノートの栞", owner: "rakasha" },
  { item: "星のチャーム", owner: "mitora" },
  { item: "月の飾り部品", owner: "nox" },
];

const LOST_FIND_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "あれ、草のとこ光ってる！…ぼく、見つけたよ！",
  mozuku: "わ、キラッてした！落とし物だー！誰のかな？",
  rakasha: "あら、草むらで何か光りました…落とし物ですね。",
  mitora: "見つけた！地面でキラキラしてるもの！宝探しみたい！",
  nox: "…光った。落とし物だね。拾っておこう。",
};

interface SeasonalDef {
  id: string;
  label: string;
  chipTitle: string;
  match: (month: number, day: number, weather: Weather, phase: Phase, buildStage: number) => boolean;
  situation: string;
  fallbackNarration: string;
  fallbackLine: string;
  needsOutdoor: boolean;
}

const SEASONAL_EVENTS: SeasonalDef[] = [
  {
    id: "hanami", label: "お花見", chipTitle: "🌸 お花見",
    match: (m, _d, w, p) => (m === 3 || m === 4) && w === "sunny" && (p === "morning" || p === "day"),
    situation: "春。庭の大きな木に花が咲いて、みんなでお花見をする行事の場面。花びらが舞う中でのんびりお茶やお菓子を楽しむ短い会話を2〜3行。",
    fallbackNarration: "大きな木に花が咲いて、みんなでお花見をした。花びらがひらひらと、お茶の上にまで舞ってきた。",
    fallbackLine: "花びら、お茶に浮かんでる…春だねぇ。",
    needsOutdoor: true,
  },
  {
    id: "tanabata", label: "七夕の短冊", chipTitle: "🎋 七夕",
    match: (m, d, _w, p) => m === 7 && d >= 5 && d <= 9 && p !== "night",
    situation: "七夕。笹の葉に短冊を吊るす行事の場面。それぞれの願い事を短冊に書いて吊るす、短い会話を2〜3行。",
    fallbackNarration: "七夕の短冊を吊るした。それぞれの願い事が、風に小さく揺れている。",
    fallbackLine: "願い事、書いたよ！星まで届くといいな。",
    needsOutdoor: true,
  },
  {
    id: "suika", label: "スイカ割り", chipTitle: "🍉 スイカ",
    match: (m, _d, w, p) => (m === 7 || m === 8) && w === "sunny" && (p === "day" || p === "evening"),
    situation: "夏。庭でスイカをみんなで分けて食べる行事の場面。冷えたスイカの一切れに喜ぶ、短い会話を2〜3行。",
    fallbackNarration: "夏の庭で、冷えたスイカをみんなで分けた。種を飛ばして笑い合う、のんびりした午後。",
    fallbackLine: "スイカ、冷たくて甘ーい！夏だね！",
    needsOutdoor: true,
  },
  {
    id: "hanabi", label: "花火", chipTitle: "🎆 花火",
    match: (m, _d, w, p) => (m === 7 || m === 8) && w === "sunny" && p === "evening",
    situation: "夏の夕方。遠くの空に小さな花火が上がる行事の場面。みんなで空を見上げて歓声を上げる、短い会話を2〜3行。",
    fallbackNarration: "夕方の空に、遠くで小さな花火が上がった。みんなで並んで、ぽつぽつ光る空を見上げた。",
    fallbackLine: "花火だ！小さいけど、きれい…！",
    needsOutdoor: true,
  },
  {
    id: "ochiba", label: "落ち葉集め", chipTitle: "🍂 落ち葉集め",
    match: (m, _d, w, p) => (m === 10 || m === 11) && w !== "rain" && (p === "morning" || p === "day"),
    situation: "秋。色づいた落ち葉を集めて山を作る行事の場面。葉っぱの色を比べたり山に飛び込んだりする、短い会話を2〜3行。",
    fallbackNarration: "秋の落ち葉を集めて、小さな山ができた。赤と黄色と橙の、ふかふかの山。",
    fallbackLine: "見て、この葉っぱ真っ赤！秋の宝物だね。",
    needsOutdoor: true,
  },
  {
    id: "tsukimi", label: "お月見", chipTitle: "🌕 お月見",
    match: (m, _d, w, p) => (m === 9 || m === 10) && w === "sunny" && (p === "evening" || p === "night"),
    situation: "秋の夕方。大きな月を見ながらお団子を食べるお月見の行事の場面。静かで温かい、短い会話を2〜3行。",
    fallbackNarration: "秋の大きな月が出た。お団子を用意して、みんなでお月見をした。",
    fallbackLine: "月が大きい…お団子、月に届きそうな高さに積めたよ。",
    needsOutdoor: true,
  },
  {
    id: "yakiimo", label: "焼き芋", chipTitle: "🍠 焼き芋",
    match: (m, _d, _w, p, stage) => (m === 12 || m === 1 || m === 2) && p !== "night" && stage >= 1,
    situation: "冬。焚き火（または台所）で焼き芋を焼く行事の場面。ほくほくの焼き芋を半分こして温まる、短い会話を2〜3行。",
    fallbackNarration: "冬の焚き火で焼き芋を焼いた。ほくほくを半分こすると、手も心も温かくなった。",
    fallbackLine: "焼き芋、ほくほく！冬のごちそうだね。",
    needsOutdoor: true,
  },
];

const CREATURES = {
  butterfly: { name: "ちょうちょ", emoji: "🦋", spot: "flowers" },
  bird: { name: "小鳥", emoji: "🐦", spot: "tree" },
  frog: { name: "カエル", emoji: "🐸", spot: "pondside" },
} as const;
type CreatureKind = keyof typeof CREATURES;

const CREATURE_REACTION_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "ちょうちょ！ぼく、追いかけっこしたい！…あ、逃げちゃった。",
  mozuku: "わぁ、小さなお客さんだー！もづく、観察しちゃお！",
  rakasha: "まあ、可愛いお客さま…。今日の記録に書いておきましょう。",
  mitora: "生き物発見！近づいて、よく見てみよう…！",
  nox: "…小さな訪問者。いる側も、いない側も、庭は変わらないのに違う。ふしぎだね。",
};

const DIARY_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "今日は作業台でがんばった！ぼくの作ったもの、明日はもっとすごくなるはず。――めかぶ",
  mozuku: "今日の庭はにぎやかだったー！みんなの笑顔が、もづくの材料になるんだよ。――もづく",
  rakasha: "今日の出来事を記録しました。何気ない一日が、いちばん大切なのかもしれません。――らかしゃ",
  mitora: "今日の発見メモ：庭は毎日ちょっとずつ違う。明日はもっとよく観察する！――みとら",
  nox: "昼と夜、どちらも静かで良い一日だった。均衡は、こういう日に宿る。――ノクス",
};

const PROMISE_ACTIVITIES: { key: string; label: string; verb: string; minStageKey?: string }[] = [
  { key: "fishing", label: "いっしょに釣り", verb: "釣りをしよう", minStageKey: "pond" },
  { key: "cooking", label: "いっしょにごはん作り", verb: "ごはんを作ろう" },
  { key: "stargazing", label: "いっしょに星見", verb: "星を見よう" },
  { key: "farm", label: "畑のお世話", verb: "畑の水やりをしよう", minStageKey: "farm" },
  { key: "play", label: "いっしょに遊ぶ", verb: "遊ぼう" },
];

// The promise activities open right now. 開拓編: before the camp's
// fire there is no cooking, so no 「いっしょにごはん作り」 promise.
function promiseActsFor(stage: number) {
  return PROMISE_ACTIVITIES.filter(
    (act) =>
      (!act.minStageKey || buildUnlocked(stage, act.minStageKey)) &&
      !(act.key === "cooking" && ACTIVE_CYCLE > 0 && !buildUnlocked(stage, "bonfire")),
  );
}

function prevDateStr(localDate: string): string {
  const d = new Date(`${localDate}T00:00:00`);
  d.setDate(d.getDate() - 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function nextDateStr(localDate: string): string {
  const d = new Date(`${localDate}T00:00:00`);
  d.setDate(d.getDate() + 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ---------------------------------------------------------------- tick

interface TickOpts {
  localHour: number;
  localMinute?: number; // viewer-local minute (wake-up stagger); defaults mid-hour
  localDate: string; // viewer-local YYYY-MM-DD
  forceEvent?: boolean;
  // Debug: fire one specific event kind right now, bypassing the chance
  // chain (the event's own hard conditions — enough awake residents etc.
  // — still apply).
  forceKind?: string;
  // With forceKind: run the event at its natural odds instead of the
  // debug guarantees (a prompted fishing trip can come back empty —
  // the debug force guarantees a big catch). Only fishing differs.
  forceNatural?: boolean;
}

interface TickResult {
  phase: Phase;
  weather: Weather;
  snowman: boolean;
  residents: ResidentRow[];
  owls: string[];
  startled: string[]; // sleepers currently startled awake by a big event (live span)
  outings: string[]; // residents currently out on an activity that fired (live span)
  thrownOut: string[]; // residents せんせい carried out of the tent / house into the garden (live span)
  collapsed: { id: string; carriedBy: string; spot: string }[]; // residents down with exhaustion (live span)
  crying: { id: string; comforterId: string; line: string }[]; // residents mid big-cry (live span), who comforts them, and the wail
  newEvents: LogEntryOut[];
  hour: number;
  sleepSpots: Record<string, SleepSpot>;
  coldIds: string[];
  morningSleepers: string[]; // residents still in bed past 6:00 (wake-up stagger)
  rainbowToday: boolean; // a rainbow appeared on this localDate
  weatherOverride: string | null;
  promptWeather: string | null; // world-prompt weather in force for this date (null = none)
  phaseOverride: string | null;
  buildStage: number;
  buildProgress: number;
  visitor: { kind: CompanionKind; ownerId: string } | null;
  napping: string[];
  napSheltered: string[]; // nappers a friend has carried in out of the wet (live span)
  puddle: boolean;
  dreaming: string[]; // residents dreaming right now (asleep, tonight)
  dreams: { ids: string[]; title: string; narration: string; nightmare: boolean; shared: boolean }[];
  letters: LetterEntry[];
  lostItem: LostItemState | null;
  creature: { kind: "butterfly" | "bird" | "frog" } | null;
  promises: PromiseEntry[];
  // Gift-review effects currently visible (same-day), the unified
  // buff / debuff view per resident, skill levels, the item-box
  // quest / digest / field-guide state, and furnishing levels.
  giftFx: {
    reading: string[];
    sizeFx: Record<string, string>;
    wearing: Record<string, string>;
    smelly: { id: string; item: string; fans: string[] } | null;
    planted: { name: string; stage: number } | null;
    luck: Record<string, number>;
  };
  statusFx: Record<string, StatusFxOut[]>;
  skills: Record<string, Record<string, number>>;
  quest: { id: string; itemName: string; dueDay: string } | null;
  digests: { day: string; title: string; body: string }[];
  creatureBook: { kind: string; count: number; firstDay: string; lastDay: string }[];
  pickupBook: { itemName: string; count: number; finders: string[]; firstDay: string }[];
  constellations: { name: string; by: string; day: string; note: string }[];
  furnish: { tent: number; house: number };
  deliveryUsedToday: boolean;
  kaitaku: KaitakuState; // 開拓編 state as of the end of this tick
  riverFlood: boolean;
  // A gathering job in progress （作業中）: its haul lands only
  // when the work finishes (see MiscState.workJob).
  workJob: { kind: string; label: string; crew: string[]; dueAt: number } | null;
}

// Where a resident is, judged from a finished tick — the same
// computation buildWorld uses for the client's scenes. Actions that
// run a tick and then cast a group moment (completion celebrations,
// the daily delivery) use this so their cast obeys the same
// same-place rule as the tick's own events.
function tickLocOf(tick: TickResult, localDate: string, id: string): SleepSpot {
  // A collapsed resident is where they fell — or, once a friend has
  // carried them, at the bed spot they were carried to.
  const collapsedEntry = tick.collapsed.find((c) => c.id === id);
  if (collapsedEntry) return collapsedEntry.spot as SleepSpot;
  // A startled-awake resident is physically still at their sleeping
  // spot (they sat up in bed / in the tent), so their place is the
  // sleeper's place even though they are awake.
  const state = (tick.phase === "night"
    ? tick.owls.includes(id)
      ? "nightowl"
      : "asleep"
    : tick.morningSleepers.includes(id)
      ? "asleep"
      : "awake") as "awake" | "asleep" | "nightowl";
  return locateResident(id, {
    state,
    phase: tick.phase,
    weather: tick.weather,
    hour: tick.hour,
    localDate,
    sleepSpots: tick.sleepSpots,
    buildStage: tick.buildStage,
    napping: tick.napping.includes(id),
    shelteredNap: tick.napSheltered.includes(id),
    outing: tick.outings.includes(id),
    thrownOut: tick.thrownOut.includes(id),
  });
}

function nightKeyFor(localDate: string, hour: number): string {
  if (hour >= 22) return `n-${localDate}`;
  if (hour < 6) {
    const d = new Date(`${localDate}T00:00:00`);
    d.setDate(d.getDate() - 1);
    return `n-${d.toISOString().slice(0, 10)}`;
  }
  return "";
}

// Inference budget for viewer-facing ticks. A tick awaits every event's
// generated dialogue in turn, so opening the garden after a gap (wake-up,
// night owls, the morning stretch, the digest, a letter… all due at once)
// stacked several slow calls in series and the page sat on
// 「庭の扉を開けています…」. Within a budgeted tick each call gets
// TICK_INFERENCE_CALL_MS, at most TICK_INFERENCE_MAX_CALLS calls start,
// and none start after TICK_INFERENCE_WINDOW_MS; a refused or timed-out
// call rejects, and every inference site in the tick already catches
// that and uses its fixed fallback text, so the events still happen —
// only their wording falls back.
const TICK_INFERENCE_MAX_CALLS = 3;
const TICK_INFERENCE_CALL_MS = 6_000;
const TICK_INFERENCE_WINDOW_MS = 12_000;

// Forced ticks (the daily cron's moment, the building / play follow-ups,
// prompted and debug events) exist to produce generated moments, so they
// get no call-count cap and a per-call allowance far above a healthy
// call (a few seconds). They used to run on the raw ctx with no limit at
// all — and every tick runs on the shared, serialized tickChain, so one
// inference call that never answered held the chain forever and every
// visitor's getWorld queued behind it. Now a hung call rejects after
// FORCED_TICK_INFERENCE_CALL_MS (the site's fixed fallback line is
// used), and no new call starts after FORCED_TICK_INFERENCE_WINDOW_MS,
// so a forced tick releases the chain within about a minute even when
// inference is completely stuck. The window opens when the tick starts
// running (inside the chain), not while it waits in the queue, so a
// queued daily moment still gets its full minute. 20s × an unbounded
// count inside 60s comfortably covers today's healthiest-case forced
// tick (a handful of calls at a few seconds each).
const FORCED_TICK_INFERENCE_CALL_MS = 20_000;
const FORCED_TICK_INFERENCE_WINDOW_MS = 60_000;

// Inference called directly by an action handler, outside any tick
// (talk directive / reply, gift review, world-prompt judging, photo
// captions, painting verification and layout measurement, remodel
// meetings, debug letters…). Those calls had no deadline: a hung call
// left the request spinning forever. Each call now rejects after
// HANDLER_INFERENCE_CALL_MS and the site's existing catch uses its
// fixed fallback. 60s sits well above the slowest healthy call (vision
// checks of a full painting) — a request stuck a minute on one call is
// already broken from the user's side. Only ctx.inference.complete is
// bounded: ctx.tool.generate_media (painting generation legitimately
// runs for minutes), blobs and the database pass through untouched.
const HANDLER_INFERENCE_CALL_MS = 60_000;

// Daily cap on visitor-attributable inference （来訪者の生成上限）.
// Every write action is owner-only (requireOwner), so what a non-owner
// can still trigger is the dialogue generated inside the ordinary ticks
// their getWorld polling drives. Each viewer key may start at most this
// many inference calls per day across those ticks; after that their
// ticks run with inference refused from the first call — fixed-line
// fallbacks, while the world still renders, time still passes and stats
// still update. 60 is far above ordinary browsing (an ordinary tick
// starts at most 3 calls, and events only roll every few world minutes).
// The owner and the viewer-less daily cron are never counted.
const VISITOR_INFERENCE_DAILY_CAP = 60;

interface InferenceLimits {
  label: string; // error-message prefix ("tick" keeps the old wording)
  maxCalls: number;
  perCallMs: number;
  windowMs: number;
  // Visitor meter hooks (runTick): allow() is asked before a call
  // starts; onStart() runs for every call that actually starts.
  allow?: () => boolean;
  onStart?: () => void;
}

const TICK_LIMITS: InferenceLimits = {
  label: "tick",
  maxCalls: TICK_INFERENCE_MAX_CALLS,
  perCallMs: TICK_INFERENCE_CALL_MS,
  windowMs: TICK_INFERENCE_WINDOW_MS,
};
const FORCED_TICK_LIMITS: InferenceLimits = {
  label: "forced tick",
  maxCalls: Number.POSITIVE_INFINITY,
  perCallMs: FORCED_TICK_INFERENCE_CALL_MS,
  windowMs: FORCED_TICK_INFERENCE_WINDOW_MS,
};
const HANDLER_LIMITS: InferenceLimits = {
  label: "handler",
  maxCalls: Number.POSITIVE_INFINITY,
  perCallMs: HANDLER_INFERENCE_CALL_MS,
  windowMs: Number.POSITIVE_INFINITY,
};

function withInferenceBudget(ctx: Ctx, limits: InferenceLimits = TICK_LIMITS): Ctx {
  let calls = 0;
  const deadline = Date.now() + limits.windowMs;
  const inference = new Proxy(ctx.inference, {
    get(target, key) {
      const value = Reflect.get(target, key);
      if (key !== "complete" || typeof value !== "function") return typeof value === "function" ? value.bind(target) : value;
      return (...args: unknown[]) => {
        const left = deadline - Date.now();
        if (limits.allow && !limits.allow()) {
          return Promise.reject(new Error(`${limits.label} inference: daily visitor cap reached`));
        }
        if (calls >= limits.maxCalls || left <= 0) {
          return Promise.reject(new Error(`${limits.label} inference budget spent`));
        }
        calls++;
        limits.onStart?.();
        const call: Promise<unknown> = value.apply(target, args);
        call.catch(() => undefined); // a late failure after the timeout is not unhandled
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`${limits.label} inference timed out`)), Math.min(limits.perCallMs, left));
        });
        return Promise.race([call, timeout]).finally(() => clearTimeout(timer));
      };
    },
  });
  return new Proxy(ctx, {
    get(target, key) {
      if (key === "inference") return inference;
      const value = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

// Handler-level wrapper: every owner action's ctx goes through this
// right after requireOwner, so any direct inference call in the handler
// (or a helper it passes ctx to) has a deadline. Ticks the handler runs
// wrap this ctx again with their own, tighter tick budget.
function withHandlerInferenceTimeout(ctx: Ctx): Ctx {
  return withInferenceBudget(ctx, HANDLER_LIMITS);
}

// --- Owner gating （持ち主だけの操作）.
// The garden is one shared world, and every action except getWorld
// changes it (talks, gifts, prompts, photos, album deletion, paintings,
// and the whole debug panel). Those actions are owner-only. The rule is
// the platform's: only ctx.viewer.isOwner === true proves the owner.
// A missing ctx.viewer is NOT treated as the owner — the platform says
// agent, audit, peer and scheduled calls can all arrive without a
// viewer, so "no viewer" is not proof of anything. The owner's own
// browser and native cron / main-agent calls receive a local owner
// viewer (isOwner true), so they pass. The one exception is
// dailyMoment (requireOwnerOrSystem): the daily cron must keep working
// even on a day the platform delivers it viewer-less, so that action
// also admits a missing viewer and the owner's own schedule delegate —
// identified non-owners are still refused.
const OWNER_ONLY_MESSAGE = "この操作は庭の持ち主だけができます";

function isOwnerCtx(ctx: Ctx): boolean {
  return ctx.viewer?.isOwner === true;
}

function requireOwner(ctx: Ctx): void {
  if (!isOwnerCtx(ctx)) throw new Error(OWNER_ONLY_MESSAGE);
}

function requireOwnerOrSystem(ctx: Ctx): void {
  const v = ctx.viewer;
  if (v === undefined || v.isOwner === true) return;
  if (v.source === "local" && v.delegate === "schedule") return;
  throw new Error(OWNER_ONLY_MESSAGE);
}

// The visitor meter's key for a tick, or null when the tick is not
// metered: the owner, and a viewer-less forced tick (only dailyMoment
// can start one without an owner viewer — the cron). A viewer-less
// ordinary tick (a getWorld that arrived with no viewer) is metered as
// "anon", since a missing viewer is not proof of a system caller.
function visitorMeterKey(ctx: Ctx, forced: boolean): string | null {
  const v = ctx.viewer;
  if (v === undefined) return forced ? null : "anon";
  if (v.isOwner === true) return null;
  switch (v.source) {
    case "local":
      return v.userId ? `local:${v.userId}` : "anon";
    case "cloudflare":
      return v.tokenId ? `cf:${v.tokenId}` : "anon";
    case "peer":
      return v.museId ? `peer:${v.museId}` : "anon";
    default:
      return "anon";
  }
}

// The meter's day is the server's UTC date, not the tick's localDate:
// localDate comes from the caller's request, and a visitor could rotate
// it on every call to start a fresh day. The UTC rollover (09:00 in
// Japan) only decides when a visitor's allowance refills.
function visitorMeterDay(): string {
  return new Date().toISOString().slice(0, 10);
}

async function visitorInferenceLeft(db: Db, key: string): Promise<number> {
  const [st] = await db.select().from(schema.worldState).limit(1);
  if (!st) return VISITOR_INFERENCE_DAILY_CAP;
  const meter = parseMisc(st.miscState).visitorInference;
  const used = meter.day === visitorMeterDay() ? (meter.counts[key] ?? 0) : 0;
  return Math.max(0, VISITOR_INFERENCE_DAILY_CAP - used);
}

async function recordVisitorInference(db: Db, key: string, calls: number): Promise<void> {
  const [st] = await db.select().from(schema.worldState).limit(1);
  if (!st) return;
  const misc = parseMisc(st.miscState);
  const day = visitorMeterDay();
  if (misc.visitorInference.day !== day) misc.visitorInference = { day, counts: {} };
  misc.visitorInference.counts[key] = (misc.visitorInference.counts[key] ?? 0) + calls;
  await db
    .update(schema.worldState)
    .set({ miscState: JSON.stringify(misc) })
    .where(eq(schema.worldState.id, 1));
}

// Ticks are serialized through a module-level promise chain. A tick
// reads world_state (including misc_state) at its start and writes it
// back only at its end, with slow inference calls in between — so two
// ticks in flight at once (the client's polling plus a user action,
// the daily cron, a second tab…) each worked from the same stale
// snapshot and each fired the same once-a-day events. Collapses were
// the visible case: the same resident's 「倒れた○○を運んでくれた」
// landed two to six times within seconds, once per racing tick,
// because the span + spacing stamp that should have guarded the
// later ticks only reached the database when the first tick finished.
// Serializing ticks makes every guard in the tick observe the
// previous tick's committed state.
let tickChain: Promise<unknown> = Promise.resolve();
async function runTick(ctx: Ctx, db: Db, opts: TickOpts): Promise<TickResult> {
  // Someone is waiting on an ordinary tick (opening the garden, a talk,
  // a gift), so its dialogue generation runs on a budget; forced ticks
  // (the daily cron, debug / prompted events) are there to produce
  // generated moments and get the much larger FORCED_TICK_LIMITS —
  // generous, but finite, so a hung call can no longer hold tickChain.
  const forced = !!(opts.forceEvent || opts.forceKind);
  // Visitor meter: a non-owner's tick may start only what is left of
  // that viewer's daily allowance; the calls it starts are added to the
  // day's count when the tick ends (still inside the chain, so the
  // read-modify-write sees every earlier tick's count).
  const meterKey = visitorMeterKey(ctx, forced);
  let allowance = Number.POSITIVE_INFINITY;
  let started = 0;
  const meter: Partial<InferenceLimits> =
    meterKey === null ? {} : { allow: () => started < allowance, onStart: () => void started++ };
  // The ordinary budget's window still opens here, as it always has.
  const ordinaryCtx = forced ? null : withInferenceBudget(ctx, { ...TICK_LIMITS, ...meter });
  const run = tickChain.then(async () => {
    if (meterKey !== null) allowance = await visitorInferenceLeft(db, meterKey);
    const tickCtx = ordinaryCtx ?? withInferenceBudget(ctx, { ...FORCED_TICK_LIMITS, ...meter });
    try {
      return await runTickInner(tickCtx, db, opts);
    } finally {
      if (meterKey !== null && started > 0) {
        // A failed count write must not fail the tick that already ran.
        await recordVisitorInference(db, meterKey, started).catch(() => undefined);
      }
    }
  });
  tickChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function runTickInner(ctx: Ctx, db: Db, opts: TickOpts): Promise<TickResult> {
  await ensureSeeded(db);
  await ensureFarm(db);
  const [state] = await db.select().from(schema.worldState).limit(1);
  if (!state) throw new Error("world state missing after seed");
  // Debug overrides (set from the debug panel) win over the clock and the
  // calendar until they are returned to auto.
  const phase: Phase =
    state.phaseOverride && ["morning", "day", "evening", "night"].includes(state.phaseOverride)
      ? (state.phaseOverride as Phase)
      : phaseOf(opts.localHour);
  const now = new Date();
  // The cap bounds how much one tick can bill at once; it must cover a
  // full night (22:00 → 06:15 ≈ 8.25h) plus an evening/morning margin,
  // or a garden closed from early evening to morning would lose the
  // head of its sleep window. 12h still keeps a long-closed garden
  // from being billed for days.
  const elapsedH = Math.min(12, Math.max(0, (now.getTime() - state.lastTickAt.getTime()) / 3_600_000));
  const newEvents: LogEntryOut[] = [];

  // --- weather: rolled once per viewer-local date, then stable all day.
  // A debug override replaces the natural roll while it is set; the
  // natural roll is still what gets stored, so clearing the override
  // returns to the calendar's weather for the date. A world-prompt
  // weather （せんせいのひとこと） sits between the two: it holds for
  // the localDate it was wished on, then the daily roll takes over
  // again. Priority: debug override > world-prompt > daily roll.
  const misc = parseMisc(state.miscState);
  const naturalWeather: Weather =
    state.weatherKey === opts.localDate && state.weather
      ? (state.weather as Weather)
      : rollWeather(opts.localDate);
  const promptWeather: Weather | null =
    misc.promptWeather && misc.promptWeather.day === opts.localDate
      ? (misc.promptWeather.weather as Weather)
      : null;
  const weather: Weather =
    state.weatherOverride && ["sunny", "rain", "snow"].includes(state.weatherOverride)
      ? (state.weatherOverride as Weather)
      : (promptWeather ?? naturalWeather);
  let snowmanBuilt = state.snowmanDate === opts.localDate;

  // --- 開拓編: which land the world is on, and the frontier's
  // small daily states. Persisted at the end of the tick when dirty.
  const kt = parseKaitaku(state.kaitakuState);
  ACTIVE_CYCLE = kt.cycle;
  const frontier = kt.cycle > 0;
  let ktDirty = false;
  // ノクスの占い: today's lucky activity on a frontier land (see the
  // fortune beat before the roll). Read live, so a fortune told
  // earlier in this same tick already counts.
  const fortuneOn = (act: string): boolean =>
    frontier && !!kt.fortune && kt.fortune.day === opts.localDate && kt.fortune.act === act;
  if (frontier && weather === "rain" && kt.rainDay !== opts.localDate) {
    kt.prevRainDay = kt.rainDay;
    kt.rainDay = opts.localDate;
    ktDirty = true;
  }
  const yesterdayStr = prevDateStr(opts.localDate);
  // 川の機嫌: the day after rain the river runs high — a rich catch,
  // but without the log bridge the far bank's foraging is cut off.
  const riverFlood =
    frontier &&
    (kt.rainDay === yesterdayStr || kt.prevRainDay === yesterdayStr || rollWeather(yesterdayStr) === "rain");

  // --- misc state: fishing rescue streak, rainbow transition, wake
  // greeting. The rainbow is due when the previous tick's effective
  // weather was rain and this tick is sunny (a same-day clearing or a
  // rainy yesterday followed by a sunny morning both count), at most
  // once per localDate.
  let miscDirty = false;
  const rainbowDue =
    misc.prevWeather === "rain" && weather === "sunny" && phase !== "night" && misc.rainbowDay !== opts.localDate;
  // The same clearing leaves puddles behind for a while (the rainbow
  // is once a day; puddles refresh on every clearing).
  const justCleared = misc.prevWeather === "rain" && weather === "sunny" && phase !== "night";
  if (justCleared) {
    misc.puddleUntil = now.getTime() + 90 * 60_000;
    miscDirty = true;
  }
  if (misc.prevWeather !== weather) {
    misc.prevWeather = weather;
    miscDirty = true;
  }

  // Residents + affinities are loaded up front: event dialogue generation
  // is conditioned on current stats and pairwise affinity.
  const residents = await loadResidents(db);
  const residentOf = (id: string) => residents.find((r) => r.id === id) as ResidentRow;
  const affRows = await db.select().from(schema.affinities);
  const affinityNote = (a: string, b: string) => {
    const row = affRows.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));
    return `${NAMES[a as ResidentId]}と${NAMES[b as ResidentId]}の仲の良さは ${row?.value ?? 60}/100`;
  };

  // --- companion visits: an active visit runs until its clock runs
  // out; a visit that lapses during the day is seen off by its partner
  // (one that lapses overnight just ends quietly).
  let visitorActive: CompanionKind | null =
    misc.visitorKind !== "" && misc.visitorUntil > now.getTime() ? (misc.visitorKind as CompanionKind) : null;
  if (!visitorActive && misc.visitorKind !== "" && misc.visitorUntil > 0 && misc.visitorUntil <= now.getTime()) {
    const endedKind = misc.visitorKind as CompanionKind;
    misc.visitorKind = "";
    misc.visitorUntil = 0;
    misc.visitorPlayed = false;
    miscDirty = true;
    if (phase !== "night") {
      newEvents.push(await logCompanionGoodbye(ctx, db, endedKind, residents, phase, weather));
    }
  }

  // --- bare-ground restart: the first tick after the stage system
  // arrives resets the garden itself (residents, stats, affinities,
  // bonds, counts, memories and the past diary are all kept) and logs
  // the arrival day with generated lines from all five.
  let buildStage = state.buildStage ?? 0;
  let buildProgress = state.buildProgress ?? 0;
  let buildInit = state.buildInitialized ?? 0;
  if (!buildInit) {
    buildInit = 1;
    buildStage = 0;
    buildProgress = 0;
    const arrivalOut = await genEventDialogue(ctx, {
      participants: residents,
      situation:
        "完成していた庭を離れて、大きな木のある更地の草原に引っ越してきた初日。家も池も台所もまだ何もない場所で、これから全部を自分たちで作っていく決意とワクワクを、それぞれの声で語る場面。5人全員の声を1行ずつ入れて。",
      phase,
      weather,
      fallback: {
        narration:
          "5人は大きな木のある更地の草原に引っ越してきた。家も池も台所も、まだ何もない。けれど、それは「これから全部を自分たちで作る」ということだった。",
        lines: [
          { speaker: "mozuku", text: "更地だーー！何もない！…ってことは、ぜんぶ自分たちで作れるってことだよね！？" },
          { speaker: "mekabu", text: "ぼく、作るの大好き！まずは焚き火とテントからだね！材料集めるよ！" },
          { speaker: "rakasha", text: "まっさらな場所ですね…。ここからの記録、私がノートに残していきますね。" },
          { speaker: "mitora", text: "大きな木はある！あとは何を作ろうか、考えるだけでワクワクする！" },
          { speaker: "nox", text: "何もないのも、全部あるのも、どちらも始まり。…ここから育てよう。" },
        ],
      },
    });
    newEvents.push(
      await addLog(db, "genesis", "更地に引っ越してきた日", arrivalOut.narration, arrivalOut.lines, [...RESIDENT_IDS]),
    );
  }
  const houseBuilt = buildUnlocked(buildStage, "house");

  // --- 開拓編: tent-tier repaint. When the land's tent tier and the
  // adopted painting of the current stage disagree (the painting
  // shows a canvas tent but no cloth has been woven yet — or the
  // first cloth just upgraded the lean-to), queue a repaint of the
  // current stage through the usual generate → verify gate. The
  // mismatched painting stops being served for the live garden
  // immediately (buildWorld filters by tier); until the repaint is
  // adopted, the frontier's fallback backdrop shows the shelter at
  // the right tier. A completion repaint already in flight is left
  // alone — its prompt reads the current tier anyway.
  if (frontier && buildStage >= 1) {
    const tierNow = tentTierOf(kt);
    const gidNow = gidOf(buildStage);
    const bgNow = parseBgState(state.buildBg);
    if (
      bgNow.keys[String(gidNow)] &&
      (bgNow.tentTiers[String(gidNow)] ?? 1) !== tierNow &&
      !(bgNow.failed[String(gidNow)] && bgNow.tentFailedTier[String(gidNow)] === tierNow) &&
      bgNow.pending == null &&
      !bgNow.candidate
    ) {
      bgNow.pending = gidNow;
      bgNow.retryMissing = [];
      delete bgNow.failed[String(gidNow)];
      await db
        .update(schema.worldState)
        .set({ buildBg: JSON.stringify(bgNow) })
        .where(eq(schema.worldState.id, 1));
    }
  }

  // --- locations for event casting. Face-to-face events (fights,
  // conversations, parties, meetings…) may only gather residents who
  // are actually in the same place: a resident sheltering in the tent
  // cannot argue face-to-face with one standing in the garden. This
  // mirrors the placement buildWorld reports to the client (same
  // locateResident, same inputs), so the diary and the scenes never
  // disagree about who was where. (locateResident's awake branch does
  // not consult sleepSpots, so the stored parse is fine here.)
  const storedSleepSpots = parseJson<Record<string, SleepSpot>>(state.sleepSpots ?? "{}", {});
  const awakeLocOf = (id: string): SleepSpot =>
    locateResident(id, {
      state: "awake",
      phase,
      weather,
      hour: opts.localHour,
      localDate: opts.localDate,
      sleepSpots: storedSleepSpots,
      buildStage,
      napping: misc.napUntil > now.getTime() && misc.napIds.includes(id),
      shelteredNap: misc.napShelter.some((s) => s.id === id && s.untilMs > now.getTime()),
      outing: misc.outings.some((o) => o.id === id && o.untilMs > now.getTime()),
      thrownOut: misc.thrownOut.some((o) => o.id === id && o.untilMs > now.getTime()),
    });
  const owlLocOf = (id: string): SleepSpot =>
    locateResident(id, {
      state: "nightowl",
      phase,
      weather,
      hour: opts.localHour,
      localDate: opts.localDate,
      sleepSpots: storedSleepSpots,
      buildStage,
      thrownOut: misc.thrownOut.some((o) => o.id === id && o.untilMs > now.getTime()),
    });
  // How a shared location reads in narration: the garden group meets
  // at the plaza, the tent group inside the tent, the house group in
  // the house.
  const placeName = (loc: SleepSpot): string =>
    loc === "tent"
      ? frontier && tentTierOf(kt) === 0
        ? "枝と葉の仮小屋の中"
        : "テントの中"
      : loc === "indoor"
        ? "おうちの中"
        : "広場";
  // The furnishing slot whose painting hangs in a scene right now, so
  // a memory filed there can name the room it happened in (the album
  // resolves that slot's adopted painting per read). Outdoor moments
  // have no slot — they name the build stage instead.
  const slotOfLoc = (loc: SleepSpot): string | undefined =>
    loc === "indoor"
      ? `house-${furnishLevelFor(misc, buildStage, "house")}`
      : loc === "tent"
        ? `tent-${furnishLevelFor(misc, buildStage, "tent")}`
        : undefined;

  // --- design meeting: when a project is the current one and its
  // meeting hasn't been held yet, the residents propose designs for
  // it (once per project; also covers a project already in progress
  // when the meeting system first arrives). Nights are skipped — the
  // meeting waits until everyone is awake.
  if (phase !== "night" && buildInit) {
    await ensureDesignProposals(ctx, db, buildStage, residents, phase, weather, awakeLocOf);
  }

  // --- night roll: who sleeps, who stays up (once per night)
  let owls = parseJson<string[]>(state.nightOwls, []);
  let sleepSpots = parseJson<Record<string, SleepSpot>>(state.sleepSpots ?? "{}", {});
  let rolledSleepSpots: Record<string, SleepSpot> | null = null;
  const nk = nightKeyFor(opts.localDate, opts.localHour);
  let nightKey = state.nightKey ?? "";
  if (phase === "night" && nk && nk !== nightKey) {
    nightKey = nk;
    owls = RESIDENT_IDS.filter((id) => Math.random() < NIGHT_OWL_CHANCE[id]).slice(0, 2);
    // Gift steering recorded for tonight (see applyTonight): a
    // strong energizer's drinkers stay up no matter the roll, and a
    // sleepy drink's drinker is never an owl tonight.
    if (misc.fxTonight.night === nk) {
      for (const id of misc.fxTonight.owlIds) {
        if ((RESIDENT_IDS as readonly string[]).includes(id) && !owls.includes(id)) owls.push(id);
      }
      owls = owls.filter((id) => !misc.fxTonight.sleepIds.includes(id));
      misc.fxTonight = { night: "", owlIds: [], sleepIds: [] };
      miscDirty = true;
    }
    const sleepers = RESIDENT_IDS.filter((id) => !owls.includes(id));
    // Where each sleeper sleeps tonight: indoors in bed, except the
    // occasional outdoor sleeper (see rollSleepSpots). Until the house
    // exists, everyone sleeps in the tent / lean-to once it stands —
    // on clear nights too, not just wet ones: the night's diary entry
    // says they went inside, so the spots must agree. (The old roll
    // put everyone "outdoor" on clear nights while the narration
    // claimed the shelter, and the garden drew all five asleep on the
    // lawn — せんせい spotted the mismatch.) Before any shelter,
    // everyone camps outdoors (the grass, or under the big tree on
    // wet nights, which still reads "outdoor": the garden draws them
    // under the tree on wet stage-0 nights), so there is no
    // indoor/outdoor split to roll either way.
    // Weather gate: on rain / snow nights there is no outdoor roll at
    // all once the house exists — everyone is in bed.
    const tentForNight = buildUnlocked(buildStage, "bonfire");
    sleepSpots = houseBuilt
      ? rollSleepSpots(sleepers, weather)
      : Object.fromEntries(
          sleepers.map((id) => [id, (tentForNight ? "tent" : "outdoor") as SleepSpot]),
        );
    rolledSleepSpots = sleepSpots;
    // Shooting star: on a clear night with someone awake to see it,
    // a star may fall later tonight (fired by the check further down).
    if (weather === "sunny" && owls.length > 0 && Math.random() < 0.4) {
      misc.starPending = now.getTime() + (15 + Math.floor(Math.random() * 75)) * 60_000;
      miscDirty = true;
    }
    const wet = weather !== "sunny";
    const wetWord = weather === "rain" ? "雨" : "雪";
    const tentBuilt = buildUnlocked(buildStage, "bonfire");
    // 開拓編 序盤: before the camp, a wet night is spent under the twig
    // hut's roof once it exists (no cold risk); without it, under the
    // trees — sheltered a little, but damp (see the cold hookup below).
    const hutRoof = frontier && wet && !houseBuilt && !tentBuilt && !!kt.hut;
    if (hutRoof) {
      kt.hutNight = nk;
      ktDirty = true;
    }
    // 開拓編: before the first cloth, the camp's "tent" is still the
    // branch-and-leaf lean-to — the night's narration names the
    // shelter that actually stands.
    const shelterWord = frontier && tentTierOf(kt) === 0 ? "枝と葉の仮小屋" : "テント";
    const sleepFallback: { narration: string; lines: Line[] } = {
      narration: houseBuilt
        ? wet
          ? `夜になった。外は${wetWord}。${sleepers.map((id) => NAMES[id]).join("、")}は全員おうちの布団に入って、すやすや眠りはじめた。濡れる心配はない。`
          : `夜になった。${sleepers.map((id) => NAMES[id]).join("、")}はおうちの布団に入って、すやすや眠りはじめた。`
        : wet
          ? tentBuilt
            ? `夜になった。外は${wetWord}。${sleepers.map((id) => NAMES[id]).join("、")}は${shelterWord}に入って、${wetWord}音を聞きながら眠りはじめた。`
            : hutRoof
              ? `夜になった。外は${wetWord}。${sleepers.map((id) => NAMES[id]).join("、")}は枝で組んだ小さな小屋に身を寄せ合って、屋根を叩く${wetWord}音を聞きながら眠りはじめた。テントほど快適ではないけれど、濡れずにすむ。`
              : frontier
                ? `夜になった。外は${wetWord}。${sleepers.map((id) => NAMES[id]).join("、")}は森の大きな木の下に集まって眠りはじめた。屋根がないので、少しずつ濡れて肌寒い。`
                : `夜になった。外は${wetWord}。${sleepers.map((id) => NAMES[id]).join("、")}は大きな木の下に集まって、枝葉の屋根の下で${wetWord}をしのぎながら眠りはじめた。`
          : tentBuilt
            ? `夜になった。${sleepers.map((id) => NAMES[id]).join("、")}は${shelterWord}に入って、焚き火の残り火に見守られながら眠りはじめた。`
            : `夜になった。${sleepers.map((id) => NAMES[id]).join("、")}は大きな木の下の草の上に寝転がって、星空の下で眠りはじめた。`,
      lines: sleepers.slice(0, 2).map((id) => ({
        speaker: id,
        text: id === "rakasha" ? "おやすみなさい…明日も良い日になりますように。" : "おやすみー…また明日…。",
      })),
    };
    const sleepOut = await genEventDialogue(ctx, {
      participants: sleepers.slice(0, 3).map(residentOf),
      situation: houseBuilt
        ? wet
          ? `夜になって、みんながおうちの布団に入る時間。外は${wetWord}の夜なので、今夜は外で寝る子は一人もいない。眠そうに「おやすみ」を言い合う、静かで温かい場面。会話は短く2行程度に。`
          : "夜になって、みんながおうちの布団に入る時間。眠そうに「おやすみ」を言い合う、静かで温かい場面。会話は短く2行程度に。"
        : wet
          ? `夜になって、みんなが寝る時間（家はまだ無い）。外は${wetWord}なので、${tentBuilt ? `全員${shelterWord}に入って` : hutRoof ? "全員が枝で組んだ小さな簡易小屋に身を寄せ合って（テントほど快適ではないが、屋根の下で濡れずにすむ）" : frontier ? "全員が森の大きな木の下に集まって（屋根がないので少し濡れて肌寒い）" : "全員が大きな木の下に集まって枝葉の屋根の下で"}雨宿り・雪宿りをしながら寝る。眠そうに「おやすみ」を言い合う、静かで温かい場面。会話は短く2行程度に。`
          : tentBuilt
            ? `夜になって、みんなが${shelterWord}に入って寝る時間（家はまだ無い）。眠そうに「おやすみ」を言い合う、静かで温かい場面。会話は短く2行程度に。`
            : `夜になって、みんなが野外で寝る時間（家はまだ無い。大きな木の下の草の上）。眠そうに「おやすみ」を言い合う、静かで温かい場面。会話は短く2行程度に。`,
      phase,
      weather,
      fallback: sleepFallback,
    });
    newEvents.push(
      await addLog(db, "sleep", "おやすみの時間", sleepOut.narration, sleepOut.lines, sleepers),
    );
    // Outdoor sleepers get their own small diary moment: they fell
    // asleep under the sky instead of going to bed. (Only once the
    // house exists — before that, sleeping outside is just normal.)
    for (const id of houseBuilt ? sleepers.filter((s) => sleepSpots[s] === "outdoor") : []) {
      const outOut = await genEventDialogue(ctx, {
        participants: [residentOf(id)],
        situation:
          id === "mitora"
            ? "星見をしていたら、そのまま外で寝落ちしてしまった場面。寝言のような短い一言を1行。"
            : "遊び疲れて（あるいは気持ちのいい夜風に誘われて）、布団に入らず外のデッキや木の下でそのまま寝落ちしてしまった場面。寝言のような短い一言を1行。",
        phase,
        weather,
        fallback: {
          narration: `${NAMES[id as ResidentId]}は家に帰らず、外でそのまま寝てしまった。夜風がそっと毛布の代わりをしている。`,
          lines: [
            {
              speaker: id,
              text: id === "mitora" ? "…星…かぞえてたのに…すー…。" : "…ここ、きもちいい…すー…。",
            },
          ],
        },
      });
      newEvents.push(
        await addLog(db, "sleep", `${NAMES[id as ResidentId]}は外で寝ちゃった`, outOut.narration, outOut.lines, [id]),
      );
    }
    for (const id of owls) {
      // 開拓編 before the camp's fire there are no cookies to sneak —
      // らかしゃ's night snack is a berry from the day's gathering.
      const act =
        frontier && id === "rakasha" && !buildUnlocked(buildStage, "bonfire")
          ? { title: "夜おやつの夜更かし", line: "少しだけお腹が空いてしまって…昼に摘んだ木の実、ひとつぶだけ。内緒ですよ。" }
          : NIGHT_OWL_ACTIVITIES[id];
      if (act) {
        const owlOut = await genEventDialogue(ctx, {
          participants: [residentOf(id)],
          situation: `夜更かし。みんなが寝静まった庭で一人起きていて、「${act.title}」をしている場面。独り言のような短いセリフを1〜2行。`,
          phase,
          fallback: {
            narration: `みんなが寝静まった庭で、${NAMES[id as ResidentId]}だけが起きていた。`,
            lines: [{ speaker: id, text: act.line }],
          },
        });
        newEvents.push(await addLog(db, "nightowl", act.title, owlOut.narration, owlOut.lines, [id]));
      }
    }
    // --- 開拓編 火守り: once the camp's fire exists, one resident is
    // the fire keeper for the night — an owl if anyone is up anyway,
    // otherwise whoever's turn it is. On rainy nights the fire keeps
    // trying to go out and the keeper works harder for it.
    if (frontier && buildUnlocked(buildStage, "bonfire")) {
      const rotation = [...RESIDENT_IDS];
      const keeperId =
        owls[0] ?? (rotation[hashStr(`${nk}|firekeeper`) % rotation.length] as string);
      const rainy = weather === "rain";
      kt.fireKeeper = { night: nk, id: keeperId, rain: rainy };
      ktDirty = true;
      const keeper = residentOf(keeperId);
      keeper.energy = clamp(keeper.energy - (rainy ? 6 : 3));
      await saveResident(db, keeper);
      const fkOut = await genEventDialogue(ctx, {
        participants: [keeper],
        situation: rainy
          ? `開拓地の夜。今夜の火守り当番は${NAMES[keeperId as ResidentId]}。雨で焚き火が消えそうになるのを、薪をくべたり屋根代わりの板をかざしたりして必死に守っている場面。短い独り言を1行。`
          : `開拓地の夜。今夜の火守り当番は${NAMES[keeperId as ResidentId]}。みんなが眠る横で、ぱちぱち燃える焚き火に薪をくべながら見守る静かな場面。短い独り言を1行。`,
        phase,
        weather,
        fallback: {
          narration: rainy
            ? `今夜の火守り当番は${NAMES[keeperId as ResidentId]}。雨が火を消そうとするたびに、薪をくべ直して守りきった。`
            : `今夜の火守り当番は${NAMES[keeperId as ResidentId]}。焚き火の番をしながら、ぱちぱちという音を聞いていた。`,
          lines: [{ speaker: keeperId, text: rainy ? "消えないで…！もうちょっとだけ、がんばって…！" : "ぱちぱち…いい音。火の番、まかせてね。" }],
        },
      });
      newEvents.push(await addLog(db, "firekeeper", rainy ? "雨の夜の火守り" : "今夜の火守り当番", fkOut.narration, fkOut.lines, [keeperId]));
    }
    // --- dreams: tonight's sleepers may dream. Each sleeper flips a
    // coin; dreamers dream solo, except for the rare night when two
    // of them see the very same dream. A dream can (rarely) be a
    // nightmare — its mood dip and comfort moment wait for morning.
    misc.dreamNight = nk;
    misc.dreams = [];
    miscDirty = true;
    const dreamers = sleepers.filter(() => Math.random() < 0.5);
    if (dreamers.length > 0) {
      const daySummary = await todaysDiarySummary(db);
      const specs: { ids: string[]; shared: boolean }[] = [];
      let rest = [...dreamers];
      if (dreamers.length >= 2 && Math.random() < 0.18) {
        specs.push({ ids: [dreamers[0] as string, dreamers[1] as string], shared: true });
        rest = dreamers.slice(2);
      }
      for (const id of rest) specs.push({ ids: [id], shared: false });
      for (const spec of specs) {
        const nightmare = Math.random() < 0.15;
        const { entry, narration } = await logDream(ctx, db, {
          dreamers: spec.ids.map(residentOf),
          shared: spec.shared,
          nightmare,
          phase,
          weather,
          daySummary,
        });
        newEvents.push(entry);
        misc.dreams.push({
          ids: spec.ids,
          shared: spec.shared,
          nightmare,
          title: entry.title,
          narration,
          entryId: entry.id,
          talkRolled: false,
          willTell: false,
          told: false,
          moodApplied: false,
          comforted: false,
        });
      }
    }
  }
  if (phase !== "night") owls = [];

  // Wake-up stagger: in the morning each resident stays in bed until
  // their own wake minute (6:00 + 0-15 min, fixed per date), so the
  // garden wakes up gradually instead of all at once.
  const morningSleepers: string[] = [];
  if (phase === "morning") {
    const mins = opts.localHour * 60 + (opts.localMinute ?? 30);
    for (const id of RESIDENT_IDS) {
      // An alarm-clock gift pulls just this morning's wake-up to
      // 6:00 sharp for its owner.
      const alarmed = misc.fxAlarm.day === opts.localDate && misc.fxAlarm.ids.includes(id);
      if (mins < 360 + (alarmed ? 0 : wakeOffsetMin(id, opts.localDate))) morningSleepers.push(id);
    }
  }

  // Startled awake: a sleeper inside a live startled span (recorded
  // by a big world event — see postWorldPrompt) is genuinely awake
  // tonight: not asleep for casting, dreams or the scene state, and
  // their span bills as awake time in the apportionment below. When
  // the span lapses they are simply asleep again — no roll, no log.
  const startledNow: string[] =
    phase === "night"
      ? RESIDENT_IDS.filter((id) =>
          misc.startled.some((s) => s.id === id && s.fromMs <= now.getTime() && now.getTime() < s.untilMs),
        )
      : [];
  // Spans too old to ever be billed again (the apportionment window
  // is capped at 12h) are dropped so the stored list stays tiny.
  if (misc.startled.some((s) => s.untilMs < now.getTime() - 12 * 3_600_000)) {
    misc.startled = misc.startled.filter((s) => s.untilMs >= now.getTime() - 12 * 3_600_000);
    miscDirty = true;
  }

  // Collapses （気絶）: a resident inside a live collapse span is
  // asleep where they fell (or where a friend carried them) — for
  // casting, dreams and the scene state alike. Spans too old to ever
  // be billed again are dropped with the same 12h rule as startled
  // spans (a span that ended recently is closed — and its post-wake
  // grace armed — by the collapse block after the decay below).
  const collapsedNow: string[] = RESIDENT_IDS.filter((id) =>
    misc.collapses.some((c) => c.id === id && c.fromMs <= now.getTime() && now.getTime() < c.untilMs),
  );
  if (misc.collapses.some((c) => c.untilMs < now.getTime() - 12 * 3_600_000)) {
    misc.collapses = misc.collapses.filter((c) => c.untilMs >= now.getTime() - 12 * 3_600_000);
    miscDirty = true;
  }

  const isAsleep = (id: string) =>
    (phase === "night" && !owls.includes(id) && !startledNow.includes(id)) ||
    morningSleepers.includes(id) ||
    collapsedNow.includes(id);

  // Where a collapsed resident is lying right now: where they fell,
  // or the bed spot a friend carried them to — the same rule the
  // tick output and tickLocOf use. Null when they are not down.
  const collapsedSpotOf = (id: string): SleepSpot | null => {
    const span = misc.collapses.find(
      (c) => c.id === id && c.fromMs <= now.getTime() && now.getTime() < c.untilMs,
    );
    if (!span) return null;
    return (span.carriedBy ? span.carriedSpot : span.spot) as SleepSpot;
  };

  // --- one-time repair for the pre-house tent-sleep fix: the night
  // already in progress when the fix lands was rolled by the old
  // rule, so its sleepers sit "outdoor" while tonight's diary entry
  // says they went into the tent / lean-to. Move those sleepers
  // inside once, so the night being lived through matches its own
  // record; later nights roll correctly on their own. A sleeper
  // せんせい deliberately carried out tonight (live thrown-out
  // span), the startled and the collapsed keep their places — only
  // the stale roll is corrected. Runs once ever (the stamp lives in
  // misc), and only while tonight's spots are the ones in force
  // (night, or the morning stagger still in bed on them).
  if (
    !misc.tentSleepRepairDone &&
    !houseBuilt &&
    buildUnlocked(buildStage, "bonfire") &&
    nightKey &&
    (phase === "night" || morningSleepers.length > 0)
  ) {
    let moved = false;
    for (const id of RESIDENT_IDS) {
      if (sleepSpots[id] !== "outdoor") continue;
      if (!isAsleep(id) || collapsedNow.includes(id) || startledNow.includes(id)) continue;
      if (misc.thrownOut.some((o) => o.id === id && o.untilMs > now.getTime())) continue;
      sleepSpots[id] = "tent";
      moved = true;
    }
    misc.tentSleepRepairDone = true;
    miscDirty = true;
    if (moved) rolledSleepSpots = sleepSpots;
  }

  // --- colds: wet-weather shelter moves + the morning-after roll.
  // Loaded every tick; persisted at the end only when something moved.
  const health = parseHealth(state.healthState);
  let healthDirty = false;
  if (health.coldDay !== opts.localDate) {
    // A new day: yesterday's colds are gone on their own.
    health.coldDay = opts.localDate;
    if (health.coldIds.length > 0 || Object.keys(health.care).length > 0) {
      health.coldIds = [];
      health.care = {};
    }
    healthDirty = true;
  }
  // Weather turned wet mid-night (natural turn or a debug override):
  // anyone still sleeping outside wakes and moves under the roof, with
  // a sleepy line — and is remembered as "caught" for the morning roll.
  // The roof is the house once it exists, the tent before that.
  const tentShelter = buildUnlocked(buildStage, "bonfire");
  if (phase === "night" && weather !== "sunny" && (houseBuilt || tentShelter)) {
    const caught = RESIDENT_IDS.filter((id) => isAsleep(id) && sleepSpots[id] === "outdoor");
    if (caught.length > 0) {
      const dest: SleepSpot = houseBuilt ? "indoor" : "tent";
      for (const id of caught) sleepSpots[id] = dest;
      rolledSleepSpots = sleepSpots;
      const cKey = nk || nightKey || `n-${opts.localDate}`;
      if (health.caughtKey !== cKey) {
        health.caughtKey = cKey;
        health.caughtIds = [];
      }
      health.caughtIds = [...new Set([...health.caughtIds, ...caught])];
      healthDirty = true;
      // Wet and cold is exactly the 🥶 state: a sleeper caught by
      // the rain/snow goes to bed chilly, and the morning roll
      // below judges that one state — never a second, parallel
      // judgement for the same wet night.
      for (const id of caught) {
        grantStatusFx(misc, id, "chilly", 3, weather === "rain" ? "雨" : "雪");
      }
      miscDirty = true;
      const wetWordNow = weather === "rain" ? "雨" : "雪";
      const roofWord = frontier && tentTierOf(kt) === 0 ? "枝と葉の仮小屋" : "テント";
      const moveOut = await genEventDialogue(ctx, {
        participants: caught.slice(0, 3).map(residentOf),
        situation:
          weather === "rain"
            ? houseBuilt
              ? "夜の間に雨が降り出してきた。外の布団デッキや木の下で寝ていた子が、雨音で目を覚まして、眠そうに家の中のベッドへ移動する場面。移動する子の一言を1〜2行、短く、寝ぼけた感じで。"
              : `夜の間に雨が降り出してきた。${roofWord}の外や木の下で寝ていた子が、雨音で目を覚まして、眠そうに${roofWord}の中の寝袋へ移動する場面。移動する子の一言を1〜2行、短く、寝ぼけた感じで。`
            : houseBuilt
              ? "夜の間に雪が降り出してきた。外で寝ていた子が、寒さで目を覚まして、眠そうに家の中のベッドへ移動する場面。移動する子の一言を1〜2行、短く、寝ぼけた感じで。"
              : `夜の間に雪が降り出してきた。${roofWord}の外で寝ていた子が、寒さで目を覚まして、眠そうに${roofWord}の中の寝袋へ移動する場面。移動する子の一言を1〜2行、短く、寝ぼけた感じで。`,
        phase,
        weather,
        fallback: {
          narration: `${wetWordNow}が降ってきた。外で寝ていた${caught.map((id) => NAMES[id as ResidentId]).join("、")}は目を覚まして、${houseBuilt ? "家の中のベッド" : `${roofWord}の中の寝袋`}へ移動した。このままでは風邪をひいてしまう。`,
          lines: caught.slice(0, 2).map((id) => ({
            speaker: id,
            text: weather === "rain"
              ? RELOCATE_FALLBACKS[id as ResidentId]
              : SNOW_RELOCATE_FALLBACKS[id as ResidentId],
          })),
        },
      });
      newEvents.push(
        await addLog(db, "shelter", weather === "rain" ? "雨が降ってきた" : "雪が降ってきた", moveOut.narration, moveOut.lines, [...caught]),
      );
    }
  }
  // --- 開拓編 序盤の雨の夜: before the camp (and with no house) there
  // is no tent to move into. Under the twig hut the sleepers stay dry;
  // without it they sleep damp under the trees and are "caught" for
  // the existing morning cold roll. A night that turns wet after the
  // roll moves the sleepers into the hut once (getting a little wet on
  // the way, exactly like the tent move above).
  if (frontier && phase === "night" && weather !== "sunny" && !houseBuilt && !tentShelter) {
    const cKey = nk || nightKey || `n-${opts.localDate}`;
    const sleepingNow = RESIDENT_IDS.filter((id) => isAsleep(id) && !collapsedNow.includes(id));
    // The caught REGISTRATION also covers a resident who collapsed
    // outdoors — they are lying in the wet all night just the same.
    // Only the registration widens: the hut-move narration below
    // still casts sleepingNow alone, because a collapsed resident
    // cannot move themselves under the roof.
    const caughtNow = [
      ...sleepingNow,
      ...collapsedNow.filter((id) => collapsedSpotOf(id) === "outdoor"),
    ];
    const markCaught = (ids: string[]) => {
      if (ids.length === 0) return;
      if (health.caughtKey !== cKey) {
        health.caughtKey = cKey;
        health.caughtIds = [];
      }
      const before = health.caughtIds.length;
      health.caughtIds = [...new Set([...health.caughtIds, ...ids])];
      if (health.caughtIds.length !== before) healthDirty = true;
    };
    if (kt.hut) {
      if (kt.hutNight !== cKey) {
        kt.hutNight = cKey;
        ktDirty = true;
        markCaught(caughtNow);
        if (sleepingNow.length > 0) {
          const wetWordNow = weather === "rain" ? "雨" : "雪";
          newEvents.push(
            await addLog(
              db, "shelter", `${wetWordNow}が降ってきた`,
              `夜の間に${wetWordNow}が降りだした。${sleepingNow.map((id) => NAMES[id as ResidentId]).join("、")}は眠い目をこすりながら、枝で組んだ小屋の屋根の下へもぐりこんだ。少し濡れてしまったけれど、ここなら朝までしのげる。`,
              sleepingNow.slice(0, 2).map((id) => ({ speaker: id, text: weather === "rain" ? RELOCATE_FALLBACKS[id as ResidentId] : SNOW_RELOCATE_FALLBACKS[id as ResidentId] })),
              sleepingNow,
            ),
          );
        }
      }
    } else {
      markCaught(caughtNow);
    }
  }

  // The morning after a caught night: each caught resident may wake
  // with a cold (low chance each). Sneeze + a worried friend, logged
  // once; the cold itself is applied via health.coldIds for the day.
  // 🥶 A heavy day of cold exposure yesterday (see the chilly block
  // below) joins this same roll — the chill record still holds
  // yesterday's minutes at this point in the tick.
  const chillHeavyIds = (() => {
    const prev = new Date(`${opts.localDate}T00:00:00`);
    prev.setDate(prev.getDate() - 1);
    if (misc.chillDay !== prev.toISOString().slice(0, 10)) return [] as string[];
    return RESIDENT_IDS.filter((id) => (misc.chillMins[id] ?? 0) >= CHILL_HEAVY_MIN);
  })();
  if (
    phase !== "night" &&
    health.rolledDay !== opts.localDate &&
    (health.caughtIds.length > 0 || chillHeavyIds.length > 0)
  ) {
    health.rolledDay = opts.localDate;
    const caughtIds = health.caughtIds;
    health.caughtIds = [];
    health.caughtKey = "";
    for (const id of chillHeavyIds) if (!caughtIds.includes(id)) caughtIds.push(id);
    // 開拓編: once the camp's fire exists, the damp ones dry out and
    // warm up at the fire first thing — a cold is less likely.
    const fireDry = frontier && buildUnlocked(buildStage, "bonfire");
    // あったか (a warm meal / drink before the wet night) keeps the
    // cold away entirely for whoever carries it.
    const sick = caughtIds.filter((id) => !hasStatusFx(misc, id, "warm") && Math.random() < (fireDry ? 0.18 : 0.35));
    if (fireDry) {
      const drying = caughtIds.filter((id) => !isAsleep(id) && !sick.includes(id));
      if (drying.length > 0) {
        for (const id of drying) grantStatusFx(misc, id, "warm", 3, "焚き火");
        miscDirty = true;
        newEvents.push(
          await addLog(
            db, "shelter", "焚き火で乾かす",
            `朝、ゆうべ濡れてしまった${drying.map((id) => NAMES[id as ResidentId]).join("、")}は焚き火のそばに集まって、服と髪を乾かしながら手をかざして温まった。`,
            [{ speaker: drying[0] as string, text: drying[0] === "mekabu" ? "ふー、あったかい！ぼく、もう乾いたかも！" : "はぁ…火って、あったかいね。生き返る…。" }],
            drying,
          ),
        );
      }
    }
    healthDirty = true;
    if (sick.length > 0) {
      health.coldIds = sick;
      health.care = {};
      const firstSick = sick[0] as ResidentId;
      // The worried friend speaks to the sick resident face-to-face:
      // only a resident who is awake and in the same place can play
      // that part (nobody calls out a get-well line from another
      // scene). When nobody qualifies, the sneeze stands alone.
      const watcher = RESIDENT_IDS.find(
        (id) =>
          !sick.includes(id) &&
          id !== firstSick &&
          !isAsleep(id) &&
          awakeLocOf(id) === awakeLocOf(firstSick),
      );
      const coldParts = [residentOf(firstSick), ...(watcher ? [residentOf(watcher)] : [])];
      const coldOut = await genEventDialogue(ctx, {
        participants: coldParts,
        situation: `朝。昨夜、雨や雪で冷えてしまった${sick.map((id) => NAMES[id as ResidentId]).join("、")}が風邪をひいてしまった。くしゃみの一言と、それを心配するもう一人の一言。重くしすぎず、ほのぼのと短く。`,
        phase,
        weather,
        fallback: {
          narration: `朝、${sick.map((id) => NAMES[id as ResidentId]).join("、")}がくしゃみをした。昨夜の冷えのせいで風邪をひいてしまったみたい。`,
          lines: [
            { speaker: firstSick, text: SNEEZE_FALLBACKS[firstSick] },
            ...(watcher
              ? [{ speaker: watcher, text: WORRY_FALLBACKS[watcher as ResidentId] }]
              : []),
          ],
        },
      });
      newEvents.push(
        await addLog(db, "cold", "風邪ひいちゃった", coldOut.narration, coldOut.lines, watcher ? [...sick, watcher] : [...sick]),
      );
    }
  }
  const coldToday = health.coldIds;

  // --- 🥶 さむい (chilly): cold exposure outdoors, the あったか
  // buff's counterpart. Snow, rain (wet cold) and winter days chill
  // a resident who stays outside awake; enough of it grants the
  // chilly status (soft debuff: the decay above bills awake time a
  // little dearer while it lasts). Coming back under a roof, sun
  // after cold weather, or carrying あったか clears it. Going to
  // bed still chilly feeds the SAME morning cold roll as the
  // rain-caught sleepers (health.caughtIds) — one path to a cold.
  // Residents granted 🥶 in this very tick: the fire-warming
  // reaction below never clears a chill in the tick that applied
  // it — being cold gets its own moment in the diary first.
  const chillyGrantedThisTick = new Set<string>();
  const coldOutdoors =
    weather === "snow" || weather === "rain" || seasonOf(opts.localDate) === "冬";
  const chillSource = weather === "snow" ? "雪" : weather === "rain" ? "雨" : "冬の外気";
  if (misc.chillDay !== opts.localDate) {
    misc.chillDay = opts.localDate;
    misc.chillMins = {};
    miscDirty = true;
  }
  // --- 🥶 外で気絶した子の冷え判定: a resident who collapsed and is
  // still lying outdoors in the rain or snow chills exactly like a
  // wet-weather sleeper — the same 🥶 grant, and the same caught
  // registration, so the morning-after roll judges them through the
  // one existing path (never a second, parallel judgement). Nobody
  // moves them: carries and rescues are untouched, this only aligns
  // the cold judgement. Once a friend has carried them under a roof
  // their place is indoors and this branch stops applying. Clear
  // winter days grant nothing here either, matching how ordinary
  // outdoor sleepers are treated.
  if (weather === "rain" || weather === "snow") {
    const wetWordFx = weather === "rain" ? "雨" : "雪";
    for (const id of collapsedNow) {
      if (collapsedSpotOf(id) !== "outdoor") continue;
      if (!hasStatusFx(misc, id, "chilly")) {
        grantStatusFx(misc, id, "chilly", 3, wetWordFx);
        chillyGrantedThisTick.add(id);
        miscDirty = true;
        newEvents.push(
          await addLog(
            db, "status", "🥶 さむい",
            `${NAMES[id as ResidentId]}は${wetWordFx}の中で倒れたまま、すっかり冷えてしまった。`,
            [],
            [id],
          ),
        );
      }
      const cKey =
        phase === "night" ? nk || nightKey || `n-${opts.localDate}` : `n-${opts.localDate}`;
      if (health.caughtKey !== cKey) {
        health.caughtKey = cKey;
        health.caughtIds = [];
      }
      if (!health.caughtIds.includes(id)) {
        health.caughtIds.push(id);
        healthDirty = true;
      }
    }
  }
  if (phase === "night") {
    // Sleeping while still chilly counts as a caught night: the
    // morning roll judges it together with the rain-caught
    // sleepers, exactly once. A resident who is down (collapsed)
    // but already chilly joins the same way — being carried to the
    // tent does not undo a chill they already caught.
    const cKey = nk || nightKey || `n-${opts.localDate}`;
    let marked = false;
    for (const id of RESIDENT_IDS) {
      if (!isAsleep(id)) continue;
      if (!hasStatusFx(misc, id, "chilly")) continue;
      if (health.caughtKey !== cKey) {
        health.caughtKey = cKey;
        health.caughtIds = [];
      }
      if (!health.caughtIds.includes(id)) {
        health.caughtIds.push(id);
        marked = true;
      }
    }
    if (marked) healthDirty = true;
  } else {
    const elapsedMin = Math.min(
      45,
      Math.max(0, (now.getTime() - state.lastTickAt.getTime()) / 60_000),
    );
    for (const r of residents) {
      const id = r.id;
      if (isAsleep(id)) continue;
      const loc = awakeLocOf(id);
      // A nap taken out in the rain or snow — possible before any
      // roof stands, or while a napper who fell asleep out on an
      // outing still awaits the wet-nap rescue below (every other
      // wet nap is sheltered by locateResident) — is the daytime
      // twin of the rain-caught night
      // sleeper: the sleeper is chilly at once, and tonight's key
      // carries them into the SAME morning-after roll as the night
      // caught (one path to a cold, never a parallel judgement).
      const nappingHere = misc.napUntil > now.getTime() && misc.napIds.includes(id);
      if (nappingHere && loc === "outdoor" && (weather === "rain" || weather === "snow")) {
        if (!hasStatusFx(misc, id, "chilly")) {
          grantStatusFx(misc, id, "chilly", 3, weather === "rain" ? "雨" : "雪");
          chillyGrantedThisTick.add(id);
          removeStatusFx(misc, id, "warm");
          miscDirty = true;
          newEvents.push(
            await addLog(
              db, "status", "🥶 さむい",
              `${NAMES[id as ResidentId]}は${weather === "rain" ? "雨" : "雪"}の中で眠ってしまい、すっかり冷えてしまった。`,
              [{ speaker: id, text: CHILLY_FALLBACKS[id as ResidentId] }],
              [id],
            ),
          );
        }
        const cKey = `n-${opts.localDate}`;
        if (health.caughtKey !== cKey) {
          health.caughtKey = cKey;
          health.caughtIds = [];
        }
        if (!health.caughtIds.includes(id)) {
          health.caughtIds.push(id);
          healthDirty = true;
        }
        continue;
      }
      const warmed = loc !== "outdoor" || !coldOutdoors || hasStatusFx(misc, id, "warm");
      if (warmed) {
        if (hasStatusFx(misc, id, "chilly")) {
          removeStatusFx(misc, id, "chilly");
          misc.chillMins[id] = 0;
          miscDirty = true;
          newEvents.push(
            await addLog(
              db, "status", "あたたまった",
              `${NAMES[id as ResidentId]}は${loc === "outdoor" ? "日差しの中で" : "屋根の下で"}あたたまって、さむさが取れた。`,
              [],
              [id],
            ),
          );
        }
        continue;
      }
      if (elapsedMin > 0) {
        misc.chillMins[id] = (misc.chillMins[id] ?? 0) + elapsedMin;
        miscDirty = true;
      }
      if ((misc.chillMins[id] ?? 0) >= CHILL_GRANT_MIN && !hasStatusFx(misc, id, "chilly")) {
        grantStatusFx(misc, id, "chilly", 3, chillSource);
        chillyGrantedThisTick.add(id);
        removeStatusFx(misc, id, "warm");
        miscDirty = true;
        newEvents.push(
          await addLog(
            db, "status", "🥶 さむい",
            `${NAMES[id as ResidentId]}は${chillSource}の中に長くいて、すっかり冷えてしまった。`,
            [{ speaker: id, text: CHILLY_FALLBACKS[id as ResidentId] }],
            [id],
          ),
        );
      } else if (hasStatusFx(misc, id, "chilly")) {
        // Still out in the cold: the chill lingers.
        grantStatusFx(misc, id, "chilly", 3, chillSource);
        miscDirty = true;
      }
    }
  }

  // --- 🥶→🔥 cold residents warm themselves at the bonfire: the
  // chilly status used to just sit on a resident until a roof or
  // the sun happened to clear it — nobody reacted to being cold.
  // Now, once the chill has had its own moment (never cleared in
  // the tick that granted it), a resident who is still chilled and
  // awake heads for the camp's fire of their own accord: the chill
  // comes off, あったか goes on (which also stops new chill
  // minutes while it lasts), a cold they are carrying gets the
  // same fire care as the frontier's morning drying, and the diary
  // shows them gathered at the bonfire (the client's shelter
  // gathering puts them at the fire spot in the scene, too). Out
  // on an outing they are away from the fire, so the warming waits
  // until they are back; napping in the wet is the rescue's job,
  // not this one's. Before any bonfire stands there is no fire to
  // go to, and the roof-clearing above stays the only way out.
  // This is a reaction, not the once-a-day frontier beat below:
  // it keys off who is actually chilly, whenever that happens.
  if (
    phase !== "night" &&
    !opts.forceKind &&
    buildUnlocked(buildStage, "bonfire") &&
    Math.random() < 0.55
  ) {
    const coldOnes = residents.filter(
      (r) =>
        !isAsleep(r.id) &&
        hasStatusFx(misc, r.id, "chilly") &&
        !chillyGrantedThisTick.has(r.id) &&
        !(misc.napUntil > now.getTime() && misc.napIds.includes(r.id)) &&
        !misc.outings.some((o) => o.id === r.id && o.untilMs > now.getTime()),
    );
    if (coldOnes.length > 0) {
      const cast = coldOnes.slice(0, 3);
      for (const r of cast) {
        removeStatusFx(misc, r.id, "chilly");
        grantStatusFx(misc, r.id, "warm", 3, "焚き火");
        misc.chillMins[r.id] = 0;
        if (coldToday.includes(r.id) && health.coldIds.includes(r.id)) {
          health.care[r.id] = (health.care[r.id] ?? 0) + 1;
          healthDirty = true;
        }
        r.mood = clamp(r.mood + 3);
        await saveResident(db, r);
      }
      miscDirty = true;
      const warmNames = cast.map((r) => NAMES[r.id as ResidentId]).join("と");
      const warmOut = await genEventDialogue(ctx, {
        participants: cast,
        situation: `${chillSource}の中で冷え切ってしまった${warmNames}が、焚き火のそばに集まって手をかざし、体を温めている場面。冷えた指先が少しずつほぐれていく安堵感を、それぞれの声で短く1行ずつ。`,
        phase,
        weather,
        fallback: {
          narration: `冷え切った${warmNames}は、焚き火のそばに集まって手をかざした。ぱちぱちとはぜる薪の音に、凍えた指先が少しずつほぐれていく。`,
          lines: cast.slice(0, 2).map((r) => ({ speaker: r.id, text: FIRE_WARM_FALLBACKS[r.id as ResidentId] })),
        },
      });
      newEvents.push(
        await addLog(db, "shelter", "焚き火で温まる", warmOut.narration, warmOut.lines, cast.map((r) => r.id)),
      );
    }
  }

  // --- 🧣 おうちで寝たら あったか: a resident who sleeps under a
  // roof (the house's beds, or the tent / lean-to) warms through in
  // their sleep — the あったか buff settles on them and any さむい
  // they carried into bed melts away (their chill minutes reset
  // too, like every other warming). The grant refreshes while the
  // sheltered sleep lasts, so they wake up still warm; and because
  // the morning cold roll above already spares anyone carrying
  // あったか, a night spent at home never turns into a cold.
  // Sleeping outdoors earns nothing — that contrast is the point:
  // this exists for the shivering outdoor sleeper's sake. Night
  // sleepers, morning sleepers still in bed, a collapsed resident
  // a friend carried to a bed, and naps taken indoors all count;
  // before any shelter stands there is no roof to sleep under and
  // nobody qualifies. The diary notes it once per sleep, on the
  // fresh grant only — the per-tick refreshes stay silent.
  {
    const homeWarmed: { id: string; loc: SleepSpot }[] = [];
    for (const r of residents) {
      const id = r.id;
      const napping = misc.napUntil > now.getTime() && misc.napIds.includes(id);
      if (!isAsleep(id) && !napping) continue;
      const loc: SleepSpot = collapsedNow.includes(id)
        ? (collapsedSpotOf(id) ?? "outdoor")
        : isAsleep(id)
          ? locateResident(id, {
              state: "asleep",
              phase,
              weather,
              hour: opts.localHour,
              localDate: opts.localDate,
              sleepSpots,
              buildStage,
            })
          : awakeLocOf(id);
      if (loc === "outdoor") continue;
      const hadWarm = hasStatusFx(misc, id, "warm");
      if (hasStatusFx(misc, id, "chilly")) {
        removeStatusFx(misc, id, "chilly");
        misc.chillMins[id] = 0;
      }
      grantStatusFx(misc, id, "warm", 3, loc === "indoor" ? "おうち" : "テント");
      miscDirty = true;
      if (!hadWarm) homeWarmed.push({ id, loc });
    }
    for (const loc of ["indoor", "tent"] as const) {
      const group = homeWarmed.filter((w) => w.loc === loc);
      if (group.length === 0) continue;
      const names = group.map((w) => NAMES[w.id as ResidentId]).join("、");
      newEvents.push(
        await addLog(
          db, "status", "🧣 あったか",
          loc === "indoor"
            ? `${names}はおうちの布団の中でぬくぬく眠って、体があたたまった。`
            : `${names}はテントの中でぬくぬく眠って、体があたたまった。`,
          [],
          group.map((w) => w.id),
        ),
      );
    }
  }

  // --- rainbow after the rain: when the sky clears (see the misc
  // block above), everyone looks up at a pale rainbow — once per day,
  // with a diary entry and an album memory.
  // Only residents who are actually outside can look up at the
  // rainbow — a resident inside the tent or the house never joins the
  // sky-watching scene. When nobody is outside, the rainbow passes
  // unlogged (the day stamp is still consumed below by prevWeather
  // moving on, so it cannot fire late from indoors either).
  const rainbowWatchers = rainbowDue
    ? residents.filter((r) => !isAsleep(r.id) && awakeLocOf(r.id) === "outdoor")
    : [];
  if (rainbowDue && rainbowWatchers.length > 0) {
    misc.rainbowDay = opts.localDate;
    miscDirty = true;
    const rainbowCast = rainbowWatchers.slice(0, 4);
    const rainbowOut = await genEventDialogue(ctx, {
      participants: rainbowCast,
      situation:
        "雨が上がって、庭の空に淡い虹がかかった場面。みんなが空を見上げて、それぞれの声で短く感嘆する。静かで嬉しいひとときを2〜3行で。",
      phase,
      weather,
      fallback: {
        narration: "雨が上がった空に、淡い虹がかかっていた。みんなが手を止めて、しばらく空を見上げていた。",
        lines: rainbowCast.slice(0, 3).map((r) => ({
          speaker: r.id,
          text: RAINBOW_FALLBACKS[r.id as ResidentId],
        })),
      },
    });
    newEvents.push(
      await addLog(db, "rainbow", "雨上がりの虹", rainbowOut.narration, rainbowOut.lines, rainbowCast.map((r) => r.id)),
    );
    await addMemory(
      db, "rainbow", "雨上がりの虹",
      rainbowOut.lines[0]?.text ?? "雨上がりの空に、虹がかかった。",
      snapScene(rainbowCast.map((r, i) => ({ id: r.id, spot: i % 2 === 0 ? "meadow" : "plaza", state: "happy", dx: (i - 1.5) * 6 }))),
      weather, phase,
      { stage: gidOf(buildStage), location: "outdoor" },
    );
  }

  // --- wake-up greeting: once per morning, one or two of the
  // residents who are already up stretch and yawn their way into the
  // diary. (Residents still inside their stagger window stay in bed
  // and don't greet yet.)
  if (phase === "morning" && misc.wakeDay !== opts.localDate) {
    const up = residents.filter((r) => !isAsleep(r.id));
    if (up.length > 0) {
      misc.wakeDay = opts.localDate;
      miscDirty = true;
      const greeters = shuffle([...up]).slice(0, Math.random() < 0.5 ? 1 : 2);
      const wakeOut = await genEventDialogue(ctx, {
        participants: greeters,
        situation:
          "朝、目覚めたばかりの場面。大きく伸びをしたり、あくびをしたりしながら「おはよう」を言う短い一言を1〜2行。眠気の残る、ほのぼのした感じで。",
        phase,
        weather,
        fallback: {
          narration: "朝の光の中、目覚めた子たちが大きく伸びをした。新しい一日のはじまり。",
          lines: greeters.map((r) => ({ speaker: r.id, text: WAKE_FALLBACKS[r.id as ResidentId] })),
        },
      });
      newEvents.push(
        await addLog(db, "wake", "おはようの伸び", wakeOut.narration, wakeOut.lines, greeters.map((r) => r.id)),
      );
    }
  }

  // --- shooting star: fires when its moment comes (clear nights
  // only, at most once per night, and only if someone is awake to
  // wish on it — the stargazer leads). A pending star whose night has
  // passed is forgotten quietly.
  if (phase !== "night" && misc.starPending > 0) {
    misc.starPending = 0;
    miscDirty = true;
  }
  if (phase === "night" && misc.starPending > 0 && now.getTime() >= misc.starPending) {
    misc.starPending = 0;
    miscDirty = true;
    const thisNight = nightKey || nk;
    // Only owls who are actually outside can see the star — an owl
    // working or snacking indoors (in the tent / the house) never
    // joins the sky-watching scene.
    const starWatchers = owls.filter((id) => owlLocOf(id) === "outdoor");
    if (starWatchers.length > 0 && thisNight && misc.starNight !== thisNight) {
      misc.starNight = thisNight;
      miscDirty = true;
      newEvents.push(
        await logShootingStar(ctx, db, starWatchers.map(residentOf), phase, weather, false, buildStage),
      );
      // A star-watcher may "find" a new fictional constellation for
      // the notebook while the sky is this clear.
      if (Math.random() < 0.5) {
        const finder = starWatchers.includes("mitora") ? "mitora" : starWatchers[0];
        const cname = CONSTELLATION_NAMES.find((n) => !misc.constellations.some((c) => c.name === n));
        if (finder && cname) {
          misc.constellations.push({ name: cname, by: finder, day: opts.localDate, note: "流れ星の夜に見つけた" });
          gainSkillXp(misc, finder, "observing");
          miscDirty = true;
        }
      }
      for (const id of starWatchers) {
        const r = residentOf(id);
        r.mood = clamp(r.mood + 5);
        await saveResident(db, r);
      }
    }
  }

  // --- afternoon nap state: who is still napping right now. A nap
  // that has run its course clears itself (the day stamp stays, so a
  // second nap never starts the same day).
  let nappingNow: string[] =
    misc.napUntil > now.getTime() ? misc.napIds.filter((id) => !isAsleep(id)) : [];
  if (misc.napUntil > 0 && misc.napUntil <= now.getTime() && misc.napIds.length > 0) {
    misc.napIds = [];
    misc.napUntil = 0;
    miscDirty = true;
  }

  // --- reading state: a resident absorbed in a gifted book declines
  // every autonomous invitation while they read — they are simply
  // left out of the awake pool below. (User interactions still reach
  // them; only the world's own events pass them by.)
  const readingNow: string[] = RESIDENT_IDS.filter((id) => {
    const fx = misc.fx[id];
    return !!fx?.readingUntil && fx.readingUntil > now.getTime() && !isAsleep(id);
  });

  // --- decay / recovery, apportioned across the phases the interval
  // actually crossed. The old code classified the WHOLE elapsed span
  // by the phase at tick time, so a garden left closed overnight and
  // first opened in the morning never earned its sleep recovery — the
  // whole night was billed at awake rates and everyone's energy sank
  // to single digits. Now the span since the last tick is replayed
  // along the viewer's local wall clock and split at each resident's
  // real state changes: 22:00 bedtime (night owls stay up at owl
  // rates) and their own 6:00 + wake-offset wake minute. Rates per
  // segment are the same numbers as before; only the classification
  // of each slice of time changed.
  const tickStartMs = Math.max(state.lastTickAt.getTime(), now.getTime() - 12 * 3_600_000);
  // Wall-clock frame: opts carry the viewer's local date/hour/minute
  // for "now", so any instant's local reading is its epoch time plus
  // this fixed shift (read back with UTC getters on the shifted time).
  const [ly = 1970, lm = 1, ld = 1] = opts.localDate.split("-").map(Number);
  const wallShiftMs =
    Date.UTC(ly, lm - 1, ld, opts.localHour, opts.localMinute ?? 30, now.getSeconds()) - now.getTime();
  // Learn the viewer's wall-clock offset so caller-less ticks (the
  // daily cron's dailyMoment) can rebuild the same wall clock instead
  // of inventing one from defaults. Only plausible real-world offsets
  // are learned (within ±14h and a whole 15-minute step, allowing up
  // to 5 minutes of device clock skew / request latency): the debug
  // fast-forward's virtual clock produces arbitrary shifts and must
  // not poison the stored value, and the next ordinary viewer tick
  // re-learns the true offset anyway.
  const shiftRem = Math.abs(wallShiftMs % 900_000);
  if (
    Math.abs(wallShiftMs) <= 14 * 3_600_000 &&
    (shiftRem < 300_000 || shiftRem > 600_000) &&
    (misc.wallShiftMs === null || Math.abs(misc.wallShiftMs - wallShiftMs) > 300_000)
  ) {
    misc.wallShiftMs = wallShiftMs;
    miscDirty = true;
  }
  // The owl roll as stored BEFORE this tick: segments from last night
  // are judged by the night they belong to. A night whose roll never
  // ran (garden closed all night) matches neither key, so everyone is
  // treated as having slept — which is exactly the recovery fix.
  const storedNightKey = state.nightKey ?? "";
  const storedOwls = parseJson<string[]>(state.nightOwls, []);
  const owlsForNight = (nkKey: string): string[] =>
    nkKey !== "" && nkKey === storedNightKey
      ? storedOwls
      : nkKey !== "" && nkKey === nightKey
        ? owls
        : [];
  const segState = (id: string, midWallMs: number): "sleep" | "owl" | "awake" => {
    // A startled-awake span bills as awake time wherever it falls:
    // the resident really was up, so that slice of the night earns
    // no sleep recovery.
    const midEpoch = midWallMs - wallShiftMs;
    if (misc.startled.some((s) => s.id === id && s.fromMs <= midEpoch && midEpoch < s.untilMs)) return "awake";
    // A collapse span bills as sleep wherever it falls: the resident
    // really was out cold, so that slice earns the sleep recovery —
    // the rest itself is how they get their energy back.
    if (misc.collapses.some((c) => c.id === id && c.fromMs <= midEpoch && midEpoch < c.untilMs)) return "sleep";
    const d = new Date(midWallMs);
    const mins = d.getUTCHours() * 60 + d.getUTCMinutes();
    const dateStr = d.toISOString().slice(0, 10);
    if (mins >= 22 * 60) {
      return owlsForNight(`n-${dateStr}`).includes(id) ? "owl" : "sleep";
    }
    if (mins < 6 * 60 + 15) {
      // After midnight it is still last night until this resident's
      // own wake minute for this date (the morning stagger).
      if (mins >= 6 * 60 + wakeOffsetMin(id, dateStr)) return "awake";
      if (mins < 6 * 60) {
        const prev = new Date(midWallMs - 86_400_000).toISOString().slice(0, 10);
        if (owlsForNight(`n-${prev}`).includes(id)) return "owl";
      }
      return "sleep";
    }
    return "awake";
  };
  const segBoundsFor = (id: string): number[] => {
    const pts = new Set<number>();
    const startWall = tickStartMs + wallShiftMs;
    const endWall = now.getTime() + wallShiftMs;
    const firstDay = Math.floor(startWall / 86_400_000) * 86_400_000 - 86_400_000;
    for (let day = firstDay; day <= endWall; day += 86_400_000) {
      const dateStr = new Date(day).toISOString().slice(0, 10);
      const bedtime = day + 22 * 3_600_000 - wallShiftMs;
      const waketime = day + (6 * 60 + wakeOffsetMin(id, dateStr)) * 60_000 - wallShiftMs;
      if (bedtime > tickStartMs && bedtime < now.getTime()) pts.add(bedtime);
      if (waketime > tickStartMs && waketime < now.getTime()) pts.add(waketime);
    }
    // Startled spans cut the night at their real edges, so only the
    // minutes actually spent awake are billed as awake.
    for (const s of misc.startled) {
      if (s.id !== id) continue;
      if (s.fromMs > tickStartMs && s.fromMs < now.getTime()) pts.add(s.fromMs);
      if (s.untilMs > tickStartMs && s.untilMs < now.getTime()) pts.add(s.untilMs);
    }
    // Collapse spans cut the day at their real edges too, so only
    // the minutes actually spent collapsed bill as sleep.
    for (const c of misc.collapses) {
      if (c.id !== id) continue;
      if (c.fromMs > tickStartMs && c.fromMs < now.getTime()) pts.add(c.fromMs);
      if (c.untilMs > tickStartMs && c.untilMs < now.getTime()) pts.add(c.untilMs);
    }
    return [...pts].sort((a, b) => a - b);
  };
  // 開拓編 寝床の進化: a small correction to sleep recovery on the
  // frontier — 野宿 recovers a little less, the camp's tent and
  // sleeping bags are the baseline, the cabin's futons (and the
  // futon deck on top of that) a little more. Colds, collapses and
  // everything else run exactly as before.
  const bedBonus = !frontier
    ? 0
    : buildUnlocked(buildStage, "deck")
      ? 2
      : buildUnlocked(buildStage, "house")
        ? 1
        : buildUnlocked(buildStage, "bonfire")
          ? 0
          : -2;
  for (const r of residents) {
    if (elapsedH > 0) {
      const hasCold = coldToday.includes(r.id);
      // 🥶 さむい: while the chill lasts, being awake costs a
      // little more energy (a soft drain, in the status-fx style —
      // no direct stat writes).
      const hasChilly = hasStatusFx(misc, r.id, "chilly");
      // らかしゃの布の毛布: a small lift to its owner's sleep (frontier).
      const blanketBonus = frontier && kt.blankets.includes(r.id) ? 1 : 0;
      const cuts = [tickStartMs, ...segBoundsFor(r.id), now.getTime()];
      for (let i = 0; i + 1 < cuts.length; i++) {
        const segStart = cuts[i] as number;
        const segEnd = cuts[i + 1] as number;
        const segH = (segEnd - segStart) / 3_600_000;
        if (segH <= 0) continue;
        const st = segState(r.id, (segStart + segEnd) / 2 + wallShiftMs);
        if (st === "sleep") {
          // 風邪の日は回復が鈍い: sleep restores energy at half pace.
          r.energy += ((hasCold ? 8 : 16) + bedBonus + blanketBonus) * segH;
          r.hunger -= 1.6 * segH;
          r.mood += 1.5 * segH;
        } else {
          r.hunger -= 4.4 * segH;
          r.energy -= st === "owl" ? 6 * segH : (hasCold ? 4.3 : hasChilly ? 3.9 : 3.1) * segH;
          r.mood += (62 - r.mood) * 0.08 * segH;
        }
      }
      r.hunger = clamp(r.hunger);
      r.energy = clamp(r.energy);
      r.mood = clamp(r.mood);
      // なつき度 drifts slowly back toward neutral (50) — being left alone
      // cools it, being doted on has to be kept up.
      r.bond = clamp(r.bond + (50 - r.bond) * 0.02 * elapsedH);
      await saveResident(db, r);
    }
  }

  // --- 開拓編: an empty belly weighs on the legs a little. Awake
  // residents who are very hungry lose a small extra bit of energy
  // (a separate step after the decay above; the existing collapse
  // rules below handle the rest exactly as before).
  if (frontier && elapsedH > 0) {
    for (const r of residents) {
      if (isAsleep(r.id) || r.hunger >= 15) continue;
      r.energy = clamp(r.energy - 1.5 * Math.min(elapsedH, 3));
      await saveResident(db, r);
    }
    // めかぶ is the frontier's engine — and gets peckish faster for
    // it: a small extra hunger step while he is up (separate from the
    // decay above, same shape as the step just before).
    const mk = residents.find((r) => r.id === "mekabu");
    if (mk && !isAsleep(mk.id)) {
      mk.hunger = clamp(mk.hunger - 0.6 * Math.min(elapsedH, 3));
      await saveResident(db, mk);
    }
  }

  // --- collapses （気絶）: an empty tank that STAYS empty has a
  // gentle consequence. A resident who is genuinely up starts a
  // sustained-zero countdown; if the tank is still empty when it
  // runs out, they fall asleep where they stand (never the instant
  // energy hits 0). A same-place friend with energy to spare
  // notices, worries, and carries them to the bed spot of the day —
  // 助け合い that raises the pair's affinity and is written to the
  // diary as kind "collapse", distinct from the night's sleep roll.
  // With nobody able to help, they simply sleep where they fell.
  // Guards: a grace window after waking and a garden-wide spacing
  // gate between falls (COLLAPSE_GAP_MS), so an exhausted garden
  // never loops and fainting messages never stack up in the same
  // minute. There is no per-day cap (せんせい removed it 2026-12-04)
  // and no simultaneous-down cap (see the constants block): the
  // latter starved late fallers whose countdown had fully matured.
  {
    const nowMs = now.getTime();
    // Close spans that ran out since the last tick — and spans
    // whose resident has plainly recovered (energy restored past
    // COLLAPSE_WAKE_ENERGY while down; see the constants block).
    // Waking is quiet (no diary row of its own — the night's sleep
    // ends the same way), but it arms the grace window and resets
    // the countdown. The decay above has already billed the span
    // as sleep up to this tick.
    for (const c of [...misc.collapses]) {
      const expired = c.untilMs <= nowMs;
      const energyNow = residents.find((r) => r.id === c.id)?.energy ?? 0;
      if (!expired && energyNow < COLLAPSE_WAKE_ENERGY) continue;
      misc.collapses = misc.collapses.filter((x) => x !== c);
      misc.collapseGraceUntil[c.id] = (expired ? c.untilMs : nowMs) + COLLAPSE_GRACE_MS;
      delete misc.collapseZeroSince[c.id];
      miscDirty = true;
    }
    const upNow = residents.filter(
      (r) => !isAsleep(r.id) && !nappingNow.includes(r.id) && !readingNow.includes(r.id),
    );
    for (const r of residents) {
      if (r.energy > 0) {
        if (misc.collapseZeroSince[r.id] !== undefined) {
          delete misc.collapseZeroSince[r.id];
          miscDirty = true;
        }
        continue;
      }
      // Energy is 0 — but only a resident who is genuinely up can
      // fall: sleepers, nappers and absorbed readers are already
      // resting, and anyone mid-event is never interrupted (events
      // resolve inside their own tick; the fall is decided here,
      // outside them, and the fallen join no cast below).
      if (isAsleep(r.id) || nappingNow.includes(r.id) || readingNow.includes(r.id)) continue;
      const since = misc.collapseZeroSince[r.id];
      if (since === undefined) {
        misc.collapseZeroSince[r.id] = nowMs;
        miscDirty = true;
        continue;
      }
      if (nowMs - since < COLLAPSE_SUSTAIN_MS) continue;
      if (nowMs < (misc.collapseGraceUntil[r.id] ?? 0)) continue;
      // Garden-wide spacing: another resident fell only moments ago —
      // this fall waits for a later tick (the matured countdown is
      // kept, so it fires as soon as the gap has passed) instead of
      // stacking a second fainting message on top of the first.
      if (nowMs - misc.collapseLastAt < COLLAPSE_GAP_MS) continue;
      // --- the fall itself.
      const downLoc = awakeLocOf(r.id);
      const rescuer = upNow.find(
        (o) => o.id !== r.id && o.energy >= 20 && awakeLocOf(o.id) === downLoc,
      );
      const dest: SleepSpot = houseBuilt
        ? "indoor"
        : buildUnlocked(buildStage, "bonfire")
          ? "tent"
          : "outdoor";
      misc.collapses.push({
        id: r.id,
        fromMs: nowMs,
        untilMs: nowMs + COLLAPSE_SPAN_MS,
        spot: downLoc,
        carriedBy: rescuer ? rescuer.id : "",
        carriedSpot: rescuer ? dest : "",
      });
      misc.collapseLastAt = nowMs;
      delete misc.collapseZeroSince[r.id];
      miscDirty = true;
      if (!collapsedNow.includes(r.id)) collapsedNow.push(r.id);
      // Claim the fall in the database NOW, before the slow dialogue
      // generation below: the span + spacing stamp
      // are what stop any other tick (or process) from firing the
      // same collapse again, and they must be visible before this
      // tick's end-of-tick write, not only after it. From here on the
      // collapse is treated as handled — one span, one diary row, one
      // carry on the client's stage.
      await db
        .update(schema.worldState)
        .set({ miscState: JSON.stringify(misc) })
        .where(eq(schema.worldState.id, 1));
      const downName = NAMES[r.id as ResidentId];
      const destName =
        dest === "indoor"
          ? "おうちのベッド"
          : dest === "tent"
            ? frontier && tentTierOf(kt) === 0
              ? "仮小屋の寝袋"
              : "テントの寝袋"
            : buildUnlocked(buildStage, "deck")
              ? "布団デッキ"
              : "大きな木の下の寝場所";
      const out = await genEventDialogue(ctx, {
        participants: rescuer ? [r, rescuer] : [r],
        situation: rescuer
          ? `${placeName(downLoc)}で、${downName}が元気を使い果たして、その場でぱたっと眠り落ちてしまった。同じ場所にいた${NAMES[rescuer.id as ResidentId]}が気づいて心配し、よいしょと背負って${destName}まで運んで寝かせてくれる場面。倒れた子は眠り落ちる直前の小さな寝言を1行、運ぶ子は心配と優しさの1行。重くしすぎず、ほのぼのと短く。`
          : `${placeName(downLoc)}で、${downName}が元気を使い果たして、周りに誰もいないまま、ぱたっと眠り落ちてしまった場面。眠りに落ちる直前の小さな寝言を1行だけ。静かで穏やかな描写で。`,
        phase,
        weather,
        affinityNote: rescuer ? affinityNote(r.id, rescuer.id) : undefined,
        fallback: {
          narration: rescuer
            ? `${downName}は力尽きて、${placeName(downLoc)}でぱたっと眠り落ちてしまった。気づいた${NAMES[rescuer.id as ResidentId]}が慌てて駆け寄り、よいしょと背負って${destName}まで運んでくれた。`
            : `${downName}は力尽きて、${placeName(downLoc)}でぱたっと眠り落ちてしまった。周りに誰もいなかったので、そのまま静かに眠っている。`,
          lines: [
            { speaker: r.id, text: COLLAPSE_FALLBACKS[r.id as ResidentId] },
            ...(rescuer ? [{ speaker: rescuer.id, text: CARRY_FALLBACKS[rescuer.id as ResidentId] }] : []),
          ],
        },
      });
      newEvents.push(
        await addLog(
          db,
          "collapse",
          rescuer ? `倒れた${downName}を運んでくれた` : "力尽きて眠り落ちた",
          out.narration,
          out.lines,
          rescuer ? [r.id, rescuer.id] : [r.id],
        ),
      );
      // Being carried while collapsed is one of the strongest
      // memories there is — it stays with the carried resident.
      if (rescuer) {
        await remember(db, r.id, {
          actor: rescuer.id,
          text: `力尽きて倒れたとき、${NAMES[rescuer.id as ResidentId]}に背負って${destName}まで運んでもらった`,
          feeling: "ありがたい",
          strength: 3,
        });
      }
      if (rescuer) {
        await bumpAffinity(db, rescuer.id, r.id, 4);
        rescuer.mood = clamp(rescuer.mood + 3);
        await saveResident(db, rescuer);
      }
    }
  }

  // --- wet-nap rescue: a resident who fell asleep out in the
  // rain or snow (their outing span outranks the nap's shelter
  // rule in locateResident, so they really are lying outside) is
  // carried in to a sleeping spot under the roof by an awake
  // friend who is out there with them — the collapse carry,
  // reused for sleepers. Sunny-day outdoor naps are left alone;
  // when nobody awake is nearby, or no roof stands yet, nothing
  // fires and the sleeper stays out (the chill block above has
  // already judged that exposure through the caught path). One
  // rescue per tick, like the collapse spacing.
  if (weather !== "sunny" && nappingNow.length > 0) {
    const dest: SleepSpot | null = houseBuilt
      ? "indoor"
      : buildUnlocked(buildStage, "bonfire")
        ? "tent"
        : null;
    if (dest) {
      const shelteredAlready = new Set(
        misc.napShelter.filter((s) => s.untilMs > now.getTime()).map((s) => s.id),
      );
      const target = nappingNow.find(
        (id) => !shelteredAlready.has(id) && awakeLocOf(id) === "outdoor",
      );
      const rescuer = target
        ? residents.find(
            (o) =>
              o.id !== target &&
              !isAsleep(o.id) &&
              !nappingNow.includes(o.id) &&
              !readingNow.includes(o.id) &&
              o.energy >= 20 &&
              awakeLocOf(o.id) === "outdoor",
          )
        : undefined;
      if (target && rescuer) {
        // Claim the rescue in the database NOW (the collapse
        // rule): the shelter span is what moves the sleeper
        // inside in every later read, and it must be visible
        // before the slow generation below — and before any
        // other tick can stage the same rescue again.
        misc.napShelter = misc.napShelter.filter((s) => s.untilMs > now.getTime() && s.id !== target);
        misc.napShelter.push({ id: target, untilMs: misc.napUntil });
        miscDirty = true;
        await db
          .update(schema.worldState)
          .set({ miscState: JSON.stringify(misc) })
          .where(eq(schema.worldState.id, 1));
        const downName = NAMES[target as ResidentId];
        const destName = dest === "indoor" ? "おうちのベッド" : frontier && tentTierOf(kt) === 0 ? "仮小屋の寝袋" : "テントの寝袋";
        const wetWord = weather === "rain" ? "雨" : "雪";
        const targetRow = residents.find((r) => r.id === target) as ResidentRow;
        const out = await genEventDialogue(ctx, {
          participants: [targetRow, rescuer],
          situation: `${wetWord}の中、${downName}が外で眠ってしまっている。同じく外にいた${NAMES[rescuer.id as ResidentId]}が気づいて、よいしょと背負って${destName}まで運んで寝かせてくれる場面。眠っている子は小さな寝言を1行、運ぶ子は心配と優しさの1行。重くしすぎず、ほのぼのと短く。`,
          phase,
          weather,
          affinityNote: affinityNote(target, rescuer.id),
          fallback: {
            narration: `${wetWord}が降る中、外で眠ってしまった${downName}を、${NAMES[rescuer.id as ResidentId]}が背負って${destName}まで運んでくれた。`,
            lines: [
              { speaker: target, text: NAP_FALLBACKS[target as ResidentId] },
              { speaker: rescuer.id, text: CARRY_FALLBACKS[rescuer.id as ResidentId] },
            ],
          },
        });
        newEvents.push(
          await addLog(
            db,
            "shelter",
            `${downName}を${dest === "indoor" ? "おうち" : frontier && tentTierOf(kt) === 0 ? "仮小屋" : "テント"}に運んでくれた`,
            out.narration,
            out.lines,
            [target, rescuer.id],
          ),
        );
        // Carried in out of the wet while asleep: remembered warmly.
        await remember(db, target, {
          actor: rescuer.id,
          text: `${wetWord}の中で外で眠ってしまったとき、${NAMES[rescuer.id as ResidentId]}に背負って運んでもらった`,
          feeling: "ありがたい",
          strength: 2,
        });
        await bumpAffinity(db, rescuer.id, target, 4);
        rescuer.mood = clamp(rescuer.mood + 3);
        await saveResident(db, rescuer);
      }
    }
  }

  // --- autonomous events
  const sinceEventMin = (now.getTime() - state.lastEventAt.getTime()) / 60_000;
  let pending = parseJson<{
    a: string;
    b: string;
    shape?: FightShape;
    theme?: FightTheme;
    trigger?: string;
    mediator?: string;
    teary?: string;
  } | null>(state.pendingReconcile ?? "null", null);
  // While a work job is being finished (the completion step at the
  // dispatch below), this holds the crew that set out for the job:
  // the gathering events prefer them when casting, so the haul is
  // brought back by the same hands that went out to work. Empty
  // at every other time — natural rolls cast exactly as before.
  let jobCrew: string[] = [];
  let didEvent = false;
  let reconciled = false;
  // --- big crying （大泣き）: close fits that ran out since the
  // last tick (the recovery lands now — comforted residents come
  // back to around CRY_COMFORTED_MOOD, solo criers only to around
  // CRY_SOLO_MOOD — and the 30-minute cooldown starts from the
  // moment the tears stopped), then start new ones: any awake,
  // free resident whose mood is at rock bottom sits down where
  // they stand and sobs. A same-place awake friend comes to
  // comfort them (the closest one — highest affinity), both keep
  // an episodic memory of it, and the moment joins the diary as
  // 「○○、大泣き」. No daily cap: only the cooldown gates a
  // repeat. While a span is live the crier is out of the awake
  // pool below — no events, no work parties.
  {
    const nowMs = now.getTime();
    const stillCrying: CrySpan[] = [];
    for (const span of misc.crySpans) {
      if (span.untilMs > nowMs) {
        stillCrying.push(span);
        continue;
      }
      const r = residentOf(span.id);
      const goal =
        (span.comforterId ? CRY_COMFORTED_MOOD : CRY_SOLO_MOOD) + Math.floor(Math.random() * 5) - 2;
      if (r.mood < goal) {
        r.mood = clamp(goal);
        await saveResident(db, r);
      }
      misc.cryCooldownUntil[span.id] = span.untilMs + CRY_COOLDOWN_MS;
      miscDirty = true;
    }
    if (stillCrying.length !== misc.crySpans.length) misc.crySpans = stillCrying;
    // Cooldowns long past are dropped so the stored map stays tiny.
    for (const [id, until] of Object.entries(misc.cryCooldownUntil)) {
      if (until < nowMs - 24 * 3_600_000) {
        delete misc.cryCooldownUntil[id];
        miscDirty = true;
      }
    }
    const cryingIds = new Set(misc.crySpans.map((s) => s.id));
    // Only the work crew is exempt from a fit: an outing is just an
    // outdoor activity in the garden, so a resident whose mood hits
    // rock bottom mid-outing sits down and sobs right where they are
    // （おでかけ中でも泣ける — せんせい's call, 2026-12-04). The crew
    // is away at the work site with a job to finish, so they hold it
    // together until they are back.
    const busyIds = new Set<string>([...(misc.workJob?.crew ?? [])]);
    const freeAwake = (r: ResidentRow) =>
      !isAsleep(r.id) && !nappingNow.includes(r.id) && !readingNow.includes(r.id);
    const candidates = residents.filter(
      (r) =>
        r.mood <= CRY_MOOD_THRESHOLD &&
        freeAwake(r) &&
        !cryingIds.has(r.id) &&
        !busyIds.has(r.id) &&
        nowMs >= (misc.cryCooldownUntil[r.id] ?? 0),
    );
    for (const crier of candidates) {
      const loc = awakeLocOf(crier.id);
      const friends = residents.filter(
        (o) =>
          o.id !== crier.id &&
          freeAwake(o) &&
          !cryingIds.has(o.id) &&
          awakeLocOf(o.id) === loc,
      );
      let comforter: ResidentRow | undefined;
      if (friends.length > 0) {
        const affRows = await db.select().from(schema.affinities);
        const affOf = (o: ResidentRow) =>
          affRows.find((a) => (a.a === crier.id && a.b === o.id) || (a.a === o.id && a.b === crier.id))
            ?.value ?? 0;
        comforter = [...friends].sort((x, y) => affOf(y) - affOf(x))[0];
      }
      const cName = NAMES[crier.id as ResidentId];
      const out = await genEventDialogue(ctx, {
        participants: comforter ? [crier, comforter] : [crier],
        situation: comforter
          ? `${cName}は機嫌が限界まで落ちて、その場に座り込んで大泣きし始めた。同じ場所にいた${NAMES[comforter.id as ResidentId]}が駆け寄って、頭をなでたり、そばに座って寄り添ったりしてなぐさめる場面。${cName}の大泣きの泣き声を1行、なぐさめる側の優しい一言を1行。`
          : `${cName}は機嫌が限界まで落ちて、その場に座り込んで一人で大泣きし始めた。近くには誰もいない。泣き声を1行だけ。`,
        phase,
        weather,
        fallback: {
          narration: comforter
            ? `${cName}がその場に座り込んで大泣きし始めた。${NAMES[comforter.id as ResidentId]}がそばに駆け寄って、なぐさめている。`
            : `${cName}がその場に座り込んで、一人で大泣きし始めた。`,
          lines: comforter
            ? [
                { speaker: crier.id, text: CRY_FALLBACKS[crier.id as ResidentId] },
                { speaker: comforter.id, text: CRY_COMFORT_FALLBACKS[comforter.id as ResidentId] },
              ]
            : [{ speaker: crier.id, text: CRY_FALLBACKS[crier.id as ResidentId] }],
        },
      });
      const cryLine =
        out.lines.find((l) => l.speaker === crier.id)?.text ?? CRY_FALLBACKS[crier.id as ResidentId];
      misc.crySpans.push({
        id: crier.id,
        fromMs: nowMs,
        untilMs: nowMs + (comforter ? CRY_COMFORTED_MS : CRY_SOLO_MS),
        comforterId: comforter?.id ?? "",
        line: cryLine,
      });
      cryingIds.add(crier.id);
      miscDirty = true;
      if (comforter) {
        await bumpAffinity(db, crier.id, comforter.id, 3);
        await remember(db, crier.id, {
          actor: comforter.id,
          text: `泣いていたら${NAMES[comforter.id as ResidentId]}がなぐさめてくれた`,
          feeling: "ありがたい",
          strength: 2,
        });
        await remember(db, comforter.id, {
          actor: crier.id,
          text: `${cName}が泣いていたのでなぐさめた`,
          feeling: "ありがたい",
          strength: 2,
        });
      } else {
        await remember(db, crier.id, {
          actor: "",
          text: "一人で大泣きしてしまった",
          feeling: "かなしい",
          strength: 2,
        });
      }
      newEvents.push(
        await addLog(
          db,
          "cry",
          `${cName}、大泣き`,
          out.narration,
          out.lines,
          comforter ? [crier.id, comforter.id] : [crier.id],
        ),
      );
    }
  }
  const cryingNow: string[] = misc.crySpans
    .filter((s) => s.fromMs <= now.getTime() && now.getTime() < s.untilMs)
    .map((s) => s.id);

  const awake = residents.filter(
    (r) =>
      !isAsleep(r.id) && !nappingNow.includes(r.id) && !readingNow.includes(r.id) && !cryingNow.includes(r.id),
  );

  // Awake residents grouped by where they actually are. Every
  // face-to-face event below casts from ONE group (or from the
  // outdoor group when the event physically happens in the garden —
  // pond, farm, building site, puddles), so a scene never gathers
  // residents who are standing in different places.
  const awakeByLoc = new Map<SleepSpot, ResidentRow[]>();
  for (const r of awake) {
    const loc = awakeLocOf(r.id);
    const arr = awakeByLoc.get(loc) ?? [];
    arr.push(r);
    awakeByLoc.set(loc, arr);
  }
  // A prompted outing （せんせいのひとこと / debug force) is headed
  // out on purpose: when this tick forces an outdoor activity, the
  // party is recruited from the whole awake group, not only from
  // whoever the weather-shelter split happened to place in the
  // garden — otherwise a snowy morning leaves four residents in
  // the tent saying 「行こう」 while only the one outside can
  // actually go. Idle ticks keep the shelter split as-is: staying
  // in out of the cold is a trait, not a bug.
  if (opts.forceKind && OUTING_FORCE_KINDS.has(opts.forceKind) && phase !== "night" && awake.length > 0) {
    awakeByLoc.clear();
    awakeByLoc.set("outdoor", [...awake]);
  }
  // `let`, not `const`: a work job finishing later in this tick
  // re-runs the same prompted-outing recruitment before its event
  // dispatches (see the completion step at the dispatch below).
  let outdoorAwake = awakeByLoc.get("outdoor") ?? [];
  // A random same-location group with at least `min` members, or null
  // when the residents are too split up for the event to happen.
  const pickLocGroup = (min: number): { loc: SleepSpot; members: ResidentRow[] } | null => {
    const groups = [...awakeByLoc.entries()]
      .filter(([, members]) => members.length >= min)
      .map(([loc, members]) => ({ loc, members }));
    return groups.length > 0 ? pick(groups) : null;
  };

  // --- status effects: expiry. Timed buffs / debuffs that ran out
  // since the last tick leave one small diary note between them.
  {
    const expiredNotes: string[] = [];
    for (const id of RESIDENT_IDS) {
      const list = misc.statusFx[id];
      if (!list || list.length === 0) continue;
      const kept = list.filter((e) => e.untilMs > now.getTime());
      if (kept.length !== list.length) {
        for (const e of list) {
          if (e.untilMs <= now.getTime()) expiredNotes.push(`${NAMES[id as ResidentId]}の「${e.label}」`);
        }
        misc.statusFx[id] = kept;
        miscDirty = true;
      }
    }
    if (expiredNotes.length > 0) {
      newEvents.push(
        await addLog(db, "status", "状態効果が切れた", `${expiredNotes.join("、")}が切れた。`, [], []),
      );
    }
  }

  // --- status effects: the morning after a night-owl night. Last
  // night's owls carry 眠気 into the late morning (and nap more
  // readily — the nap roll already prefers the sleepy).
  if (phase === "morning" && misc.owlDebuffDay !== opts.localDate) {
    misc.owlDebuffDay = opts.localDate;
    miscDirty = true;
    const lastNight = nightKeyFor(opts.localDate, 0);
    if (state.nightKey === lastNight) {
      const lastOwls = parseJson<string[]>(state.nightOwls, []).filter((id) =>
        (RESIDENT_IDS as readonly string[]).includes(id),
      );
      for (const id of lastOwls) {
        const r = residentOf(id);
        r.energy = clamp(r.energy - 4);
        await saveResident(db, r);
        grantStatusFx(misc, id, "sleepy", 5, "夜更かし");
      }
    }
  }

  // --- status effects: the caffeine crash. An extreme energizer's
  // rebound lands in the evening of the same day.
  for (const id of RESIDENT_IDS) {
    const fx = misc.fx[id];
    if (fx?.crashAt && !fx.crashDone && fx.crashAt <= now.getTime()) {
      fx.crashDone = true;
      miscDirty = true;
      const r = residentOf(id);
      r.energy = clamp(r.energy - 12);
      await saveResident(db, r);
      grantStatusFx(misc, id, "crash", 3, "規格外のカフェイン");
      newEvents.push(
        await addLog(
          db, "status", "カフェイン切れ",
          `${NAMES[id as ResidentId]}は夕方になって急に眠気とだるさがやってきた。日中のカフェインの反動みたい。`,
          [{ speaker: id, text: "ふぁ…急に眠くなってきた…さっきまでの元気、どこいったんだろ。" }],
          [id],
        ),
      );
    }
  }

  // --- gift review: the morning after. A sleepy drink's deep sleep
  // shows up as a brighter morning; a too-spicy gift may leave a
  // small stomach trouble behind. Booked at gift time for this
  // localDate, applied once, one diary entry for whoever it touched.
  if (
    (phase === "morning" || phase === "day") &&
    misc.fxMorning.day === opts.localDate &&
    !misc.fxMorning.applied &&
    (misc.fxMorning.sleepyIds.length > 0 || misc.fxMorning.spicyIds.length > 0)
  ) {
    misc.fxMorning.applied = true;
    miscDirty = true;
    const touched: string[] = [];
    const touchedIds: string[] = [];
    for (const id of misc.fxMorning.sleepyIds) {
      const r = residentOf(id);
      r.mood = clamp(r.mood + 10);
      r.energy = clamp(r.energy + 6);
      await saveResident(db, r);
      grantStatusFx(misc, id, "refreshed", 6, "ぐっすり眠れた夜");
      touched.push(`${NAMES[id as ResidentId]}は昨夜ぐっすり眠れて、朝からごきげん`);
      touchedIds.push(id);
    }
    for (const id of misc.fxMorning.spicyIds) {
      if (Math.random() < 0.5) {
        const r = residentOf(id);
        r.mood = clamp(r.mood - 5);
        await saveResident(db, r);
        grantStatusFx(misc, id, "tummy", 5, "昨日の激辛");
        touched.push(`${NAMES[id as ResidentId]}は昨日の辛さが少し残って、お腹の調子が今ひとつみたい`);
        touchedIds.push(id);
      }
    }
    if (touched.length > 0) {
      newEvents.push(
        await addLog(db, "gift", "贈り物の翌朝", `${touched.join("。")}。`, [], touchedIds),
      );
    }
  }

  // --- gift review: a finished book. When a reader's absorption
  // runs out, they may write their impression into the exchange
  // diary (the usual diary entry, kind "diary").
  for (const id of RESIDENT_IDS) {
    const fx = misc.fx[id];
    if (fx?.readingUntil && fx.readingUntil <= now.getTime() && !fx.readingDone) {
      fx.readingDone = true;
      miscDirty = true;
      if (Math.random() < 0.4 && !isAsleep(id)) {
        const reader = residentOf(id);
        const book = fx.readingItem ?? "本";
        const out = await genEventDialogue(ctx, {
          participants: [reader],
          situation: `せんせいにもらった「${book}」を読み終えた${NAMES[id as ResidentId]}が、交換日記に感想を書く場面。linesの1行が日記の本文そのものになるように、その子らしい文体で短く。`,
          phase,
          weather,
          fallback: {
            narration: `交換日記に、${NAMES[id as ResidentId]}が本の感想を書いた。`,
            lines: [
              {
                speaker: id,
                text: `「${book}」、読み終わったよ。最後のページ、ちょっと名残惜しかったな。`,
              },
            ],
          },
        });
        newEvents.push(await addLog(db, "diary", "交換日記", out.narration, out.lines, [id]));
      }
    }
  }

  // --- gift review: a planted seed grows by the farm (one stage per
  // day) and a resident harvests it into the pantry once it is ripe.
  if (misc.fxPlanted && phase !== "night") {
    const ageDays = Math.round(
      (new Date(`${opts.localDate}T00:00:00`).getTime() -
        new Date(`${misc.fxPlanted.plantedDay}T00:00:00`).getTime()) / 86_400_000,
    );
    if (ageDays >= 3) {
      const cropName = misc.fxPlanted.name;
      misc.fxPlanted = null;
      miscDirty = true;
      await pantryAdd(db, cropName, "crop");
      const harvester = (awake[0] ?? residents[0]) as ResidentRow;
      const out = await genEventDialogue(ctx, {
        participants: [harvester],
        situation: `せんせいがくれた種から育った${cropName}が実り、${NAMES[harvester.id as ResidentId]}が収穫する場面。嬉しい短い一言を1行。`,
        phase,
        weather,
        fallback: {
          narration: `せんせいの種から育った${cropName}が実った。${NAMES[harvester.id as ResidentId]}が収穫して、台所の在庫に入れた。`,
          lines: [{ speaker: harvester.id, text: `${cropName}、立派に育ったね！収穫だよ。` }],
        },
      });
      newEvents.push(await addLog(db, "farm", `収穫：${cropName}`, out.narration, out.lines, [harvester.id]));
    }
  }

  // --- dreams: the morning after. A nightmare dips the dreamer's
  // mood once and draws a worried friend (same place only) over; a
  // dream that its dreamer decided to tell is retold to whoever is
  // actually with them this morning — never across scenes. A shared
  // dream retold together lifts the pair's affinity a little.
  if (phase !== "night" && misc.dreams.length > 0) {
    for (const dream of misc.dreams) {
      if (dream.nightmare && !dream.moodApplied) {
        dream.moodApplied = true;
        miscDirty = true;
        for (const id of dream.ids) {
          const r = residentOf(id);
          r.mood = clamp(r.mood - 6);
          await saveResident(db, r);
        }
      }
      if (dream.nightmare && !dream.comforted) {
        const dreamerAwake = dream.ids.map(residentOf).find((r) => awake.some((a) => a.id === r.id));
        if (dreamerAwake) {
          const loc = awakeLocOf(dreamerAwake.id);
          const friend = awake.find((r) => !dream.ids.includes(r.id) && awakeLocOf(r.id) === loc);
          if (friend) {
            dream.comforted = true;
            miscDirty = true;
            const fb = NIGHTMARE_FALLBACKS[dreamerAwake.id as ResidentId];
            const out = await genEventDialogue(ctx, {
              participants: [dreamerAwake, friend],
              situation: `朝。昨夜、少し怖い夢（悪夢）を見た${NAMES[dreamerAwake.id as ResidentId]}が、まだ少し元気がない。同じ場所にいた${NAMES[friend.id as ResidentId]}が心配して寄ってくる小さな場面。悪夢の内容は「${dream.narration}」。ほのぼのと短く2行。`,
              phase,
              weather,
              fallback: {
                narration: `${NAMES[dreamerAwake.id as ResidentId]}は昨夜の悪夢のせいで、朝から少し元気がない。${NAMES[friend.id as ResidentId]}が心配して、そっと寄ってきた。`,
                lines: [
                  { speaker: dreamerAwake.id, text: fb.line },
                  { speaker: friend.id, text: DREAM_COMFORT_FALLBACKS[friend.id as ResidentId] },
                ],
              },
            });
            newEvents.push(
              await addLog(db, "dream", "悪夢のあと", out.narration, out.lines, [dreamerAwake.id, friend.id]),
            );
            // Being comforted after a nightmare is remembered.
            await remember(db, dreamerAwake.id, {
              actor: friend.id,
              text: `怖い夢を見て元気がなかったとき、${NAMES[friend.id as ResidentId]}が心配して寄ってきてくれた`,
              feeling: "ありがたい",
              strength: 2,
            });
          } else if (phase !== "morning") {
            dream.comforted = true;
            miscDirty = true;
          }
        }
      }
      if (!dream.told) {
        if (!dream.talkRolled) {
          dream.talkRolled = true;
          dream.willTell = Math.random() < (dream.shared ? 0.8 : 0.6);
          if (!dream.willTell) dream.told = true;
          miscDirty = true;
        } else if (dream.willTell && (phase === "morning" || phase === "day")) {
          const dreamersAwake = dream.ids.map(residentOf).filter((r) => awake.some((a) => a.id === r.id));
          const ready = dream.shared ? dreamersAwake.length === 2 : dreamersAwake.length >= 1;
          if (ready) {
            const loc = awakeLocOf((dreamersAwake[0] as ResidentRow).id);
            const allSame = dreamersAwake.every((r) => awakeLocOf(r.id) === loc);
            const listeners = awake.filter((r) => !dream.ids.includes(r.id) && awakeLocOf(r.id) === loc).slice(0, 2);
            if (allSame && listeners.length >= 1) {
              dream.told = true;
              miscDirty = true;
              const cast = [...dreamersAwake, ...listeners];
              const out = await genEventDialogue(ctx, {
                participants: cast,
                situation: dream.shared
                  ? `朝。${dream.ids.map((id) => NAMES[id as ResidentId]).join("と")}が、昨夜まったく同じ夢を見ていたことに気づいて大盛り上がりする場面。夢の内容は「${dream.narration}」。驚きと喜びの短い会話を2〜3行。聞いている子も一緒に驚く。`
                  : `朝。昨夜の夢を、${NAMES[(dreamersAwake[0] as ResidentRow).id as ResidentId]}が朝の集まりで話す場面。夢の内容は「${dream.narration}」。話す子の嬉しそうな一言と、聞いた子のその子らしい反応を短く2〜3行。`,
                phase,
                weather,
                fallback: {
                  narration: dream.shared
                    ? `朝の集まりで、${dream.ids.map((id) => NAMES[id as ResidentId]).join("と")}が「同じ夢を見た！」と大盛り上がりした。`
                    : `朝、${NAMES[(dreamersAwake[0] as ResidentRow).id as ResidentId]}が昨夜の夢の話をした。`,
                  lines: [
                    ...dreamersAwake.map((r) => ({ speaker: r.id, text: DREAM_TALK_FALLBACKS[r.id as ResidentId] })),
                    { speaker: (listeners[0] as ResidentRow).id, text: dream.shared ? "えっ、同じ夢！？すごい、夢の中で会ってたんだ！" : "へぇー！夢って不思議だね。" },
                  ],
                },
              });
              newEvents.push(
                await addLog(
                  db, "dream",
                  dream.shared ? "同じ夢を見た！" : "夢の話",
                  out.narration, out.lines, cast.map((r) => r.id),
                ),
              );
              if (dream.shared && dream.ids.length === 2) {
                await bumpAffinity(db, dream.ids[0] as string, dream.ids[1] as string, 4);
              }
            }
          }
        } else if (dream.willTell && phase === "evening") {
          dream.told = true;
          miscDirty = true;
        }
      }
    }
  }

  // --- letters: a replied letter gets its writer's joyful reaction
  // on a later day; a new letter is written on some days (the day's
  // hash decides, so a letterless day stays letterless).
  if (phase !== "night") {
    for (const letter of misc.letters) {
      if (letter.reply && !letter.reacted && letter.replyDay && letter.replyDay < opts.localDate) {
        const writer = residentOf(letter.from);
        if (awake.some((a) => a.id === writer.id) && Math.random() < 0.7) {
          letter.reacted = true;
          miscDirty = true;
          const loc = awakeLocOf(writer.id);
          const friend = awake.find((r) => r.id !== writer.id && awakeLocOf(r.id) === loc);
          const cast = friend ? [writer, friend] : [writer];
          const out = await genEventDialogue(ctx, {
            participants: cast,
            situation: `せんせいから手紙の返事をもらった${NAMES[writer.id as ResidentId]}が、大喜びしている場面。返事の内容は「${letter.reply.slice(0, 80)}」。喜びの一言と、そばの子の反応を短く。`,
            phase,
            weather,
            fallback: {
              narration: `${NAMES[writer.id as ResidentId]}が、せんせいからの返事を何度も読み返して嬉しそうにしていた。`,
              lines: [{ speaker: writer.id, text: LETTER_REACTION_FALLBACKS[writer.id as ResidentId] }],
            },
          });
          newEvents.push(
            await addLog(db, "letter", `${NAMES[writer.id as ResidentId]}からのお礼`, out.narration, out.lines, cast.map((r) => r.id)),
          );
        }
      }
    }
    if (
      misc.letterDay !== opts.localDate &&
      phase !== "evening" &&
      awake.length > 0 &&
      hashStr(`${opts.localDate}|letter`) % 100 < 55
    ) {
      misc.letterDay = opts.localDate;
      miscDirty = true;
      await writeLetter(ctx, db, pick(awake), phase, weather, misc, opts.localDate, newEvents);
    }
  }

  // --- lost items: on some mornings something glitters at a random
  // garden spot. An outdoor resident may find it (a part can start a
  // small commotion with its owner); せんせい can also tap it.
  if (phase === "morning" && !misc.lostItem && misc.lostDay !== opts.localDate) {
    misc.lostDay = opts.localDate;
    miscDirty = true;
    if (hashStr(`${opts.localDate}|lost`) % 100 < 55) {
      const roll = Math.random();
      const spot = pick(["plaza", "tree", "flowers", "gate", "meadow", "bench"]);
      if (roll < 0.4) {
        const part = pick(LOST_PARTS);
        misc.lostItem = { itemName: part.item, category: "part", ownerId: part.owner, spot, day: opts.localDate };
      } else if (roll < 0.7) {
        misc.lostItem = { itemName: pick(LOST_FOODS), category: "food", ownerId: "", spot, day: opts.localDate };
      } else {
        misc.lostItem = { itemName: pick(LOST_TRINKETS), category: "trinket", ownerId: "", spot, day: opts.localDate };
      }
      newEvents.push(
        await addLog(db, "lostitem", "何か光っている…", `朝の庭の片隅で、何か小さなものがキラッと光っていた。誰かの落とし物みたいだ。`, [], []),
      );
    }
  }
  if (misc.lostItem && phase !== "night" && outdoorAwake.length > 0 && (opts.forceKind === "lostfind" || Math.random() < 0.3)) {
    const item = misc.lostItem;
    misc.lostItem = null;
    miscDirty = true;
    const finder = pick(outdoorAwake);
    const owner = item.category === "part" ? outdoorAwake.find((r) => r.id === item.ownerId) : undefined;
    const cast = owner && owner.id !== finder.id ? [finder, owner] : [finder];
    const out = await genEventDialogue(ctx, {
      participants: cast,
      situation:
        item.category === "part"
          ? `庭で光っていた落とし物「${item.itemName}」を${NAMES[finder.id as ResidentId]}が見つけて拾った場面。これは${NAMES[item.ownerId as ResidentId]}が探していた部品${owner && owner.id !== finder.id ? "で、持ち主も同じ場所にいて小さな騒ぎになる" : ""}。短く2行ほど。`
          : item.category === "food"
            ? `庭で光っていた落とし物「${item.itemName}」を${NAMES[finder.id as ResidentId]}が見つけて拾った場面。食べ物みたいなので台所の在庫にしまっておくことにする。嬉しそうな短い一言を1〜2行。`
            : `庭で光っていた落とし物「${item.itemName}」を${NAMES[finder.id as ResidentId]}が見つけて拾った場面。小さな宝物を見つけた嬉しさの短い一言を1〜2行。`,
      phase,
      weather,
      fallback: {
        narration: `${NAMES[finder.id as ResidentId]}が、庭で光っていた「${item.itemName}」を見つけて拾った。`,
        lines: [{ speaker: finder.id, text: LOST_FIND_FALLBACKS[finder.id as ResidentId] }],
      },
    });
    newEvents.push(
      await addLog(db, "lostitem", `落とし物：${item.itemName}`, out.narration, out.lines, cast.map((r) => r.id)),
    );
    if (item.category === "food") await pantryAdd(db, item.itemName.replace(/^落とした/, "").replace(/^包みの/, ""), "crop");
    if (owner) {
      owner.mood = clamp(owner.mood + 5);
      await saveResident(db, owner);
    }
    didEvent = true;
  }

  // --- seasonal events: one matching rite per day at most. A rite
  // is a gathering — everyone awake comes out for it （花見・スイカ
  // 割り・焼き芋…), including whoever was sheltering in the tent or
  // the house. The old cast (the outdoor group, sliced to four)
  // both left the sheltered out of food rites like 焼き芋 and, when
  // all five were outside, always dropped the last resident in
  // fixed order — very often ノクス. Participants earn an outing
  // span (OUTING_EVENT_KINDS), so the scene gathers them outside
  // too.
  const fireSeasonal = async (def: SeasonalDef, forced = false): Promise<boolean> => {
    if (!forced && misc.seasonalDay === opts.localDate) return false;
    const cast = [...awake];
    if (cast.length < 2) return false;
    misc.seasonalDay = opts.localDate;
    miscDirty = true;
    const out = await genEventDialogue(ctx, {
      participants: cast,
      situation: def.situation,
      phase,
      weather,
      fallback: {
        narration: def.fallbackNarration,
        lines: cast.slice(0, 2).map((r, i) => ({
          speaker: r.id,
          text: i === 0 ? def.fallbackLine : "うんうん、いい日だね！",
        })),
      },
    });
    newEvents.push(
      await addLog(db, "seasonal", def.chipTitle, out.narration, out.lines, cast.map((r) => r.id)),
    );
    await addMemory(
      db, "seasonal", def.chipTitle,
      out.lines[0]?.text ?? def.fallbackNarration,
      snapScene(cast.map((r, i) => ({ id: r.id, spot: i % 2 === 0 ? "plaza" : "meadow", state: "happy", dx: (i - 1.5) * 6 }))),
      weather, phase,
      { stage: gidOf(buildStage), location: "outdoor" },
    );
    for (const r of cast) {
      r.mood = clamp(r.mood + 6);
      await saveResident(db, r);
    }
    didEvent = true;
    return true;
  };
  if (opts.forceKind?.startsWith("seasonal:")) {
    const def = SEASONAL_EVENTS.find((d) => d.id === opts.forceKind?.slice("seasonal:".length));
    if (def) await fireSeasonal(def, true);
  } else if (phase !== "night" && misc.seasonalDay !== opts.localDate) {
    const [, sm = 1, sd = 1] = opts.localDate.split("-").map(Number);
    const def = SEASONAL_EVENTS.find((d) => d.match(sm, sd, weather, phase, buildStage));
    if (def && hashStr(`${opts.localDate}|seasonal`) % 100 < 60) await fireSeasonal(def);
  }

  // --- garden creatures: a butterfly / bird / pond frog visits on
  // sunny days for a while; one outdoor resident reacts in character
  // when it arrives.
  let creatureActive: CreatureKind | null =
    misc.creatureKind !== "" && misc.creatureUntil > now.getTime() ? (misc.creatureKind as CreatureKind) : null;
  if (!creatureActive && misc.creatureKind !== "") {
    misc.creatureKind = "";
    misc.creatureUntil = 0;
    misc.creatureReacted = false;
    miscDirty = true;
  }
  // いい香り (a fragrant resident) draws the garden's creatures in.
  const fragrantDraw = awake.some((r) => hasStatusFx(misc, r.id, "fragrant")) ? 0.12 : 0.06;
  if (!creatureActive && (phase === "morning" || phase === "day") && weather === "sunny" && Math.random() < fragrantDraw) {
    const kinds: CreatureKind[] = buildUnlocked(buildStage, "pond") ? ["butterfly", "bird", "frog"] : ["butterfly", "bird"];
    const kind = pick(kinds);
    misc.creatureKind = kind;
    misc.creatureUntil = now.getTime() + 20 * 60_000;
    misc.creatureReacted = false;
    miscDirty = true;
    creatureActive = kind;
    // The creature field guide records every visit.
    const cb = misc.creatureBook[kind] ?? { count: 0, firstDay: opts.localDate, lastDay: opts.localDate };
    cb.count += 1;
    cb.lastDay = opts.localDate;
    misc.creatureBook[kind] = cb;
  }
  if (creatureActive && !misc.creatureReacted && outdoorAwake.length > 0) {
    misc.creatureReacted = true;
    miscDirty = true;
    const reactor = outdoorAwake.find((r) => r.id === "mitora") ?? pick(outdoorAwake);
    gainSkillXp(misc, reactor.id, "observing");
    const c = CREATURES[creatureActive];
    const out = await genEventDialogue(ctx, {
      participants: [reactor],
      situation: `庭に${c.name}がやってきた場面。${NAMES[reactor.id as ResidentId]}がその子の性格らしい反応（追いかける／じっと観察する／記録する／驚く等）をする短い一言を1行。生き物は言葉を話さない。`,
      phase,
      weather,
      fallback: {
        narration: `庭に、${c.name}がやってきた。`,
        lines: [{ speaker: reactor.id, text: CREATURE_REACTION_FALLBACKS[reactor.id as ResidentId] }],
      },
    });
    newEvents.push(
      await addLog(db, "creature", `${c.name}がやってきた`, out.narration, out.lines, [reactor.id]),
    );
  }

  // --- exchange diary: one resident writes today's page (evenings
  // reliably, sometimes earlier).
  if (phase !== "night" && misc.diaryDay !== opts.localDate && awake.length > 0) {
    if (phase === "evening" || Math.random() < 0.25) {
      misc.diaryDay = opts.localDate;
      miscDirty = true;
      await writeDiaryEntry(ctx, db, pick(awake), phase, weather, newEvents);
    }
  }

  // --- promises: yesterday's promise comes due first (priority).
  // Kept together it lifts the pair; occasionally one of them simply
  // forgets, apologises, and affinity dips a little.
  if (phase !== "night") {
    for (const p of misc.promises) {
      if (p.status !== "pending" || p.dueDay !== opts.localDate) continue;
      const aA = awake.find((r) => r.id === p.a);
      const bA = awake.find((r) => r.id === p.b);
      if (!aA || !bA) continue;
      if (awakeLocOf(p.a) !== awakeLocOf(p.b)) continue;
      if (p.activity === "fishing" && buildUnlocked(buildStage, "pond") && awakeLocOf(p.a) !== "outdoor") continue;
      const forgotten = hashStr(`${p.a}|${p.b}|${p.dueDay}|promise`) % 100 < 20;
      p.status = forgotten ? "forgotten" : "kept";
      miscDirty = true;
      if (forgotten) {
        const forgetter = hashStr(`${p.dueDay}|forgetter`) % 2 === 0 ? aA : bA;
        const other = forgetter.id === aA.id ? bA : aA;
        const out = await genEventDialogue(ctx, {
          participants: [forgetter, other],
          situation: `昨日「明日${p.activityLabel}」と約束したのに、${NAMES[forgetter.id as ResidentId]}がうっかり忘れてすっぽかしてしまった場面。気づいて慌てて謝る一言と、それを受け止める一言を短く。重くしすぎず、ほのぼのと。`,
          phase,
          weather,
          affinityNote: affinityNote(p.a, p.b),
          fallback: {
            narration: `${NAMES[forgetter.id as ResidentId]}は、昨日の約束をうっかり忘れていた。思い出して、慌てて謝った。`,
            lines: [
              { speaker: forgetter.id, text: "ごめん！約束、忘れちゃってた…！今からでも一緒にやろう？" },
              { speaker: other.id, text: "もうー。…でも、謝ってくれたから許す。今からやろう！" },
            ],
          },
        });
        newEvents.push(
          await addLog(db, "promise", "約束、忘れちゃった", out.narration, out.lines, [p.a, p.b]),
        );
        // A broken promise is remembered on both sides: the one who
        // waited, and the one who had to apologise.
        await remember(db, other.id, {
          actor: forgetter.id,
          text: `${NAMES[forgetter.id as ResidentId]}が約束を忘れていた（謝ってくれた）`,
          feeling: "かなしい",
          strength: 2,
        });
        await remember(db, forgetter.id, {
          actor: other.id,
          text: `約束を忘れて${NAMES[other.id as ResidentId]}に謝った`,
          feeling: "はずかしい",
          strength: 1,
        });
        await bumpAffinity(db, p.a, p.b, -2);
      } else {
        const out = await genEventDialogue(ctx, {
          participants: [aA, bA],
          situation: `昨日約束した「${p.activityLabel}」を、今日二人で実際にしている場面（${placeName(awakeLocOf(p.a))}）。約束を果たせた嬉しさの短い会話を2行ほど。`,
          phase,
          weather,
          affinityNote: affinityNote(p.a, p.b),
          fallback: {
            narration: `${NAMES[p.a as ResidentId]}と${NAMES[p.b as ResidentId]}が、昨日の約束どおり${p.activityLabel}をした。約束を果たせると、なんだかいつもより楽しい。`,
            lines: [
              { speaker: p.a, text: "約束どおりだね！いっしょだと楽しい！" },
              { speaker: p.b, text: "うん！また約束しようね。" },
            ],
          },
        });
        newEvents.push(
          await addLog(db, "promise", `約束：${p.activityLabel}`, out.narration, out.lines, [p.a, p.b]),
        );
        // A kept promise is remembered by both.
        await remember(db, p.a, {
          actor: p.b,
          text: `${NAMES[p.b as ResidentId]}との約束「${p.activityLabel}」を果たせた`,
          feeling: "うれしい",
          strength: 2,
        });
        await remember(db, p.b, {
          actor: p.a,
          text: `${NAMES[p.a as ResidentId]}との約束「${p.activityLabel}」を果たせた`,
          feeling: "うれしい",
          strength: 2,
        });
        await bumpAffinity(db, p.a, p.b, 3);
        aA.mood = clamp(aA.mood + 5);
        await saveResident(db, aA);
        bA.mood = clamp(bA.mood + 5);
        await saveResident(db, bA);
      }
      didEvent = true;
    }
    // A new promise is born on some days, between two residents who
    // are actually together.
    if (misc.promiseDay !== opts.localDate && phase !== "morning" && hashStr(`${opts.localDate}|promise`) % 100 < 45) {
      const group = pickLocGroup(2);
      if (group) {
        misc.promiseDay = opts.localDate;
        miscDirty = true;
        const [pa, pb] = shuffle([...group.members]).slice(0, 2) as [ResidentRow, ResidentRow];
        const acts = promiseActsFor(buildStage);
        const act = pick(acts.length > 0 ? acts : PROMISE_ACTIVITIES);
        misc.promises.push({
          a: pa.id,
          b: pb.id,
          activity: act.key,
          activityLabel: act.label,
          madeDay: opts.localDate,
          dueDay: nextDateStr(opts.localDate),
          status: "pending",
        });
        const out = await genEventDialogue(ctx, {
          participants: [pa, pb],
          situation: `${placeName(group.loc)}でおしゃべりしているうちに、「明日${act.label}」という約束が生まれる場面。約束する短い会話を2行。`,
          phase,
          weather,
          fallback: {
            narration: `${NAMES[pa.id as ResidentId]}と${NAMES[pb.id as ResidentId]}が、明日の約束をした。`,
            lines: [
              { speaker: pa.id, text: `ねえ、明日${act.verb}！約束だよ！` },
              { speaker: pb.id, text: "うん、約束！楽しみにしてる！" },
            ],
          },
        });
        newEvents.push(
          await addLog(db, "promise", `約束：明日${act.label}`, out.narration, out.lines, [pa.id, pb.id]),
        );
        // Making a promise is itself a small memory for both.
        await remember(db, pa.id, {
          actor: pb.id,
          text: `${NAMES[pb.id as ResidentId]}と「明日${act.label}」の約束をした`,
          feeling: "たのしい",
          strength: 1,
        });
        await remember(db, pb.id, {
          actor: pa.id,
          text: `${NAMES[pa.id as ResidentId]}と「明日${act.label}」の約束をした`,
          feeling: "たのしい",
          strength: 1,
        });
      }
    }
  }

  const doReconcile = async () => {
    const p = pending;
    if (!p) return;
    // A reconciliation is a face-to-face moment: it waits until both
    // residents are awake and back in the same place. While they are
    // apart (one in the tent, one in the garden…), the pending pair
    // simply stays pending — they are never left hostile, the make-up
    // just happens once they are actually together again.
    const aAwake = awake.some((r) => r.id === p.a);
    const bAwake = awake.some((r) => r.id === p.b);
    if (!aAwake || !bAwake) return;
    const loc = awakeLocOf(p.a);
    if (awakeLocOf(p.b) !== loc) return;
    const place = placeName(loc);
    const a = residents.find((r) => r.id === p.a);
    const b = residents.find((r) => r.id === p.b);
    // The make-up resolves the way the fight was fought: the theme
    // names the settlement, the tears shape lets the other side come
    // and apologize first, and a mediator who was there — one who
    // calmed it down, or one who made it worse and owes an apology
    // too — joins the scene when they are standing in the same place.
    const shape = p.shape ?? "plain";
    const theme = p.theme;
    const settleHint = theme ? FIGHT_THEME_SETTLE[theme] : "半分こする";
    const medRow =
      p.mediator && (shape === "mediate" || shape === "mediate_mess") &&
      awake.some((r) => r.id === p.mediator) && awakeLocOf(p.mediator) === loc
        ? residentOf(p.mediator)
        : undefined;
    const medName = medRow ? NAMES[medRow.id as ResidentId] : "";
    const tearyId = shape === "tears" && p.teary ? p.teary : undefined;
    const tearyName = tearyId ? NAMES[tearyId as ResidentId] : "";
    let situation =
      `さっき喧嘩した${NAMES[p.a as ResidentId]}と${NAMES[p.b as ResidentId]}が、${place}でそっと顔を合わせて仲直りする場面。` +
      (p.trigger ? `きっかけは「${p.trigger}」。` : "") +
      `解決の落としどころは「${settleHint}」方向で。素直に謝って、最後は小さく笑い合うまで。`;
    if (tearyId) {
      situation += `この喧嘩では${tearyName}が泣きそうになったので、相手のほうが先にそっと歩み寄って謝る。${tearyName}は少し泣き笑いになる。`;
    }
    if (medRow && shape === "mediate") {
      situation += `仲裁に入った${medName}もそばで見守っていて、最後に一言添える。${medName}のセリフも1行入れる。`;
    }
    if (medRow && shape === "mediate_mess") {
      situation += `仲裁で余計にこじらせてしまった${medName}も来ていて、最初に小さく謝る。${medName}のセリフも1行入れる。`;
    }
    const proposeLine =
      (theme ? FIGHT_THEME_RECONCILE_LINE[theme] : undefined) ??
      "こっちこそ。…ねえ、半分こしよ？それなら喧嘩にならない。";
    const agreeLine =
      theme === "food" || !theme
        ? "うん。半分こ、最強だな。"
        : theme === "boast"
          ? "うん。どっちもすごい。それで決まりだな。"
          : "うん。そうしよう。それなら、もう喧嘩にならない。";
    const fallbackLines: { speaker: string; text: string }[] =
      tearyId
        ? (() => {
            const other = tearyId === p.a ? p.b : p.a;
            return [
              { speaker: other, text: "…さっきは言いすぎた。泣かせるつもりじゃなかったのに。ごめん。" },
              { speaker: tearyId, text: "…ううん。こっちこそ、ごめん。…もう泣いてないから。" },
              { speaker: other, text: "ほんと？…よかった。ねえ、仲直りしよ。" },
            ];
          })()
        : [
            { speaker: p.a, text: "…さっきは言いすぎた。ごめん。" },
            { speaker: p.b, text: proposeLine },
            { speaker: p.a, text: agreeLine },
          ];
    if (medRow && shape === "mediate_mess") {
      fallbackLines.unshift({
        speaker: medRow.id,
        text: "あの…さっきは仲裁のつもりが、余計に騒がせてごめん。",
      });
    }
    if (medRow && shape === "mediate") {
      fallbackLines.push({ speaker: medRow.id, text: "よかった…。二人とも、もう大丈夫だね。" });
    }
    const participants = medRow
      ? [residentOf(p.a), residentOf(p.b), medRow]
      : [residentOf(p.a), residentOf(p.b)];
    const out = await genEventDialogue(ctx, {
      participants,
      situation,
      phase,
      weather,
      affinityNote: affinityNote(p.a, p.b),
      fallback: {
        narration: `${NAMES[p.a as ResidentId]}と${NAMES[p.b as ResidentId]}が、${place}でそっと顔を合わせた。しばらく黙って、それから小さく笑い合った。`,
        lines: fallbackLines,
      },
    });
    newEvents.push(
      await addLog(db, "reconcile", "なかなおり", out.narration, out.lines, participants.map((r) => r.id)),
    );
    // The make-up is remembered too — it softens the fight's memory
    // in later scenes (both notes coexist; the newer one is warmer).
    await remember(db, p.a, {
      actor: p.b,
      text: `${NAMES[p.b as ResidentId]}と喧嘩のあと仲直りした`,
      feeling: "うれしい",
      strength: 2,
    });
    await remember(db, p.b, {
      actor: p.a,
      text: `${NAMES[p.a as ResidentId]}と喧嘩のあと仲直りした`,
      feeling: "うれしい",
      strength: 2,
    });
    await addMemory(
      db, "reconcile", "なかなおり",
      out.lines[0]?.text ?? "喧嘩のあと、広場で仲直りした。",
      snapScene([
        { id: p.a, spot: "plaza", state: "happy", dx: -4 },
        { id: p.b, spot: "plaza", state: "happy", dx: 4 },
      ]),
      weather, phase,
      { stage: gidOf(buildStage), location: loc, slot: slotOfLoc(loc) },
    );
    if (a) { a.mood = clamp(a.mood + 9); await saveResident(db, a); }
    if (b) { b.mood = clamp(b.mood + 9); await saveResident(db, b); }
    await bumpAffinity(db, p.a, p.b, 13);
    didEvent = true;
    reconciled = true;
  };

  // --- 開拓編 序盤の食事: before the camp's fire there is no cooking at
  // all. Whoever is hungry eats what was gathered just as it is — raw
  // fruit and nuts, tender greens, a small fish caught by hand — and
  // hungry friends who are awake share, wherever they are. With
  // nothing edible in store they pick berries on the spot: a smaller
  // meal, never no meal.
  // Mushrooms, ぜんまい, chestnuts and acorns wait for the fire.
  const doRawMeal = async (forced = false) => {
    if (!frontier || buildUnlocked(buildStage, "bonfire")) return false;
    const hungry =
      awake.filter((r) => r.hunger < 40).sort((x, y) => x.hunger - y.hunger)[0] ??
      (forced ? [...awake].sort((x, y) => x.hunger - y.hunger)[0] : undefined);
    if (!hungry) return false;
    // Gathered food is shared with every hungry friend who is awake,
    // wherever they are: the same shelter-split miss that left a
    // tent-sheltering resident out of cooked meals must not leave
    // anyone out of a raw one either. Portions are per eater (their
    // own gathered item, or berries picked on the spot), so the
    // table is not capped.
    const eaters = [
      hungry,
      ...awake
        .filter((r) => r.id !== hungry.id && r.hunger < 55)
        .sort((x, y) => x.hunger - y.hunger),
    ];
    const eaten: { id: string; food: string; gain: number }[] = [];
    for (const r of eaters) {
      const rows = await db.select().from(schema.pantry);
      const edible =
        rows.find((p) => p.qty > 0 && p.kind === "forage" && RAW_FORAGE.has(p.itemName)) ??
        rows.find((p) => p.qty > 0 && p.kind === "fish");
      if (edible && (await pantryTakeOne(db, edible.itemName))) {
        eaten.push({ id: r.id, food: edible.itemName, gain: 30 });
      } else {
        eaten.push({ id: r.id, food: "", gain: 18 });
      }
    }
    const foods = [...new Set(eaten.map((e) => e.food).filter((f) => f !== ""))];
    const picked = eaten.some((e) => e.food === "");
    const what = [
      ...foods.map((f) => (HAND_FISH.includes(f) || FISH_KINDS.includes(f) ? `手づかみの${f}` : f)),
      ...(picked ? ["その場で摘んだ木の実"] : []),
    ].join("・");
    const names = eaters.map((r) => NAMES[r.id as ResidentId]).join("と");
    const out = await genEventDialogue(ctx, {
      participants: eaters,
      situation: `開拓地にはまだ焚き火がないので、料理はできない。お腹が空いた${names}が、採ってきたもの（${what}）を火を通さずにそのまま食べる場面。木の実をかじったり、川の水で洗ってかぶりついたり、素朴だけれど「早く焚き火がほしいね」という気持ちも少しにじむ、短い会話を1〜2行。料理をした・焼いた・煮たとは絶対に書かない。`,
      phase,
      weather,
      fallback: {
        narration: `${names}は、採ってきた${what}をそのまま食べた。火がまだないので、手づかみのごはん。${picked ? "貯えが足りない分は、そのへんの茂みで木の実を摘んで分け合った。" : ""}`,
        lines: [
          { speaker: hungry.id, text: hungry.id === "mekabu" ? "お腹ぺこぺこ！ぼく、このままかじっちゃうよ！…んー、すっぱいけどおいしい！" : "いただきます…！そのままでも、ちゃんとおいしいね。" },
          ...(eaters[1] ? [{ speaker: eaters[1].id, text: "早く焚き火ができたら、焼いて食べたいなぁ。" }] : []),
        ],
      },
    });
    newEvents.push(await addLog(db, "meal", `そのまま食べる：${what}`, out.narration, out.lines, eaters.map((r) => r.id)));
    for (const e of eaten) {
      const r = residents.find((x) => x.id === e.id);
      if (r) {
        r.hunger = clamp(r.hunger + e.gain);
        r.mood = clamp(r.mood + 2);
        await saveResident(db, r);
      }
    }
    didEvent = true;
    return true;
  };

  const doCooking = async (forced = false) => {
    // 開拓編: cooking needs the camp's fire （工事①）. Before it, a
    // meal is whatever was gathered, eaten as it is. (The garden keeps
    // its own rule: the kitchen / bonfire menus below.)
    if (frontier && !buildUnlocked(buildStage, "bonfire")) return doRawMeal(forced);
    const hungry =
      awake.filter((r) => r.hunger < 40).sort((x, y) => x.hunger - y.hunger)[0] ??
      (forced ? [...awake].sort((x, y) => x.hunger - y.hunger)[0] : undefined);
    if (!hungry) return false;
    // The helper comes to the fire to help: any awake resident with
    // energy can lend a hand, wherever they were sheltering — a meal
    // is cooked at the bonfire / kitchen and gathers everyone (see
    // the sharing block below), it is not confined to whichever
    // residents the weather-shelter split happened to place beside
    // the hungry one.
    const helper = awake.find((r) => r.id !== hungry.id && r.energy > 30);
    // The menu depends on what has been built. With the outdoor
    // kitchen, the pantry comes first: a caught fish or a harvested
    // crop becomes the menu when stock exists. Before the kitchen,
    // meals are bonfire food only; before even the bonfire, whatever
    // the meadow provides.
    const kitchenBuilt = buildUnlocked(buildStage, "kitchen");
    let menu: string;
    let stockNote = "";
    let hungerGain = 48;
    // Full portions this dish provides before it has to be divided
    // between everyone at the table (see the sharing block below).
    let servings = 3;
    if (frontier) {
      // 開拓編: meals come out of the pantry the residents filled
      // themselves (it started empty on arrival). Preserved food is
      // the safe stock — eaten first on wet days and in winter, last
      // otherwise. With nothing in store, whoever cooks picks wild
      // greens on the spot: a smaller meal, but never no meal.
      const month = Number(opts.localDate.slice(5, 7));
      const lean = weather !== "sunny" || month === 12 || month <= 2;
      const order: PantryKind[] = lean
        ? ["preserved", "fish", "forage", "crop"]
        : ["fish", "forage", "crop", "preserved"];
      let got: { kind: PantryKind; name: string } | null = null;
      for (const k of order) {
        const name = await pantryTake(db, k);
        if (name) {
          got = { kind: k, name };
          break;
        }
      }
      if (!got) {
        menu = "その場で摘んだ野草のスープ";
        hungerGain = 30;
        stockNote = "貯えが空っぽなので、そのへんで摘んだ野草で作る。";
      } else if (got.kind === "fish") {
        menu = `${got.name}の串焼き`;
        // One fish on a skewer: a big fish feeds everyone present a
        // full portion; a small one is two portions, divided beyond.
        servings = BIG_FISH.includes(got.name) ? 5 : 2;
        stockNote = `川で釣れた${got.name}を使う。`;
      } else if (got.kind === "forage") {
        menu = `${got.name}の焚き火鍋`;
        stockNote = `採集してきた${got.name}を使う。`;
      } else if (got.kind === "preserved") {
        menu = `${got.name}の雑炊`;
        stockNote = `貯蔵庫の保存食「${got.name}」を使う。`;
      } else {
        menu = `畑の${got.name}たっぷりスープ`;
        stockNote = `畑で収穫した${got.name}を使う。`;
      }
    } else if (!kitchenBuilt) {
      menu = buildUnlocked(buildStage, "bonfire")
        ? pick(BONFIRE_MENUS)
        : pick(["拾った木の実の盛り合わせ", "焼き栗と野草のスープ"]);
    } else {
      menu = pick(MENUS);
      const fishName = Math.random() < 0.75 ? await pantryTake(db, "fish") : null;
      if (fishName) {
        menu = `${fishName}の塩焼き定食`;
        servings = BIG_FISH.includes(fishName) ? 5 : 2;
        stockNote = `池で釣れた${fishName}を使う。`;
      } else {
        const cropName = Math.random() < 0.75 ? await pantryTake(db, "crop") : null;
        if (cropName) {
          menu = `畑の${cropName}たっぷりシチュー`;
          stockNote = `畑で収穫した${cropName}を使う。`;
        }
      }
    }
    const cook = hungry.id === "rakasha" || Math.random() < 0.4 ? hungry : (helper ?? hungry);
    gainSkillXp(misc, cook.id, "cooking");
    if (helper) gainSkillXp(misc, helper.id, "cooking");
    miscDirty = true;
    // A cooked meal is a gathering at the fire, not a location
    // accident: the food is made at the bonfire / kitchen, and the
    // smell (and the cook's call) brings in EVERYONE awake — including
    // whoever is sheltering in the tent or the house. The earlier
    // same-place-only table silently left the sheltered out: on a
    // snowy morning the shelter hash plus outing spans repeatedly
    // parked ノクス alone in the tent while the other four ate at the
    // fire, so her hunger fell behind everyone's （テントのノクスだけ
    // 食べ損ねてる）. The narration says みんなで「いただきます」, so
    // the meal — and its hunger recovery — really is for the whole
    // awake group; the participants also earn an outing span at the
    // fire (OUTING_EVENT_KINDS), so the scene shows them gathered
    // there too. How far one dish stretches is set by `servings`
    // above: a big fish feeds everyone a full portion, while a small
    // fish or a single pot is divided between however many mouths
    // are at the table (each eater's gain shrinks accordingly). Only
    // when the cook is truly the only one awake is it a solo meal.
    const eaterIds: string[] = [
      cook.id,
      ...(helper && helper.id !== cook.id ? [helper.id] : []),
      ...awake.filter((r) => r.id !== cook.id && r.id !== helper?.id).map((r) => r.id),
    ];
    // らかしゃ's pudding seat: with the whole awake group at the
    // table she is in whenever she is awake; this just guarantees
    // her pudding line when pudding is on the menu.
    const rakashaJoins = menu.includes("プリン") && eaterIds.includes("rakasha");
    const divided = eaterIds.length > servings;
    const perGain = divided
      ? Math.max(8, Math.round((hungerGain * servings) / eaterIds.length))
      : hungerGain;
    const eaterNames = eaterIds.map((id) => NAMES[id as ResidentId]).join("と");
    const eatNote =
      eaterIds.length === 1
        ? "出来上がったら一人で「いただきます」をして食べ、おいしさへの反応まで含める。ほかの住民は眠っていたりして起きていないので、食べるのは作った本人だけ。"
        : divided
          ? `出来上がったら、テントや家で休んでいた子も含め、起きている${eaterNames}みんなが焚き火（台所）のそばに集まって「いただきます」をする。ただ量は多くないので、少しずつ分け合って食べる。誰もお腹いっぱいにはならない。`
          : `出来上がったら、テントや家で休んでいた子も含め、起きている${eaterNames}みんなが焚き火（台所）のそばに集まって「いただきます」をして分け合って食べ、おいしさへの反応まで含める。`;
    const lines: Line[] = [
      { speaker: cook.id, text: `お腹が鳴っちゃった…よし、${menu}を作るよ。` },
    ];
    if (helper && helper.id !== cook.id) {
      lines.push({ speaker: helper.id, text: "手伝う手伝う！野菜洗うの、任せて！" });
    }
    lines.push({
      speaker: eaterIds[eaterIds.length - 1] as string,
      text: divided
        ? "いただきます！…おいしいー！みんなで食べると、もっとおいしいね。"
        : "いただきます！…おいしいー！お腹いっぱいだ。",
    });
    if (rakashaJoins) {
      lines.push({ speaker: "rakasha", text: "プリン…！甘くて幸せな味です…。" });
    }
    const out = await genEventDialogue(ctx, {
      participants: eaterIds.map(residentOf),
      situation: `お腹が空いたので、${NAMES[cook.id as ResidentId]}が${frontier ? (kitchenBuilt ? "開拓地の調理場" : "焚き火のそば") : kitchenBuilt ? "台所" : "焚き火のそば"}で${menu}を作る場面。${stockNote}${helper && helper.id !== cook.id ? `${NAMES[helper.id as ResidentId]}が手伝う。` : "手際よく一人で作る。"}${eatNote}`,
      phase,
      weather,
      fallback: {
        narration: kitchenBuilt
          ? `${NAMES[cook.id as ResidentId]}が台所に立って${menu}を作った。いい匂いが庭に広がっていく。`
          : `${NAMES[cook.id as ResidentId]}が焚き火で${menu}を作った。煙と一緒に、いい匂いが草原に広がっていく。`,
        lines,
      },
    });
    newEvents.push(
      await addLog(db, "cooking", `ごはんの時間：${menu}`, out.narration, out.lines, eaterIds),
    );
    for (const id of eaterIds) {
      const r = residents.find((x) => x.id === id);
      if (r) { r.hunger = clamp(r.hunger + perGain); r.mood = clamp(r.mood + 6); await saveResident(db, r); }
      // Warm food is care for a cold: two warm meals cure it early.
      if (coldToday.includes(id) && health.coldIds.includes(id)) {
        health.care[id] = (health.care[id] ?? 0) + 1;
        healthDirty = true;
        if ((health.care[id] ?? 0) >= 2) {
          health.coldIds = health.coldIds.filter((x) => x !== id);
          delete health.care[id];
          newEvents.push(
            await addLog(
              db, "cold", "風邪、治ってきた",
              `${NAMES[id as ResidentId]}は温かいごはんを食べて、風邪が治ってきたみたい。`,
              [{ speaker: id, text: CURE_FALLBACKS[id as ResidentId] }],
              [id],
            ),
          );
        }
      }
    }
    didEvent = true;
    return true;
  };

  const doFight = async () => {
    // A fight is face-to-face: both residents must be in the same
    // place. When everyone awake is split across places with no pair
    // together, no fight breaks out this tick.
    const group = pickLocGroup(2);
    if (!group) return false;
    const [a, b] = shuffle([...group.members]).slice(0, 2) as [ResidentRow, ResidentRow];
    const aName = NAMES[a.id as ResidentId];
    const bName = NAMES[b.id as ResidentId];

    // --- trigger draw, tilted by the day's context. Every theme is
    // always possible; the pantry / item box contents, the weather,
    // the season and the pair's location only change the weights,
    // and a stocked pantry or box can put a REAL item on the table
    // (the last of an actual stored food, a find someone brought
    // home) as the thing being fought over.
    const pool: { def: FightTriggerDef; w: number }[] = (
      frontier ? FRONTIER_FIGHT_TRIGGERS : FIGHT_TRIGGERS
    ).map((def) => ({ def, w: 1 }));
    const themeW = (theme: FightTheme, mult: number) => {
      for (const e of pool) if (e.def.theme === theme) e.w *= mult;
    };
    const stockedFood = (await db.select().from(schema.pantry)).filter((p) => p.qty > 0);
    if (stockedFood.length > 0) {
      themeW("food", 2.2);
      const item = pick(stockedFood);
      pool.push({ def: { theme: "food", text: `最後の${item.itemName}の取り合い` }, w: 2.6 });
    }
    const boxedItems = (await db.select().from(schema.itemBox)).filter((p) => p.qty > 0);
    if (boxedItems.length > 0) {
      themeW("found", 2);
      const item = pick(boxedItems);
      pool.push({ def: { theme: "found", text: `拾ってきた${item.itemName}は誰のものか論争` }, w: 2.4 });
    }
    if (weather === "snow") {
      pool.push({ def: { theme: "rules", text: "雪だるまの目と鼻の付け方論争" }, w: 2.6 });
    }
    if (weather === "rain") {
      pool.push({
        def: { theme: "spot", text: frontier ? "雨宿りの小屋の場所取り" : "雨宿りの軒下の場所取り" },
        w: 2.6,
      });
    }
    const month = Number(opts.localDate.slice(5, 7));
    if (month === 12 || month <= 2) themeW("spot", 1.5); // cold months: the warm spot matters
    if (group.loc === "outdoor") themeW("found", 1.6);
    else themeW("spot", 1.6);
    let triggerDef: FightTriggerDef = pool[0]?.def ?? { theme: "food", text: "最後の一口の取り合い" };
    {
      const total = pool.reduce((s, e) => s + e.w, 0);
      let roll = Math.random() * total;
      for (const e of pool) {
        roll -= e.w;
        if (roll <= 0) { triggerDef = e.def; break; }
      }
    }
    const trigger = triggerDef.text;
    const theme = triggerDef.theme;
    const settleHint = FIGHT_THEME_SETTLE[theme];

    // --- shape draw. A plain row is still the most common arc; the
    // mediation shapes only exist when a third resident is actually
    // standing in the same place to step in.
    const others = group.members.filter((r) => r.id !== a.id && r.id !== b.id);
    const mediator = others.length > 0 ? pick(others) : undefined;
    const shapePool: { shape: FightShape; w: number }[] = [
      { shape: "plain", w: 34 },
      { shape: "settle", w: 22 },
      { shape: "tears", w: 18 },
      ...(mediator
        ? [
            { shape: "mediate" as FightShape, w: 16 },
            { shape: "mediate_mess" as FightShape, w: 10 },
          ]
        : []),
    ];
    let shape: FightShape = "plain";
    {
      const total = shapePool.reduce((s, e) => s + e.w, 0);
      let roll = Math.random() * total;
      for (const e of shapePool) {
        roll -= e.w;
        if (roll <= 0) { shape = e.shape; break; }
      }
    }
    // The tears shape lands on whoever is already closer to tears.
    const teary = shape === "tears" ? (a.mood <= b.mood ? a : b) : undefined;
    const tearyOther = teary ? (teary.id === a.id ? b : a) : undefined;
    const tearyName = teary ? NAMES[teary.id as ResidentId] : "";
    const medName = mediator ? NAMES[mediator.id as ResidentId] : "";

    const shapeSituation =
      shape === "settle"
        ? `言い合いの途中で一方が「${settleHint}」という解決策を提案し、二人ともそれを受け入れて、その場で収まる展開に。最後は少し照れくさそうに小さく笑い合う。3〜4行で。`
        : shape === "tears"
          ? `言い合いの途中で${tearyName}が泣きそうになって声が震える展開に。言いすぎた側ははっとして口ごもる。まだ謝りきる前に場面を終える（仲直りはまだ先）。3〜4行で。`
          : shape === "mediate"
            ? `そこへ居合わせた${medName}が割って入って仲裁し、言い合いは収まる展開に。ただ、二人ともまだ少しむっとしていて、ちゃんとした仲直りはまだ先。仲裁した${medName}のセリフも1〜2行入れる。全部で4〜5行。`
            : shape === "mediate_mess"
              ? `そこへ居合わせた${medName}が仲裁に入るが、言い方が裏目に出て余計にこじれ、三人でわあわあ言い合う展開に。${medName}のセリフも1〜2行入れる。全部で4〜5行。根は仲良し同士の小さな騒ぎ。`
              : "意地の張り合いになるけれど、根は仲良し同士の小さな喧嘩。3〜4行で。";

    const plainFallback = {
      narration: `${trigger}で、${aName}と${bName}が言い合いになってしまった。庭の空気が少しだけピリッとしている。`,
      lines: [
        { speaker: a.id, text: "ちょっと、それはないんじゃない！？ずるいよ！" },
        { speaker: b.id, text: "ずるくなんかない！ちゃんと順番だって…あーもう！" },
        { speaker: a.id, text: "ふん！知らない！" },
        { speaker: b.id, text: "こっちだって…ふん！" },
      ],
    };
    const fallback =
      shape === "settle"
        ? {
            narration: `${trigger}で、${aName}と${bName}が言い合いになった。けれど途中で分け方の相談になって、二人で「${settleHint}」ことに決めた。空気はもうピリッとしていない。`,
            lines: [
              { speaker: a.id, text: "ちょっと、それはないんじゃない！？ずるいよ！" },
              { speaker: b.id, text: "ずるくなんかない！ちゃんと順番だって…あーもう！" },
              { speaker: a.id, text: "…待って。喧嘩はやめよ。分け方、考えよ？" },
              { speaker: b.id, text: "…うん。そうしよ。それなら喧嘩にならない。" },
            ],
          }
        : shape === "tears" && teary && tearyOther
          ? {
              narration: `${trigger}で言い合いになって、${NAMES[teary.id as ResidentId]}が泣きそうになってしまった。言いすぎた空気が、その場に残っている。`,
              lines: [
                { speaker: tearyOther.id, text: "ちょっと、それはないんじゃない！？ずるいよ！" },
                { speaker: teary.id, text: "ずるくなんか…ない…。" },
                { speaker: tearyOther.id, text: "ふん！知らな…あれ？" },
                { speaker: teary.id, text: "…っ。もう、知らない…。" },
              ],
            }
          : shape === "mediate" && mediator
            ? {
                narration: `${trigger}で、${aName}と${bName}が言い合いになったところへ、${medName}が割って入った。言い合いは収まったけれど、二人ともまだ少しむっとしている。`,
                lines: [
                  { speaker: a.id, text: "ちょっと、それはないんじゃない！？ずるいよ！" },
                  { speaker: b.id, text: "ずるくなんかない！ちゃんと順番だって…あーもう！" },
                  { speaker: mediator.id, text: "はいはい、そこまで。…ねえ、少し落ち着いて話そ？" },
                  { speaker: a.id, text: "…ふん。…わかった。" },
                  { speaker: b.id, text: "…こっちだって、わかったよ。" },
                ],
              }
            : shape === "mediate_mess" && mediator
              ? {
                  narration: `${trigger}の言い合いに${medName}が割って入ったが、余計にこじれて三人でわあわあ言い合う羽目になった。`,
                  lines: [
                    { speaker: a.id, text: "ちょっと、それはないんじゃない！？ずるいよ！" },
                    { speaker: b.id, text: "ずるくなんかない！ちゃんと順番だって…あーもう！" },
                    { speaker: mediator.id, text: "ま、まあまあ、二人とも落ち着いて…！" },
                    { speaker: a.id, text: "ちょっと、味方するならちゃんと味方してよ！" },
                    { speaker: b.id, text: "そうだよ、どっちつかずだよ！" },
                    { speaker: mediator.id, text: "えっ、そっち！？わ、わたしまで怒られてる…！" },
                  ],
                }
              : plainFallback;

    const participants =
      mediator && (shape === "mediate" || shape === "mediate_mess") ? [a, b, mediator] : [a, b];
    const out = await genEventDialogue(ctx, {
      participants,
      situation: `「${trigger}」がきっかけで、${aName}と${bName}が言い合いになる場面。${shapeSituation}${frontier ? "ここは電気も冷蔵庫もない開拓地。プリンやゲームなど現代の食べ物・道具は存在しないので、絶対に持ち込まない。" : ""}`,
      phase,
      weather,
      affinityNote: affinityNote(a.id, b.id),
      fallback,
    });
    newEvents.push(
      await addLog(db, "fight", `けんか：${trigger}`, out.narration, out.lines, participants.map((r) => r.id)),
    );

    if (shape === "settle") {
      // Settled on the spot by the pair themselves: no pending
      // reconciliation, only a small mood cost, and the pair keeps a
      // warm memory of having worked it out together.
      await remember(db, a.id, {
        actor: b.id,
        text: `「${trigger}」で${bName}と言い合ったけど、自分たちで解決した`,
        feeling: "うれしい",
        strength: 1,
      });
      await remember(db, b.id, {
        actor: a.id,
        text: `「${trigger}」で${aName}と言い合ったけど、自分たちで解決した`,
        feeling: "うれしい",
        strength: 1,
      });
      a.mood = clamp(a.mood - 4); await saveResident(db, a);
      b.mood = clamp(b.mood - 4); await saveResident(db, b);
      await bumpAffinity(db, a.id, b.id, 3);
      didEvent = true;
      return true;
    }

    // A fight is remembered by both sides — the next scene with the
    // other may start a little guarded until the make-up lands. The
    // tears shape is remembered harder by the one who nearly cried:
    // the extra mood drop can also push them under the big-crying
    // threshold, in which case the cry pass picks it up on its own.
    await remember(db, a.id, {
      actor: b.id,
      text:
        teary && teary.id === a.id
          ? `「${trigger}」のことで${bName}と言い合いになって、泣きそうになった`
          : `「${trigger}」のことで${bName}と言い合いになった`,
      feeling: "かなしい",
      strength: teary && teary.id === a.id ? 3 : 2,
    });
    await remember(db, b.id, {
      actor: a.id,
      text:
        teary && teary.id === b.id
          ? `「${trigger}」のことで${aName}と言い合いになって、泣きそうになった`
          : `「${trigger}」のことで${aName}と言い合いになった`,
      feeling: "かなしい",
      strength: teary && teary.id === b.id ? 3 : 2,
    });
    const moodHit = shape === "mediate" ? 8 : shape === "mediate_mess" ? 15 : 13;
    a.mood = clamp(a.mood - moodHit - (teary && teary.id === a.id ? 10 : 0)); await saveResident(db, a);
    b.mood = clamp(b.mood - moodHit - (teary && teary.id === b.id ? 10 : 0)); await saveResident(db, b);
    await bumpAffinity(db, a.id, b.id, shape === "mediate" ? -6 : shape === "mediate_mess" ? -13 : -11);
    if (mediator && shape === "mediate") {
      await remember(db, mediator.id, {
        actor: a.id,
        text: `${aName}と${bName}の喧嘩の仲裁に入った`,
        feeling: "たのしい",
        strength: 1,
      });
      mediator.mood = clamp(mediator.mood + 3); await saveResident(db, mediator);
    }
    if (mediator && shape === "mediate_mess") {
      await remember(db, mediator.id, {
        actor: a.id,
        text: `${aName}と${bName}の仲裁に入ったのに、余計にこじれてしまった`,
        feeling: "はずかしい",
        strength: 2,
      });
      mediator.mood = clamp(mediator.mood - 6); await saveResident(db, mediator);
    }
    await db.update(schema.worldState)
      .set({
        pendingReconcile: JSON.stringify({
          a: a.id,
          b: b.id,
          shape,
          theme,
          trigger,
          ...(mediator && (shape === "mediate" || shape === "mediate_mess")
            ? { mediator: mediator.id }
            : {}),
          ...(teary ? { teary: teary.id } : {}),
        }),
      })
      .where(eq(schema.worldState.id, 1));
    didEvent = true;
    return true;
  };

  const doParty = async (forced = false) => {
    // The party gathers whoever is together in one place (four or
    // more): a party never pulls residents in from other scenes.
    const group = pickLocGroup(4);
    if (!group) return false;
    const partyCast = group.members;
    const place = placeName(group.loc);
    const avgMood = partyCast.reduce((s, r) => s + r.mood, 0) / partyCast.length;
    if (!forced && avgMood < 48) return false;
    const partyOut = await genEventDialogue(ctx, {
      participants: partyCast,
      situation:
        frontier && !buildUnlocked(buildStage, "bonfire")
          ? `${place}で、そこにいるみんなのどんちゃん騒ぎが始まった場面。開拓地にはまだ焚き火もないので、ごちそうは採ってきた木の実や果物をそのまま並べたもの（料理はしていない）。手拍子と歌で笑って大騒ぎ。参加者それぞれの声が1行ずつくらい入る、賑やかな会話に。`
          : `${place}で、そこにいるみんなのどんちゃん騒ぎが始まった場面。誰からともなく音楽が鳴り出して、ごちそうを囲んで歌って笑って大騒ぎ。参加者それぞれの声が1行ずつくらい入る、賑やかな会話に。`,
      phase,
      weather,
      fallback: {
        narration: `誰からともなく音楽が鳴り出して、${place}が小さなお祭りになった。ごちそうを囲んで、歌って笑って、大騒ぎ！`,
        // Only the residents who are actually at this party speak in
        // the fallback — the full five-line set is trimmed to the cast.
        lines: [
          { speaker: "mozuku", text: "どんちゃんどんちゃんー！もづくの特製ジュース、みんな飲んで飲んでー！" },
          { speaker: "mitora", text: "わーい！今日はなんだか特別な日みたい！" },
          { speaker: "mekabu", text: "わー、にぎやか！ぼくも混ざるー！楽しいね、どんちゃん騒ぎ！" },
          { speaker: "rakasha", text: "甘いお菓子、たくさん並べましたよ。みんなで食べると、もっと甘いですね。" },
          { speaker: "nox", text: "騒ぐのも、静かなのも、どちらも庭の音。…今日は騒ぐ日。" },
        ].filter((l) => partyCast.some((r) => r.id === l.speaker)),
      },
    });
    newEvents.push(
      await addLog(db, "party", "どんちゃん騒ぎ！", partyOut.narration, partyOut.lines, partyCast.map((r) => r.id)),
    );
    await addMemory(
      db, "party", "どんちゃん騒ぎ！",
      partyOut.lines[0]?.text ?? `${place}でみんなで大騒ぎした。`,
      snapScene(partyCast.map((r, i) => ({ id: r.id, spot: "plaza", state: "celebrate", dx: (i - 2) * 5, dy: (i % 2) * 3 }))),
      weather, phase,
      { stage: gidOf(buildStage), location: group.loc, slot: slotOfLoc(group.loc) },
    );
    for (const r of partyCast) {
      r.mood = clamp(r.mood + 15);
      r.hunger = clamp(r.hunger - 8);
      r.energy = clamp(r.energy - 6);
      await saveResident(db, r);
    }
    didEvent = true;
    return true;
  };

  const doConversation = async () => {
    // A conversation only happens when every speaker is awake and
    // in the same place — the fixed speaker sets are filtered to the
    // ones whose cast is actually together right now.
    const avail = CONVERSATIONS.filter((c, i) => {
      // On a frontier land the stage gates read differently: the pond
      // talk never fits (there is a river, not a pond), the rest do.
      if (frontier ? i === 0 : buildStage < (CONV_MIN_STAGE[i] ?? 0)) return false;
      const speakers = [...new Set(c.lines.map((l) => l[0]))];
      if (speakers.some((s) => isAsleep(s) || nappingNow.includes(s) || readingNow.includes(s))) return false;
      return new Set(speakers.map((s) => awakeLocOf(s))).size === 1;
    });
    if (avail.length === 0) return false;
    const c = pick(avail);
    const speakers = [...new Set(c.lines.map((l) => l[0]))];
    const place = placeName(awakeLocOf(speakers[0] as string));
    const out = await genEventDialogue(ctx, {
      participants: speakers.map(residentOf),
      situation: `${place}での日常のおしゃべり。テーマは「${c.title}」。参加者の今の気分やお腹の具合も、さりげなく会話ににじませて。`,
      phase,
      weather,
      affinityNote:
        speakers.length === 2 ? affinityNote(speakers[0] as string, speakers[1] as string) : undefined,
      fallback: {
        narration: "",
        lines: c.lines.map(([speaker, text]) => ({ speaker, text })),
      },
    });
    newEvents.push(await addLog(db, "conversation", c.title, out.narration, out.lines, speakers));
    didEvent = true;
    return true;
  };

  // --- fishing at the pond: a resident settles at the shore with a rod.
  // A catch goes into the shared pantry and can become a later cooking
  // menu; a big fish is kept as a memory.
  const doFishing = async (forced = false) => {
    if (!buildUnlocked(buildStage, "pond")) return false;
    // Fishing happens at the pond, in the garden: only a resident
    // who is actually outside can hold the rod.
    if (phase === "night" || outdoorAwake.length === 0) return false;
    const fisher = outdoorAwake.find((r) => jobCrew.includes(r.id)) ?? pick(outdoorAwake);
    // みんなで釣り: a job's crew all line up at the shore together.
    // The first fisher keeps the main cast below (rescue streak,
    // big fish, milestones); everyone else rolls their own small
    // catch further down. Autonomous rounds stay a solo trip.
    const crewF = jobCrew.length > 0 ? outdoorAwake.filter((r) => jobCrew.includes(r.id)) : [];
    const party: ResidentRow[] = crewF.length > 0 ? crewF : [fisher];
    // Rescue timer: after FISH_RESCUE_STREAK empty trips in a row, the
    // next cast always lands a small fish — long no-catch streaks stop
    // dragging. Big fish stay a separate lottery, rescue included.
    const rescue = !forced && misc.fishMisses >= FISH_RESCUE_STREAK;
    // A fortune from a judged gift leans on the catch roll a little;
    // 集中 and fishing skill lean on it too.
    // 開拓編: the river stands in for the pond — a better rod lands
    // more, and the day after rain the swollen river is generous.
    // Before もづく makes the first rod it is 手づかみ: wading in and
    // grabbing — a low catch rate, small fish only (the rescue streak
    // still guarantees one after a run of misses).
    const rodTier = frontier ? toolTier(kt, "rod") : 1;
    const byHand = frontier && rodTier === 0;
    const rodBonus = frontier && !byHand ? (rodTier - 1) * 0.06 : 0;
    const floodBonus = riverFlood ? (byHand ? 0.05 : 0.15) : 0;
    const frontierBonus = frontier
      ? (fortuneOn("fishing") ? 0.08 : 0) + (kt.gadgets.includes("簡易釣り針") && !byHand ? 0.03 : 0)
      : 0;
    const luckBonus =
      (misc.fx[fisher.id]?.luck ?? 0) * 0.04 +
      (hasStatusFx(misc, fisher.id, "focus") ? 0.05 : 0) +
      skillLevel(misc, fisher.id, "fishing") * 0.02 +
      rodBonus +
      floodBonus +
      frontierBonus;
    const shore = frontier ? (riverFlood ? "増水した川のほとり" : "川のほとり") : "池のほとり";
    gainSkillXp(misc, fisher.id, "fishing");
    for (const r of party) if (r.id !== fisher.id) gainSkillXp(misc, r.id, "fishing");
    miscDirty = true;
    const caught = forced ? true : rescue ? true : Math.random() < (byHand ? 0.3 : 0.68) + luckBonus;
    const fish = byHand
      ? pick(HAND_FISH)
      : forced ? pick(BIG_FISH) : rescue ? pick(SMALL_FISH) : pick(FISH_KINDS);
    const big = byHand ? false : forced ? true : caught && !rescue && BIG_FISH.includes(fish) && Math.random() < 0.6;
    if (!forced) {
      const nextMisses = caught ? 0 : misc.fishMisses + 1;
      if (nextMisses !== misc.fishMisses) {
        misc.fishMisses = nextMisses;
        miscDirty = true;
      }
    }
    // The rest of the crew casts too: about half land a small fish
    // of their own (the rescue streak and the big fish stay the
    // main fisher's story).
    const extraCatches: { by: string; fish: string }[] = [];
    for (const r of party) {
      if (r.id === fisher.id) continue;
      if (Math.random() < (byHand ? 0.3 : 0.5)) {
        extraCatches.push({ by: r.id, fish: byHand ? pick(HAND_FISH) : pick(SMALL_FISH) });
      }
    }
    const extraText =
      extraCatches.length > 0
        ? extraCatches
            .map((c) => `${NAMES[c.by as ResidentId]}も小さな${c.fish}を${byHand ? "つかまえた" : "釣り上げた"}`)
            .join("。") + "。"
        : "";
    const groupText =
      party.length > 1
        ? `この釣りは${party.map((r) => NAMES[r.id as ResidentId]).join("と")}がみんなで出かけたもので、全員が${shore}にいる。${extraText}`
        : "";
    const out = byHand ? await genEventDialogue(ctx, {
      participants: party,
      situation: caught
        ? `開拓地にはまだ釣り竿がないので、${NAMES[fisher.id as ResidentId]}が${shore}の浅瀬に入って、素手で魚をつかまえようとしている場面。${rescue ? "何度も逃げられたあと、" : ""}ようやく小さな${fish}を手づかみでつかまえた。冷たい水と、ぬるっと逃げる魚との格闘、つかまえた喜びを短く1〜2行。竿で釣ったとは書かない。${groupText}`
        : `開拓地にはまだ釣り竿がないので、${NAMES[fisher.id as ResidentId]}が${shore}の浅瀬に入って、素手で魚をつかまえようとしたけれど、するっと逃げられてばかりの場面。「竿があればなぁ」という気持ちもにじむ短い独り言を1〜2行。${groupText}`,
      phase,
      weather,
      fallback: {
        narration: caught
          ? `${NAMES[fisher.id as ResidentId]}は${shore}の浅瀬にそっと手を入れて、${rescue ? "何度も逃げられたあと、" : ""}小さな${fish}を手づかみでつかまえた！${extraText}`
          : `${NAMES[fisher.id as ResidentId]}は${shore}の浅瀬で魚を追いかけたけれど、手のひらからするっと逃げられてしまった。${extraText}`,
        lines: [
          {
            speaker: fisher.id,
            text: caught
              ? fisher.id === "mekabu" ? `つかまえたー！ぼくの手、けっこうやるじゃん！` : `つかまえた！ちっちゃい${fish}だけど、手づかみだよ！`
              : "つめたっ…！また逃げられた…。早く釣り竿がほしいなぁ。",
          },
        ],
      },
    }) : await genEventDialogue(ctx, {
      participants: party,
      situation: caught
        ? rescue
          ? `${shore}で釣りをしていたが、何度もぼうずが続いたあと、ようやく小さな${fish}が釣れた場面。待ち続けた末の一匹への喜びを短く1〜2行。${groupText}`
          : `${shore}で釣りをしていたら、${fish}が釣れた場面。竿を垂らして待つ静かな時間から、釣り上げた喜びまで。短く1〜2行。${groupText}`
        : `${shore}で釣りをしていたけれど、今日はなかなか釣れない場面。それでも水面を眺める時間を楽しむ、短い独り言を1〜2行。${groupText}`,
      phase,
      weather,
      fallback: {
        narration: caught
          ? rescue
            ? `${NAMES[fisher.id as ResidentId]}が${shore}で竿を垂らしていた。何度もぼうずが続いたあと、ようやく浮きが沈んで、小さな${fish}が釣れた！${extraText}`
            : `${NAMES[fisher.id as ResidentId]}が${shore}で竿を垂らしていた。しばらくして浮きが沈んで、${fish}が釣れた！${extraText}`
          : `${NAMES[fisher.id as ResidentId]}が${shore}で竿を垂らしていた。今日は魚の機嫌がななめらしい。${extraText}`,
        lines: [
          {
            speaker: fisher.id,
            text: caught
              ? rescue
                ? `やっと釣れたー！小さな${fish}だけど、待ったかいがあったよ。`
                : `やった、${fish}が釣れた！今夜のごはんが楽しみだね。`
              : "今日は釣れないなぁ…でも、水面を眺めてるだけでも気持ちいいや。",
          },
        ],
      },
    });
    newEvents.push(
      await addLog(
        db, "fishing",
        byHand
          ? caught
            ? `手づかみ：${fish}をつかまえた！`
            : extraCatches.length > 0
              ? `手づかみ：${extraCatches.map((c) => c.fish).join("・")}をつかまえた！`
              : "手づかみ：逃げられた"
          : caught
            ? `釣り：${fish}が釣れた！`
            : extraCatches.length > 0
              ? `釣り：${extraCatches.map((c) => c.fish).join("・")}が釣れた！`
              : "釣り：ぼうず",
        out.narration, out.lines, party.map((r) => r.id),
      ),
    );
    if (caught) {
      const qty = riverFlood && !byHand && Math.random() < 0.6 ? 2 : 1;
      await pantryAdd(db, fish, "fish", qty);
      // 道具の進化: the first fish landed with a real rod after the
      // hand-grabbing days gets its own journal line.
      if (frontier && !byHand && kt.made.rod && !kt.milestones.firstRodFish) {
        kt.milestones.firstRodFish = opts.localDate;
        ktDirty = true;
        if (kt.milestones.firstFish) {
          newEvents.push(
            await writeKaitakuJournal(ctx, db, kt, opts.localDate, "釣り竿で釣れた", `手づかみの日々のあと、${NAMES[fisher.id as ResidentId]}が${TOOL_TIER_LABEL[rodTier]}の釣り竿で${fish}を釣り上げた。道具があると、こんなに違う。`, phase, weather),
          );
        }
      }
      if (frontier && !kt.milestones.firstFish) {
        kt.milestones.firstFish = opts.localDate;
        ktDirty = true;
        newEvents.push(
          await writeKaitakuJournal(ctx, db, kt, opts.localDate, "川で初めての一匹", byHand ? `${NAMES[fisher.id as ResidentId]}が川の浅瀬で、${fish}を手づかみでつかまえた。開拓地で最初の魚。` : `${NAMES[fisher.id as ResidentId]}が川で${fish}を釣り上げた。開拓地で最初の魚。`, phase, weather),
        );
      }
      fisher.mood = clamp(fisher.mood + 5);
      await saveResident(db, fisher);
      if (big) {
        await addMemory(
          db, "fishing", `大物！${fish}を釣り上げた`,
          out.lines[0]?.text ?? `${NAMES[fisher.id as ResidentId]}が大きな${fish}を釣った。`,
          snapScene([{ id: fisher.id, spot: "pondside", state: "celebrate" }]),
          weather, phase,
          { stage: gidOf(buildStage), location: "outdoor" },
        );
      }
    }
    // The rest of the crew's own catches land in the pantry too,
    // and a first-ever fish caught by a companion still counts as
    // the frontier's first fish.
    for (const c of extraCatches) await pantryAdd(db, c.fish, "fish", 1);
    if (extraCatches.length > 0) {
      if (frontier && !kt.milestones.firstFish) {
        kt.milestones.firstFish = opts.localDate;
        ktDirty = true;
        const first = extraCatches[0] as { by: string; fish: string };
        newEvents.push(
          await writeKaitakuJournal(ctx, db, kt, opts.localDate, "川で初めての一匹", `${NAMES[first.by as ResidentId]}が川で${first.fish}を${byHand ? "手づかみでつかまえた" : "釣り上げた"}。開拓地で最初の魚。`, phase, weather),
        );
      }
      for (const r of party) {
        if (r.id === fisher.id) continue;
        r.mood = clamp(r.mood + 3);
        await saveResident(db, r);
      }
    }
    didEvent = true;
    return true;
  };

  // --- hide-and-seek: participants[0] is the seeker; the rest hide at the
  // garden's hiding spots (the client renders them peeking). The user can
  // tap a hidden resident to find them (touch kind "found").
  const doHideAndSeek = async () => {
    // A garden game: every player must be outside in the garden.
    if (phase === "night" || outdoorAwake.length < 3) return false;
    const group = shuffle([...outdoorAwake]).slice(0, Math.min(outdoorAwake.length, 4));
    const [seeker, ...hiders] = group as [ResidentRow, ...ResidentRow[]];
    const out = await genEventDialogue(ctx, {
      participants: group,
      situation: `かくれんぼが始まった場面。鬼は${NAMES[seeker.id as ResidentId]}、隠れるのは${hiders.map((h) => NAMES[h.id as ResidentId]).join("と")}。「もういいかい」の掛け声と、隠れる前のわくわくした短い会話を2〜3行。`,
      phase,
      weather,
      fallback: {
        narration: `かくれんぼが始まった！${NAMES[seeker.id as ResidentId]}が鬼になって木のそばで数え始める。みんなは庭のあちこちに隠れた。`,
        lines: [
          { speaker: seeker.id, text: "いーち、にーい、さーん…もういいかい？" },
          { speaker: hiders[0]?.id ?? seeker.id, text: "まーだだよ！…しーっ、静かにしないと。" },
        ],
      },
    });
    newEvents.push(
      await addLog(db, "hideandseek", "かくれんぼ", out.narration, out.lines, group.map((r) => r.id)),
    );
    for (const r of group) { r.mood = clamp(r.mood + 4); await saveResident(db, r); }
    didEvent = true;
    return true;
  };

  // --- tag: everyone runs around the garden; fun, but tiring.
  const doTag = async () => {
    // A garden game: every runner must be outside in the garden.
    if (phase === "night" || outdoorAwake.length < 3) return false;
    const group = shuffle([...outdoorAwake]).slice(0, Math.min(outdoorAwake.length, 5));
    const oni = group[0] as ResidentRow;
    const out = await genEventDialogue(ctx, {
      participants: group,
      situation: `おにごっこが始まった場面。鬼は${NAMES[oni.id as ResidentId]}。追いかける声と逃げる声、笑い声いっぱいの賑やかな会話を3行ほど。`,
      phase,
      weather,
      fallback: {
        narration: `おにごっこが始まった！${NAMES[oni.id as ResidentId]}が鬼になって、みんなが庭を駆け回る。`,
        lines: [
          { speaker: oni.id, text: "待て待てー！今度こそ捕まえるぞー！" },
          { speaker: group[1]?.id ?? oni.id, text: "きゃー！こっち来ないでー！" },
          { speaker: group[2]?.id ?? oni.id, text: "あはは、速い速い！本気だね！" },
        ],
      },
    });
    newEvents.push(
      await addLog(db, "tag", "おにごっこ", out.narration, out.lines, group.map((r) => r.id)),
    );
    for (const r of group) {
      r.energy = clamp(r.energy - 9);
      r.mood = clamp(r.mood + 6);
      await saveResident(db, r);
    }
    didEvent = true;
    return true;
  };

  // --- farm care: a resident waters an unwatered plot (growing it a
  // stage) or harvests a ripe one into the pantry and replants.
  const doFarmCare = async () => {
    if (!buildUnlocked(buildStage, "farm")) return false;
    // The farm is in the garden: the carer must be outside.
    if (phase === "night" || outdoorAwake.length === 0) return false;
    const plots = await db.select().from(schema.farmPlots).orderBy(asc(schema.farmPlots.id));
    const ripe = plots.find((p) => p.stage >= 2);
    const thirsty = plots.find((p) => p.wateredKey !== opts.localDate);
    if (!ripe && !thirsty) return false;
    const carer = pick(outdoorAwake);
    if (ripe) {
      await pantryAdd(db, ripe.cropName, "crop");
      if (frontier && !kt.milestones.firstHarvest) {
        kt.milestones.firstHarvest = opts.localDate;
        ktDirty = true;
        newEvents.push(
          await writeKaitakuJournal(ctx, db, kt, opts.localDate, "畑の初収穫", `柵の中の畑で、${ripe.cropName}が初めて実った。`, phase, weather),
        );
      }
      const nextCrop = pick(CROP_KINDS);
      await db.update(schema.farmPlots)
        .set({ cropName: nextCrop, stage: 0, wateredKey: null })
        .where(eq(schema.farmPlots.id, ripe.id));
      const out = await genEventDialogue(ctx, {
        participants: [carer],
        situation: `畑で実った${ripe.cropName}を収穫した場面。立派に育った野菜への喜びと、今夜のごはんへの期待を短く1〜2行。`,
        phase,
        weather,
        fallback: {
          narration: `${NAMES[carer.id as ResidentId]}が畑の${ripe.cropName}を収穫した。ずっしり重い、立派な実りだ。`,
          lines: [{ speaker: carer.id, text: `${ripe.cropName}、こんなに大きくなった！今夜のごはんに使おう。` }],
        },
      });
      newEvents.push(await addLog(db, "farm", `収穫：${ripe.cropName}`, out.narration, out.lines, [carer.id]));
    } else if (thirsty) {
      const grows = thirsty.stage < 2;
      await db.update(schema.farmPlots)
        .set({ wateredKey: opts.localDate, ...(grows ? { stage: thirsty.stage + 1 } : {}) })
        .where(eq(schema.farmPlots.id, thirsty.id));
      const out = await genEventDialogue(ctx, {
        participants: [carer],
        situation: `畑の${thirsty.cropName}に水やりをした場面。じょうろで水をあげながら、芽の様子を眺める穏やかな独り言を1〜2行。`,
        phase,
        weather,
        fallback: {
          narration: `${NAMES[carer.id as ResidentId]}が畑の${thirsty.cropName}に水をあげた。土がしっとりと潤っていく。`,
          lines: [{ speaker: carer.id, text: `${thirsty.cropName}、今日も元気だね。大きくなーれ。` }],
        },
      });
      newEvents.push(await addLog(db, "farm", `畑の水やり：${thirsty.cropName}`, out.narration, out.lines, [carer.id]));
    }
    carer.mood = clamp(carer.mood + 3);
    await saveResident(db, carer);
    didEvent = true;
    return true;
  };

  // --- snowman: on a snow day, the residents build one in the corner.
  const doSnowman = async (forced = false) => {
    // Built in the garden: every builder must be outside.
    if ((weather !== "snow" && !forced) || snowmanBuilt || phase === "night" || outdoorAwake.length < 2) return false;
    const builders = shuffle([...outdoorAwake]).slice(0, 3);
    const out = await genEventDialogue(ctx, {
      participants: builders,
      situation: "雪が積もった庭で、みんなで雪だるまを作る場面。雪玉を転がして大きくして、目や腕を付けて完成を喜ぶ、賑やかな会話を2〜3行。",
      phase,
      weather,
      fallback: {
        narration: "雪の庭で雪だるま作りが始まった。大きな雪玉と小さな雪玉、最後に枝の腕を付けて完成！",
        lines: [
          { speaker: builders[0]?.id ?? "mozuku", text: "雪だるま作ろう！大きい玉、転がすの手伝って！" },
          { speaker: builders[1]?.id ?? "mitora", text: "目は炭、腕は枝だね。完成が楽しみ！" },
        ],
      },
    });
    newEvents.push(await addLog(db, "snowman", "雪だるま完成！", out.narration, out.lines, builders.map((r) => r.id)));
    snowmanBuilt = true;
    await addMemory(
      db, "snowman", "雪だるま完成！",
      out.lines[0]?.text ?? "雪の日に、みんなで雪だるまを作った。",
      [
        ...snapScene(builders.map((r, i) => ({ id: r.id, spot: "gate", state: "celebrate", dx: (i - 1) * 6, dy: 2 }))),
        { id: "snowman", x: 52, y: 88, state: "snowman" },
      ],
      weather, phase,
      { stage: gidOf(buildStage), location: "outdoor" },
    );
    for (const r of builders) { r.mood = clamp(r.mood + 8); await saveResident(db, r); }
    didEvent = true;
    return true;
  };

  // --- building: residents work on the current project — carrying
  // materials, hammering — and the garden grows. Progress per session
  // is bigger once the workbench exists. Completion celebrates.
  const doBuilding = async () => {
    // The building site is in the garden: every worker must be outside.
    if (buildStage >= activeProjects().length || phase === "night" || outdoorAwake.length === 0) return false;
    const project = activeProjects()[buildStage] as BuildProject;
    const workers = shuffle([...outdoorAwake]).slice(0, Math.min(outdoorAwake.length, 3));
    // 集中 (focus) and building skill make the work go a little faster.
    const focusBonus = workers.some((r) => hasStatusFx(misc, r.id, "focus")) ? 3 : 0;
    const skillBonus = Math.max(0, ...workers.map((r) => skillLevel(misc, r.id, "building")));
    let gain = 14 + Math.floor(Math.random() * 7) + (buildUnlocked(buildStage, "workbench") ? 6 : 0) + focusBonus + skillBonus;
    // 開拓編: frontier work burns materials. The session only gets as
    // far as the stock allows — with nothing usable in store there is
    // no work today, and the residents go gathering instead.
    let usedNote = "";
    if (frontier) {
      // めかぶ on the crew hauls the heavy stuff (a small push), the
      // lucky day and もづく's pulley add a little more.
      if (workers.some((r) => r.id === "mekabu")) gain += 2;
      if (fortuneOn("building")) gain += 3;
      if (kt.gadgets.includes("木の滑車")) gain += 1;
      const before = { ...kt.materials };
      gain = consumeForProgress(kt, buildStage, gain);
      if (gain <= 0) return false;
      ktDirty = true;
      const used = MATERIAL_KEYS.filter((m) => before[m] > kt.materials[m]).map(
        (m) => `${MATERIAL_META[m].label}${before[m] - kt.materials[m]}`,
      );
      usedNote = used.length > 0 ? `（${used.join("・")}を使った）` : "";
    }
    for (const w of workers) gainSkillXp(misc, w.id, "building");
    miscDirty = true;
    const calc = calcProgress(buildStage, buildProgress, gain);
    buildStage = calc.stage;
    buildProgress = calc.progress;
    const completed = calc.done[0];
    if (completed) {
      await celebrateCompletion(ctx, db, completed, workers, phase, weather, frontier ? kt : undefined, opts.localDate);
    } else {
      const w0 = workers[0] as ResidentRow;
      const w1 = workers[1];
      const workLine = (r: ResidentRow, carry: boolean): string => {
        if (carry) {
          if (r.id === "mekabu") return "よいしょ！材料運ぶの、ぼくに任せて！";
          if (r.id === "mozuku") return "よいしょー！材料運ぶの、もづくに任せてー！";
          if (r.id === "rakasha") return "よいしょ…材料、落とさないように運びますね。";
          if (r.id === "mitora") return "よいしょ！材料運び、探検みたいで楽しい！";
          return "…よいしょ。運ぶのも、作るのも、どちらも大事。";
        }
        if (r.id === "mekabu") return "トントン…形になってきたじゃん！";
        if (r.id === "mozuku") return "トントントン…形になってきたー！";
        return "トントン…形になってきましたね。";
      };
      const out = await genEventDialogue(ctx, {
        participants: workers,
        situation: `「${project.name}」を作る工事の場面。材料を運んだり、トントンと打ち付けたり、測ったり。完成までの進み具合は${buildProgress}%くらい。働く手応えと、完成したら何ができるかのワクワクを込めて、短い会話を2行ほど。`,
        phase,
        weather,
        fallback: {
          narration: `${workers.map((r) => NAMES[r.id as ResidentId]).join("と")}が${project.name}の工事をしている。進み具合は${buildProgress}%くらいだ。`,
          lines: [
            { speaker: w0.id, text: workLine(w0, true) },
            ...(w1 ? [{ speaker: w1.id, text: workLine(w1, false) }] : []),
          ],
        },
      });
      newEvents.push(
        await addLog(db, "building", `工事中：${project.name}（${buildProgress}%）`, `${out.narration}${usedNote}`, out.lines, workers.map((r) => r.id)),
      );
      for (const r of workers) {
        r.energy = clamp(r.energy - 4);
        r.mood = clamp(r.mood + 3);
        await saveResident(db, r);
      }
    }
    didEvent = true;
    return true;
  };

  // ================================================= 開拓編 activities
  // Logging, foraging, the cave and the smithy only exist on a frontier
  // land. Foraging and river fishing are the food loop that always
  // keeps turning (see the roll below), so the pantry — empty on
  // arrival — can never leave everyone starving.

  // --- 伐採: wood for the projects; the clearing opens up as it goes.
  // Before もづく makes the first axe it is 小枝集め: picking up fallen
  // twigs by hand — a little wood, and the clearing stays as it is.
  const doLogging = async () => {
    if (!frontier || phase === "night" || outdoorAwake.length === 0) return false;
    const pref = jobCrew.length > 0 ? outdoorAwake.filter((r) => jobCrew.includes(r.id)) : [];
    // A job's crew went out together （みんなで集めに行く), so the
    // whole crew works — no two-person cap, and the wood below
    // already scales with crew size. Autonomous rounds keep the
    // old one-or-two casting.
    const crew =
      pref.length > 0
        ? shuffle(pref)
        : shuffle([...outdoorAwake]).slice(0, Math.min(outdoorAwake.length, Math.random() < 0.5 ? 2 : 1));
    const tier = toolTier(kt, "axe");
    const mekabuIn = crew.some((r) => r.id === "mekabu");
    const extra = (mekabuIn ? 1 : 0) + (fortuneOn("logging") ? 1 : 0) + (kt.gadgets.includes("木のかご") ? 1 : 0);
    const names = crew.map((r) => NAMES[r.id as ResidentId]).join("と");
    if (tier === 0) {
      const wood = crew.reduce((sum) => sum + 1 + (Math.random() < 0.5 ? 1 : 0), 0) + extra;
      kt.materials.wood += wood;
      ktDirty = true;
      for (const w of crew) gainSkillXp(misc, w.id, "building");
      miscDirty = true;
      const out = await genEventDialogue(ctx, {
        participants: crew,
        situation: `開拓地にはまだ斧がないので、${names}が森のはずれで、地面に落ちている小枝や枯れ枝を手で拾い集めている場面。${mekabuIn ? "めかぶは両腕いっぱいに抱えて張り切っている。" : ""}木材（小枝）が${wood}ぶん集まった。「斧があればなぁ」「まずはここから」という素朴な手応えの短い会話を1〜2行。木を伐ったとは書かない。`,
        phase,
        weather,
        fallback: {
          narration: `${names}が森のはずれで小枝を拾い集めた。斧はまだないけれど、手で集めた小枝が木材${wood}ぶんになった。`,
          lines: [{ speaker: (crew[0] as ResidentRow).id, text: (crew[0] as ResidentRow).id === "mekabu" ? "小枝いっぱい！ぼく、まだまだ持てるよ！" : "小枝、こんなに集まったよ。斧ができるまでは、手でこつこつだね。" }],
        },
      });
      newEvents.push(await addLog(db, "logging", `小枝集め：🪵木材 +${wood}`, out.narration, out.lines, crew.map((r) => r.id)));
      for (const r of crew) {
        r.energy = clamp(r.energy - 2);
        r.mood = clamp(r.mood + 2);
        await saveResident(db, r);
      }
      didEvent = true;
      return true;
    }
    const per = tier >= 3 ? 6 + Math.floor(Math.random() * 3) : tier === 2 ? 4 + Math.floor(Math.random() * 2) : 2 + Math.floor(Math.random() * 2);
    const wood = per + (crew.length - 1) * (tier >= 2 ? 2 : 1) + extra;
    kt.materials.wood += wood;
    kt.cleared = Math.min(100, kt.cleared + 1 + tier);
    ktDirty = true;
    for (const w of crew) gainSkillXp(misc, w.id, "building");
    miscDirty = true;
    const axe = `${TOOL_TIER_LABEL[tier]}の斧`;
    const out = await genEventDialogue(ctx, {
      participants: crew,
      situation: `開拓地の森のはずれで、${names}が${axe}で木を伐っている場面。コーン、コーンという音、倒れる木、丸太を運ぶ手応え。${mekabuIn ? "力持ちのめかぶが丸太運びを張り切っている。" : ""}木材が${wood}本ぶん集まった。短い会話を1〜2行。`,
      phase,
      weather,
      fallback: {
        narration: `${names}が${axe}で木を伐った。木材が${wood}集まって、開拓地が少し広くなった。`,
        lines: [{ speaker: (crew[0] as ResidentRow).id, text: "コーン、コーン…たおれるよー！木材、また増えたね！" }],
      },
    });
    newEvents.push(await addLog(db, "logging", `伐採：🪵木材 +${wood}`, out.narration, out.lines, crew.map((r) => r.id)));
    for (const r of crew) {
      r.energy = clamp(r.energy - 4);
      r.mood = clamp(r.mood + 2);
      await saveResident(db, r);
    }
    didEvent = true;
    return true;
  };

  // --- 採集: nuts, mushrooms and wild greens straight into the pantry.
  // On a flood day without the log bridge the far bank is cut off and
  // only this side of the river can be searched.
  const doForage = async () => {
    if (!frontier || phase === "night" || outdoorAwake.length === 0) return false;
    // A job's crew went out together （みんなで集めに行く), so the
    // whole crew forages; autonomous rounds keep the lone forager.
    const crewF = jobCrew.length > 0 ? outdoorAwake.filter((r) => jobCrew.includes(r.id)) : [];
    const foragers: ResidentRow[] =
      crewF.length > 0 ? crewF : [outdoorAwake.find((r) => jobCrew.includes(r.id)) ?? pick(outdoorAwake)];
    const forager = foragers[0] as ResidentRow;
    const farCut = riverFlood && !buildUnlocked(buildStage, "bridge");
    let n = farCut ? 1 : 2 + (Math.random() < 0.4 ? 1 : 0);
    // Every extra pair of hands brings about one more find home.
    if (foragers.length > 1) n = Math.min(7, n + foragers.length - 1);
    if (weather === "snow") n = Math.max(1, n - 1);
    if (fortuneOn("forage")) n += 1;
    if (kt.gadgets.includes("枝と石の罠") && Math.random() < 0.3) n += 1;
    // Before the camp's fire, the haul leans on fruit and nuts that can
    // be eaten as they are (mostly the early list; now and then
    // something that has to wait for the fire).
    const early = !buildUnlocked(buildStage, "bonfire");
    const items = early
      ? Array.from({ length: n }, () => (Math.random() < 0.8 ? pick(EARLY_FORAGE) : pick(FORAGE_KINDS)))
      : shuffle([...FORAGE_KINDS]).slice(0, n);
    for (const it of items) await pantryAdd(db, it, "forage");
    const haulLabel = [...new Set(items)]
      .map((it) => {
        const c = items.filter((x) => x === it).length;
        return c > 1 ? `${it}×${c}` : it;
      })
      .join("・");
    for (const r of foragers) gainSkillXp(misc, r.id, "observing");
    miscDirty = true;
    const where = farCut ? "川のこちら側" : riverFlood ? "丸太橋を渡った対岸の森" : pick(["森のはずれ", "川向こうの斜面", "岩場の陰"]);
    const foragerNames = foragers.map((r) => NAMES[r.id as ResidentId]).join("と");
    const out = await genEventDialogue(ctx, {
      participants: foragers,
      situation:
        foragers.length > 1
          ? `${foragerNames}が${where}で、みんなで採集をしている場面。${haulLabel}を見つけて、それぞれのかごに入れた。${farCut ? "雨のあとで川が増水していて、対岸の採集場には渡れなかった。" : ""}にぎやかな短い会話を1〜2行。`
          : `${NAMES[forager.id as ResidentId]}が${where}で採集をしている場面。${haulLabel}を見つけてかごに入れた。${farCut ? "雨のあとで川が増水していて、対岸の採集場には渡れなかった。" : ""}その子らしい短い一言を1行。`,
      phase,
      weather,
      fallback: {
        narration:
          foragers.length > 1
            ? `${foragerNames}が${where}で${haulLabel}を採ってきた。${farCut ? "増水で対岸には渡れず、こちら側だけでの採集になった。" : ""}`
            : `${NAMES[forager.id as ResidentId]}が${where}で${haulLabel}を採ってきた。${farCut ? "増水で対岸には渡れず、こちら側だけでの採集になった。" : ""}`,
        lines: [{ speaker: forager.id, text: `${items[0]}、見つけた！今夜のごはんにしよう。` }],
      },
    });
    newEvents.push(await addLog(db, "forage", `採集：${haulLabel}`, out.narration, out.lines, foragers.map((r) => r.id)));
    for (const r of foragers) {
      r.mood = clamp(r.mood + 3);
      r.energy = clamp(r.energy - 2);
      await saveResident(db, r);
    }
    didEvent = true;
    return true;
  };

  // めかぶ's own reaction to a relic from the old divided world.
  const mekabuRelicReaction = async (relicName: string, finder?: ResidentRow) => {
    const mekabu = residentOf("mekabu");
    const cast = finder && finder.id !== "mekabu" ? [mekabu, finder] : [mekabu];
    const relic = RELICS.find((r) => r.name === relicName);
    const out = await genEventDialogue(ctx, {
      participants: cast,
      situation: `洞窟の奥から出てきた分割界の昔の遺物「${relicName}」（${relic?.desc ?? "古い機械のかけら"}）を見て、工具と分解が大好きなめかぶが目を輝かせて大喜びする場面。サングラスの奥でも分かるくらい興奮して、仕組みを想像したり分解したがったりする。めかぶの一人称は必ず「ぼく」。2行ほど。`,
      phase,
      weather,
      fallback: {
        narration: `「${relicName}」を見せられためかぶは、髪飾りのリングをパチッと光らせて飛び上がった。`,
        lines: [{ speaker: "mekabu", text: `うわーっ！これ、すっごい昔の機械じゃん！ぼく、中がどうなってるか見たい！分解していい！？` }],
      },
    });
    newEvents.push(await addLog(db, "relic", `めかぶ大喜び：${relicName}`, out.narration, out.lines, cast.map((r) => r.id)));
    mekabu.mood = clamp(mekabu.mood + 12);
    await saveResident(db, mekabu);
    kt.relicReact = kt.relicReact.filter((n) => n !== relicName);
    ktDirty = true;
  };

  // --- 洞窟探検: an outing to the cave and back (the explorers are
  // shown at the cave mouth while it lasts — nobody moves to another
  // map). How deep they get depends on torches (the camp's fire),
  // the pick's tier and the mine shaft.
  const doCave = async (forced = false) => {
    if (!frontier || phase === "night" || outdoorAwake.length === 0) return false;
    const caveScore = (r: ResidentRow) =>
      (jobCrew.includes(r.id) ? 4 : 0) + (r.id === "mitora" ? 2 : r.id === "mekabu" ? 1 : 0);
    const pool = [...outdoorAwake].sort((a, b) => caveScore(b) - caveScore(a) + (Math.random() - 0.5));
    // A job's crew went out together （みんなで集めに行く), so the
    // whole crew joins the cave party; autonomous rounds keep the
    // pair. If every crew member has since fallen asleep, the
    // usual pair finishes the work instead of stranding the job.
    const crewParty = jobCrew.length > 0 ? pool.filter((r) => jobCrew.includes(r.id)) : [];
    const party = crewParty.length > 0 ? crewParty : pool.slice(0, Math.min(pool.length, 2));
    const hands = Math.max(0, party.length - 2); // extra hands carry more stone home
    const pickT = toolTier(kt, "pick");
    // 素手: without a pick there is no digging — only stones picked up
    // around the cave mouth and the river bed, and a lump of clay.
    const byHand = pickT === 0;
    const depth = byHand ? 1 : caveDepthFor(kt, buildStage);
    const got: Partial<Record<MaterialKey, number>> = {};
    const add = (m: MaterialKey, n: number) => {
      if (n <= 0) return;
      got[m] = (got[m] ?? 0) + n;
      kt.materials[m] += n;
    };
    const stoneExtra = (party.some((r) => r.id === "mekabu") ? 1 : 0) + (fortuneOn("cave") ? 1 : 0);
    if (byHand) {
      add("stone", 1 + Math.floor(Math.random() * 2) + stoneExtra + hands);
      add("clay", Math.random() < 0.4 ? 1 : 0);
    } else {
      add("stone", 2 + Math.floor(Math.random() * 3) + (pickT - 1) + stoneExtra + hands);
      add("clay", Math.floor(Math.random() * 2) + 1);
    }
    if (depth >= 2) {
      add("copper", 1 + Math.floor(Math.random() * 2) + (pickT - 1));
      if (pickT >= 2) add("iron", 1 + Math.floor(Math.random() * 2));
    }
    if (depth >= 3) add("iron", 2 + Math.floor(Math.random() * 2));
    let relic: { name: string; desc: string } | null = null;
    let find: { name: string; kind: string } | null = null;
    if (depth >= 3) {
      const unseen = RELICS.filter((r) => !kt.relics.some((k) => k.name === r.name));
      if (unseen.length > 0 && (forced || Math.random() < 0.3)) relic = pick(unseen);
      else if (Math.random() < 0.3) find = Math.random() < 0.5 ? { name: pick(CAVE_GEMS), kind: "gem" } : { name: pick(CAVE_FOSSILS), kind: "fossil" };
    } else if (depth === 2 && Math.random() < 0.12) {
      find = Math.random() < 0.4 ? { name: pick(CAVE_GEMS), kind: "gem" } : { name: pick(CAVE_FOSSILS), kind: "fossil" };
    }
    const firstDepth = depth > kt.deepest;
    kt.deepest = Math.max(kt.deepest, depth);
    if (relic) kt.relics.push({ name: relic.name, desc: relic.desc, day: opts.localDate, by: (party[0] as ResidentRow).id });
    if (find) {
      kt.finds.push({ name: find.name, kind: find.kind, day: opts.localDate, by: (party[0] as ResidentRow).id });
      await itemBoxAdd(db, find.name, { foundBy: (party[0] as ResidentRow).id, foundWhere: "洞窟" });
    }
    ktDirty = true;
    for (const r of party) gainSkillXp(misc, r.id, "observing");
    miscDirty = true;
    const layer = CAVE_LAYER_LABEL[depth] ?? "入口";
    const haul = MATERIAL_KEYS.filter((m) => (got[m] ?? 0) > 0).map((m) => `${MATERIAL_META[m].label}${got[m]}`).join("・");
    const extra = relic
      ? `そして奥の遺物スポットで、分割界の昔の遺物「${relic.name}」（${relic.desc}）を掘り当てた！`
      : find
        ? `岩の割れ目から「${find.name}」も見つかった。`
        : "";
    const out = byHand ? await genEventDialogue(ctx, {
      participants: party,
      situation: `開拓地にはまだツルハシがないので、${party.map((r) => NAMES[r.id as ResidentId]).join("と")}が洞窟の入口あたりと川原で、手ごろな石を拾い集めてきた場面。${haul}を持ち帰った。掘ったとは書かない。「道具ができたら奥まで行こう」というワクワクを込めた短い会話を1〜2行。`,
      phase,
      weather,
      fallback: {
        narration: `${party.map((r) => NAMES[r.id as ResidentId]).join("と")}が洞窟の入口と川原で石を拾い集めて、${haul}を持ち帰った。ツルハシができたら、もっと奥へ行ける。`,
        lines: [{ speaker: (party[0] as ResidentRow).id, text: (party[0] as ResidentRow).id === "mekabu" ? "石、重いけどぼくに任せて！いっぱい運ぶよ！" : "手ごろな石、見つけた！道具ができたら、奥も探検しようね。" }],
      },
    }) : await genEventDialogue(ctx, {
      participants: party,
      situation: `${party.map((r) => NAMES[r.id as ResidentId]).join("と")}が開拓地の洞窟に探検に出かけて、${layer}${depth === 3 ? "（地底湖がしずかに光る最深部）" : depth === 2 ? "（松明に照らされた鉱脈層）" : "（ひんやりした入口あたり）"}まで行って戻ってきた場面。${TOOL_TIER_LABEL[pickT]}のツルハシで掘って、${haul}を持ち帰った。${extra}ドキドキとワクワクの短い会話を2行ほど。`,
      phase,
      weather,
      fallback: {
        narration: `${party.map((r) => NAMES[r.id as ResidentId]).join("と")}が洞窟の${layer}まで探検して、${haul}を持ち帰った。${extra}`,
        lines: [
          { speaker: (party[0] as ResidentRow).id, text: depth >= 3 ? "地底湖、きれいだった…！また行こうね！" : "ひんやりしてたー！石、いっぱい掘れたよ！" },
        ],
      },
    });
    newEvents.push(await addLog(db, "cave", byHand ? `石拾い（洞窟の入口）：${haul}` : `洞窟探検（${layer}）：${haul}${relic ? `・遺物「${relic.name}」` : find ? `・${find.name}` : ""}`, out.narration, out.lines, party.map((r) => r.id)));
    for (const r of party) {
      r.energy = clamp(r.energy - 6);
      r.mood = clamp(r.mood + 3);
      await saveResident(db, r);
    }
    if (firstDepth && depth >= 2) {
      kt.milestones[`depth${depth}`] = opts.localDate;
      newEvents.push(
        await writeKaitakuJournal(ctx, db, kt, opts.localDate, depth === 3 ? "洞窟の最深部へ" : "洞窟の鉱脈層へ", depth === 3 ? "鉄のツルハシと坑道のおかげで、地底湖のある最深部までたどり着いた。" : "松明を灯して、鉱石の光る鉱脈層まで進めた。", phase, weather),
      );
    }
    if (relic) {
      if (!kt.milestones.firstRelic) {
        kt.milestones.firstRelic = opts.localDate;
        newEvents.push(
          await writeKaitakuJournal(ctx, db, kt, opts.localDate, "初めての遺物", `洞窟の最深部で、分割界の昔の遺物「${relic.name}」が見つかった。`, phase, weather),
        );
      }
      const mekabuHere = !isAsleep("mekabu") && awake.some((r) => r.id === "mekabu") && awakeLocOf("mekabu") === "outdoor";
      if (mekabuHere) await mekabuRelicReaction(relic.name, party.find((r) => r.id !== "mekabu"));
      else kt.relicReact.push(relic.name);
    }
    didEvent = true;
    return true;
  };

  // --- 鍛冶: with the smithy built and the ore in store, a tool goes
  // up a tier (pick first — it opens the cave — then the axe, then the
  // rod). めかぶ and もづく love this job.
  const doSmithing = async () => {
    if (!frontier || phase === "night" || !buildUnlocked(buildStage, "smithy") || outdoorAwake.length === 0) return false;
    const target = (["pick", "axe", "rod"] as ToolKey[]).find((t) => {
      // Only a tool that exists can be reforged (the first stone ones
      // come from もづくの工作).
      if (!kt.made[t]) return false;
      const next = kt.tools[t] + 1;
      const cost = TOOL_UPGRADE_COST[next];
      return !!cost && MATERIAL_KEYS.every((m) => kt.materials[m] >= (cost[m] ?? 0));
    });
    if (!target) return false;
    const next = kt.tools[target] + 1;
    const cost = TOOL_UPGRADE_COST[next] as Partial<Record<MaterialKey, number>>;
    for (const m of MATERIAL_KEYS) kt.materials[m] -= cost[m] ?? 0;
    kt.tools[target] = next;
    ktDirty = true;
    const smith = outdoorAwake.find((r) => r.id === "mekabu") ?? outdoorAwake.find((r) => r.id === "mozuku") ?? pick(outdoorAwake);
    gainSkillXp(misc, smith.id, "building");
    miscDirty = true;
    const toolName = `${TOOL_TIER_LABEL[next]}の${TOOL_META[target].label}`;
    const out = await genEventDialogue(ctx, {
      participants: [smith],
      situation: `開拓地の鍛冶場で、${NAMES[smith.id as ResidentId]}が鉱石を溶かして叩き、${TOOL_META[target].label}を「${toolName}」に作り変えた場面。カン、カンという音と火花、できあがった道具を掲げる喜びを短く1〜2行。`,
      phase,
      weather,
      fallback: {
        narration: `${NAMES[smith.id as ResidentId]}が鍛冶場で${toolName}を打ち上げた。${target === "pick" ? "これで洞窟のもっと奥まで掘れる。" : target === "axe" ? "これで木がもっと速く伐れる。" : "これで川の魚ももっと釣れる。"}`,
        lines: [{ speaker: smith.id, text: smith.id === "mekabu" ? `できたー！${toolName}、ピカピカじゃん！ぼく天才かも！` : `カンカン…できたー！${toolName}だよ！` }],
      },
    });
    newEvents.push(await addLog(db, "smithing", `道具の進化：${toolName}`, out.narration, out.lines, [smith.id]));
    smith.mood = clamp(smith.mood + 6);
    smith.energy = clamp(smith.energy - 4);
    await saveResident(db, smith);
    newEvents.push(await writeKaitakuJournal(ctx, db, kt, opts.localDate, `${toolName}ができた`, `鍛冶場で${TOOL_META[target].label}が${TOOL_TIER_LABEL[next]}になった。`, phase, weather));
    didEvent = true;
    return true;
  };

  // --- 保存食: with the storehouse and its drying racks, fresh fish
  // and forage are dried / smoked into food that keeps through rainy
  // spells and winter.
  const doPreserve = async () => {
    if (!frontier || phase === "night" || !buildUnlocked(buildStage, "kitchen") || outdoorAwake.length === 0) return false;
    const rows = await db.select().from(schema.pantry);
    const fresh = rows.filter((r) => (r.kind === "fish" || r.kind === "forage") && r.qty >= 2);
    if (fresh.length === 0) return false;
    const row = pick(fresh);
    const n = Math.min(2, row.qty - 1);
    for (let i = 0; i < n; i++) await pantryTake(db, row.kind as PantryKind);
    const preservedName = row.kind === "fish" ? (Math.random() < 0.5 ? `${row.itemName}の干物` : `${row.itemName}の燻製`) : `干し${row.itemName}`;
    await pantryAdd(db, preservedName, "preserved", n);
    const maker = outdoorAwake.find((r) => r.id === "rakasha") ?? pick(outdoorAwake);
    gainSkillXp(misc, maker.id, "cooking");
    miscDirty = true;
    const out = await genEventDialogue(ctx, {
      participants: [maker],
      situation: `貯蔵庫の干し棚で、${NAMES[maker.id as ResidentId]}が${row.itemName}を${preservedName}にしている場面。雨続きの日や冬に備える安心感を込めて、短い一言を1行。`,
      phase,
      weather,
      fallback: {
        narration: `${NAMES[maker.id as ResidentId]}が干し棚に${row.itemName}を並べて、${preservedName}を${n}つ作った。これで雨続きでも安心。`,
        lines: [{ speaker: maker.id, text: "干しておけば、雨の日が続いても大丈夫ですね。" }],
      },
    });
    newEvents.push(await addLog(db, "preserve", `保存食づくり：${preservedName}×${n}`, out.narration, out.lines, [maker.id]));
    didEvent = true;
    return true;
  };

  // --- 枝の簡易小屋: before the camp, the residents put up a little
  // lean-to of twigs on their own (no design meeting — just a small
  // fix for wet nights). It keeps the rain off at night; it is no
  // tent. Once the camp stands, the hut's job is done (see the beat
  // before the roll) and it stays in the journal as a memory.
  const doHut = async () => {
    if (!frontier || phase === "night" || kt.hut || houseBuilt || buildUnlocked(buildStage, "bonfire") || outdoorAwake.length === 0) return false;
    if (kt.materials.wood < HUT_WOOD) return false;
    kt.materials.wood -= HUT_WOOD;
    kt.hut = opts.localDate;
    ktDirty = true;
    const others = shuffle(outdoorAwake.filter((r) => r.id !== "mekabu"));
    const mk = outdoorAwake.find((r) => r.id === "mekabu");
    const crew = [...(mk ? [mk] : []), ...others].slice(0, Math.min(outdoorAwake.length, 3));
    for (const r of crew) gainSkillXp(misc, r.id, "building");
    miscDirty = true;
    const names = crew.map((r) => NAMES[r.id as ResidentId]).join("と");
    const out = await genEventDialogue(ctx, {
      participants: crew,
      situation: `開拓地にはまだテントも焚き火もない。${weather === "sunny" ? "雨の夜にそなえて" : "雨に濡れる夜がつらいので"}、${names}が集めた小枝と葉っぱのついた枝を組んで、みんなが身を寄せて眠れるくらいの小さな簡易小屋を自分たちで作った場面。設計会議をするような本格的な工事ではなく、手づくりの間に合わせ。テントほど快適ではないけれど、屋根の下で眠れる安心感を込めて、短い会話を2行ほど。`,
      phase,
      weather,
      fallback: {
        narration: `${names}が小枝を組んで、葉っぱの屋根をのせた小さな簡易小屋を作った。すきま風は入るけれど、雨の夜でも屋根の下で眠れる。（🪵木材−${HUT_WOOD}）`,
        lines: [
          { speaker: (crew[0] as ResidentRow).id, text: (crew[0] as ResidentRow).id === "mekabu" ? "できたじゃん！ちっちゃいけど、ぼくたちの屋根だよ！" : "できた！ちっちゃいけど、これで雨の夜もしのげるね。" },
          ...(crew[1] ? [{ speaker: (crew[1] as ResidentRow).id, text: "みんなでぎゅっと入れば、きっとあったかいよ。" }] : []),
        ],
      },
    });
    newEvents.push(await addLog(db, "hut", "枝の簡易小屋ができた", `${out.narration}`, out.lines, crew.map((r) => r.id)));
    await addMemory(
      db, "kaitaku", "枝の簡易小屋",
      out.lines[0]?.text ?? "小枝で組んだ、はじめての屋根。",
      snapScene(crew.map((r, i) => ({ id: r.id, spot: "meadow", state: "happy", dx: (i - 1) * 6 }))),
      weather, phase,
      { stage: gidOf(buildStage), location: "outdoor" },
    );
    newEvents.push(await writeKaitakuJournal(ctx, db, kt, opts.localDate, "枝の小屋", `${names}が小枝で簡易小屋を組んだ。雨の夜は、ここで身を寄せ合って眠る。`, phase, weather));
    for (const r of crew) {
      r.mood = clamp(r.mood + 4);
      r.energy = clamp(r.energy - 3);
      await saveResident(db, r);
    }
    didEvent = true;
    return true;
  };

  // --- もづくの工作: the first stone tools on a new land (hands →
  // a makeshift tool → the smithy's upgrades later), and now and then
  // a ひらめき — a small makeshift gadget, or the spare parts of a
  // relic she has finished studying turned into material. The
  // workbench widens what she can make.
  const doCraft = async () => {
    if (!frontier || phase === "night") return false;
    const mozuku = outdoorAwake.find((r) => r.id === "mozuku");
    if (!mozuku) return false;
    const helper = outdoorAwake.find((r) => r.id === "mekabu");
    const cast = helper ? [mozuku, helper] : [mozuku];
    const benchOK = buildUnlocked(buildStage, "workbench");
    const unmade = (["rod", "axe", "pick"] as ToolKey[]).filter((t) => !kt.made[t]);
    if (unmade.length > 0) {
      const affordable = kt.materials.wood >= (FIRST_TOOL_COST.wood ?? 0) && kt.materials.stone >= (FIRST_TOOL_COST.stone ?? 0);
      if (!affordable) return false;
      // The hungry rod first, then the axe, then the pick.
      const t = unmade[0] as ToolKey;
      kt.materials.wood -= FIRST_TOOL_COST.wood ?? 0;
      kt.materials.stone -= FIRST_TOOL_COST.stone ?? 0;
      kt.made[t] = opts.localDate;
      kt.tools[t] = Math.max(1, kt.tools[t]);
      ktDirty = true;
      gainSkillXp(misc, mozuku.id, "building", 2);
      miscDirty = true;
      const label = `${TOOL_TIER_LABEL[kt.tools[t]]}の${TOOL_META[t].label}`;
      const how =
        t === "rod"
          ? "しなる枝に蔓の糸を結び、とがらせた小石の針をつけて"
          : t === "axe"
            ? "石を打ち欠いて刃にして、太い枝に蔓でぎゅっと縛りつけて"
            : "とがった石を太い枝に縛りつけて";
      const what =
        t === "rod" ? "これで手づかみじゃなく、ちゃんと釣りができる。" : t === "axe" ? "これで小枝拾いじゃなく、木が伐れる。" : "これで石を拾うだけじゃなく、洞窟を掘れる。";
      const out = await genEventDialogue(ctx, {
        participants: cast,
        situation: `ものづくりが大好きなもづくが、${how}、開拓地で最初の「${label}」を作った場面。${helper ? "道具好きのめかぶが横で目を輝かせて手伝う。" : ""}${what}手で集める日々から、道具の時代へ進んだワクワクを込めて、短い会話を2行ほど。`,
        phase,
        weather,
        fallback: {
          narration: `もづくが${how}、${label}を作った。${what}`,
          lines: [
            { speaker: "mozuku", text: `できたー！もづく特製、${label}だよー！` },
            ...(helper ? [{ speaker: "mekabu", text: "すっごい！ぼくにも使わせて！道具があると全然ちがうじゃん！" }] : []),
          ],
        },
      });
      newEvents.push(await addLog(db, "craft", `工作：${label}ができた`, out.narration, out.lines, cast.map((r) => r.id)));
      if (!kt.milestones.firstTool) {
        kt.milestones.firstTool = opts.localDate;
        newEvents.push(await writeKaitakuJournal(ctx, db, kt, opts.localDate, "はじめての道具", `もづくが、この土地で最初の道具「${label}」を作った。手で集めるだけの日々から、道具の時代へ。`, phase, weather));
      }
      if (unmade.length === 1 && !kt.milestones.allFirstTools) {
        kt.milestones.allFirstTools = opts.localDate;
        newEvents.push(await writeKaitakuJournal(ctx, db, kt, opts.localDate, "石の道具がそろった", "石の斧・石のツルハシ・石の釣り竿がそろった。もづくの工作から、ここまで来た。", phase, weather));
      }
      mozuku.mood = clamp(mozuku.mood + 6);
      mozuku.energy = clamp(mozuku.energy - 3);
      await saveResident(db, mozuku);
      didEvent = true;
      return true;
    }
    // ひらめき工作.
    const relic = benchOK ? kt.relics.find((r) => !kt.dismantled.includes(r.name)) : undefined;
    const gadget = GADGETS.find((g) => !kt.gadgets.includes(g.name) && (!g.needBench || benchOK));
    if (relic && (!gadget || Math.random() < 0.4)) {
      kt.dismantled.push(relic.name);
      kt.materials.copper += 1;
      kt.materials.iron += 1;
      ktDirty = true;
      gainSkillXp(misc, mozuku.id, "building");
      miscDirty = true;
      const out = await genEventDialogue(ctx, {
        participants: cast,
        situation: `作業台で、もづくが分割界の遺物「${relic.name}」の仕組みを調べ終わって、余った部品を外し、銅と鉄の素材にした場面（遺物そのものは図鑑の記録に残る）。${helper ? "分解好きのめかぶも大喜びで手伝う。めかぶの一人称は必ず「ぼく」。" : ""}短い会話を1〜2行。`,
        phase,
        weather,
        fallback: {
          narration: `もづくが「${relic.name}」の仕組みを調べ終えて、余った部品を外した。銅鉱石と鉄鉱石ひとつずつぶんの素材になった。`,
          lines: [{ speaker: "mozuku", text: "なるほどー、こうなってたんだ！あまった部品は、ありがたく素材にするね！" }],
        },
      });
      newEvents.push(await addLog(db, "craft", `分解：「${relic.name}」の部品を素材に（🟠+1・⚙️+1）`, out.narration, out.lines, cast.map((r) => r.id)));
      didEvent = true;
      return true;
    }
    if (!gadget || kt.materials.wood < 1) return false;
    kt.materials.wood -= 1;
    kt.gadgets.push(gadget.name);
    ktDirty = true;
    gainSkillXp(misc, mozuku.id, "building");
    miscDirty = true;
    const out = await genEventDialogue(ctx, {
      participants: cast,
      situation: `もづくが急にひらめいて、採集物や小枝、がらくたを組み合わせて間に合わせの「${gadget.name}」（${gadget.desc}）を作った場面。効果は小さいけれど、ひらめきが形になる楽しさを込めて、短い会話を1〜2行。`,
      phase,
      weather,
      fallback: {
        narration: `もづくがひらめいて、「${gadget.name}」を作った。${gadget.desc}。`,
        lines: [{ speaker: "mozuku", text: `ひらめいたー！${gadget.name}、ちょっとだけ便利になるはず！` }],
      },
    });
    newEvents.push(await addLog(db, "craft", `ひらめき工作：${gadget.name}`, out.narration, out.lines, cast.map((r) => r.id)));
    mozuku.mood = clamp(mozuku.mood + 4);
    await saveResident(db, mozuku);
    didEvent = true;
    return true;
  };

  // --- 繊維あつめ: the first step of the cloth chain, as its own
  // outing. せんせい asked for a 繊維を集める command, so gathering
  // fiber is a real work job like logging or foraging — the crew
  // goes out for the stems of tough grasses （からむし・麻） and the
  // fiber lands in the shared stock only when the work finishes.
  // (The cloth chain's own rounds still gather a little fiber
  // inside doWeave when the stock runs dry; this is the dedicated
  // trip, and the haul scales with the crew like the other jobs.)
  const doFiber = async () => {
    if (!frontier || phase === "night" || outdoorAwake.length === 0) return false;
    const crewF = jobCrew.length > 0 ? outdoorAwake.filter((r) => jobCrew.includes(r.id)) : [];
    const crew: ResidentRow[] =
      crewF.length > 0
        ? crewF
        : [outdoorAwake.find((r) => r.id === "rakasha") ?? pick(outdoorAwake)];
    // らかしゃ knows the good stems; she leads when she is along.
    const lead = crew.find((r) => r.id === "rakasha") ?? (crew[0] as ResidentRow);
    const ordered = [lead, ...crew.filter((r) => r.id !== lead.id)];
    const lucky = fortuneOn("weave");
    let n = 2 + (Math.random() < 0.4 ? 1 : 0) + (lucky ? 1 : 0);
    // Every extra pair of hands brings about one more bundle home.
    if (ordered.length > 1) n = Math.min(9, n + ordered.length - 1);
    kt.fiber += n;
    ktDirty = true;
    for (const w of ordered) gainSkillXp(misc, w.id, "observing");
    miscDirty = true;
    const names = ordered.map((r) => NAMES[r.id as ResidentId]).join("と");
    const out = await genEventDialogue(ctx, {
      participants: ordered,
      situation:
        ordered.length > 1
          ? `${names}が川べりや草原で、からむしや麻のような丈夫な草の茎を集めて、繊維をとっている場面。布を作るための最初の一歩。繊維が${n}ぶん集まった。短い会話を1〜2行。`
          : `${NAMES[lead.id as ResidentId]}が川べりや草原で、からむしや麻のような丈夫な草の茎を集めて、繊維をとっている場面。布を作るための最初の一歩。繊維が${n}ぶん集まった。短い一言を1行。`,
      phase,
      weather,
      fallback: {
        narration: `${names}が丈夫な草の茎を集めて、繊維をとった。布づくりの最初の一歩。`,
        lines: [
          {
            speaker: lead.id,
            text: lead.id === "rakasha" ? "この茎、ほぐすと丈夫な糸になりそうです…。" : "らかしゃー、この草、布になるんだって！",
          },
        ],
      },
    });
    newEvents.push(await addLog(db, "fiber", `繊維あつめ：🌾繊維 +${n}`, out.narration, out.lines, ordered.map((r) => r.id)));
    didEvent = true;
    return true;
  };

  // --- らかしゃの布づくり (with the workbench): plant fiber → thread
  // → cloth, one step per outing. Cloth becomes a blanket (a small
  // lift to sleep) for each resident in turn, then little cloth goods
  // for the item box (giftable). Spinning and weaving are らかしゃ's;
  // anyone outside can help gather the fiber.
  // Gather one outing's worth of plant fiber — the chain's first
  // step, shared by doWeave's fallback and a direct spin ask.
  const gatherFiberStep = async (gatherer: ResidentRow) => {
    const lucky = fortuneOn("weave");
    const n = 2 + (Math.random() < 0.4 ? 1 : 0) + (lucky ? 1 : 0);
    kt.fiber += n;
    ktDirty = true;
    gainSkillXp(misc, gatherer.id, "observing");
    miscDirty = true;
    const out = await genEventDialogue(ctx, {
      participants: [gatherer],
      situation: `${NAMES[gatherer.id as ResidentId]}が川べりや草原で、からむしや麻のような丈夫な草の茎を集めて、繊維をとっている場面。布を作るための最初の一歩。短い一言を1行。`,
      phase,
      weather,
      fallback: {
        narration: `${NAMES[gatherer.id as ResidentId]}が丈夫な草の茎を集めて、繊維をとった。布づくりの最初の一歩。`,
        lines: [{ speaker: gatherer.id, text: gatherer.id === "rakasha" ? "この茎、ほぐすと丈夫な糸になりそうです…。" : "らかしゃー、この草、布になるんだって！" }],
      },
    });
    newEvents.push(await addLog(db, "weave", `繊維あつめ：🌾繊維 +${n}`, out.narration, out.lines, [gatherer.id]));
    didEvent = true;
    return true;
  };

  // Spin fiber into thread — らかしゃ's own step of the chain.
  // Assumes fiber >= 2 and らかしゃ awake; shared by doWeave (the
  // chain's second step) and doSpin (a direct "make thread" ask).
  const spinThreadStep = async (rakasha: ResidentRow) => {
    const lucky = fortuneOn("weave");
    kt.fiber -= 2;
    let n = 1 + (lucky ? 1 : 0);
    let scrap = false;
    if (!kt.milestones.yarnScrap) {
      const row = await itemBoxTake(db, "毛糸の切れ端");
      if (row) {
        scrap = true;
        n += 1;
        kt.milestones.yarnScrap = opts.localDate;
      }
    }
    kt.thread += n;
    ktDirty = true;
    gainSkillXp(misc, rakasha.id, "cooking");
    miscDirty = true;
    const out = await genEventDialogue(ctx, {
      participants: [rakasha],
      situation: `らかしゃが、ほぐした繊維をよって、糸を紡いでいる場面。${scrap ? "持ち物箱にあった「毛糸の切れ端」もつないで使った。" : ""}おっとり丁寧に、くるくると。短い一言を1行。`,
      phase,
      weather,
      fallback: {
        narration: `らかしゃが繊維をよって、糸を紡いだ。${scrap ? "持ち物箱の毛糸の切れ端も、つないで糸にした。" : ""}`,
        lines: [{ speaker: "rakasha", text: "くるくる…ゆっくり紡げば、ちゃんと糸になりますね。" }],
      },
    });
    newEvents.push(await addLog(db, "weave", `糸紡ぎ：🧵糸 +${n}`, out.narration, out.lines, ["rakasha"]));
    didEvent = true;
    return true;
  };

  const doWeave = async () => {
    if (!frontier || phase === "night" || !buildUnlocked(buildStage, "workbench")) return false;
    const rakasha = awake.find((r) => r.id === "rakasha");
    if (kt.fiber < 2 || !rakasha) {
      if (outdoorAwake.length === 0) return false;
      const gatherer = outdoorAwake.find((r) => r.id === "rakasha") ?? pick(outdoorAwake);
      return gatherFiberStep(gatherer);
    }
    if (kt.thread < 2) {
      return spinThreadStep(rakasha);
    }
    kt.thread -= 2;
    const order = ["mekabu", "mozuku", "mitora", "nox", "rakasha"];
    const forWhom = order.find((id) => !kt.blankets.includes(id));
    let use: string;
    if (forWhom) {
      kt.blankets.push(forWhom);
      use = forWhom === "rakasha" ? "最後の一枚は、自分の毛布にした" : `${NAMES[forWhom as ResidentId]}の毛布にした`;
    } else {
      const good = CLOTH_GOODS[kt.cloth % CLOTH_GOODS.length] as string;
      await itemBoxAdd(db, good, { foundBy: "rakasha", foundWhere: "作業台" });
      use = `「${good}」に仕立てて、持ち物箱にしまった`;
    }
    kt.cloth += 1; // cloth woven on the frontier so far (each piece is put to use right away)
    ktDirty = true;
    gainSkillXp(misc, rakasha.id, "cooking");
    miscDirty = true;
    const mend = kt.cloth >= 2 && buildUnlocked(buildStage, "bonfire") && Math.random() < 0.3 ? "余った端切れで、テントのほつれも繕った。" : "";
    const out = await genEventDialogue(ctx, {
      participants: [rakasha],
      situation: `らかしゃが作業台のそばで、紡いだ糸を織って小さな布を一枚織り上げた場面。その布は${use}。${mend}${kt.cloth === 1 ? "開拓地で初めての布。「文明開化ですね」と少し誇らしげ。" : ""}丁寧で柔らかい口調で、短い一言を1行。`,
      phase,
      weather,
      fallback: {
        narration: `らかしゃが糸を織って、布を一枚織り上げた。その布は${use}。${mend}`,
        lines: [{ speaker: "rakasha", text: kt.cloth === 1 ? "布ができました…！ふふ、ちょっとした文明開化ですね。" : "ふかふかになりました。寒い夜も、これで少し安心です。" }],
      },
    });
    newEvents.push(await addLog(db, "weave", `布織り：${forWhom ? `${NAMES[forWhom as ResidentId]}の毛布` : "布小物"}`, out.narration, out.lines, ["rakasha"]));
    if (kt.cloth === 1 && !kt.milestones.firstCloth) {
      kt.milestones.firstCloth = opts.localDate;
      newEvents.push(await writeKaitakuJournal(ctx, db, kt, opts.localDate, "文明の節目：はじめての布", "草の繊維から糸を紡いで、初めての布を織った。毛布、繕いもの、小さな贈りもの。暮らしが少しやわらかくなる。", phase, weather));
    }
    if (kt.cloth === 1) {
      // The first cloth is also the moment the camp's shelter stops
      // being makeshift: the branch-and-leaf lean-to comes down and a
      // real cloth tent goes up (the adopted camp design, if the
      // design meeting settled one, is the tent they pitch). The
      // garden painting follows through the tick's tier repaint.
      const helper =
        outdoorAwake.find((r) => r.id !== "rakasha") ?? awake.find((r) => r.id !== "rakasha");
      const cast = helper ? [rakasha, helper] : [rakasha];
      const [stDesign] = await db.select().from(schema.worldState).limit(1);
      const campDesign = parseDesigns(stDesign?.buildDesigns)[String(gidOf(0))];
      const tentOut = await genEventDialogue(ctx, {
        participants: cast,
        situation:
          `初めての布が織れたので、みんなで枝と葉の仮ごしらえの寝床をほどいて、布のテントを張った場面。` +
          (campDesign
            ? `設計会議で決めた${NAMES[campDesign.proposer as ResidentId]}案『${campDesign.name}』（${campDesign.desc}）が、ついに形になった。`
            : "") +
          `風に布が小さくはためいて、野営地がぐっと住まいらしくなった。達成感のある短い会話を2行ほど。`,
        phase,
        weather,
        fallback: {
          narration: `初めての布が織れたその足で、みんなで枝と葉の仮ごしらえをほどいて、布のテントを張った。${campDesign ? `${NAMES[campDesign.proposer as ResidentId]}案『${campDesign.name}』が、ついに形になった。` : ""}風に布が小さくはためいて、野営地がぐっと「住まい」らしくなった。`,
          lines: [
            { speaker: "rakasha", text: "テント、張れました…！布があるって、こんなに安心なんですね。" },
            ...(helper
              ? [{ speaker: helper.id, text: "仮ごしらえとは大違いだね！今夜からぐっすりだー！" }]
              : []),
          ],
        },
      });
      newEvents.push(await addLog(db, "weave", "布テントが立った", tentOut.narration, tentOut.lines, cast.map((r) => r.id)));
    }
    rakasha.mood = clamp(rakasha.mood + 5);
    await saveResident(db, rakasha);
    didEvent = true;
    return true;
  };

  // --- 糸紡ぎだけ (a direct "make thread" ask — a world prompt or
  // debug force): spin thread NOW, not whichever step the chain
  // happens to sit on. Unlike doWeave this never stops at gathering
  // and never moves on to weaving cloth: if the fiber stock is
  // short, らかしゃ first gathers stems herself and then spins
  // with what she brought back, so the ask ends with thread in
  // hand (both steps file their own diary entries, as usual).
  const doSpin = async () => {
    if (!frontier || phase === "night" || !buildUnlocked(buildStage, "workbench")) return false;
    const rakasha = awake.find((r) => r.id === "rakasha");
    if (!rakasha) return false;
    if (kt.fiber < 2) await gatherFiberStep(rakasha);
    return spinThreadStep(rakasha);
  };

  // --- みとらの探検: beyond the cave — the deep woods, the river's
  // upper reaches, the far bank (once the log bridge stands) and the
  // hill with the big tree. Each place gives something different and
  // a little less than a dedicated outing; the cave keeps the ore and
  // the relics. みとら leads (others only now and then without her).
  const doExplore = async (forced = false) => {
    if (!frontier || phase === "night" || outdoorAwake.length === 0) return false;
    const leader =
      outdoorAwake.find((r) => r.id === "mitora" && jobCrew.includes(r.id)) ??
      outdoorAwake.find((r) => jobCrew.includes(r.id)) ??
      outdoorAwake.find((r) => r.id === "mitora") ??
      (forced || Math.random() < 0.35 ? pick(outdoorAwake) : undefined);
    if (!leader) return false;
    const mates = outdoorAwake.filter((r) => r.id !== leader.id);
    const crewMates = mates.filter((r) => jobCrew.includes(r.id));
    const party =
      jobCrew.length > 0
        ? [leader, ...crewMates]
        : [leader, ...(mates.length > 0 && Math.random() < 0.5 ? [pick(mates)] : [])];
    const places: ExploreKey[] = [
      "forest",
      "hill",
      ...(riverFlood ? [] : (["upstream"] as ExploreKey[])),
      ...(buildUnlocked(buildStage, "bridge") ? (["farshore"] as ExploreKey[]) : []),
    ];
    const fresh = places.filter((p) => !kt.explored.includes(p));
    const place: ExploreKey = fresh.length > 0 && Math.random() < 0.6 ? pick(fresh) : pick(places);
    const lucky = fortuneOn("explore");
    const P = EXPLORE_PLACES[place];
    let haul = "";
    let scene = "";
    if (place === "forest") {
      const rare = pick(FOREST_RARE);
      await pantryAdd(db, rare, "forage");
      const wood = 1 + Math.floor(Math.random() * 2) + (lucky ? 1 : 0);
      kt.materials.wood += wood;
      haul = `${rare}・🪵木材${wood}（倒木）`;
      scene = `めずらしい「${rare}」を見つけ、倒れた古木から木材も少し持ち帰った。`;
    } else if (place === "upstream") {
      if (Math.random() < 0.45 + (lucky ? 0.25 : 0)) {
        const fish = pick(UPSTREAM_FISH);
        await pantryAdd(db, fish, "fish");
        haul = fish;
        scene = `小さな滝のそばの淵で、下流にはいない「${fish}」をつかまえた。`;
      } else {
        haul = "小さな滝";
        scene = "上流で、白いしぶきをあげる小さな滝を見つけた。";
      }
    } else if (place === "farshore") {
      const n = 1 + (lucky ? 1 : 0);
      const items = shuffle([...FARSHORE_FORAGE]).slice(0, n);
      for (const it of items) await pantryAdd(db, it, "forage");
      haul = items.join("・");
      scene = `丸太橋を渡った対岸で、こちら側にはない${items.join("と")}を見つけた。`;
    } else {
      const starry = phase === "evening" && weather === "sunny";
      const cname = starry ? CONSTELLATION_NAMES.find((n) => !misc.constellations.some((c) => c.name === n)) : undefined;
      if (cname) {
        misc.constellations.push({ name: cname, by: leader.id, day: opts.localDate, note: "丘の大木から見つけた" });
        miscDirty = true;
        haul = `星座ノート「${cname}」`;
        scene = `丘の大木の根元から夕暮れの空を見上げて、新しい星座「${cname}」を見つけた。`;
      } else {
        haul = "開拓地の眺め";
        scene = "丘の大木にのぼって、開拓地と川と森をぐるりと見渡した。";
      }
    }
    const firstVisit = !kt.explored.includes(place);
    if (firstVisit) kt.explored.push(place);
    ktDirty = true;
    for (const r of party) gainSkillXp(misc, r.id, "observing");
    miscDirty = true;
    const names = party.map((r) => NAMES[r.id as ResidentId]).join("と");
    const out = await genEventDialogue(ctx, {
      participants: party,
      situation: `${names}が開拓地の${P.name}（${P.desc}）へ探検に出かけて戻ってきた場面。${scene}${firstVisit ? "ここへ来たのは初めて。" : ""}新しい場所を知るワクワクを込めて、短い会話を1〜2行。`,
      phase,
      weather,
      fallback: {
        narration: `${names}が${P.name}へ探検に出かけた。${scene}`,
        lines: [{ speaker: leader.id, text: leader.id === "mitora" ? `${P.name}、すっごかった！地図に書き足さなきゃ！` : `${P.name}まで行ってきたよ！また行こうね。` }],
      },
    });
    newEvents.push(await addLog(db, "explore", `探検（${P.name}）：${haul}`, out.narration, out.lines, party.map((r) => r.id)));
    if (firstVisit) {
      newEvents.push(await writeKaitakuJournal(ctx, db, kt, opts.localDate, `探検：${P.name}へ`, `${names}が初めて${P.name}まで行った。${scene}`, phase, weather));
    }
    for (const r of party) {
      r.energy = clamp(r.energy - 5);
      r.mood = clamp(r.mood + (place === "hill" ? 6 : 4));
      await saveResident(db, r);
    }
    didEvent = true;
    return true;
  };

  // --- ノクスの占い: in the morning ノクス reads the day and names one
  // lucky activity from what can be done right now. That activity gets
  // a small bonus for the day only (see fortuneOn). The other
  // activities run exactly as usual — the luck is a nudge, not a plan.
  const doFortune = async (forced = false) => {
    if (!frontier || phase === "night") return false;
    if (!forced && (phase !== "morning" || (kt.fortune && kt.fortune.day === opts.localDate))) return false;
    if (isAsleep("nox")) return false;
    const options: { act: string; label: string }[] = [
      { act: "forage", label: "採集" },
      { act: "fishing", label: toolTier(kt, "rod") === 0 ? "手づかみ" : "釣り" },
      { act: "logging", label: toolTier(kt, "axe") === 0 ? "小枝集め" : "伐採" },
      { act: "cave", label: toolTier(kt, "pick") === 0 ? "石拾い" : "洞窟探検" },
      { act: "explore", label: "探検" },
      ...(buildStage < KAITAKU_PROJECTS.length && materialShortfall(kt, buildStage).length === 0
        ? [{ act: "building", label: "工事" }]
        : []),
      ...(buildUnlocked(buildStage, "workbench") ? [{ act: "weave", label: "布づくり" }] : []),
    ];
    const f = forced
      ? pick(options)
      : (options[hashStr(`${opts.localDate}|fortune|${kt.cycle}`) % options.length] as { act: string; label: string });
    kt.fortune = { day: opts.localDate, act: f.act, label: f.label, by: "nox" };
    ktDirty = true;
    const nox = residentOf("nox");
    const out = await genEventDialogue(ctx, {
      participants: [nox],
      situation: `朝。占いが得意なノクスが、小石や木の葉を並べて（あるいは朝露の映り方を見て）今日一日を占い、「今日は${f.label}が吉」と告げる場面。ノクスらしい「どちらも」の均衡の視点で、静かで短く独特な言い回しの1〜2行。大げさな予言にはしない。`,
      phase,
      weather,
      fallback: {
        narration: `朝、ノクスが小石を並べて今日を占った。今日は「${f.label}」が吉らしい。`,
        lines: [{ speaker: "nox", text: `…今日は、${f.label}が吉。吉の日も、そうでない日も、どちらも良い日。` }],
      },
    });
    newEvents.push(await addLog(db, "fortune", `ノクスの占い：今日は「${f.label}」が吉`, out.narration, out.lines, ["nox"]));
    // The morning digest carries it too (yesterday's digest is what the
    // morning shows; the note is added once).
    const lastDigest = misc.digests[misc.digests.length - 1];
    if (lastDigest && lastDigest.day === prevDateStr(opts.localDate) && !lastDigest.body.includes("ノクスの占い")) {
      lastDigest.body = `${lastDigest.body}（今朝のノクスの占い：今日は「${f.label}」が吉）`;
      miscDirty = true;
    }
    return true;
  };

  // --- 川の機嫌: the morning the river is up, say so once.
  if (frontier && riverFlood && phase !== "night" && kt.floodLogDay !== opts.localDate) {
    kt.floodLogDay = opts.localDate;
    ktDirty = true;
    const bridge = buildUnlocked(buildStage, "bridge");
    newEvents.push(
      await addLog(
        db, "river", "川が増水している",
        bridge
          ? "昨日の雨で川が増水している。魚は豊漁の気配。丸太橋があるので、対岸の採集場にもいつも通り渡れる。"
          : "昨日の雨で川が増水している。魚は豊漁の気配だけれど、橋がないので今日は対岸の採集場に渡れない。",
        [], [],
      ),
    );
  }

  // --- 畑荒らし: while the field's fence is still going up, a wild
  // boar now and then raids the tilled rows (setting the work back a
  // little). Once 「畑と柵」 is finished, it never happens again.
  if (frontier && phase !== "night" && kt.boarDay !== opts.localDate && outdoorAwake.length > 0) {
    const fieldIdx = KAITAKU_PROJECTS.findIndex((p) => p.key === "field");
    if (buildStage === fieldIdx && (buildProgress >= 40 || opts.forceKind === "boar")) {
      kt.boarDay = opts.localDate;
      ktDirty = true;
      if (opts.forceKind === "boar" || Math.random() < 0.35) {
        const lost = Math.min(buildProgress, 6 + Math.floor(Math.random() * 5));
        buildProgress -= lost;
        const witnesses = shuffle([...outdoorAwake]).slice(0, 2);
        const out = await genEventDialogue(ctx, {
          participants: witnesses,
          situation: `柵がまだ完成していない開拓地の畑に、夜のうちにイノシシが入って畝を掘り返していった。朝それを見つけた場面。がっかりしつつも「柵を早く完成させよう」と前を向く、短い会話を2行。`,
          phase,
          weather,
          fallback: {
            narration: `柵の途切れたところからイノシシが入り込んで、畑の畝を掘り返していった。工事が少し後戻りした（−${lost}%）。`,
            lines: [{ speaker: (witnesses[0] as ResidentRow).id, text: "あーっ、畑がぐちゃぐちゃ…！柵、早く完成させなきゃ！" }],
          },
        });
        newEvents.push(await addLog(db, "boar", "イノシシが畑を荒らした", out.narration, out.lines, witnesses.map((r) => r.id)));
        for (const r of witnesses) {
          r.mood = clamp(r.mood - 4);
          await saveResident(db, r);
        }
      }
    }
  }

  // --- a relic めかぶ hasn't seen yet: shown to him the next time he
  // is up and outside.
  if (frontier && phase !== "night" && kt.relicReact.length > 0 && awake.some((r) => r.id === "mekabu") && awakeLocOf("mekabu") === "outdoor") {
    await mekabuRelicReaction(kt.relicReact[0] as string);
  }

  // --- companion visit: a partner （くろねこ / つくろボット) shows up
  // and stays near its resident for a while. Not a resident: no stats,
  // no sleep rolls — just company.
  const doCompanionVisit = async (forcedKind?: CompanionKind) => {
    if (phase === "night" || visitorActive) return false;
    const kind: CompanionKind = forcedKind ?? (Math.random() < 0.5 ? "cat" : "bot");
    const comp = COMPANIONS[kind];
    if (isAsleep(comp.owner) || nappingNow.includes(comp.owner)) return false;
    misc.visitorKind = kind;
    misc.visitorUntil = now.getTime() + VISIT_MINUTES * 60_000;
    misc.visitorPlayed = false;
    miscDirty = true;
    visitorActive = kind;
    const arrivalFriend = awake.find(
      (r) => r.id !== comp.owner && awakeLocOf(r.id) === awakeLocOf(comp.owner),
    );
    newEvents.push(
      await logCompanionArrival(ctx, db, kind, residents, phase, weather, arrivalFriend?.id ?? ""),
    );
    const owner = residentOf(comp.owner);
    owner.mood = clamp(owner.mood + 6);
    owner.bond = clamp(owner.bond + 2);
    await saveResident(db, owner);
    didEvent = true;
    return true;
  };

  // While a companion is visiting, one small play moment: a chase
  // around the garden, or a quiet rest side by side.
  const doCompanionPlay = async () => {
    if (!visitorActive) return false;
    const kind = visitorActive;
    const comp = COMPANIONS[kind];
    if (isAsleep(comp.owner) || nappingNow.includes(comp.owner)) return false;
    misc.visitorPlayed = true;
    miscDirty = true;
    const owner = residentOf(comp.owner);
    // The playmate joins in the owner's own scene only — a resident
    // standing somewhere else never appears in the chase.
    const friend = awake.find((r) => r.id !== comp.owner && awakeLocOf(r.id) === awakeLocOf(comp.owner));
    const chase = Math.random() < 0.55;
    const fb = COMPANION_PLAY_FALLBACKS[kind];
    const cast = friend ? [owner, friend] : [owner];
    const out = await genEventDialogue(ctx, {
      participants: cast,
      situation: chase
        ? kind === "cat"
          ? `相棒の黒猫くろねこと、めかぶが庭で追いかけっこをしている場面。くろねこは言葉を話さない。めかぶが走り回って笑う、元気な短い会話を1〜2行。`
          : `相棒の修理ロボット、つくろボットがカタカタと走り回って、もづくと追いかけっこをしている場面。つくろボットは言葉を話さない。もづくが笑いながら追いかける、短い会話を1〜2行。`
        : kind === "cat"
          ? `めかぶが木の下で、相棒の黒猫くろねこと並んでひと休みしている場面。くろねこは言葉を話さない。穏やかで眠くなるような、短い一言を1行。`
          : `もづくが、相棒の修理ロボットつくろボットの隣でひと休みしている場面。つくろボットは言葉を話さない。穏やかで眠くなるような、短い一言を1行。`,
      phase,
      weather,
      fallback: {
        narration: chase
          ? `${NAMES[comp.owner as ResidentId]}と${comp.name}が、庭を元気に追いかけっこしている。`
          : `${NAMES[comp.owner as ResidentId]}が${comp.name}の隣で、のんびりひと休みしている。`,
        lines: [{ speaker: comp.owner, text: chase ? fb.chase : fb.rest }],
      },
    });
    newEvents.push(
      await addLog(db, "companion", chase ? `${comp.name}と追いかけっこ` : `${comp.name}とひと休み`, out.narration, out.lines, cast.map((r) => r.id)),
    );
    owner.mood = clamp(owner.mood + 5);
    owner.energy = clamp(owner.energy + (chase ? -4 : 4));
    await saveResident(db, owner);
    didEvent = true;
    return true;
  };

  // --- afternoon nap: one or two residents doze off for a while in
  // the early afternoon (a separate, shorter rest than the night's
  // sleep — they wake on their own when the timer runs out). Wet days
  // move the nap under a roof / the eaves instead of the open lawn.
  const doNap = async (forced = false) => {
    if (phase === "night") return false;
    // A sleepy gift (hot milk, herbal tea) invites its drinker to a
    // nap outside the usual early-afternoon window too.
    const sleepyGuests =
      !forced && misc.napDay !== opts.localDate && opts.localHour >= 11 && opts.localHour < 17
        ? awake.filter((r) => misc.fx[r.id]?.sleepyNap)
        : [];
    if (!forced && sleepyGuests.length === 0 && (phase !== "day" || opts.localHour < 13 || opts.localHour >= 16 || misc.napDay === opts.localDate)) return false;
    const candidates = sleepyGuests.length > 0 ? sleepyGuests : awake.filter((r) => r.energy < 88);
    if (candidates.length === 0) return false;
    // Nappers who share a scene nap together in the narration: the
    // group forms around the sleepiest candidate's location, so a
    // tent nap and a garden nap never merge into one entry.
    const lead = [...candidates].sort((a, b) => a.energy - b.energy)[0] as ResidentRow;
    const leadLoc = awakeLocOf(lead.id);
    const pool = candidates.filter((r) => awakeLocOf(r.id) === leadLoc);
    const nappers = shuffle([...pool])
      .sort((a, b) => a.energy - b.energy)
      .slice(0, Math.random() < 0.45 ? Math.min(2, pool.length) : 1);
    misc.napDay = opts.localDate;
    misc.napIds = nappers.map((r) => r.id);
    misc.napUntil = now.getTime() + 25 * 60_000;
    miscDirty = true;
    // The sleepy-drink invitation is spent once the nap happens.
    for (const r of nappers) {
      if (misc.fx[r.id]?.sleepyNap) misc.fx[r.id] = { ...misc.fx[r.id], sleepyNap: false };
    }
    nappingNow = misc.napIds;
    const wet = weather !== "sunny";
    const deckReady = buildUnlocked(buildStage, "deck");
    const place =
      leadLoc === "tent"
        ? "テントの中"
        : leadLoc === "indoor"
          ? "家の中の静かな隅"
          : wet
            ? houseBuilt
              ? "家の中の静かな隅"
              : "大きな木の下の雨の当たらない場所"
            : deckReady
              ? "布団デッキ"
              : "大きな木の下";
    const out = await genEventDialogue(ctx, {
      participants: nappers,
      situation: `午後のひととき、${nappers.map((r) => NAMES[r.id as ResidentId]).join("と")}が${place}で短いお昼寝を始める場面。眠そうな短い一言を1人1行ずつ。夜の就寝とは別の、小さなうたた寝。`,
      phase,
      weather,
      fallback: {
        narration: `午後の光の中で、${nappers.map((r) => NAMES[r.id as ResidentId]).join("と")}が${place}でごろんと横になった。短いお昼寝の時間だ。`,
        lines: nappers.map((r) => ({ speaker: r.id, text: NAP_FALLBACKS[r.id as ResidentId] })),
      },
    });
    newEvents.push(await addLog(db, "nap", "お昼寝の時間", out.narration, out.lines, nappers.map((r) => r.id)));
    for (const r of nappers) {
      r.energy = clamp(r.energy + 7);
      r.mood = clamp(r.mood + 3);
      await saveResident(db, r);
    }
    didEvent = true;
    return true;
  };

  // --- puddle play: while rain puddles are still on the ground, a
  // resident stops to look at the sky reflected in one, or hops in.
  const doPuddle = async (forced = false) => {
    // Puddles are in the garden: the watchers must be outside.
    if (phase === "night" || outdoorAwake.length === 0) return false;
    if (!forced && misc.puddleUntil <= now.getTime()) return false;
    if (forced) {
      misc.puddleUntil = now.getTime() + 90 * 60_000;
      miscDirty = true;
    }
    misc.puddleFiredAt = now.getTime();
    miscDirty = true;
    const watchers = shuffle([...outdoorAwake]).slice(0, Math.random() < 0.5 ? 2 : 1);
    const lead = watchers[0] as ResidentRow;
    const hop = Math.random() < 0.4;
    const out = await genEventDialogue(ctx, {
      participants: watchers,
      situation: hop
        ? `雨上がりの庭に残った水たまりで、${NAMES[lead.id as ResidentId]}が小さく跳ねて遊ぶ場面。水しぶきと笑い声の、短い一言を1〜2行。`
        : `雨上がりの庭に残った水たまりに、空が映っている場面。${NAMES[lead.id as ResidentId]}が足を止めて眺める、静かで嬉しい一言を1〜2行。`,
      phase,
      weather,
      fallback: {
        narration: hop
          ? `雨上がりの水たまりで、${NAMES[lead.id as ResidentId]}がぴょんと跳ねた。小さな水しぶきが、陽の光できらきら光る。`
          : `雨上がりの水たまりに、青い空が映っていた。${NAMES[lead.id as ResidentId]}がしばらく眺めていた。`,
        lines: watchers.map((r) => ({ speaker: r.id, text: PUDDLE_FALLBACKS[r.id as ResidentId] })),
      },
    });
    newEvents.push(await addLog(db, "puddle", hop ? "水たまりジャンプ" : "水たまりの空", out.narration, out.lines, watchers.map((r) => r.id)));
    for (const r of watchers) { r.mood = clamp(r.mood + 4); await saveResident(db, r); }
    didEvent = true;
    return true;
  };

  // --- pickups: on their rounds a resident finds something and
  // brings it back to the item box. What they find leans on their
  // personality (with the occasional off-type surprise).
  const doPickup = async () => {
    if (phase === "night" || awake.length === 0) return false;
    const finder = pick(awake);
    const itemName =
      Math.random() < 0.18
        ? pick(PICKUP_OFFTYPE)
        : pick(PICKUP_POOLS[finder.id as ResidentId]);
    const where = placeName(awakeLocOf(finder.id));
    await itemBoxAdd(db, itemName, { foundBy: finder.id, foundWhere: where });
    const book = misc.pickupBook[itemName] ?? { count: 0, finders: [], firstDay: opts.localDate };
    book.count += 1;
    if (!book.finders.includes(finder.id)) book.finders.push(finder.id);
    misc.pickupBook[itemName] = book;
    gainSkillXp(misc, finder.id, "observing");
    miscDirty = true;
    if (FURNISH_KEYWORDS.some((k) => itemName.includes(k))) {
      const which = buildUnlocked(buildStage, "house") ? "house" : buildUnlocked(buildStage, "bonfire") ? "tent" : null;
      if (which) {
        const cur = furnishLevelFor(misc, buildStage, which);
        if (cur < FURNISH_MAX) {
          misc.furnish[which] = cur + 1;
          await markInteriorPending(db, `${which}-${cur + 1}`);
        }
      }
    }
    const out = await genEventDialogue(ctx, {
      participants: [finder],
      situation: `${where}を歩いていた${NAMES[finder.id as ResidentId]}が、「${itemName}」を見つけて拾ってきた場面。性格らしい短い一言を1行。拾ったものは持ち物箱に入る。`,
      phase,
      weather,
      fallback: {
        narration: `${NAMES[finder.id as ResidentId]}が${where}で${itemName}を見つけて、持ち物箱にしまってきた。`,
        lines: [{ speaker: finder.id, text: `見て見て、${itemName}、拾っちゃった。持ち物箱に入れとくね。` }],
      },
    });
    newEvents.push(await addLog(db, "pickup", `${NAMES[finder.id as ResidentId]}が${itemName}を拾ってきた`, out.narration, out.lines, [finder.id]));
    didEvent = true;
    return true;
  };

  // --- peer gifts: a resident gives another resident something
  // from the item box — chosen by the recipient's tastes and the
  // pair's affinity, with the occasional miss (a disliked item) that
  // lands awkward. The recipient is judged by the same likes /
  // dislikes / associations as a user gift; bond （なつき度） is
  // user-only and never moves here.
  const doPeerGift = async () => {
    if (phase === "night") return false;
    if (misc.peerGiftDay === opts.localDate && misc.peerGiftCount >= 2) return false;
    const group = pickLocGroup(2);
    if (!group) return false;
    const boxRows = await db.select().from(schema.itemBox);
    const stock = boxRows.filter((r) => r.qty > 0);
    if (stock.length === 0) return false;
    const bday = birthdayOf(opts.localDate);
    const recipient =
      (bday && group.members.find((m) => m.id === bday)) || pick(group.members);
    const giver = pick(group.members.filter((m) => m.id !== recipient.id));
    if (!giver) return false;
    const rid = recipient.id as ResidentId;
    const favStock = stock.filter((r) => FAVORITE_KEYWORDS[rid].some((k) => r.itemName.includes(k)));
    const missStock = stock.filter((r) => dislikeFloorOf(r.itemName, rid) !== null);
    let chosen: ItemBoxRow;
    if (missStock.length > 0 && Math.random() < 0.15) {
      chosen = pick(missStock);
    } else if (favStock.length > 0 && Math.random() < 0.7) {
      chosen = pick(favStock);
    } else {
      chosen = pick(stock);
    }
    const taken = await itemBoxTake(db, chosen.itemName);
    if (!taken) return false;
    if (misc.peerGiftDay !== opts.localDate) {
      misc.peerGiftDay = opts.localDate;
      misc.peerGiftCount = 0;
    }
    misc.peerGiftCount += 1;
    miscDirty = true;
    const dislikedPeer = dislikeFloorOf(chosen.itemName, rid) !== null;
    const favPeer = FAVORITE_KEYWORDS[rid].some((k) => chosen.itemName.includes(k));
    recipient.mood = clamp(recipient.mood + (dislikedPeer ? -8 : favPeer ? 12 : 6));
    giver.mood = clamp(giver.mood + (dislikedPeer ? -2 : 3));
    await saveResident(db, recipient);
    await saveResident(db, giver);
    await bumpAffinity(db, giver.id, recipient.id, dislikedPeer ? -3 : favPeer ? 6 : 3);
    if (dislikedPeer) grantStatusFx(misc, recipient.id, "sulky", 3, chosen.itemName);
    const provenance = taken.foundBy
      ? `${NAMES[taken.foundBy as ResidentId] ?? taken.foundBy}が拾ってきたもの`
      : "持ち物箱にあったもの";
    const reasonNote = dislikedPeer
      ? `審査メモ: ${dislikeFloorOf(chosen.itemName, rid)}。`
      : favPeer
        ? `審査メモ: ${NAMES[rid]}の好みに合うものだった。`
        : bday === recipient.id
          ? "審査メモ: 誕生日のお祝いに選ばれた。"
          : "審査メモ: 仲良しへのささやかな贈り物。";
    const out = await genEventDialogue(ctx, {
      participants: [giver, recipient],
      situation: `${NAMES[giver.id as ResidentId]}が、持ち物箱にあった「${chosen.itemName}」（${provenance}）を${NAMES[rid]}にプレゼントする場面。${dislikedPeer ? "でもそれは相手の苦手なもので、受け取った子は少ししょんぼりしてしまい、空気が小さく気まずくなる。" : favPeer ? "相手の好みにぴったりの贈り物で、受け取った子は大喜び。" : "受け取った子は嬉しそう。"}渡す一言と受け取る一言を1行ずつ、短く。`,
      phase,
      weather,
      affinityNote: affinityNote(giver.id, recipient.id),
      fallback: {
        narration: `${NAMES[giver.id as ResidentId]}が${NAMES[rid]}に${chosen.itemName}をプレゼントした。`,
        lines: [
          { speaker: giver.id, text: `これ、${NAMES[rid]}にあげる。${provenance}だよ。` },
          {
            speaker: recipient.id,
            text: dislikedPeer ? "あ、ありがとう…（ちょっと複雑かも）" : favPeer ? "わぁ、これ大好き！ありがとう！" : "ありがとう、大事にするね。",
          },
        ],
      },
    });
    newEvents.push(
      await addLog(db, "gift", `${NAMES[giver.id as ResidentId]}から${NAMES[rid]}へ`, `${out.narration}${reasonNote}`, out.lines, [giver.id, recipient.id]),
    );
    // A gift from a friend is remembered — a favourite fondly, a
    // disliked one with a small wince.
    await remember(db, recipient.id, {
      actor: giver.id,
      text: dislikedPeer
        ? `${NAMES[giver.id as ResidentId]}にもらった「${chosen.itemName}」は苦手だった`
        : favPeer
          ? `${NAMES[giver.id as ResidentId]}に好物の「${chosen.itemName}」をもらった`
          : `${NAMES[giver.id as ResidentId]}に「${chosen.itemName}」をプレゼントしてもらった`,
      feeling: dislikedPeer ? "かなしい" : "うれしい",
      strength: dislikedPeer || favPeer ? 2 : 1,
    });
    didEvent = true;
    return true;
  };

  // --- a traveler stops by: a one-off guest (never a resident),
  // hosted by whoever is together in one place; a souvenir goes
  // into the item box.
  const doTraveler = async () => {
    if (phase === "night" || misc.travelerDay === opts.localDate || awake.length === 0) return false;
    const group = pickLocGroup(2);
    const hosts = group ? group.members.slice(0, 3) : awake.slice(0, 2);
    if (hosts.length === 0) return false;
    const t = pick(TRAVELERS);
    misc.travelerDay = opts.localDate;
    miscDirty = true;
    const souvenir = pick(t.gifts);
    await itemBoxAdd(db, souvenir, { foundBy: "", foundWhere: `${t.name}のお土産` });
    for (const h of hosts) {
      h.mood = clamp(h.mood + 4);
      gainSkillXp(misc, h.id, "observing");
      await saveResident(db, h);
    }
    const out = await genEventDialogue(ctx, {
      participants: hosts,
      situation: `旅の途中、${t.name}が庭に立ち寄った。${hosts.map((h) => NAMES[h.id as ResidentId]).join("と")}がお茶を出して旅の話を聞く接待の場面。旅人の話の内容は地の文（narration）で短く要約し、セリフは住民だけにすること。お土産に「${souvenir}」をもらって持ち物箱に入れた。`,
      phase,
      weather,
      fallback: {
        narration: `${t.name}が庭に立ち寄った。みんなでお茶を出して旅の話を聞き、お土産に${souvenir}をもらった。`,
        lines: [{ speaker: hosts[0]?.id ?? "mozuku", text: "旅の話、もっと聞かせて！お茶、どうぞ。" }],
      },
    });
    newEvents.push(await addLog(db, "traveler", `${t.name}の訪問`, out.narration, out.lines, hosts.map((h) => h.id)));
    didEvent = true;
    return true;
  };

  // --- a tiny market stall: when the item box has filled up, a
  // resident opens a stall and the others "trade" box items among
  // themselves — the goods circulate, provenance changes hands.
  const doShop = async () => {
    if (phase === "night" || misc.shopDay === opts.localDate) return false;
    const boxRows = await db.select().from(schema.itemBox);
    const total = boxRows.reduce((s, r) => s + r.qty, 0);
    if (total < 8) return false;
    const group = pickLocGroup(2);
    if (!group) return false;
    misc.shopDay = opts.localDate;
    miscDirty = true;
    const keeper =
      group.members.find((m) => m.id === "mozuku") ?? group.members.find((m) => m.id === "mekabu") ?? group.members[0] as ResidentRow;
    const stock = boxRows.filter((r) => r.qty > 0);
    const trades: string[] = [];
    for (const row of shuffle([...stock]).slice(0, 2)) {
      const buyer = pick(group.members.filter((m) => m.id !== keeper.id)) ?? keeper;
      await db.update(schema.itemBox).set({ foundBy: buyer.id }).where(eq(schema.itemBox.id, row.id));
      trades.push(`${row.itemName}は${NAMES[buyer.id as ResidentId]}のものに`);
    }
    for (const m of group.members) {
      m.mood = clamp(m.mood + 4);
      await saveResident(db, m);
    }
    const out = await genEventDialogue(ctx, {
      participants: [keeper, ...group.members.filter((m) => m.id !== keeper.id)].slice(0, 3),
      situation: `持ち物箱がいっぱいになってきたので、${NAMES[keeper.id as ResidentId]}が小さな露店を開いた場面。店主の元気な呼び込みのセリフから始めて、住民同士が持ち物箱の品を「売買」ごっこする。${trades.join("、")}なった。楽しく短く。`,
      phase,
      weather,
      fallback: {
        narration: `${NAMES[keeper.id as ResidentId]}が小さな露店を開いた。みんなで持ち物箱の品を見せ合いっこして、にぎやかなお店屋さんごっこになった。`,
        lines: [{ speaker: keeper.id, text: "いらっしゃいませー！今日のおすすめはこれだよ！" }],
      },
    });
    newEvents.push(await addLog(db, "shop", `${NAMES[keeper.id as ResidentId]}のお店屋さん`, out.narration, out.lines, group.members.map((m) => m.id)));
    didEvent = true;
    return true;
  };

  // --- birthdays: the others prepare and celebrate; the star of
  // the day also becomes the favourite target of peer gifts.
  const doBirthday = async () => {
    const star = birthdayOf(opts.localDate);
    if (!star || misc.birthdayDay === opts.localDate || phase === "night" || awake.length < 2) return false;
    misc.birthdayDay = opts.localDate;
    miscDirty = true;
    const starRow = residentOf(star);
    const cast = [starRow, ...awake.filter((r) => r.id !== star).slice(0, 3)];
    starRow.mood = clamp(starRow.mood + 12);
    await saveResident(db, starRow);
    for (const r of cast.slice(1)) {
      r.mood = clamp(r.mood + 6);
      await saveResident(db, r);
    }
    const out = await genEventDialogue(ctx, {
      participants: cast,
      situation: `今日は${NAMES[star]}の誕生日。朝から他の子たちがこっそり準備していて、お祝いの場面。主役の嬉しそうな一言と、祝う側の言葉を短く。`,
      phase,
      weather,
      fallback: {
        narration: `今日は${NAMES[star]}の誕生日！みんなが集まってお祝いした。`,
        lines: [
          { speaker: cast[1]?.id ?? "mozuku", text: `${NAMES[star]}、お誕生日おめでとう！` },
          { speaker: star, text: "みんな、ありがとう！すっごく嬉しい！" },
        ],
      },
    });
    newEvents.push(await addLog(db, "party", `${NAMES[star]}の誕生日`, out.narration, out.lines, cast.map((r) => r.id)));
    didEvent = true;
    return true;
  };

  // --- おねだりクエスト: sometimes a resident asks for a specific
  // item by name. It stays open for a few days (the client shows
  // it); giving them exactly that item completes it. An expired
  // quest leaves the asker a little sulky.
  if (!misc.quest && phase !== "night" && awake.length > 0 && Math.random() < 0.05) {
    const wanter = pick(awake);
    const itemName = pick([
      ...PICKUP_POOLS[wanter.id as ResidentId],
      "おにぎり", "プリン", "星のかけら", "新しいノート", "温かいスープ",
    ]);
    misc.quest = {
      id: wanter.id,
      itemName,
      day: opts.localDate,
      dueDay: nextDateStr(nextDateStr(nextDateStr(opts.localDate))),
    };
    miscDirty = true;
    const out = await genEventDialogue(ctx, {
      participants: [wanter],
      situation: `${NAMES[wanter.id as ResidentId]}が、せんせいに「${itemName}」がほしいとおねだりする場面。その子らしい、少し甘えた短い一言を1行。`,
      phase,
      weather,
      fallback: {
        narration: `${NAMES[wanter.id as ResidentId]}が「${itemName}」をおねだりしてきた。`,
        lines: [{ speaker: wanter.id, text: `ねえねえ、${itemName}がほしいなぁ…。` }],
      },
    });
    newEvents.push(await addLog(db, "quest", `${NAMES[wanter.id as ResidentId]}のおねだり`, out.narration, out.lines, [wanter.id]));
  }
  if (misc.quest && misc.quest.dueDay < opts.localDate) {
    const wanter = misc.quest.id;
    newEvents.push(
      await addLog(db, "quest", "おねだりは期限切れ", `${NAMES[wanter as ResidentId]}の「${misc.quest.itemName}」のおねだりは、期限が過ぎてしまった。また今度、かな。`, [], [wanter]),
    );
    grantStatusFx(misc, wanter, "sulky", 3, "おねだりの期限切れ");
    misc.quest = null;
    miscDirty = true;
  }

  // --- 昨日の庭ダイジェスト: once a day, the entries filed since
  // the last digest are woven into a short reading for the diary's
  // top card, so a day nobody opened the garden still has its story.
  if ((phase === "morning" || phase === "day") && misc.digestDay !== opts.localDate) {
    const since = misc.digests.length > 0 ? misc.digestEntryId : 0;
    // Only the newest 30 entries after the boundary are ever used, so
    // read just those (newest first, then back to id order).
    const fresh = (
      await db
        .select()
        .from(schema.worldLog)
        .where(gt(schema.worldLog.id, since))
        .orderBy(desc(schema.worldLog.id))
        .limit(30)
    ).reverse();
    // The newest world_log id overall: the last fresh row when there is
    // one; otherwise ask for the table's newest id alone.
    let newestId: number | undefined = fresh[fresh.length - 1]?.id;
    if (newestId === undefined) {
      const [newest] = await db
        .select({ id: schema.worldLog.id })
        .from(schema.worldLog)
        .orderBy(desc(schema.worldLog.id))
        .limit(1);
      newestId = newest?.id;
    }
    misc.digestDay = opts.localDate;
    misc.digestEntryId = newestId ?? since;
    miscDirty = true;
    if (fresh.length >= 2) {
      const material = fresh.map((r) => `・${r.title}`).join("\n");
      let title = "昨日の庭";
      let body = fresh.map((r) => r.title).join("、") + "。";
      try {
        const out = await ctx.inference.complete(
          `次は、ある小さな箱庭の庭で起きた出来事の見出し一覧です。これらを、昨日の出来事を振り返る短い読み物（120字程度）にまとめてください。タイトルも付けてください。\n\n${material}`,
          {
            system: "あなたは小さな箱庭の記録係です。日本語で、温かい文体の短いダイジェストを書いてください。",
            schema: z.object({ title: z.string().max(30), body: z.string().max(300) }),
          },
        );
        title = out.title || title;
        body = out.body || body;
      } catch {
        // The headline-join fallback above stands.
      }
      const y = new Date(`${opts.localDate}T00:00:00`);
      y.setDate(y.getDate() - 1);
      const pad2 = (n: number) => String(n).padStart(2, "0");
      const yStr = `${y.getFullYear()}-${pad2(y.getMonth() + 1)}-${pad2(y.getDate())}`;
      // 開拓編: the digest of a frontier day carries its day count.
      if (frontier && kt.arrivedDay && yStr >= kt.arrivedDay) {
        title = `開拓${kaitakuDayOf(kt, yStr)}日目・${title}`;
      }
      misc.digests = [...misc.digests, { day: yStr, title, body }].slice(-7);
    }
  }

  // --- comfort: a resident carrying しょんぼり with a friend in the
  // same place may be comforted out of it (the debuff's soft exit).
  if (phase !== "night" && Math.random() < 0.25) {
    const sulkyOne = residents.find((r) => !isAsleep(r.id) && hasStatusFx(misc, r.id, "sulky"));
    if (sulkyOne) {
      const friend = awake.find(
        (f) => f.id !== sulkyOne.id && awakeLocOf(f.id) === awakeLocOf(sulkyOne.id),
      );
      if (friend) {
        removeStatusFx(misc, sulkyOne.id, "sulky");
        miscDirty = true;
        sulkyOne.mood = clamp(sulkyOne.mood + 6);
        friend.mood = clamp(friend.mood + 3);
        await saveResident(db, sulkyOne);
        await saveResident(db, friend);
        const out = await genEventDialogue(ctx, {
          participants: [sulkyOne, friend],
          situation: `少ししょんぼりしていた${NAMES[sulkyOne.id as ResidentId]}に、同じ場所にいた${NAMES[friend.id as ResidentId]}がそっと寄り添って慰める場面。短く2行、ほのぼのと。`,
          phase,
          weather,
          fallback: {
            narration: `${NAMES[friend.id as ResidentId]}が、しょんぼりしていた${NAMES[sulkyOne.id as ResidentId]}にそっと寄り添った。少しだけ、表情がほぐれたみたい。`,
            lines: [
              { speaker: friend.id, text: "ねえ、大丈夫？そばにいるよ。" },
              { speaker: sulkyOne.id, text: "…ありがとう。ちょっと元気出たかも。" },
            ],
          },
        });
        newEvents.push(await addLog(db, "conversation", "そっと慰め", out.narration, out.lines, [sulkyOne.id, friend.id]));
      }
    }
  }

  // ================================================= 開拓編 daily beats
  // ノクスの占い (morning), めかぶのかけ声, 焚き火で温まる, and the
  // twig hut's retirement once the camp stands. All frontier-only.
  if (frontier && !opts.forceKind) {
    await doFortune();
    // めかぶ is the mood maker: on a lively day his energy rubs off on
    // whoever is with him (once a day, a small lift).
    if (phase !== "night" && kt.mekabuCheerDay !== opts.localDate && Math.random() < 0.25) {
      const mk = awake.find((r) => r.id === "mekabu");
      if (mk && mk.energy >= 60 && mk.mood >= 55 && !coldToday.includes("mekabu")) {
        const here = awakeLocOf("mekabu");
        const friends = awake.filter((r) => r.id !== "mekabu" && awakeLocOf(r.id) === here);
        if (friends.length > 0) {
          kt.mekabuCheerDay = opts.localDate;
          ktDirty = true;
          const cast = [mk, ...friends.slice(0, 2)];
          const out = await genEventDialogue(ctx, {
            participants: cast,
            situation: `開拓地で、今日も元気いっぱいのめかぶが「よーし、今日もがんばろー！」とみんなに声をかけ、そのやんちゃな元気に周りもつられて笑顔になる場面。めかぶの一人称は必ず「ぼく」。短い会話を2行ほど。`,
            phase,
            weather,
            fallback: {
              narration: `めかぶの元気なかけ声に、${friends.map((r) => NAMES[r.id as ResidentId]).join("と")}もつられて笑った。`,
              lines: [
                { speaker: "mekabu", text: "よーし、今日もいっぱい運ぶよ！ぼくについてきて！" },
                { speaker: (friends[0] as ResidentRow).id, text: "ふふ、めかぶが元気だと、こっちまで元気になるね。" },
              ],
            },
          });
          newEvents.push(await addLog(db, "conversation", "めかぶのかけ声", out.narration, out.lines, cast.map((r) => r.id)));
          for (const r of friends) {
            r.mood = clamp(r.mood + 3);
            await saveResident(db, r);
          }
        }
      }
    }
    // 焚き火で温まる: with the camp's fire, a wet day (or a cold) is
    // met by the fire — the warmth counts as care for a cold, and
    // あったか keeps a damp night from turning into one.
    if (
      phase !== "night" &&
      buildUnlocked(buildStage, "bonfire") &&
      kt.fireWarmDay !== opts.localDate &&
      (weather !== "sunny" || coldToday.some((id) => !isAsleep(id))) &&
      Math.random() < 0.35
    ) {
      const cast = awake
        .filter((r) => awakeLocOf(r.id) !== "indoor")
        .sort((x, y) => (coldToday.includes(y.id) ? 1 : 0) - (coldToday.includes(x.id) ? 1 : 0))
        .slice(0, 3);
      if (cast.length > 0) {
        kt.fireWarmDay = opts.localDate;
        ktDirty = true;
        for (const r of cast) {
          grantStatusFx(misc, r.id, "warm", 3, "焚き火");
          if (coldToday.includes(r.id) && health.coldIds.includes(r.id)) {
            health.care[r.id] = (health.care[r.id] ?? 0) + 1;
            healthDirty = true;
          }
          r.mood = clamp(r.mood + 3);
          await saveResident(db, r);
        }
        miscDirty = true;
        const wetDay = weather !== "sunny";
        newEvents.push(
          await addLog(
            db, "shelter", "焚き火で温まる",
            `${cast.map((r) => NAMES[r.id as ResidentId]).join("と")}は焚き火のまわりに集まって、${wetDay ? "濡れた服を乾かしながら" : ""}手をかざして温まった。ぱちぱちという音が心地いい。`,
            [{ speaker: (cast[0] as ResidentRow).id, text: coldToday.includes((cast[0] as ResidentRow).id) ? "火のそば、あったかい…鼻、ちょっと楽になってきたかも。" : "はぁ…火があるって、いいね。体のしんまで温まる。" }],
            cast.map((r) => r.id),
          ),
        );
      }
    }
    // The twig hut's job ends when the camp stands; it stays in the
    // journal as the land's first roof.
    if (kt.hut && buildUnlocked(buildStage, "bonfire") && !kt.milestones.hutRetired && phase !== "night") {
      kt.milestones.hutRetired = opts.localDate;
      ktDirty = true;
      newEvents.push(
        await writeKaitakuJournal(ctx, db, kt, opts.localDate, "枝の小屋、おつかれさま", "焚き火とテントができて、枝の小屋の役目はおしまい。雨の夜をしのいだこの土地で最初の屋根として、ここに書き残しておく。", phase, weather),
      );
    }
  }

  // A visiting companion gets its one play moment before the general
  // roll, and fresh puddles invite a stop — both are small moments
  // that ride on state set earlier in this same tick.
  if (!opts.forceKind && (opts.forceEvent || sinceEventMin >= 3)) {
    if (visitorActive && !misc.visitorPlayed && Math.random() < 0.3) await doCompanionPlay();
    if (
      !didEvent &&
      misc.puddleUntil > now.getTime() &&
      now.getTime() - misc.puddleFiredAt > 3 * 3_600_000 &&
      Math.random() < 0.45
    ) {
      await doPuddle();
    }
  }

  // Dispatch straight to one event kind. The event functions still
  // enforce their own hard conditions (enough awake residents, no
  // duplicate snowman…), so a forced event can legitimately not
  // fire — the caller reports that honestly. Shared by the debug /
  // prompt force (opts.forceKind) and by a work job finishing:
  // both mean "this event, now", under the same rules.
  const dispatchForced = async (kind: string, natural: boolean) => {
    switch (kind) {
      case "conversation": await doConversation(); break;
      case "cooking": await doCooking(true); break;
      case "fight": await doFight(); break;
      case "reconcile": {
        if (!pending) {
          // Invent a pair only from residents who are together in
          // one place — doReconcile would defer a split pair anyway.
          const group = pickLocGroup(2);
          if (group) {
            const [a, b] = shuffle([...group.members]).slice(0, 2) as [ResidentRow, ResidentRow];
            pending = { a: a.id, b: b.id };
          }
        }
        await doReconcile();
        break;
      }
      case "party": await doParty(true); break;
      case "fishing": await doFishing(!natural); break;
      case "hideandseek": await doHideAndSeek(); break;
      case "tag": await doTag(); break;
      case "snowman": await doSnowman(true); break;
      case "farm": await doFarmCare(); break;
      case "building": await doBuilding(); break;
      case "companion": await doCompanionVisit(); break;
      case "pickup": await doPickup(); break;
      case "peergift": await doPeerGift(); break;
      case "traveler": await doTraveler(); break;
      case "shop": await doShop(); break;
      case "birthday": await doBirthday(); break;
      case "logging": await doLogging(); break;
      case "forage": await doForage(); break;
      case "cave": await doCave(true); break;
      case "smithing": await doSmithing(); break;
      case "preserve": await doPreserve(); break;
      case "boar": break; // handled by the 畑荒らし block above
      case "meal": await doRawMeal(true); break;
      case "hut": await doHut(); break;
      case "craft": await doCraft(); break;
      case "weave": await doWeave(); break;
      case "spin": await doSpin(); break;
      case "fiber": await doFiber(); break;
      case "explore": await doExplore(true); break;
      case "fortune": await doFortune(true); break;
      case "nap": await doNap(true); break;
      case "puddle": await doPuddle(true); break;
      case "shootingstar": {
        // Same rule as the natural event: only owls who are outside
        // can see the star. With no owls at all, みとら wakes and
        // steps outside (the wokeUp narration says exactly that).
        const outdoorOwls = owls.filter((id) => owlLocOf(id) === "outdoor");
        if (owls.length > 0 && outdoorOwls.length === 0) break;
        const watchers = outdoorOwls.length > 0 ? outdoorOwls.map(residentOf) : [residentOf("mitora")];
        newEvents.push(await logShootingStar(ctx, db, watchers, phase, weather, owls.length === 0, buildStage));
        didEvent = true;
        break;
      }
      default: break;
    }
  };

  // --- work jobs （作業）: a gathering job せんせい asked for
  // (postWorldPrompt) finishes here, once its work time has
  // actually elapsed — the haul (materials / pantry / finds) and
  // its diary entry exist only from this moment, never from the
  // moment of asking. A job whose event still cannot fire (night
  // fell, the crew is asleep) stays pending and is retried by
  // later ticks; one left unfinished a full day past its due time
  // is given up with a diary note instead of blocking the garden
  // forever. When the job's event fires, it is this tick's event.
  let jobDone = false;
  if (!opts.forceKind && !didEvent && misc.workJob && now.getTime() >= misc.workJob.dueAt) {
    const job = misc.workJob;
    // The crew finishing the job is recruited like any prompted
    // outing: everyone awake counts as able to be outdoors (the
    // job's own outing spans already put its crew out there).
    if (OUTING_FORCE_KINDS.has(job.kind) && phase !== "night" && awake.length > 0) {
      awakeByLoc.clear();
      awakeByLoc.set("outdoor", [...awake]);
      outdoorAwake = awakeByLoc.get("outdoor") ?? [];
    }
    const before = newEvents.length;
    jobCrew = job.crew;
    await dispatchForced(job.kind, job.natural);
    jobCrew = [];
    if (newEvents.slice(before).some((e) => e.kind === job.kind)) {
      misc.workJob = null;
      miscDirty = true;
      jobDone = true;
    } else if (now.getTime() > job.dueAt + 24 * 3_600_000) {
      misc.workJob = null;
      miscDirty = true;
      newEvents.push(
        await addLog(
          db,
          job.kind,
          `「${job.label}」の作業は中断`,
          `${job.label}の作業は、丸一日たっても終わらせることができず、いったん中断になった。成果は届かなかった。`,
          [],
          job.crew,
        ),
      );
    }
  }

  if (opts.forceKind) {
    await dispatchForced(opts.forceKind, !!opts.forceNatural);
  } else if (!jobDone && (opts.forceEvent || sinceEventMin >= 3)) {
    const roll = Math.random();
    if (pending) {
      if (opts.forceEvent || roll < 0.55) await doReconcile();
    }
    if (!didEvent) {
      const hungryNow = awake.some((r) => r.hunger < 40);
      if (hungryNow && (opts.forceEvent || roll < 0.6)) await doCooking();
    }
    if (!didEvent) await doSnowman();
    // 開拓編: the frontier's own work comes first in its own roll.
    // Food keeps flowing (forage / river fishing whenever the pantry
    // runs low), a material shortfall for the current project pulls
    // the residents toward the forest or the cave, and otherwise the
    // gathering, smithing and preserving beats share the day with the
    // classic events below.
    if (!didEvent && frontier && phase !== "night") {
      const pantryNow = await db.select().from(schema.pantry);
      // Before the camp's fire only food that can be eaten as it is
      // counts as food in store (mushrooms etc. wait for the fire).
      const campBuilt = buildUnlocked(buildStage, "bonfire");
      const food = pantryNow.reduce(
        (sum, r) =>
          sum + (campBuilt || r.kind === "fish" || (r.kind === "forage" && RAW_FORAGE.has(r.itemName)) ? Math.max(0, r.qty) : 0),
        0,
      );
      const starving = awake.some((r) => r.hunger < 30);
      const short = materialShortfall(kt, buildStage);
      const k = Math.random();
      // Hunger first: a very hungry resident eats what is in store,
      // and an empty (or nearly empty) store sends someone foraging or
      // to the river — before any material gathering.
      if (starving && food > 0 && k < 0.6) await doCooking();
      if (!didEvent && (food < 4 || starving) && k < (starving ? 0.85 : 0.5)) {
        if (Math.random() < (campBuilt ? 0.5 : 0.6)) await doForage();
        if (!didEvent) await doFishing();
      }
      // The early land's own small steps: the twig hut before wet
      // nights, もづく's first stone tools.
      if (!didEvent && !campBuilt && !kt.hut && kt.materials.wood >= HUT_WOOD && (weather !== "sunny" || phase === "evening" || k < 0.3)) {
        await doHut();
      }
      if (!didEvent && TOOL_KEYS.some((t) => !kt.made[t]) && k < 0.4) await doCraft();
      if (!didEvent) {
        if (short.length > 0 && k < 0.55) {
          if (short.includes("wood") && (!short.some((m) => m !== "wood") || Math.random() < 0.5)) await doLogging();
          if (!didEvent) await doCave();
        } else if (k < 0.1) await doForage();
        else if (k < 0.18) await doLogging();
        else if (k < 0.25) await doCave();
        else if (k < 0.31) await doSmithing();
        else if (k < 0.36) await doPreserve();
        else if (k < 0.42) await doExplore();
        else if (k < 0.48) await doWeave();
        else if (k < 0.51) await doCraft();
      }
    }
    if (!didEvent && phase !== "night" && roll >= 0.3 && roll < 0.56) await doBuilding();
    if (!didEvent && phase !== "night" && roll < 0.3) await doFarmCare();
    if (!didEvent && phase !== "night" && roll >= 0.56 && roll < 0.66) await doFishing();
    if (!didEvent && phase !== "night" && roll >= 0.66 && roll < 0.77 && awake.length >= 3) {
      if (Math.random() < 0.5) await doHideAndSeek(); else await doTag();
    }
    if (!didEvent && roll >= 0.84 && roll < 0.9) await doNap();
    if (!didEvent && phase !== "night" && roll >= 0.77 && roll < 0.84) await doCompanionVisit();
    // The newer, rarer beats roll their own dice so they never
    // starve the classics (and vice versa): pickups, peer gifts, a
    // traveler, a market stall, and the day's birthday.
    if (!didEvent && phase !== "night" && Math.random() < 0.1) await doPickup();
    if (!didEvent && phase !== "night" && Math.random() < 0.06) await doPeerGift();
    if (!didEvent && phase !== "night" && Math.random() < 0.03) await doTraveler();
    if (!didEvent && phase !== "night" && Math.random() < 0.05) await doShop();
    if (!didEvent && phase !== "night") await doBirthday();
    if (!didEvent && awake.length >= 2 && roll < (phase === "evening" ? 0.2 : 0.1)) await doParty();
    if (!didEvent && awake.length >= 2 && roll >= 0.9) await doFight();
    if (!didEvent && (opts.forceEvent || roll < 0.5)) await doConversation();
  }

  // --- outings: an outdoor activity that really fired puts its
  // participants outside for a while (OUTING_SPAN_MS) — in state,
  // in the scene, and in later casting, not only in the diary.
  {
    const until = now.getTime() + OUTING_SPAN_MS;
    let outingDirty = false;
    const kept = misc.outings.filter((o) => o.untilMs > now.getTime());
    if (kept.length !== misc.outings.length) outingDirty = true;
    misc.outings = kept;
    for (const e of newEvents) {
      if (!OUTING_EVENT_KINDS.has(e.kind)) continue;
      for (const id of e.participants) {
        const ex = misc.outings.find((o) => o.id === id);
        if (ex) ex.untilMs = Math.max(ex.untilMs, until);
        else misc.outings.push({ id, untilMs: until });
        outingDirty = true;
      }
    }
    if (outingDirty) miscDirty = true;
  }
  // Expired thrown-out spans simply lapse: the resident drifts back
  // to wherever the ordinary placement rules put them.
  {
    const keptT = misc.thrownOut.filter((o) => o.untilMs > now.getTime());
    if (keptT.length !== misc.thrownOut.length) {
      misc.thrownOut = keptT;
      miscDirty = true;
    }
  }

  await db.update(schema.worldState)
    .set({
      lastTickAt: now,
      lastEventAt: didEvent ? now : state.lastEventAt,
      buildStage,
      buildProgress,
      buildInitialized: buildInit,
      nightKey: nightKey || state.nightKey,
      // Keep last night's owl roll stored through the day: the decay
      // apportionment looks owls up by night key, and wiping the roll
      // on the first non-night tick would silently reclassify any
      // still-unbilled part of the night (e.g. after a caller-less
      // cron tick) as full sleep for the owls too.
      nightOwls: JSON.stringify(phase === "night" ? owls : parseJson<string[]>(state.nightOwls, [])),
      weather: naturalWeather,
      weatherKey: opts.localDate,
      ...(snowmanBuilt && state.snowmanDate !== opts.localDate ? { snowmanDate: opts.localDate } : {}),
      ...(reconciled ? { pendingReconcile: null } : {}),
      ...(rolledSleepSpots ? { sleepSpots: JSON.stringify(rolledSleepSpots) } : {}),
      ...(healthDirty ? { healthState: JSON.stringify(health) } : {}),
      ...(miscDirty ? { miscState: JSON.stringify(misc) } : {}),
      ...(ktDirty ? { kaitakuState: JSON.stringify(kt) } : {}),
    })
    .where(eq(schema.worldState.id, 1));

  const fresh = await loadResidents(db);
  return {
    phase,
    weather,
    snowman: snowmanBuilt,
    residents: fresh,
    owls: phase === "night" ? owls : [],
    startled: startledNow,
    outings: misc.outings.filter((o) => o.untilMs > now.getTime()).map((o) => o.id),
    thrownOut: misc.thrownOut.filter((o) => o.untilMs > now.getTime()).map((o) => o.id),
    collapsed: misc.collapses
      .filter((c) => c.fromMs <= now.getTime() && now.getTime() < c.untilMs)
      .map((c) => ({ id: c.id, carriedBy: c.carriedBy, spot: c.carriedBy ? c.carriedSpot : c.spot })),
    crying: misc.crySpans
      .filter((s) => s.fromMs <= now.getTime() && now.getTime() < s.untilMs)
      .map((s) => ({ id: s.id, comforterId: s.comforterId, line: s.line })),
    newEvents,
    hour: opts.localHour,
    sleepSpots,
    coldIds: coldToday,
    morningSleepers,
    rainbowToday: misc.rainbowDay === opts.localDate,
    weatherOverride: state.weatherOverride ?? null,
    promptWeather,
    phaseOverride: state.phaseOverride ?? null,
    buildStage,
    buildProgress,
    visitor: visitorActive
      ? { kind: visitorActive, ownerId: COMPANIONS[visitorActive].owner }
      : null,
    napping: nappingNow,
    napSheltered: misc.napShelter.filter((s) => s.untilMs > now.getTime()).map((s) => s.id),
    puddle: misc.puddleUntil > now.getTime() && phase !== "night",
    dreaming:
      phase === "night"
        ? misc.dreams.flatMap((d) => d.ids).filter((id) => isAsleep(id))
        : [],
    dreams: misc.dreams.map((d) => ({
      ids: d.ids,
      title: d.title,
      narration: d.narration,
      nightmare: d.nightmare,
      shared: d.shared,
    })),
    letters: misc.letters,
    lostItem: misc.lostItem,
    creature:
      misc.creatureKind !== "" && misc.creatureUntil > now.getTime()
        ? { kind: misc.creatureKind as "butterfly" | "bird" | "frog" }
        : null,
    promises: misc.promises,
    giftFx: {
      reading: readingNow,
      sizeFx:
        misc.fxDay === opts.localDate
          ? Object.fromEntries(Object.entries(misc.fx).filter(([, v]) => v.size).map(([id, v]) => [id, v.size as string]))
          : {},
      wearing:
        misc.fxDay === opts.localDate
          ? Object.fromEntries(Object.entries(misc.fx).filter(([, v]) => v.wearing).map(([id, v]) => [id, v.wearing as string]))
          : {},
      smelly: (() => {
        if (misc.fxDay !== opts.localDate) return null;
        const e = Object.entries(misc.fx).find(([, v]) => v.smellyItem);
        return e ? { id: e[0], item: e[1].smellyItem as string, fans: e[1].smellyFans ?? [] } : null;
      })(),
      planted: misc.fxPlanted
        ? {
            name: misc.fxPlanted.name,
            stage: Math.min(
              3,
              Math.max(
                0,
                Math.round(
                  (new Date(`${opts.localDate}T00:00:00`).getTime() -
                    new Date(`${misc.fxPlanted.plantedDay}T00:00:00`).getTime()) / 86_400_000,
                ),
              ),
            ),
          }
        : null,
      luck:
        misc.fxDay === opts.localDate
          ? Object.fromEntries(Object.entries(misc.fx).filter(([, v]) => v.luck).map(([id, v]) => [id, v.luck as number]))
          : {},
    },
    statusFx: Object.fromEntries(
      RESIDENT_IDS.map((id) => [id, statusFxView(misc, id, opts.localDate, coldToday.includes(id))]),
    ),
    skills: Object.fromEntries(
      RESIDENT_IDS.map((id) => [
        id,
        Object.fromEntries(SKILL_KEYS.map((k) => [k, skillLevel(misc, id, k)])),
      ]),
    ),
    quest: misc.quest ? { id: misc.quest.id, itemName: misc.quest.itemName, dueDay: misc.quest.dueDay } : null,
    digests: misc.digests,
    creatureBook: Object.entries(misc.creatureBook).map(([kind, v]) => ({ kind, ...v })),
    pickupBook: Object.entries(misc.pickupBook).map(([itemName, v]) => ({ itemName, ...v })),
    constellations: misc.constellations,
    furnish: {
      tent: furnishLevelFor(misc, buildStage, "tent"),
      house: furnishLevelFor(misc, buildStage, "house"),
    },
    deliveryUsedToday: misc.deliveryDay === opts.localDate,
    kaitaku: kt,
    riverFlood,
    workJob: misc.workJob
      ? { kind: misc.workJob.kind, label: misc.workJob.label, crew: misc.workJob.crew, dueAt: misc.workJob.dueAt }
      : null,
  };
}

async function buildWorld(db: Db, tick: TickResult, localDate: string, ctx?: Ctx): Promise<z.infer<typeof worldResponse>> {
  const logRows = await db.select().from(schema.worldLog).orderBy(desc(schema.worldLog.id)).limit(40);
  const affRows = await db.select().from(schema.affinities).orderBy(asc(schema.affinities.id));
  const giftRows = await db.select().from(schema.gifts).orderBy(desc(schema.gifts.id)).limit(30);
  const pantryRows = await db.select().from(schema.pantry).orderBy(asc(schema.pantry.id));
  const farmRows = await db.select().from(schema.farmPlots).orderBy(asc(schema.farmPlots.id));
  const countRows = await db.select().from(schema.touchCounts);
  const memoryRows = await db.select().from(schema.memories).orderBy(desc(schema.memories.id)).limit(200);
  // Album retention: scene memories (every kind except せんせい's
  // photos) leave the album 7 days after they were filed; photos
  // (kind "photo") stay forever. This only governs the album — the
  // diary (world_log) is a separate record and is never pruned, and
  // no stored title/caption is rewritten. Filtering happens at read
  // time, so it applies to memories filed before the rule existed.
  const albumCutoff = Date.now() - 7 * 24 * 3_600_000;
  // 開拓編: the arrival / 開拓完了 moments (kind "kaitaku") and the
  // 「前の庭」 farewell card (kind "prevgarden") stay in the album
  // for good, like photos — they are how a past land is looked back on.
  const albumRows = memoryRows.filter(
    (m) => m.kind === "photo" || m.kind === "prevgarden" || m.kind === "kaitaku" || m.createdAt.getTime() > albumCutoff,
  );
  // Each album card's backdrop is the garden as it was when the
  // memory was filed: the snapshot carries the build stage (and the
  // scene it happened in); the adopted generated painting for that
  // stage — or the newest adopted one at or below it, while that
  // stage's own painting is still pending — is resolved now.
  // Memories filed before stage recording existed keep the
  // bare-ground backdrop.
  const [albumState] = await db.select().from(schema.worldState).limit(1);
  const albumBg = parseBgState(albumState?.buildBg);
  // Repair for memories filed before the stage-recording fix: several
  // event paths stored the LAND-LOCAL build stage (0, 1, …) instead of
  // the global id (land * 100 + stage), so a frontier moment reads as
  // the original garden's same-numbered stage and falls back to the
  // built-in painting. The arrival memory of each land was always
  // filed with the correct global base (cycle * 100), so any outdoor
  // memory filed after an arrival marker whose stored stage is still
  // land-local belongs to that marker's land. Stored rows are never
  // rewritten — the reinterpretation happens here, per read.
  const arrivalMarkers: { id: number; cycle: number }[] = [];
  for (const r of memoryRows) {
    if (r.kind !== "kaitaku") continue;
    const st = parseJson<{ stage?: number }>(r.snapshot, {}).stage;
    if (st != null && st >= GID_STRIDE && st % GID_STRIDE === 0) {
      arrivalMarkers.push({ id: r.id, cycle: st / GID_STRIDE });
    }
  }
  arrivalMarkers.sort((a, b) => a.id - b.id);
  // Blob URLs are resolved once per key per request (many album cards
  // share a stage painting) and in parallel rather than one by one.
  const blobUrlCache = new Map<string, Promise<string>>();
  const blobUrl = (key: string): Promise<string> => {
    let p = blobUrlCache.get(key);
    if (!p) {
      p = (ctx as Ctx).blobs.getUrl(key);
      blobUrlCache.set(key, p);
    }
    return p;
  };
  const albumMemories: z.infer<typeof memorySchema>[] = await Promise.all(albumRows.slice(0, 60).map(async (m) => {
    const snap = parseJson<z.infer<typeof memorySchema>["snapshot"]>(m.snapshot, {
      scene: [],
      weather: "sunny",
      phase: "day",
    });
    // The stage this memory's backdrop is resolved against: the
    // stored global id, or — for rows filed with a land-local stage
    // before the recording fix — that stage re-based onto the land
    // the memory was actually filed on (see arrivalMarkers above).
    let stage = snap.stage;
    if (
      stage != null && stage < GID_STRIDE &&
      snap.location !== "indoor" && snap.location !== "tent"
    ) {
      let cycle = 0;
      for (const mk of arrivalMarkers) {
        if (mk.id < m.id) cycle = mk.cycle;
        else break;
      }
      if (cycle > 0) stage = cycle * GID_STRIDE + stage;
    }
    let bgUrl: string | undefined;
    if (ctx && (snap.location === "indoor" || snap.location === "tent")) {
      // An indoor moment shows the room as it was: the adopted
      // generated painting of the furnishing slot the snapshot names
      // — or, for memories filed before slots were recorded, of the
      // building's current slot (a remodel-completion card filed
      // before this fix then shows the very painting its adoption
      // produced). While a slot's own painting is still pending, the
      // newest adopted painting at or below it is what the room
      // actually looked like. No adopted painting at all leaves
      // bgUrl unset and the client keeps its built-in interior.
      const ibg = parseInteriorBg(albumState?.interiorBg);
      const which = snap.location === "tent" ? "tent" : "house";
      let startLevel = which === "tent" ? tick.furnish.tent : tick.furnish.house;
      if (snap.slot && snap.slot.startsWith(`${which}-`)) {
        const lv = Number(snap.slot.slice(which.length + 1));
        if (Number.isInteger(lv) && lv >= 0) startLevel = lv;
      }
      let key: string | undefined;
      for (let lv = startLevel; lv >= 0 && !key; lv--) key = ibg.keys[`${which}-${lv}`];
      if (key) {
        try {
          bgUrl = await blobUrl(key);
        } catch {
          // A missing blob simply falls back to the built-in painting.
        }
      }
    }
    if (
      ctx && stage != null && stage > 0 &&
      snap.location !== "indoor" && snap.location !== "tent"
    ) {
      // The newest adopted painting at or below the snapshot's stage:
      // while a stage's own painting is still pending (or gave up),
      // the previous stage's adopted painting — with every design
      // adopted up to then — is the garden as it looked, not the
      // generic built-in painting for the newer stage.
      // The search never leaves the snapshot's own land: a frontier
      // card never borrows the original garden's paintings (or a
      // previous land's), and vice versa.
      let key: string | undefined;
      const landBase = Math.floor(stage / GID_STRIDE) * GID_STRIDE;
      for (let s = stage; s >= Math.max(1, landBase) && !key; s--) key = albumBg.keys[String(s)];
      if (key) {
        try {
          bgUrl = await blobUrl(key);
        } catch {
          // A missing blob simply falls back to the built-in painting.
        }
      }
    }
    return {
      id: m.id,
      kind: m.kind,
      title: m.title,
      caption: m.caption,
      snapshot: {
        ...snap,
        ...(stage !== snap.stage ? { stage } : {}),
        ...(bgUrl ? { bgUrl } : {}),
      },
      created_at: m.createdAt.toISOString(),
    };
  }));
  // Episodic memories for the detail panel （覚えていること）:
  // loaded per resident (faded ones pruned by loadMemories),
  // newest first, with display names resolved here.
  const memByResident = new Map<string, { text: string; feeling: string; actorName: string; when: string }[]>();
  for (const r of tick.residents) {
    const mems = await loadMemories(db, r.id).catch(() => [] as MemoryRow[]);
    memByResident.set(
      r.id,
      mems.map((m) => ({
        text: m.text,
        feeling: m.feeling,
        actorName:
          m.actor === "sensei" ? "せんせい" : m.actor ? (NAMES[m.actor as ResidentId] ?? "") : "",
        when: memoryWhenLabel(m.createdAt),
      })),
    );
  }
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const tmr = new Date(`${localDate}T00:00:00`);
  tmr.setDate(tmr.getDate() + 1);
  const tomorrow = `${tmr.getFullYear()}-${pad2(tmr.getMonth() + 1)}-${pad2(tmr.getDate())}`;
  return {
    phase: tick.phase,
    weather: tick.weather,
    // Tomorrow's forecast: the same deterministic calendar roll the
    // world itself will use tomorrow (a debug weather override changes
    // today's sky only, never the forecast).
    forecast: rollWeather(tomorrow),
    rainbow: tick.rainbowToday,
    snowman: tick.snowman,
    visitor: tick.visitor,
    napping: tick.napping,
    collapsed: tick.collapsed,
    crying: tick.crying,
    puddle: tick.puddle,
    dreaming: tick.dreaming,
    dreams: tick.dreams,
    letters: [...tick.letters].reverse().map((l) => ({
      id: l.id,
      from: l.from,
      title: l.title,
      body: l.body,
      day: l.day,
      reply: l.reply,
      unreplied: l.reply === "",
    })),
    lostItem: tick.lostItem ? { itemName: tick.lostItem.itemName, spot: tick.lostItem.spot } : null,
    creature: tick.creature,
    promises: tick.promises.map((p) => ({
      a: p.a,
      b: p.b,
      activityLabel: p.activityLabel,
      dueDay: p.dueDay,
      status: p.status,
    })),
    giftFx: tick.giftFx,
    itemBox: await (async () => {
      const rows = await db.select().from(schema.itemBox).orderBy(asc(schema.itemBox.id));
      return rows
        .filter((r) => r.qty > 0)
        .map((r) => ({
          id: r.id,
          itemName: r.itemName,
          qty: r.qty,
          isFood: r.isFood === 1,
          foundBy: r.foundBy,
          foundWhere: r.foundWhere,
        }));
    })(),
    quest: tick.quest,
    digests: tick.digests,
    creatureBook: tick.creatureBook,
    pickupBook: tick.pickupBook,
    constellations: tick.constellations,
    furnish: tick.furnish,
    interiors: await (async () => {
      const ibg = parseInteriorBg(albumState?.interiorBg);
      const resolve = async (which: "tent" | "house", level: number): Promise<string | null> => {
        const key = ibg.keys[`${which}-${level}`];
        if (!key || !ctx) return null;
        try {
          return await blobUrl(key);
        } catch {
          return null;
        }
      };
      const [tentUrl, houseUrl] = await Promise.all([
        resolve("tent", tick.furnish.tent),
        resolve("house", tick.furnish.house),
      ]);
      const houseSlot = `house-${tick.furnish.house}`;
      const houseDesign = interiorDesignFor(ibg, houseSlot);
      return {
        tentUrl,
        houseUrl,
        pendingSlot: ibg.pending,
        anchors: ibg.anchors,
        remodel:
          ibg.remodel && ibg.remodel.forSlot === houseSlot
            ? { proposals: ibg.remodel.proposals, adopted: ibg.remodel.adopted }
            : null,
        houseDesign: houseDesign
          ? {
              name: houseDesign.design.name,
              proposer: houseDesign.design.proposer,
              by: houseDesign.design.by,
              inherited: houseDesign.inherited,
            }
          : null,
        remodeledToday: ibg.remodelDay === localDate,
        remodelFailed: !!(ibg.failed[houseSlot] && ibg.designs[houseSlot]),
      };
    })(),
    deliveryUsedToday: tick.deliveryUsedToday,
    residents: tick.residents.map((r) => {
      const collapsedEntry = tick.collapsed.find((c) => c.id === r.id);
      const state = (collapsedEntry
        ? "asleep"
        : tick.phase === "night"
          ? tick.owls.includes(r.id)
            ? "nightowl"
            : tick.startled.includes(r.id)
              ? "startled"
              : "asleep"
          : tick.morningSleepers.includes(r.id)
            ? "asleep"
            : "awake") as "awake" | "asleep" | "nightowl" | "startled";
      return {
        id: r.id,
        hunger: r.hunger,
        energy: r.energy,
        mood: r.mood,
        bond: r.bond,
        state,
        cold: tick.coldIds.includes(r.id),
        statusFx: [
          ...(tick.statusFx[r.id] ?? []),
          ...(collapsedEntry
            ? [{ key: "collapse", label: "気絶して眠っている", tone: "debuff", emoji: "💤", source: "元気切れ" }]
            : []),
        ],
        skills: {
          fishing: tick.skills[r.id]?.fishing ?? 0,
          cooking: tick.skills[r.id]?.cooking ?? 0,
          building: tick.skills[r.id]?.building ?? 0,
          observing: tick.skills[r.id]?.observing ?? 0,
        },
        birthday: BIRTHDAYS[r.id as ResidentId],
        isBirthdayToday: birthdayOf(localDate) === r.id,
        memories: memByResident.get(r.id) ?? [],
        location: collapsedEntry
          ? (collapsedEntry.spot as "indoor" | "tent" | "outdoor")
          : locateResident(r.id, {
              // A startled resident sat up where they were sleeping:
              // their place is the sleeper's place, awake pose and all.
              state: state === "startled" ? "asleep" : state,
              phase: tick.phase,
              weather: tick.weather,
              hour: tick.hour,
              localDate,
              sleepSpots: tick.sleepSpots,
              buildStage: tick.buildStage,
              napping: tick.napping.includes(r.id),
              shelteredNap: tick.napSheltered.includes(r.id),
              outing: tick.outings.includes(r.id),
              thrownOut: tick.thrownOut.includes(r.id),
            }),
      };
    }),
    affinities: affRows.map((a) => ({ a: a.a, b: a.b, value: a.value })),
    log: logRows.map(toLogOut),
    gifts: giftRows.map((g) => ({
      id: g.id,
      characterId: g.characterId,
      itemName: g.itemName,
      isFood: g.isFood === 1,
      created_at: g.createdAt.toISOString(),
    })),
    pantry: pantryRows
      .filter((p) => p.qty > 0)
      .map((p) => ({ itemName: p.itemName, kind: p.kind, qty: p.qty })),
    farm: farmRows.map((p) => ({
      id: p.id,
      cropName: p.cropName,
      stage: p.stage,
      wateredToday: p.wateredKey === localDate,
    })),
    counts: countRows.map((c) => ({ characterId: c.characterId, kind: c.kind, count: c.count })),
    memories: albumMemories,
    overrides: { weather: tick.weatherOverride, phase: tick.phaseOverride, promptWeather: tick.promptWeather },
    kaitaku: (() => {
      const kt = tick.kaitaku;
      const projects = activeProjects();
      const cur = kt.cycle > 0 && tick.buildStage < KAITAKU_PROJECTS.length
        ? (KAITAKU_PROJECTS[tick.buildStage] as KaitakuProjectDef)
        : null;
      return {
        cycle: kt.cycle,
        active: kt.cycle > 0,
        unlocked: kaitakuUnlocked(kt, tick.buildStage),
        naturalUnlocked: tick.buildStage >= projects.length,
        unlockForce: kt.unlockForce,
        day: kaitakuDayOf(kt, localDate),
        arrivedDay: kt.arrivedDay,
        variant: kt.variant,
        materials: kt.materials,
        tools: { axe: toolTier(kt, "axe"), pick: toolTier(kt, "pick"), rod: toolTier(kt, "rod") },
        hut: kt.cycle > 0 && !!kt.hut && !buildUnlocked(tick.buildStage, "bonfire"),
        hutDay: kt.hut,
        fortune:
          kt.cycle > 0 && kt.fortune && kt.fortune.day === localDate
            ? { act: kt.fortune.act, label: kt.fortune.label, by: kt.fortune.by }
            : null,
        cloth: { fiber: kt.fiber, thread: kt.thread, cloth: kt.cloth, blankets: kt.blankets },
        tentTier: tentTierOf(kt), // 0 = branch-and-leaf lean-to, 1 = canvas tent
        gadgets: kt.gadgets,
        explored: kt.explored,
        cleared: Math.round(kt.cleared),
        caveDepth: caveDepthFor(kt, tick.buildStage),
        deepest: kt.deepest,
        relics: kt.relics,
        finds: kt.finds,
        fireKeeper: kt.fireKeeper ? { id: kt.fireKeeper.id, rain: kt.fireKeeper.rain, night: kt.fireKeeper.night } : null,
        flood: tick.riverFlood,
        needs: cur
          ? MATERIAL_KEYS.filter((m) => (cur.need[m] ?? 0) > 0).map((m) => ({ key: m, need: cur.need[m] ?? 0, have: kt.materials[m] }))
          : [],
        completed: kt.cycle > 0 && tick.buildStage >= KAITAKU_PROJECTS.length,
        completedDay: kt.completedDay,
        history: kt.history,
        workJob: tick.workJob,
      };
    })(),
    build: await (async () => {
      const [st] = await db.select().from(schema.worldState).limit(1);
      const design = parseDesignState(st?.buildDesign);
      const designs = parseDesigns(st?.buildDesigns);
      const bg = parseBgState(st?.buildBg);
      // The client reads paintings, anchors and designs by the CURRENT
      // land's local stage number (0-10); the stored keys are global
      // stage ids, so only this land's entries are passed on, re-keyed.
      const base = gidOf(0);
      const localKey = (k: string): string | null => {
        const n = Number(k);
        if (!Number.isInteger(n) || n < base || n >= base + GID_STRIDE) return null;
        return String(n - base);
      };
      // 開拓編: a frontier painting adopted at the wrong tent tier
      // (a canvas tent before any cloth, a lean-to after it) is not
      // served to the live garden — the tick re-queues its repaint
      // and the fallback backdrop bridges the gap. Stage 0 has no
      // shelter in it, so it is never filtered. (The album keeps its
      // own stage-based resolution: a memory shows the painting as
      // adopted, which is how the land looked when it was filed.)
      const tierNow = tentTierOf(tick.kaitaku);
      const tierOk = (globalKey: string, localStage: number): boolean =>
        tick.kaitaku.cycle === 0 ||
        localStage < 1 ||
        (bg.tentTiers[globalKey] ?? 1) === tierNow;
      const landKeys = Object.entries(bg.keys)
        .map(([k, v]) => {
          const lk = localKey(k);
          return lk != null && tierOk(k, Number(lk)) ? ([lk, v] as const) : null;
        })
        .filter((e): e is readonly [string, string] => e != null);
      const bgUrls: Record<string, string> = {};
      if (ctx) {
        const resolved = await Promise.all(
          landKeys.map(async ([stageKey, blobKey]) => {
            try {
              return [stageKey, await blobUrl(blobKey)] as const;
            } catch {
              // A missing blob simply falls back to the built-in painting.
              return null;
            }
          }),
        );
        for (const r of resolved) {
          if (r) bgUrls[r[0]] = r[1];
        }
      }
      return {
        stage: tick.buildStage,
        progress: tick.buildProgress,
        current:
          tick.buildStage < activeProjects().length
            ? (() => {
                const p = activeProjects()[tick.buildStage] as BuildProject;
                return { key: p.key, name: p.name, emoji: p.emoji, desc: p.desc };
              })()
            : null,
        completedNames: activeProjects().slice(0, tick.buildStage).map((p) => p.name),
        design:
          design && design.forStage === gidOf(tick.buildStage)
            ? { proposals: design.proposals, adopted: design.adopted }
            : null,
        designs: Object.fromEntries(
          Object.entries(designs)
            .map(([k, v]) => [localKey(k), { name: v.name, proposer: v.proposer, by: v.by }] as const)
            .filter((e) => e[0] != null),
        ),
        bgUrls,
        bgAnchors: Object.fromEntries(
          Object.entries(bg.anchors)
            .map(([k, v]) => {
              const lk = localKey(k);
              return lk != null && tierOk(k, Number(lk)) ? ([lk, v] as const) : null;
            })
            .filter((e): e is readonly [string, BgAnchors] => e != null),
        ),
        bgPending: bg.pending,
        gid: gidOf(tick.buildStage),
        unlocked: unlockedFacilities(tick.buildStage),
      };
    })(),
  };
}

// ------------------------------------------ resident memories （覚えていること）
// A light episodic memory per resident: short notes about memorable
// things that happened TO them — who did it (a resident id, "sensei",
// or "" for the world), a one-line description, a feeling tag, and
// when. Memories never move stats directly; they ride along as
// context when dialogue and reactions are generated, tilting the
// tone (a resident dropped yesterday braces a little today; one who
// was carried while collapsed trusts the carrier; a disliked gift is
// remembered the next time a similar one shows up). They fade with
// time: strength 1 is forgotten after ~2 days, 2 after ~5 days, 3
// after ~14 days — and each resident keeps at most 8, the weakest
// and oldest going first. The world diary (world_log) and the album
// (memories table) are separate records and are never touched here.
type MemoryFeeling =
  | "うれしい" | "かなしい" | "びっくり" | "ありがたい"
  | "すねてる" | "たのしい" | "はずかしい" | "こわい";

const MEMORY_MAX = 8;
const MEMORY_FADE_MS: Record<number, number> = {
  1: 2 * 24 * 3_600_000,
  2: 5 * 24 * 3_600_000,
  3: 14 * 24 * 3_600_000,
};

type MemoryRow = typeof schema.residentMemories.$inferSelect;

// Load one resident's live memories (newest first), pruning what has
// faded or overflowed the cap as a side effect. Pruning is by age
// first (past the strength's fade window) and then by overflow:
// weakest first, oldest first within a strength.
async function loadMemories(db: Db, residentId: string): Promise<MemoryRow[]> {
  const now = Date.now();
  const rows = await db
    .select()
    .from(schema.residentMemories)
    .where(eq(schema.residentMemories.residentId, residentId));
  const alive: MemoryRow[] = [];
  const dead: number[] = [];
  for (const r of rows) {
    const fade = MEMORY_FADE_MS[r.strength] ?? (MEMORY_FADE_MS[1] as number);
    if (now - r.createdAt.getTime() > fade) dead.push(r.id);
    else alive.push(r);
  }
  if (alive.length > MEMORY_MAX) {
    const ranked = [...alive].sort(
      (x, y) => y.strength - x.strength || y.createdAt.getTime() - x.createdAt.getTime(),
    );
    for (const extra of ranked.slice(MEMORY_MAX)) dead.push(extra.id);
    const keepIds = new Set(ranked.slice(0, MEMORY_MAX).map((r) => r.id));
    alive.splice(0, alive.length, ...alive.filter((r) => keepIds.has(r.id)));
  }
  for (const id of dead) {
    await db.delete(schema.residentMemories).where(eq(schema.residentMemories.id, id));
  }
  return alive.sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime());
}

// Record one memorable event for a resident. The same event from the
// same actor within 12 hours refreshes the existing note instead of
// stacking a duplicate (repeated petting is one warm memory, not
// eight); an older duplicate is replaced. Memory must never break
// the world, so failures are swallowed.
async function remember(
  db: Db,
  residentId: string,
  m: { actor: string; text: string; feeling: MemoryFeeling; strength: 1 | 2 | 3 },
): Promise<void> {
  try {
    const now = Date.now();
    const rows = await db
      .select()
      .from(schema.residentMemories)
      .where(eq(schema.residentMemories.residentId, residentId));
    const dup = rows.find((r) => r.actor === m.actor && r.text === m.text);
    if (dup) {
      if (now - dup.createdAt.getTime() < 12 * 3_600_000) {
        await db
          .update(schema.residentMemories)
          .set({
            createdAt: new Date(now),
            strength: Math.max(dup.strength, m.strength),
            feeling: m.feeling,
          })
          .where(eq(schema.residentMemories.id, dup.id));
        return;
      }
      await db.delete(schema.residentMemories).where(eq(schema.residentMemories.id, dup.id));
    }
    await db.insert(schema.residentMemories).values({
      residentId,
      actor: m.actor,
      text: m.text,
      feeling: m.feeling,
      strength: m.strength,
    });
    await loadMemories(db, residentId); // prune to the cap / fade
  } catch {
    // A memory that fails to save is simply forgotten.
  }
}

function memoryWhenLabel(at: Date, now = Date.now()): string {
  const days = Math.floor((now - at.getTime()) / (24 * 3_600_000));
  if (days <= 0) return "今日";
  if (days === 1) return "昨日";
  if (days < 7) return `${days}日前`;
  const weeks = Math.floor(days / 7);
  return weeks <= 1 ? "先週" : `${weeks}週間前`;
}

// The memory lines one resident carries into a scene, most relevant
// first: memories about the people present (aboutIds) before the
// rest, newest first within each group, at most 4 lines.
async function memoryLinesFor(db: Db, residentId: string, aboutIds: string[]): Promise<string[]> {
  const mems = await loadMemories(db, residentId);
  const relevant = mems.filter((m) => aboutIds.includes(m.actor));
  const rest = mems.filter((m) => !aboutIds.includes(m.actor));
  return [...relevant, ...rest]
    .slice(0, 4)
    .map((m) => `（${memoryWhenLabel(m.createdAt)}）${m.text}［${m.feeling}］`);
}

// A prompt block of what the cast remembers — about each other and
// about せんせい — for generated scenes. Empty when nobody remembers
// anything yet. The instruction keeps the effect a tilt, not a
// recital: memories colour reactions, they are not narrated back.
async function memoryContextBlock(db: Db, ids: string[]): Promise<string> {
  try {
    const parts: string[] = [];
    for (const id of ids) {
      const about = [...ids.filter((x) => x !== id), "sensei"];
      const lines = await memoryLinesFor(db, id, about);
      if (lines.length > 0) {
        parts.push(`${NAMES[id as ResidentId]}の記憶:\n${lines.map((l) => `・${l}`).join("\n")}`);
      }
    }
    if (parts.length === 0) return "";
    return `覚えていること（各キャラの心に残っている出来事。反応の寄りにだけ、さりげなく反映すること: 身構える・甘える・少しよそよそしい・懐く等。台詞で記憶をいちいち説明したり、蒸し返して説教したりしない）:\n${parts.join("\n")}`;
  } catch {
    return "";
  }
}

// The same, focused on one resident facing せんせい (talk / touch /
// gift reactions): their memories of せんせい first, then the rest.
async function senseiMemoryNote(db: Db, residentId: string, extraAbout: string[] = []): Promise<string> {
  try {
    const lines = await memoryLinesFor(db, residentId, ["sensei", ...extraAbout]);
    if (lines.length === 0) return "";
    return `\n${NAMES[residentId as ResidentId]}が覚えていること（反応の寄りにだけさりげなく反映し、台詞で説明しないこと）:\n${lines.map((l) => `・${l}`).join("\n")}`;
  } catch {
    return "";
  }
}

// ------------------------------------------------------------- inference

const dialogueSchema = z.object({
  narration: z.string(),
  lines: z.array(z.object({ speaker: z.string(), text: z.string() })).min(1).max(6),
});

function personaBlock(ids: string[]): string {
  return ids
    .map((id) => `・${NAMES[id as ResidentId]}（id: ${id}）: ${PERSONAS[id as ResidentId]}`)
    .join("\n");
}

function statLine(r: ResidentRow): string {
  const h = r.hunger < 35 ? "お腹ペコペコ" : r.hunger < 60 ? "少しお腹が空いた" : "お腹いっぱい";
  const e = r.energy < 30 ? "とても眠い" : r.energy < 55 ? "少し眠い" : "元気";
  const m = r.mood < 35 ? "ご機嫌ななめ" : r.mood < 60 ? "ふつう" : "ごきげん";
  return `${NAMES[r.id as ResidentId]}: ${h}・${e}・${m}`;
}

async function genDialogue(
  ctx: Ctx,
  system: string,
  prompt: string,
  fallback: { narration: string; lines: Line[] },
): Promise<{ narration: string; lines: Line[] }> {
  try {
    const out = await ctx.inference.complete(prompt, { system, schema: dialogueSchema });
    const lines = out.lines
      .filter((l) => RESIDENT_IDS.includes(l.speaker as ResidentId))
      .map((l) => ({ speaker: l.speaker, text: l.text.slice(0, 120) }));
    if (lines.length === 0) return fallback;
    return { narration: out.narration.slice(0, 200), lines };
  } catch {
    return fallback;
  }
}

// Autonomous-event dialogue: same generation path as user interactions,
// conditioned on the participants' personas, live stats, pairwise affinity,
// phase, and the event's trigger. The fixed template text for each event is
// passed as the fallback, so a generation failure never stops the world.
async function genEventDialogue(
  ctx: Ctx,
  args: {
    participants: ResidentRow[];
    situation: string;
    phase: Phase;
    weather?: Weather;
    affinityNote?: string;
    fallback: { narration: string; lines: Line[] };
  },
): Promise<{ narration: string; lines: Line[] }> {
  const ids = args.participants.map((r) => r.id);
  if (ids.length === 0) return args.fallback;
  // What the participants remember — about each other and about
  // せんせい — tilts the scene's reactions (see memoryContextBlock).
  const memBlock = await memoryContextBlock(getDb(ctx), ids);
  const prompt = [
    `登場キャラ:\n${personaBlock(ids)}`,
    `今の状態:\n${args.participants.map(statLine).join("\n")}`,
    args.affinityNote ? `仲の良さ: ${args.affinityNote}` : "",
    memBlock,
    `時間帯: ${PHASE_LABEL[args.phase]}`,
    args.weather ? `天気: ${WEATHER_LABEL[args.weather]}（天気の話題や仕草が自然に入るなら、さりげなく反映してよい）` : "",
    `場面: ${args.situation}`,
    "この場面の短い会話と、地の文の描写（narration）を書いてください。speakerにはキャラのidを使ってください。",
  ]
    .filter(Boolean)
    .join("\n\n");
  const out = await genDialogue(
    ctx,
    "あなたは小さな箱庭で暮らすちびキャラたちの会話を書く作家です。日本語で、各キャラの口調と性格を厳密に守ってください。",
    prompt,
    args.fallback,
  );
  // Hard guarantee for every event: a generated line may only come
  // from a listed participant. The model occasionally lets a
  // bystander chime in, and a bystander may be standing in another
  // scene entirely — those lines are dropped, and if nothing is
  // left, the event falls back to its fixed text. (genDialogue
  // returns the fallback object itself on failure, so identity
  // tells the two apart.)
  if (out === args.fallback) return out;
  const lines = out.lines.filter((l) => ids.includes(l.speaker));
  return lines.length > 0 ? { narration: out.narration, lines } : args.fallback;
}

// ------------------------------------------------- startled awake
// When せんせい throws an event at a garden where residents are
// asleep, whether the event wakes them is decided BEFORE any line
// is written — and a "wakes" decision is recorded as real state
// (a startled span in misc, ~30 minutes) before generation, so the
// dialogue, the narration, the scene state and the energy billing
// can never disagree about who is awake. A non-waking event leaves
// the sleepers asleep: their only lines are sleepy murmurs, and the
// narration must not claim they woke.
const STARTLED_SPAN_MS = 30 * 60_000;

// Outings （おでかけ）: when an outdoor activity event fires, its
// participants are out for this long (scene placement and casting
// agree with the diary). FORCE kinds are the forceKind values a
// prompted / debug outing may carry; EVENT kinds are the diary
// kinds whose participants earn a span when the event fires.
const OUTING_SPAN_MS = 45 * 60_000;
const OUTING_FORCE_KINDS = new Set([
  "logging", "forage", "cave", "explore", "fishing", "building",
  "farm", "hideandseek", "tag", "snowman", "hut", "fiber",
]);
const OUTING_EVENT_KINDS = new Set([
  "logging", "forage", "cave", "explore", "fishing", "building",
  "farm", "hideandseek", "tag", "snowman", "hut", "pickup", "fiber",
  // A cooked meal and a seasonal rite gather everyone awake at the
  // fire / rite spot outdoors, so their participants are out there
  // in the scene afterwards as well.
  "cooking", "meal", "seasonal",
]);

// Work jobs （作業）: the gathering activities a world prompt can
// ask for whose point is a haul — wood, food, stones, finds. Being
// asked does not gather anything: the prompt starts a job
// (MiscState.workJob), the crew is out for the duration below, and
// only when the work time has elapsed does a tick run the event
// for real and land the haul with its diary entry. Play and
// social prompts (tag, hide-and-seek, cooking, a nap…) are not
// jobs: they happen in the moment, as before.
const WORK_JOB_KINDS = new Set(["logging", "forage", "cave", "fishing", "explore", "fiber"]);
const WORK_JOB_MS: Record<string, number> = {
  logging: 6 * 60_000, // 伐採・小枝集め
  forage: 5 * 60_000, // 採集
  fishing: 5 * 60_000, // 釣り
  explore: 8 * 60_000, // 探検
  cave: 10 * 60_000, // 洞窟探検・石拾い
  fiber: 5 * 60_000, // 繊維あつめ
};

// 🥶 さむい (chilly): minutes of cold outdoor exposure in a day
// that grant the status, and the heavy total that joins the next
// morning's cold roll.
const CHILL_GRANT_MIN = 60;
const CHILL_HEAVY_MIN = 150;

// ------------------------------------------------- world prompt intent
// A せんせいのひとこと can name something concrete: an activity the
// residents can actually do （釣り・畑仕事・料理・工事・かくれんぼ・
// おにごっこ・拾い物・探検・採集・小枝集め・木集め・伐採・石拾い・繊維あつめ・雪だるま・
// お昼寝・工作・布づくり・占い）, or a change in the sky itself
// （雨・雪・晴れ・虹・流れ星）, or something warm to RECEIVE
// （湯たんぽ・毛布・カイロ・温かい飲み物 — a delivery: the あったか
// status lands on the cold and the sleeping, and the thing stays
// in the item box). Those prompts must not end as
// narration: the activity runs as a real event through the tick's
// own machinery, and the sky actually changes state. Detection is
// two-pass (see resolveWorldIntent below): a semantic judgment by
// the model is primary, and this keyword pass is the conservative
// fallback — only clear activity / weather words count in it, and
// anything ambiguous stays a pure scene, as before. (The
// gathering words mattered in practice: 「みんなで石拾い」 once fell
// through to a pure scene, so the diary claimed stones were found
// while no stone ever reached the item box — words and state must
// agree, so the wish now runs the real gathering event of the land
// the residents live on.)
const WEATHER_JA: Record<Weather, string> = { sunny: "晴れ", rain: "雨", snow: "雪" };

interface WorldIntent {
  activity?: string; // a forceKind the tick can dispatch
  activityLabel?: string;
  gate?: string; // BUILD_PROJECTS key the activity needs (pond / farm)
  gateName?: string;
  weather?: Weather;
  rainbow?: boolean;
  star?: boolean;
  // A wish to warm the residents / deliver something warm （湯たんぽ・
  // 毛布・カイロ・温かい飲み物…): the named thing, when the prompt
  // carries one. Like a sky wish this is not an activity — it is a
  // delivery, and postWorldPrompt applies it as real state (the
  // あったか status on the cold and the sleeping, さむい lifted, the
  // thing itself left in the item box) before any scene is written.
  warmItem?: string;
}

// The sky in force for a date, judged from a world-state row before
// any tick runs: debug override > world-prompt weather > the day's
// stored roll (deterministically re-rolled when the stored one is
// for another date). Mirrors the priority the tick itself applies.
function skyInForce(
  st:
    | {
        weather?: string | null;
        weatherKey?: string | null;
        weatherOverride?: string | null;
        miscState?: string | null;
      }
    | undefined,
  localDate: string,
): Weather {
  if (st?.weatherOverride && ["sunny", "rain", "snow"].includes(st.weatherOverride)) {
    return st.weatherOverride as Weather;
  }
  const misc = parseMisc(st?.miscState);
  if (misc.promptWeather && misc.promptWeather.day === localDate) {
    return misc.promptWeather.weather as Weather;
  }
  if (st && st.weatherKey === localDate && st.weather) return st.weather as Weather;
  return rollWeather(localDate);
}

// Warmth deliveries: a wish naming something that warms the body
// （湯たんぽ・毛布・カイロ・温かい飲み物） or plainly asking to warm
// the residents （温めて・暖かくして）. A bare 「湯たんぽ」 counts —
// せんせい said exactly that once and nothing happened, because no
// pass had a home for the word: it is not an activity the residents
// perform, it is something the world RECEIVES. Returns the thing's
// name (used as the あったか status's source and the item-box row),
// or null when the prompt carries no warmth wish. 毛布 asked to be
// MADE （織る・作る・編む） is not a delivery — that wish belongs to
// the weave activity / the judge, so it is left alone here.
function detectWarmItem(prompt: string): string | null {
  if (/湯たんぽ|ゆたんぽ/.test(prompt)) return "湯たんぽ";
  if (/ホッカイロ|カイロ/.test(prompt)) return "カイロ";
  if (/毛布|ブランケット/.test(prompt) && !/織|編|作っ|作る|作ろ/.test(prompt)) return "毛布";
  const drink = prompt.match(
    /温かい(お茶|紅茶|スープ|ミルク|ココア|飲み物|白湯|甘酒)|あったかい(お茶|スープ|飲み物)|ホットミルク|熱いお茶/,
  );
  if (drink) return drink[0].replace(/^あったかい/, "温かい");
  if (/温かいもの|あったかいもの/.test(prompt)) return "温かいもの";
  if (/温めて|温める|暖めて|暖める|温かくして|暖かくして|あったかくして|体を温|身体を温/.test(prompt)) {
    return "温かいもの";
  }
  return null;
}

function detectWorldIntent(prompt: string, frontier: boolean): WorldIntent {
  const intent: WorldIntent = {};
  // Sky first: a rainbow wish implies the rain clearing; "晴れ" wins
  // over "雨" so 「雨が止んで晴れて」 reads as clearing, not rainfall.
  if (/虹/.test(prompt)) intent.rainbow = true;
  else if (/晴れ|晴天|日が差|太陽が出|日差し/.test(prompt)) intent.weather = "sunny";
  else if (/雪が降|雪降|雪にして|雪にな|初雪|雪景色/.test(prompt)) intent.weather = "snow";
  else if (/雨が降|雨降|雨にして|雨にな|土砂降り|夕立|にわか雨/.test(prompt)) intent.weather = "rain";
  if (/流れ星/.test(prompt)) intent.star = true;
  // Activities: first clear match wins.
  if (/釣り|魚釣り/.test(prompt)) {
    intent.activity = "fishing";
    intent.activityLabel = "釣り";
    intent.gate = "pond";
    intent.gateName = "池";
  } else if (/畑|水やり|収穫/.test(prompt)) {
    intent.activity = "farm";
    intent.activityLabel = "畑仕事";
    intent.gate = "farm";
    intent.gateName = "畑";
  } else if (/料理|自炊|ごはん作り|ご飯作り|ごはんを作|ご飯を作|ごはん作って|ご飯作って|ごはん作る|ご飯作る|クッキング/.test(prompt)) {
    intent.activity = "cooking";
    intent.activityLabel = "ごはん作り";
  } else if (/工事|建築|建てて|建てよう|建てる/.test(prompt)) {
    intent.activity = "building";
    intent.activityLabel = "工事";
  } else if (/かくれんぼ/.test(prompt)) {
    intent.activity = "hideandseek";
    intent.activityLabel = "かくれんぼ";
  } else if (/おにごっこ|鬼ごっこ/.test(prompt)) {
    intent.activity = "tag";
    intent.activityLabel = "おにごっこ";
  } else if (/洞窟/.test(prompt) && frontier) {
    // Bare hands, the cave round is stone-gathering at the cave
    // mouth and the river bed; with a pick it becomes a digging
    // trip. Either way the haul is real (materials / finds).
    intent.activity = "cave";
    intent.activityLabel = "洞窟探検";
  } else if (/探検/.test(prompt)) {
    // みとら's home ground on the frontier. The garden has no wilds
    // to explore, so there the same wish becomes a round of walking
    // the garden and finding things — a real pickup, not a pretend
    // expedition.
    intent.activity = frontier ? "explore" : "pickup";
    intent.activityLabel = "探検";
  } else if (/採集|きのみ|木の実|山菜|きのこ|キノコ/.test(prompt)) {
    intent.activity = frontier ? "forage" : "pickup";
    intent.activityLabel = "採集";
  } else if (/糸を紡|糸紡ぎ|糸作り|糸を作|糸つく|糸にして/.test(prompt) && frontier) {
    // 糸作って: thread itself, not the whole cloth chain — a
    // dedicated spin dispatch (doSpin), so the ask ends with
    // thread made even when the chain is sitting on the weaving
    // step (where plain 布づくり would weave a blanket instead).
    // Sits above the 繊維 branch: an explicit thread-making ask
    // names its product, where bare 繊維 only names the material.
    intent.activity = "spin";
    intent.activityLabel = "糸紡ぎ";
    intent.gate = "workbench";
    intent.gateName = "作業台";
  } else if (/繊維/.test(prompt)) {
    // Fiber for the cloth chain: its own gathering trip (a work
    // job), never the generic 集めて → pickup round below — the
    // stems must actually reach the fiber stock. On the old garden
    // there is no cloth chain, so the wish is a pickup round.
    intent.activity = frontier ? "fiber" : "pickup";
    intent.activityLabel = "繊維あつめ";
  } else if (
    /小枝|木材|伐採|薪|丸太|木集め|木拾い|枝拾い|枝集め/.test(prompt) ||
    /枝を(集め|拾)/.test(prompt) ||
    /木(を|と)?[^。]{0,8}(集め|拾|伐|切|採|取|とっ)/.test(prompt)
  ) {
    // Wood for the projects. 「木を集めて」 used to fall through to
    // the generic 集めて → pickup branch below, so the residents
    // went off and found a trinket while no wood ever reached the
    // stockpile — being told to gather wood must run the logging
    // round itself （小枝集め before the first axe, felling after
    // it; doLogging picks by tool tier). 木の実 never lands here:
    // the forage branch above claims it first.
    intent.activity = frontier ? "logging" : "pickup";
    intent.activityLabel = /小枝/.test(prompt) ? "小枝集め" : "木集め";
  } else if (/石拾い|石集め|石を拾|石を集め/.test(prompt)) {
    // The screenshot wish: 「みんなで石拾い」. In the garden it is a
    // pickup round (the pools are full of stones); on the frontier,
    // gathering stones is the cave-mouth / river-bed round.
    intent.activity = frontier ? "cave" : "pickup";
    intent.activityLabel = "石拾い";
  } else if (/拾い物|拾って|拾おう|拾う|集めて|集めよう|集める|探し物|宝探し/.test(prompt)) {
    intent.activity = "pickup";
    intent.activityLabel = "拾い物";
  } else if (/雪だるま/.test(prompt)) {
    // Runs only when snow is actually on the ground — postWorldPrompt
    // checks the sky before dispatching, because the forced snowman
    // builder (a debug convenience) would otherwise build one in
    // any weather.
    intent.activity = "snowman";
    intent.activityLabel = "雪だるま作り";
  } else if (/お昼寝|昼寝/.test(prompt)) {
    intent.activity = "nap";
    intent.activityLabel = "お昼寝";
  } else if (/工作|道具を作|道具作り/.test(prompt) && frontier) {
    intent.activity = "craft";
    intent.activityLabel = "工作";
  } else if (/布を織|布織り|布作り|織って|織ろう|織る/.test(prompt) && frontier) {
    intent.activity = "weave";
    intent.activityLabel = "布づくり";
    intent.gate = "workbench";
    intent.gateName = "作業台";
  } else if (/占い|占って|占おう/.test(prompt) && frontier) {
    intent.activity = "fortune";
    intent.activityLabel = "ノクスの占い";
  }
  // Warmth is independent of any activity above: 「湯たんぽを持って
  // 寝なさい」 delivers the bottle AND puts them to bed.
  const warmItem = detectWarmItem(prompt);
  if (warmItem) intent.warmItem = warmItem;
  return intent;
}

// ------------------------------------------------- world prompt intent, judged
// The keyword pass above is only a fallback. Substring matching
// cannot keep up with how a wish can be phrased — 「みんなでご飯
// 作って」 matched nothing (the table had ご飯作り / ご飯を作 but
// not the plain 作って), so the wish dissolved into a scene that
// merely *described* cooking while no meal ever happened, and the
// same miss kept recurring one keyword at a time. The primary pass
// therefore asks the model to judge the wish's intent semantically:
// what the residents are being asked to do, what sky is being
// wished for, and whether the wish asks for a concrete action at
// all. The merge in resolveWorldIntent is the structure that keeps
// the two passes from fighting:
//   1. Canon hard guards win over everything — 木の実・きのみ is
//      always gathering (never logging), an explicit 石拾い・石集め
//      is always stone-gathering, and an explicit 糸作り・糸紡ぎ is
//      always thread-spinning (never mere fiber gathering). Those
//      disambiguations were fixed by hand after real misroutes;
//      they are not the judge's to undo.
//   2. A high-confidence judged activity wins over the keyword
//      pass: the judge sees the object and the context (「作って」
//      with food is cooking, with a building is construction),
//      where substrings only see luck.
//   3. Otherwise the keyword pass stands, so every phrasing that
//      fires today keeps firing even when the judge hesitates or
//      is unavailable (judge failure = keyword behaviour, exactly
//      as before this pass existed).
//   4. The sky is a union: either pass may name it, and a rainbow
//      or shooting star named by either counts.
//   5. A wish the judge reads as a concrete request that maps to
//      no event the garden can run (swimming; a frontier craft on
//      the old garden) is NOT smoothed into a pretend scene: it
//      comes back as an unfulfilled request, and the diary scene
//      must honestly say it did not happen.
const worldIntentJudgeSchema = z.object({
  activity: z.enum([
    "none", "fishing", "farm", "cooking", "building", "hideandseek", "tag",
    "cave", "explore", "forage", "logging", "stone", "pickup", "fiber",
    "snowman", "nap", "craft", "weave", "spin", "fortune",
  ]),
  weather: z.enum(["none", "sunny", "rain", "snow"]),
  rainbow: z.boolean(),
  star: z.boolean(),
  warm: z.boolean(),
  actionRequest: z.boolean(),
  requestLabel: z.string(),
  confidence: z.enum(["high", "low"]),
});
type WorldIntentJudgment = z.infer<typeof worldIntentJudgeSchema>;
type SemanticActivity = Exclude<WorldIntentJudgment["activity"], "none">;

async function judgeWorldIntent(
  ctx: Ctx,
  prompt: string,
  frontier: boolean,
): Promise<WorldIntentJudgment | null> {
  try {
    return await ctx.inference.complete(
      [
        `小さな箱庭を見守る人が、住人たちへ次のひと言を投げかけました: 「${prompt}」`,
        `住人たちが暮らす場所: ${frontier ? "開拓地（森・川・洞窟のある新しい土地）" : "元の庭"}`,
        "このひと言の意図を判定してください。activity は、住人に実際にやってほしい具体的な行動が読み取れる場合にだけ、次の中から最も合うものを1つ選んでください（複数ある場合は、最初に・最も強く求められているもの）:",
        "- fishing: 釣りをする（釣りに行く・魚を釣る・釣ってくる等も含む）",
        "- farm: 畑仕事（水やり・収穫・畑の世話）",
        "- cooking: 食事の用意（ご飯や料理を作る・焼く・煮る・みんなで食べる・何か食べさせる等、食事を作って食べること全般。言い回しは問わない）",
        "- building: 工事・建築（建物や施設を作る・建てる・工事を進める）",
        "- hideandseek: かくれんぼ / tag: おにごっこ",
        "- cave: 洞窟に入る・洞窟探検 / explore: 土地や森の探検（洞窟以外）",
        "- forage: 山や野で食べられるものを採る（きのみ・木の実・山菜・きのこ等を採集する）",
        "- logging: 木に関する資材集め（木・木材・薪・枝・丸太を集める・切る・伐る）",
        "- fiber: 繊維集め（布の材料になる丈夫な草の茎・植物繊維を採ってくる。対象が「繊維」と明示されている場合）",
        "- stone: 石を拾う・集める",
        "- pickup: 落ち物を拾う・ものを集める・探し物・宝探し（対象が木・石・食べ物でない汎用の収集）",
        "- snowman: 雪だるまを作る / nap: お昼寝・休んで寝る",
        "- craft: 工作・道具作り（斧や道具など小物を作る）/ weave: 布を織る・布作り / fortune: ノクスに占ってもらう",
        "- spin: 糸を紡ぐ・糸を作る（布の材料になる糸そのものを作ること。布や毛布を織るのは weave、繊維を採ってくるだけなら fiber）",
        "判定の優先順位と注意:",
        "- 対象物が決め手: 「作って」でも対象が食事なら cooking、建物・施設なら building、道具・小物なら craft、雪だるまなら snowman。対象が木・枝なら logging、石なら stone、食べられる自然のものなら forage",
        "- 木の実・きのみは forage であって logging ではない",
        "- 「集めて」だけでは決めない: 対象が木なら logging、石なら stone、食べ物なら forage、繊維なら fiber、それ以外・対象不明の収集なら pickup",
        "- 単なる情景・感想・挨拶だけで、住人に行動を求めていない場合は activity=none かつ actionRequest=false",
        "- 行動を求めているが上記のどれにも当てはまらない場合（泳ぐ・飛ぶ等、この庭に仕組みのない行動）は activity=none、actionRequest=true とし、requestLabel に求められている行動を短い日本語で書くこと",
        "- どちらにも取れて確信が持てない場合は confidence=low にすること",
        "weather は空への願いがあれば sunny / rain / snow（「雨をやませて」「晴れてほしい」は sunny、「雨を降らせて」は rain、「雪を降らせて」は snow）、なければ none。rainbow は虹を願う場合、star は流れ星を願う場合に true。天気と行動は両立するので、両方ある場合は両方を答えること。",
        "warm は、湯たんぽ・毛布・カイロ・温かい飲み物など体を温めるものを届ける／用意する願い、または住人を温めてほしいという願いがある場合に true（activity とは独立に判定すること。温めるもの自体を「作る」願い——毛布を織る等——は warm ではなく activity 側で答えること）。warm=true の願いはこの庭で実際に叶えられるので、actionRequest の判定では「仕組みのない行動」として扱わないこと。",
        "requestLabel: activity がある場合はその行動の短い日本語名（例: ごはん作り）。activity=none の場合は空文字でよい（actionRequest=true の場合を除く）。",
      ].join("\n"),
      { schema: worldIntentJudgeSchema },
    );
  } catch {
    // No judgment, no override: the keyword pass decides alone.
    return null;
  }
}

// Map a judged semantic activity onto the land's real machinery.
// Gathering wishes land on different events per land (the keyword
// pass encodes the same table); frontier-only crafts have no event
// on the old garden and come back as an unfulfilled label instead
// of a pretend scene.
function intentFromSemantic(
  activity: SemanticActivity,
  frontier: boolean,
): { intent: WorldIntent; unfulfilledLabel?: string } {
  const mk = (a: string, label: string, gate?: string, gateName?: string): { intent: WorldIntent } => ({
    intent: { activity: a, activityLabel: label, ...(gate ? { gate, gateName } : {}) },
  });
  switch (activity) {
    case "fishing": return mk("fishing", "釣り", "pond", "池");
    case "farm": return mk("farm", "畑仕事", "farm", "畑");
    case "cooking": return mk("cooking", "ごはん作り");
    case "building": return mk("building", "工事");
    case "hideandseek": return mk("hideandseek", "かくれんぼ");
    case "tag": return mk("tag", "おにごっこ");
    case "snowman": return mk("snowman", "雪だるま作り");
    case "nap": return mk("nap", "お昼寝");
    case "pickup": return mk("pickup", "拾い物");
    case "explore": return mk(frontier ? "explore" : "pickup", "探検");
    case "forage": return mk(frontier ? "forage" : "pickup", "採集");
    case "logging": return mk(frontier ? "logging" : "pickup", "木集め");
    case "fiber": return mk(frontier ? "fiber" : "pickup", "繊維あつめ");
    case "stone": return mk(frontier ? "cave" : "pickup", "石拾い");
    case "cave":
      return frontier ? mk("cave", "洞窟探検") : { intent: {}, unfulfilledLabel: "洞窟探検" };
    case "craft":
      return frontier ? mk("craft", "工作") : { intent: {}, unfulfilledLabel: "工作" };
    case "weave":
      return frontier
        ? mk("weave", "布づくり", "workbench", "作業台")
        : { intent: {}, unfulfilledLabel: "布づくり" };
    case "spin":
      return frontier
        ? mk("spin", "糸紡ぎ", "workbench", "作業台")
        : { intent: {}, unfulfilledLabel: "糸紡ぎ" };
    case "fortune":
      return frontier ? mk("fortune", "ノクスの占い") : { intent: {}, unfulfilledLabel: "占い" };
    default: return { intent: {} };
  }
}

async function resolveWorldIntent(
  ctx: Ctx,
  prompt: string,
  frontier: boolean,
): Promise<{ intent: WorldIntent; unfulfilledLabel: string | null }> {
  const keyword = detectWorldIntent(prompt, frontier);
  const judged = await judgeWorldIntent(ctx, prompt, frontier);
  if (!judged) return { intent: keyword, unfulfilledLabel: null };
  const intent: WorldIntent = { ...keyword };
  // Sky: a union of both passes (rule 4) — a judged sky fills a
  // keyword miss, and an explicit keyword sky is never argued away.
  if (!intent.weather && judged.weather !== "none") intent.weather = judged.weather;
  if (judged.rainbow) intent.rainbow = true;
  if (judged.star) intent.star = true;
  // Warmth joins the same union: either pass may name the delivery,
  // and the keyword pass's item name wins when it has one.
  if (judged.warm && !intent.warmItem) intent.warmItem = "温かいもの";

  // Canon hard guards (rule 1).
  let guard: SemanticActivity | null = null;
  if (/木の実|きのみ|キノミ/.test(prompt)) guard = "forage";
  else if (/石拾い|石集め|石を拾|石を集め/.test(prompt)) guard = "stone";
  else if (/糸を紡|糸紡ぎ|糸作り|糸を作|糸つく/.test(prompt)) guard = "spin";
  else if (/繊維/.test(prompt)) guard = "fiber";

  let unfulfilledLabel: string | null = null;
  if (guard) {
    const mapped = intentFromSemantic(guard, frontier);
    intent.activity = mapped.intent.activity;
    intent.activityLabel = mapped.intent.activityLabel;
    intent.gate = mapped.intent.gate;
    intent.gateName = mapped.intent.gateName;
  } else if (judged.confidence === "high" && judged.activity !== "none") {
    const mapped = intentFromSemantic(judged.activity, frontier);
    if (mapped.intent.activity) {
      intent.activity = mapped.intent.activity;
      intent.activityLabel = mapped.intent.activityLabel;
      intent.gate = mapped.intent.gate;
      intent.gateName = mapped.intent.gateName;
    } else if (!intent.activity) {
      // A frontier-only craft wished on the old garden (rule 5) —
      // unless the keyword pass found something runnable instead.
      unfulfilledLabel = mapped.unfulfilledLabel ?? null;
    }
  }
  // A concrete request no event can honour (rule 5). A warmth
  // delivery IS honourable (it lands as real state below), so it
  // never reads as unfulfilled.
  if (!intent.activity && !intent.warmItem && !unfulfilledLabel && judged.actionRequest && judged.activity === "none") {
    unfulfilledLabel = judged.requestLabel.trim() || "その行動";
  }
  return { intent, unfulfilledLabel };
}

const wakeJudgeSchema = z.object({
  wakes: z.boolean(),
  everyone: z.boolean(),
});

async function judgeWorldPromptWake(
  ctx: Ctx,
  promptText: string,
): Promise<{ wakes: boolean; everyone: boolean }> {
  // An explicit instruction to wake them is decisive on its own.
  if (/目を覚ま|目覚め|起こし|起こす|起きて|たたき起/.test(promptText)) {
    return { wakes: true, everyone: true };
  }
  try {
    return await ctx.inference.complete(
      [
        `夜、子どもたちが眠っている小さな庭に、見守る人が次の出来事を投げかけました: 「${promptText}」`,
        "この出来事は、眠っている子たちを実際に目覚めさせるほどのものでしょうか。判断基準:",
        "- 地震・落雷・爆発音・大きな物音・何かが倒れる・火事など、突然の大きな物理的衝撃や騒音 → wakes=true（庭全体を揺るがす規模なら everyone=true、一部の子が目覚める程度なら everyone=false）",
        "- 流れ星・初雪・静かな雨・そよ風・願いごと・月明かり・遠くの音など、静かで穏やかな出来事 → wakes=false",
        "- 眠っている子が気づかないような出来事 → wakes=false",
      ].join("\n"),
      { schema: wakeJudgeSchema },
    );
  } catch {
    // No positive judgment, no waking: the safe default keeps the
    // sleepers asleep and their reactions sleepy.
    return { wakes: false, everyone: false };
  }
}

const actionResult = z.object({ entry: logEntrySchema, ok: z.literal(true) });

// giveItem also reports the classified kind and the stat deltas that
// were actually applied (after clamping), so the client can show
// effect chips next to the reaction.
const giftResult = z.object({
  entry: logEntrySchema,
  ok: z.literal(true),
  kindLabel: z.string(),
  kindEmoji: z.string(),
  favorite: z.boolean(),
  curedCold: z.boolean(),
  effects: z.array(
    z.object({
      stat: z.enum(["hunger", "energy", "mood", "bond"]),
      delta: z.number(),
    }),
  ),
  // Gift review （審査）: the judged strength, whether the recipient
  // disliked it, the special-effect labels that fired, the recorded
  // reason, who a share spread reached, and the poses the client
  // should play for the moment (drink / read / music / sulk…).
  strengthLabel: z.string(),
  disliked: z.boolean(),
  specials: z.array(z.string()),
  reason: z.string(),
  spreadTo: z.array(z.string()),
  actorPoses: z.array(z.object({ id: z.string(), pose: z.string() })),
});

// In-process throttles for touch interactions: the diary gets at most one
// touch entry per character per 30 s, and a placed-pair conversation at
// most once per pair per minute. Lines and stat effects are unaffected.
const lastTouchLogAt = new Map<string, number>();
const lastPairTalkAt = new Map<string, number>();
let lastTowerFormAt = 0;
let lastCheerLogAt = 0;

// Debug operations are written to the diary with kind "debug" so they
// can never be mistaken for natural events later. High-frequency tweaks
// (sliders, pantry +/−) are throttled per target so the diary stays
// readable; deliberate one-shot operations always log.
const lastDebugLogAt = new Map<string, number>();
async function debugLog(db: Db, text: string, throttleKey?: string) {
  if (throttleKey) {
    const last = lastDebugLogAt.get(throttleKey) ?? 0;
    if (Date.now() - last < 20_000) return;
    lastDebugLogAt.set(throttleKey, Date.now());
  }
  await addLog(db, "debug", "デバッグ操作", text, [], []);
}

// One act of care for a resident with a cold today (a pet / hug, a
// warm food gift). Two care actions cure the cold early; returns true
// when this action was the cure, so the caller can log the recovery.
async function careForCold(db: Db, localDate: string, id: string): Promise<boolean> {
  const [st] = await db.select().from(schema.worldState).limit(1);
  if (!st) return false;
  const health = parseHealth(st.healthState);
  if (health.coldDay !== localDate || !health.coldIds.includes(id)) return false;
  health.care[id] = (health.care[id] ?? 0) + 1;
  let cured = false;
  if ((health.care[id] ?? 0) >= 2) {
    health.coldIds = health.coldIds.filter((x) => x !== id);
    delete health.care[id];
    cured = true;
  }
  await db.update(schema.worldState)
    .set({ healthState: JSON.stringify(health) })
    .where(eq(schema.worldState.id, 1));
  return cured;
}

async function logColdCure(db: Db, id: string) {
  await addLog(
    db, "cold", "風邪、治ってきた",
    `${NAMES[id as ResidentId]}は温かくしてもらって、風邪が治ってきたみたい。`,
    [{ speaker: id, text: CURE_FALLBACKS[id as ResidentId] }],
    [id],
  );
}

const okResponse = z.object({ ok: z.literal(true) });

// Interior remodel （模様替え） action responses.
const remodelMeetingResponse = z.object({
  ok: z.literal(true),
  status: z.enum(["meeting", "doneToday", "notBuilt"]),
  proposals: z.array(z.object({ name: z.string(), desc: z.string(), proposer: z.string() })),
  adopted: z.number().nullable(),
});
const remodelAdoptResponse = z.object({
  ok: z.literal(true),
  status: z.enum(["adopted", "doneToday", "busy", "none"]),
  entry: logEntrySchema.nullable(),
});

// Steer tonight's sleep roll from outside the tick (a judged gift):
// forced owls (a strong energizer) and guaranteed sleepers (a sleepy
// drink) are recorded against tonight's nightKey. If the roll has
// already happened for tonight, the live roll is patched directly —
// an owl who drinks hot milk at 23:00 goes to bed, and a sleeper who
// somehow got the coffee would wake. The tick merges the recorded
// steering when it rolls the night (see runTick's night roll).
async function applyTonight(
  db: Db,
  localDate: string,
  localHour: number,
  opts: { addOwls?: string[]; addSleeps?: string[]; buildStage: number },
) {
  const [st] = await db.select().from(schema.worldState).limit(1);
  if (!st) return;
  const nk = tonightKeyFor(localDate, localHour);
  const misc = parseMisc(st.miscState);
  if (misc.fxTonight.night !== nk) misc.fxTonight = { night: nk, owlIds: [], sleepIds: [] };
  for (const id of opts.addOwls ?? []) {
    if (!misc.fxTonight.owlIds.includes(id)) misc.fxTonight.owlIds.push(id);
  }
  for (const id of opts.addSleeps ?? []) {
    if (!misc.fxTonight.sleepIds.includes(id)) misc.fxTonight.sleepIds.push(id);
  }
  const patch: { miscState: string; nightOwls?: string; sleepSpots?: string } = {
    miscState: JSON.stringify(misc),
  };
  if (st.nightKey === nk) {
    let owls = parseJson<string[]>(st.nightOwls, []);
    let owlsChanged = false;
    for (const id of opts.addOwls ?? []) {
      if (!owls.includes(id)) {
        owls.push(id);
        owlsChanged = true;
      }
    }
    const spots = parseJson<Record<string, SleepSpot>>(st.sleepSpots ?? "{}", {});
    let spotsChanged = false;
    for (const id of opts.addSleeps ?? []) {
      if (owls.includes(id)) {
        owls = owls.filter((o) => o !== id);
        owlsChanged = true;
      }
      if (!spots[id]) {
        spots[id] = buildUnlocked(opts.buildStage, "house")
          ? "indoor"
          : buildUnlocked(opts.buildStage, "bonfire")
            ? "tent"
            : "outdoor";
        spotsChanged = true;
      }
    }
    if (owlsChanged) patch.nightOwls = JSON.stringify(owls);
    if (spotsChanged) patch.sleepSpots = JSON.stringify(spots);
  }
  await db.update(schema.worldState).set(patch).where(eq(schema.worldState.id, 1));
}

// The judged gift path: the review's verdict, clamped by the server's
// tier guardrails and floored by the deterministic rules, is applied
// — stats, special effects riding the existing systems (tonight's
// owl roll, tomorrow morning, the nap roll, the farm, the diary) —
// and the whole judgement is written to the diary with its reason.
async function applyJudgedGift(
  ctx: Ctx,
  db: Db,
  tick: TickResult,
  args: {
    characterId: ResidentId;
    itemName: string;
    isFood: boolean;
    localHour: number;
    localDate: string;
    me: ResidentRow;
    review: GiftReview;
    pre: { kind: GiftKind; energizing: boolean; favorite: boolean };
    provenance: string;
    questDone: boolean;
    furnishNote: string;
  },
): Promise<z.infer<typeof giftResult>> {
  const { characterId, itemName, review, pre } = args;
  const me = args.me;
  const myName = NAMES[characterId];
  const clampTo = (v: number, range: [number, number]) => Math.max(range[0], Math.min(range[1], Math.round(v)));

  // Strength: the judged tier, raised by the item's own modifiers.
  const tierIdx = Math.max(
    STRENGTH_ORDER.indexOf(review.strength),
    STRENGTH_ORDER.indexOf(strengthFloorOf(itemName)),
  );
  const strength = STRENGTH_ORDER[tierIdx] as GiftStrength;
  const kind = review.category as GiftKind;
  const meta = GIFT_KIND_META[kind];
  const favorite = pre.favorite;

  // Likes & dislikes: the deterministic floors cannot be argued with.
  const floorReason = dislikeFloorOf(itemName, characterId);
  const disliked = floorReason !== null || review.verdict === "disliked";
  const reason = floorReason ?? review.reason;

  // Effects, clamped per tier; a disliked gift mostly lands on mood.
  const cl = TIER_CLAMPS[strength];
  const planned: Record<GiftStat, number> = { hunger: 0, energy: 0, mood: 0, bond: 0 };
  planned.hunger = clampTo(review.hunger, cl.hunger);
  planned.energy = clampTo(review.energy, cl.energy);
  planned.mood = clampTo(review.mood, cl.mood);
  if (disliked) {
    planned.mood = Math.min(planned.mood, floorReason ? -12 : -8);
    planned.hunger = Math.min(planned.hunger, 8);
    planned.energy = Math.min(planned.energy, 8);
    planned.bond = -2;
  } else {
    switch (kind) {
      case "meal":
      case "sweet":
      case "drink":
      case "pretty":
        planned.bond = 2;
        break;
      case "thing":
        planned.bond = favorite ? 8 : review.verdict === "liked" ? 6 : 4;
        break;
      case "other":
        planned.bond = review.verdict === "liked" ? 4 : 2;
        break;
      default:
        planned.bond = 0;
    }
    if (favorite && kind === "thing" && review.verdict === "liked") {
      planned.mood = Math.max(planned.mood, 14);
    }
  }
  // The energy cap lifts only with strength (90 / 95 / 100).
  if (planned.energy > 0) {
    planned.energy = Math.max(0, Math.min(planned.energy, TIER_ENERGY_CAP[strength] - me.energy));
  }

  // Special effects: the review's set, plus the deterministic ones
  // the item's own name guarantees.
  const specials = new Set<GiftSpecial>(review.specials);
  if (itemName.includes("激辛")) specials.add("spicy");
  if (itemName.includes("納豆") || itemName.includes("くさや")) specials.add("smelly");
  if (itemName.includes("目覚まし")) specials.add("alarm");
  if (itemName.includes("種") && (kind === "thing" || kind === "other")) specials.add("seed");
  if ((itemName.includes("本") || itemName.includes("マンガ") || itemName.includes("漫画")) && (kind === "thing" || kind === "other")) specials.add("reading");
  if (itemName.includes("おみくじ") || itemName.includes("フォーチュンクッキー")) specials.add("fortune");
  if (["鈴", "ハーモニカ", "楽器", "オルゴール", "笛", "太鼓", "ラッパ", "ギター", "バイオリン"].some((k) => itemName.includes(k))) specials.add("concert");
  if ((itemName.includes("ホールケーキ") || itemName.includes("鍋")) && (kind === "meal" || kind === "sweet")) specials.add("feast");
  if (tierIdx >= 2 && pre.energizing) specials.add("nightowl");
  // 規格外の元気ドリンクは一人で飲みきるものではなく、その場の
  // みんなで分け合う（せんせいの指定例：100倍濃縮コーヒーで
  // みんな夜ふかし）。波及は同じ所在の子だけ（groupで絞る）。
  if (strength === "extreme" && pre.energizing && kind === "drink") specials.add("share");
  if (disliked) {
    // A gift they hate is not shared, feasted on or celebrated.
    specials.delete("share");
    specials.delete("feast");
    specials.delete("concert");
  }

  // Who is actually here with the recipient right now (same place,
  // awake) — shares, feasts and concerts only reach them.
  const asleepNow = (id: string) => tick.phase === "night" && !tick.owls.includes(id) && !tick.startled.includes(id);
  const myLoc = tickLocOf(tick, args.localDate, characterId);
  const group = tick.residents.filter(
    (r) => r.id !== characterId && !asleepNow(r.id) && tickLocOf(tick, args.localDate, r.id) === myLoc,
  );

  // A big shared dish becomes a small feast instead of a solo gift
  // when there is actually someone here to share it with.
  const feastMode = specials.has("feast") && group.length >= 1;
  if (specials.has("feast") && !feastMode) specials.delete("feast");

  const before = { hunger: me.hunger, energy: me.energy, mood: me.mood, bond: me.bond };
  if (feastMode) {
    for (const r of [me, ...group]) {
      r.hunger = clamp(r.hunger + 25);
      r.mood = clamp(r.mood + 10);
      await saveResident(db, r);
    }
    me.bond = clamp(me.bond + 2);
    await saveResident(db, me);
  } else {
    me.hunger = clamp(me.hunger + planned.hunger);
    me.energy = clamp(me.energy + planned.energy);
    me.mood = clamp(me.mood + planned.mood);
    me.bond = clamp(me.bond + planned.bond);
    await saveResident(db, me);
  }
  const effects = (Object.keys(GIFT_STAT_META) as GiftStat[])
    .map((stat) => ({ stat, delta: me[stat] - before[stat] }))
    .filter((e) => e.delta !== 0);
  await bumpCount(db, characterId, "gift");

  // The gift is remembered by its recipient: an answered おねだり
  // and a favourite for long, a liked gift warmly, a disliked one
  // with a wince — the next gift reaction is generated knowing it.
  if (args.questDone) {
    await remember(db, characterId, {
      actor: "sensei",
      text: `おねだりしていた「${itemName}」をせんせいが届けてくれた`,
      feeling: "うれしい",
      strength: 3,
    });
  } else if (disliked) {
    await remember(db, characterId, {
      actor: "sensei",
      text: `せんせいにもらった「${itemName}」は苦手だった`,
      feeling: "かなしい",
      strength: 2,
    });
  } else if (favorite) {
    await remember(db, characterId, {
      actor: "sensei",
      text: `せんせいに好物の「${itemName}」をもらった`,
      feeling: "うれしい",
      strength: 3,
    });
  } else if (review.verdict === "liked") {
    await remember(db, characterId, {
      actor: "sensei",
      text: `せんせいに「${itemName}」をもらって嬉しかった`,
      feeling: "うれしい",
      strength: 2,
    });
  }

  // Share: an extreme item gets passed around the same place. The
  // energy of a strong drink reaches everyone who had a cup.
  const spreadTo: string[] = [];
  if (specials.has("share") && tierIdx >= 2 && !feastMode) {
    for (const r of group) {
      if (pre.energizing && kind === "drink") {
        r.energy = clamp(r.energy + 20);
        r.mood = clamp(r.mood + 6);
      } else if (kind === "meal" || kind === "sweet") {
        r.hunger = clamp(r.hunger + 12);
        r.mood = clamp(r.mood + 6);
      } else {
        r.mood = clamp(r.mood + 6);
      }
      await saveResident(db, r);
      spreadTo.push(r.id);
    }
  }

  // Tonight & tomorrow steering, and the same-day effect state.
  const owlIds: string[] = [];
  if (specials.has("nightowl")) {
    owlIds.push(characterId, ...spreadTo);
    await applyTonight(db, args.localDate, args.localHour, { addOwls: owlIds, buildStage: tick.buildStage });
  }
  if (specials.has("sleepy")) {
    await applyTonight(db, args.localDate, args.localHour, { addSleeps: [characterId], buildStage: tick.buildStage });
  }
  let seedNote = "";
  {
    const [st] = await db.select().from(schema.worldState).limit(1);
    const misc = parseMisc(st?.miscState);
    if (misc.fxDay !== args.localDate) {
      misc.fxDay = args.localDate;
      misc.fx = {};
    }
    const fx: ResidentFx = { ...(misc.fx[characterId] ?? {}) };
    if (specials.has("size-big")) fx.size = "big";
    if (specials.has("size-small")) fx.size = "small";
    if (specials.has("smelly")) {
      fx.smellyItem = itemName;
      fx.smellyFans = review.alsoLikes;
    }
    if (specials.has("wear")) fx.wearing = itemName;
    if (specials.has("fortune")) fx.luck = review.luck;
    if (specials.has("sleepy")) fx.sleepyNap = true;
    if (specials.has("reading")) {
      fx.readingUntil = Date.now() + 2 * 3_600_000;
      fx.readingItem = itemName;
      fx.readingDone = false;
    }
    // An extreme energizer's rebound is booked for the evening.
    if (strength === "extreme" && pre.energizing && !fx.crashDone) {
      const hoursToEvening = args.localHour < 17 ? Math.max(1, 17 - args.localHour) : 2;
      fx.crashAt = Date.now() + hoursToEvening * 3_600_000;
    }
    misc.fx[characterId] = fx;
    // Buffs / debuffs ride the shared status base.
    if (!disliked && kind === "drink" && pre.energizing) grantStatusFx(misc, characterId, "focus", 3, itemName);
    if (!disliked && (kind === "pretty" || kind === "sweet")) grantStatusFx(misc, characterId, "fragrant", 3, itemName);
    if (itemName.includes("星のかけら")) grantStatusFx(misc, characterId, "inspiration", 3, itemName);
    if (
      !disliked && (kind === "meal" || kind === "drink") &&
      (tick.weather !== "sunny" || seasonOf(args.localDate) === "冬")
    ) {
      grantStatusFx(misc, characterId, "warm", 14, itemName);
    }
    if (disliked) grantStatusFx(misc, characterId, "sulky", 3, itemName);
    const tomorrow = nextDateStr(args.localDate);
    if (specials.has("sleepy") || specials.has("spicy")) {
      if (misc.fxMorning.day !== tomorrow) {
        misc.fxMorning = { day: tomorrow, sleepyIds: [], spicyIds: [], applied: false };
      }
      if (specials.has("sleepy") && !misc.fxMorning.sleepyIds.includes(characterId)) {
        misc.fxMorning.sleepyIds.push(characterId);
      }
      if (specials.has("spicy") && !misc.fxMorning.spicyIds.includes(characterId)) {
        misc.fxMorning.spicyIds.push(characterId);
      }
    }
    if (specials.has("alarm")) {
      if (misc.fxAlarm.day !== tomorrow) misc.fxAlarm = { day: tomorrow, ids: [] };
      if (!misc.fxAlarm.ids.includes(characterId)) misc.fxAlarm.ids.push(characterId);
    }
    if (specials.has("seed")) {
      if (buildUnlocked(tick.buildStage, "farm") && !misc.fxPlanted) {
        const cropName = itemName.replace(/の種$/, "").replace(/種$/, "").trim() || "なぞの花";
        misc.fxPlanted = { name: cropName, plantedDay: args.localDate };
        seedNote = `種は畑の空いた場所に植えられた。`;
      } else if (buildUnlocked(tick.buildStage, "farm")) {
        seedNote = `畑では今育てているものがあるので、この種は次の機会に植えることにした。`;
        specials.delete("seed");
      } else {
        seedNote = `畑ができたら植えようと、種は大事にしまわれた。`;
        specials.delete("seed");
      }
    }
    await db.update(schema.worldState)
      .set({ miscState: JSON.stringify(misc) })
      .where(eq(schema.worldState.id, 1));
  }

  // Warm food/drink still cares for a cold — unless they hated it.
  let curedCold = false;
  if (
    !disliked &&
    (kind === "meal" || kind === "sweet" || kind === "drink") &&
    (await careForCold(db, args.localDate, characterId))
  ) {
    curedCold = true;
    await logColdCure(db, characterId);
  }

  // Building materials still go straight into the build.
  if (kind === "material") {
    const awakeRes = tick.residents.filter((r) => !asleepNow(r.id));
    const atSite = awakeRes.filter((r) => tickLocOf(tick, args.localDate, r.id) === "outdoor");
    const cast = [...atSite];
    if (!cast.some((r) => r.id === me.id)) cast.push(me);
    await addGiftMaterials(db, itemName);
    await applyBuildProgress(
      ctx, db, 12,
      cast.length > 0 ? cast : awakeRes.length > 0 ? awakeRes : tick.residents,
      tick.phase, tick.weather, args.localDate,
    );
  }

  // ---- the diary: the reaction, the reason, the effects.
  const actorPoses: { id: string; pose: string }[] = [];
  const fxText = effects
    .map((e) => `${GIFT_STAT_META[e.stat].icon}${GIFT_STAT_META[e.stat].label} ${e.delta >= 0 ? `+${e.delta}` : `${e.delta}`}`)
    .join(" ");
  const luckWord = review.luck >= 2 ? "大吉" : review.luck === 1 ? "吉" : review.luck === 0 ? "中吉" : review.luck === -1 ? "小凶" : "凶";
  const specialNotes: string[] = [];
  if (specials.has("nightowl")) specialNotes.push("目が冴えてしまって、今夜は眠れそうにない（夜更かし確定）。");
  if (spreadTo.length > 0) specialNotes.push(`同じ場所にいた${spreadTo.map((id) => NAMES[id as ResidentId]).join("、")}にもおすそ分けした。`);
  if (specials.has("sleepy")) specialNotes.push("なんだか眠くなってきたみたい。今夜はぐっすり眠れそう。");
  if (specials.has("size-big")) specialNotes.push("食べたら体が大きくなった！（今日だけ）");
  if (specials.has("size-small")) specialNotes.push("食べたら体が小さくなった！（今日だけ）");
  if (specials.has("smelly")) specialNotes.push("においが周りに広がって、近くの子が少し距離を取った。");
  if (specials.has("alarm")) specialNotes.push("明日の朝は目覚ましで早起きできそう。");
  if (specials.has("reading")) specialNotes.push(`「${itemName}」に夢中になって、しばらく没頭しそう。`);
  if (specials.has("fortune")) specialNotes.push(`今日の運勢は${luckWord}。`);
  if (specials.has("wear")) specialNotes.push(`今日は${itemName}を身につけて過ごすことにした。`);
  if (seedNote) specialNotes.push(seedNote);
  if (args.questDone) specialNotes.push("おねだりしていたものだった！特別に喜んでいる。");
  if (args.furnishNote) specialNotes.push(args.furnishNote);
  if (disliked) specialNotes.push("ちょっとしょんぼりしてしまった。");

  let entry: LogEntryOut;
  if (feastMode) {
    const cast = [me, ...group];
    const out = await genEventDialogue(ctx, {
      participants: cast,
      situation: `せんせいが持ってきた大きな「${itemName}」を、同じ場所にいたみんなで分け合って食べる小さなごちそうの場面。審査メモ: ${reason}。嬉しい反応を1人1行ずつ、短く。`,
      phase: tick.phase,
      weather: tick.weather,
      fallback: {
        narration: `${myName}のもとに届いた${itemName}は、みんなで分け合うごちそうになった。`,
        lines: cast.slice(0, 3).map((r) => ({
          speaker: r.id,
          text: r.id === characterId ? `${itemName}、みんなで食べるともっとおいしいね！` : "わーい、ごちそうだ！いただきます！",
        })),
      },
    });
    const narration = [
      `${myName}に${itemName}を渡した（${args.provenance}）。大きかったので、同じ場所にいたみんなで分け合って食べた。`,
      reason ? `審査メモ: ${reason}。` : "",
      ...specialNotes,
      fxText ? `（${fxText}）` : "",
    ].filter(Boolean).join("");
    entry = await addLog(db, "party", `みんなで${itemName}`, narration, out.lines, cast.map((r) => r.id));
    // A shared feast is remembered by everyone who ate.
    for (const r of cast) {
      await remember(db, r.id, {
        actor: "sensei",
        text: `せんせいの「${itemName}」をみんなで分け合って食べた`,
        feeling: "たのしい",
        strength: 2,
      });
    }
    for (const r of cast) actorPoses.push({ id: r.id, pose: "eatCake" });
  } else {
    const narration = [
      `${myName}に${itemName}を渡した（${args.provenance}）。`,
      reason ? `審査メモ: ${reason}。` : "",
      ...specialNotes,
      fxText ? `（${favorite && !disliked ? "⭐好物だったみたい！ " : ""}${fxText}）` : "",
    ].filter(Boolean).join("");
    entry = await addLog(db, "gift", `${myName}へ${itemName}`, narration, [
      { speaker: characterId, text: review.reaction },
    ], [characterId]);
    actorPoses.push({
      id: characterId,
      pose: disliked
        ? "sulk"
        : specials.has("reading")
          ? "read"
          : specials.has("concert")
            ? "music"
            : specials.has("spicy")
              ? "surprised"
              : kind === "drink"
                ? "drink"
                : kind === "meal"
                  ? "eatRamen"
                  : kind === "sweet"
                    ? "eatCake"
                    : "happy",
    });
  }

  // Too spicy: a dash for water, right now, with whoever saw it.
  if (specials.has("spicy")) {
    const witness = group[0];
    const waterPlace = buildUnlocked(tick.buildStage, "pond")
      ? "池"
      : buildUnlocked(tick.buildStage, "kitchen")
        ? "台所"
        : "焚き火の水瓶";
    const out = await genEventDialogue(ctx, {
      participants: witness ? [me, witness] : [me],
      situation: `「${itemName}」が辛すぎて、${myName}が「からい！」と${waterPlace}へ水を飲みに駆け込む小さな騒動。${witness ? `近くにいた${NAMES[witness.id as ResidentId]}の驚きや心配も1行。` : "本人の慌てた一言を1〜2行。"}短く。`,
      phase: tick.phase,
      weather: tick.weather,
      fallback: {
        narration: `${itemName}は${myName}には辛すぎたみたい。慌てて${waterPlace}へ水を飲みに走っていった。`,
        lines: [
          { speaker: characterId, text: "か、からい〜！お水、お水ちょうだい！" },
          ...(witness ? [{ speaker: witness.id, text: "だ、大丈夫？お水ここだよ！" }] : []),
        ],
      },
    });
    await addLog(db, "gift", "辛すぎてお水！", out.narration, out.lines, witness ? [characterId, witness.id] : [characterId]);
  }

  // Something that makes a sound draws everyone here into a little
  // impromptu concert.
  if (specials.has("concert") && group.length >= 2) {
    const cast = [me, ...group.slice(0, 3)];
    const out = await genEventDialogue(ctx, {
      participants: cast,
      situation: `せんせいにもらった「${itemName}」の音につられて、同じ場所にいたみんなが集まって即席の演奏会が始まる場面。審査メモ: ${reason}。楽しそうな短い反応を1人1行ずつ。`,
      phase: tick.phase,
      weather: tick.weather,
      fallback: {
        narration: `${itemName}の音色に誘われて、みんなが集まってきた。即席の演奏会のはじまりだ。`,
        lines: cast.slice(0, 3).map((r) => ({
          speaker: r.id,
          text: r.id === characterId ? "聞いて聞いて、いい音でしょ！" : "わぁ、素敵な音！混ぜて混ぜて。",
        })),
      },
    });
    for (const r of cast) {
      r.mood = clamp(r.mood + 6);
      await saveResident(db, r);
    }
    await addLog(db, "party", "即席演奏会", out.narration, out.lines, cast.map((r) => r.id));
    for (const r of cast) {
      if (!actorPoses.some((p) => p.id === r.id)) actorPoses.push({ id: r.id, pose: "music" });
    }
  } else if (specials.has("concert")) {
    specials.delete("concert");
  }

  const specialLabels = [...specials].map((s) =>
    s === "fortune" ? `🔮 今日の運勢: ${luckWord}` : SPECIAL_LABEL[s],
  );
  if (disliked) specialLabels.unshift("😞 しょんぼり");

  ctx.invalidateQueries();
  return {
    entry,
    ok: true as const,
    kindLabel: meta.label,
    kindEmoji: meta.emoji,
    favorite: favorite && !disliked,
    curedCold,
    effects,
    strengthLabel: STRENGTH_LABEL[strength],
    disliked,
    specials: specialLabels,
    reason,
    spreadTo,
    actorPoses,
  };
}

// ---------------------------------------------------------------- actions

// ------------------------------------------------- talk directives
// A clear action instruction inside a one-to-one talk （寝なさい・
// 起きて・食べて・こっち来て・糸作って) must change the world, not
// only the reply. The reply-only pattern is the failure this guards against:
// 「寝なさい」 answered with おやすみ lines while the resident
// stayed awake — and could be picked up a minute later, wide awake
// and shouting. The line between an instruction and ordinary chat
// is drawn semantically: decisive imperative keyword forms settle
// it on their own, everything else goes to the model judge, and a
// failed judgment means no directive (plain chat — a state change
// is never guessed).
type TalkDirective = "sleep" | "wake" | "eat" | "come" | "spin";

const talkDirectiveSchema = z.object({
  directive: z.enum(["sleep", "wake", "eat", "come", "spin", "none"]),
});

async function judgeTalkDirective(ctx: Ctx, message: string): Promise<TalkDirective | null> {
  if (/寝なさい|寝て|眠って|眠りなさい|寝る時間|もう寝/.test(message)) return "sleep";
  if (/起きて|起きなさい|目を覚ま|目覚め/.test(message)) return "wake";
  if (/こっち(に)?来て|こっち来|おいで|近くに来て/.test(message)) return "come";
  if (/糸を紡|糸紡ぎ|糸作って|糸を作って|糸作り|糸を作る|糸つくって|糸にして/.test(message)) return "spin";
  try {
    const out = await ctx.inference.complete(
      [
        `小さな庭で暮らす住民ひとりに、見守る人（せんせい）が話しかけました: 「${message}」`,
        "この言葉は、その住民への明確な「行動指示」ですか。次の中から1つ選んでください:",
        "- sleep: 今すぐ寝る・眠るよう促す指示（まだ起きている相手に「もう寝なさい」の意味で言う「おやすみ」を含む。すでに眠っている相手への挨拶だけの「おやすみ」は none）",
        "- wake: 起きる・目覚めるよう促す指示",
        "- eat: 今ある食べ物を、今その場で食べるよう促す指示（料理を作る依頼、食べ物の感想・質問は none）",
        "- come: 自分のいる場所（庭）へ来る・出てくるよう促す指示",
        "- spin: 糸を紡ぐ・糸を作るよう頼む指示（糸そのものを作る依頼。布や毛布を織る依頼、糸についての質問・感想は none）",
        "- none: 雑談・質問・感想・挨拶・願望など、上記以外すべて",
        "迷ったら none を選んでください。",
      ].join("\n"),
      { schema: talkDirectiveSchema },
    );
    return out.directive === "none" ? null : out.directive;
  } catch {
    return null;
  }
}

// Fixed fallback lines for directive outcomes, used when generation
// fails: by the time one of these is spoken, the state has actually
// changed (or honestly not), so the line agrees with the world.
const EAT_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "もぐもぐ…うまいじゃん！ぼく、お腹いっぱいになってきたよ！",
  mozuku: "もぐもぐ…！おいしーい！もづく、元気でてきたー！",
  rakasha: "もぐもぐ…ふふ、温かくておいしいです。ありがとうございます。",
  mitora: "もぐもぐ！おいしいおいしい！キラキラな味がする！",
  nox: "もぐもぐ…うん、悪くない。体が温まってきた。",
};
const FULL_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "ぼく、もうお腹いっぱいだよ！これ以上は入らないじゃん！",
  mozuku: "もづく、もうお腹ぱんぱんー！食べられないよー！",
  rakasha: "ふふ、もうお腹いっぱいです。気持ちだけ、いただきますね。",
  mitora: "もうお腹いっぱい！ぱんぱんだよ！",
  nox: "もう満ちている。これ以上は、入らない。",
};
const NOFOOD_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "食べたいけど…台所に何もないじゃん！何か採ってこようか？",
  mozuku: "食べたいー！でも台所、からっぽみたい…何か作らなきゃだねー！",
  rakasha: "食べたいのですが、台所に今すぐ食べられるものがありませんね…。",
  mitora: "食べたい！でも何もないみたい…探しに行こうかな！",
  nox: "食べ物が、ない。今は、待つしかないようだ。",
};
const COME_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "はーい！ぼく、来たよ！すぐ行くじゃん！",
  mozuku: "はーい！もづく、来たよー！なになにー？",
  rakasha: "はい、参りますね。そちらへ行きます。",
  mitora: "はーい！行く行く！何か見つけたの？",
  nox: "来た。…呼んだ？",
};

// Worn out (元気ほぼ0): the resident does not collapse on the spot,
// but their body will not follow them into work either — when an
// activity leaves without them, their reply has to say so (they
// wanted to go; they are too tired to move), never read as if they
// had joined in. Used by postWorldPrompt's reaction scene, both as
// the generation instruction and as these fixed fallback lines.
const EXHAUSTED_ENERGY = 10;
const EXHAUSTED_FALLBACKS: Record<ResidentId, string> = {
  mekabu: "ぼくも行きたいけど…もう体が動かないや。ここで応援してる！",
  mozuku: "行きたーい…けど、もづく、もうへとへとで体がついてこないの…。ここで見送るね…",
  rakasha: "私もお手伝いしたいのですが…もう疲れて、体が言うことをきいてくれなくて。ここで見送りますね。",
  mitora: "行きたい…けど、足がふらふらでもう動けないよぉ…。ここから見てるね…",
  nox: "行きたい気持ちはある。だが、体がもう限界だ。ここで休んで見送る。",
};


export const Actions = {
  getWorld: defineAction({
    description: "Advances the garden simulation to now and returns residents' stats, affinities, the world diary, and gifts.",
    request: z.object({
      localHour: z.number().int().min(0).max(23),
      localMinute: z.number().int().min(0).max(59).optional(),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: worldResponse,
    async handler(ctx, args) {
      // Deliberately ungated: opening the garden is what a visitor does.
      // It does advance the shared simulation (same tick as before), but
      // its dialogue generation is budgeted and visitor-metered in runTick.
      const db = ctx.db<typeof schema>();
      const tick = await runTick(ctx, db, { localHour: args.localHour, localMinute: args.localMinute, localDate: args.localDate });
      return buildWorld(db, tick, args.localDate, ctx);
    },
  }),

  talkToCharacter: defineAction({
    description: "The user speaks to one resident; the resident replies in character and the exchange is saved to the diary. A clear action instruction in the message （寝なさい・起きて・食べて・こっち来て・糸作って — judged semantically, with decisive imperative keyword forms settled directly) is executed for real before the reply is written: sleep starts an actual nap span (or sends a night owl back to bed for the night via applyTonight), wake clears a nap / records a startled span / pulls the morning wake-up forward, eat consumes a real pantry item and restores hunger, come records a real outing span that moves the resident into the garden, and a thread-making ask （糸作って・糸を紡いで） to らかしゃ makes her really spin thread into the frontier cloth stock — the tick's own spin step run on the spot (fiber −2 → thread +1, the yarn-scrap bonus included; when the fiber stock is short she gathers stems first and then spins, filing the usual 繊維あつめ / 糸紡ぎ diary entries). When the instruction cannot be carried out (already asleep, collapsed and unwakeable, too full, no food in the pantry, already outside, a spin ask to anyone but らかしゃ, or no workbench / cloth chain yet), the state is left alone and the reply says so — the diary never claims an action that did not happen. Ordinary chat and feelings stay words-only. The optional bystander is cast only from residents at the same place as the target who are not collapsed (a collapsed resident never joins another's conversation); a same-place resident in ordinary sleep may join as sleep-talk only, never as an awake observer.",
    request: z.object({
      characterId: z.enum(RESIDENT_IDS),
      message: z.string().trim().min(1).max(200),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: actionResult,
    async handler(ctx, args): Promise<z.infer<typeof actionResult>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = ctx.db<typeof schema>();
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const me = tick.residents.find((r) => r.id === args.characterId) as ResidentRow;
      const name = NAMES[args.characterId];
      // Asleep for every purpose of this conversation: tonight's
      // sleepers, the morning stagger, an afternoon nap in progress
      // and a collapse alike. (The old check missed the nap and the
      // stagger, so a resident the garden showed as asleep could
      // still answer — and be handled — wide awake.)
      let sleeping =
        (tick.phase === "night" && !tick.owls.includes(args.characterId) && !tick.startled.includes(args.characterId)) ||
        tick.morningSleepers.includes(args.characterId) ||
        tick.napping.includes(args.characterId) ||
        tick.collapsed.some((c) => c.id === args.characterId);
      // The bystander (相づち・見守り役） is cast under the same
      // reality rules as every other scene:
      // - a collapsed resident is unconscious — they NEVER join
      //   someone else's conversation, not even as sleep-talk;
      // - only a resident at the SAME place as the target may join
      //   (awake residents by their current place, sleepers by
      //   their sleeping spot — tickLocOf judges both);
      // - a same-place resident in ordinary sleep (not collapsed)
      //   may join as sleep-talk only, flagged via bystanderAsleep
      //   so the generation below never lets them comment or act
      //   like an awake observer.
      const asleepNow = (id: string) =>
        (tick.phase === "night" && !tick.owls.includes(id) && !tick.startled.includes(id)) ||
        tick.morningSleepers.includes(id) ||
        tick.napping.includes(id);
      const myLoc = tickLocOf(tick, args.localDate, args.characterId);
      const eligible = tick.residents.filter(
        (r) =>
          r.id !== args.characterId &&
          !tick.collapsed.some((c) => c.id === r.id) &&
          tickLocOf(tick, args.localDate, r.id) === myLoc,
      );
      const bystander: ResidentRow | null =
        eligible.length > 0
          ? (eligible[Math.floor(Math.random() * eligible.length)] as ResidentRow)
          : null;
      const bystanderAsleep = bystander ? asleepNow(bystander.id) : false;

      // --- a clear action instruction is executed BEFORE the
      // reply is written, and the reply is generated (or falls
      // back) from what actually happened — never the other way
      // round. `sleeping` is updated to the post-directive truth,
      // so the mood/bond bonus and the murmur framing below follow
      // the state the resident is really in afterwards.
      let directiveNote = "";
      let forcedFallback: { narration: string; lines: Line[] } | null = null;
      const directive = await judgeTalkDirective(ctx, args.message);
      const collapsed = tick.collapsed.some((c) => c.id === args.characterId);
      if (directive === "sleep") {
        if (collapsed) {
          directiveNote = `実際に起きたこと: ${name}は元気切れで深く眠っていて（気絶）、もともと眠っている。新たに寝たとは書かない。`;
        } else if (sleeping) {
          directiveNote = `実際に起きたこと: ${name}はもともと眠っている。新たに寝たとは書かず、眠ったままの様子として書くこと。`;
        } else if (tick.phase === "night" && tick.owls.includes(args.characterId)) {
          // A night owl told to sleep goes back to bed for the
          // night: tonight's roll is steered (applyTonight) and any
          // startled span is closed, so they are asleep everywhere.
          const [st] = await db.select().from(schema.worldState).limit(1);
          if (st) {
            const misc = parseMisc(st.miscState);
            if (misc.startled.some((s) => s.id === args.characterId)) {
              misc.startled = misc.startled.filter((s) => s.id !== args.characterId);
              await db
                .update(schema.worldState)
                .set({ miscState: JSON.stringify(misc) })
                .where(eq(schema.worldState.id, 1));
            }
          }
          await applyTonight(db, args.localDate, args.localHour, {
            addSleeps: [args.characterId],
            buildStage: tick.buildStage,
          });
          sleeping = true;
          directiveNote = `実際に起きたこと: ${name}は夜更かしをやめて、本当に寝床に戻って眠り始めた。今夜はもう起きてこない。返事は眠りに落ちる間際の一言にすること。`;
          forcedFallback = {
            narration: `${name}はあくびをして、寝床に戻っていった。`,
            lines: [{ speaker: args.characterId, text: NAP_FALLBACKS[args.characterId] }],
          };
        } else {
          // Awake in the daytime: a real nap starts now (~30 min)
          // — the same nap state the afternoon-nap event uses, so
          // the scene, later talks and touches all treat them as
          // asleep until it lapses.
          const [st] = await db.select().from(schema.worldState).limit(1);
          if (st) {
            const misc = parseMisc(st.miscState);
            const nowMs = Date.now();
            const live = misc.napUntil > nowMs ? misc.napIds : [];
            misc.napIds = [...new Set([...live, args.characterId])];
            misc.napUntil = Math.max(misc.napUntil > nowMs ? misc.napUntil : 0, nowMs + 30 * 60_000);
            misc.napDay = args.localDate;
            await db
              .update(schema.worldState)
              .set({ miscState: JSON.stringify(misc) })
              .where(eq(schema.worldState.id, 1));
          }
          me.energy = clamp(me.energy + 5);
          await saveResident(db, me);
          sleeping = true;
          directiveNote = `実際に起きたこと: ${name}は本当にその場で横になって眠り始めた（しばらく眠っている）。返事は眠りに落ちる間際の一言にすること。${
            tick.weather !== "sunny"
              ? buildUnlocked(tick.buildStage, "house") || buildUnlocked(tick.buildStage, "bonfire")
                ? `${tick.weather === "rain" ? "雨" : "雪"}が降っているので、屋根の下で眠っている。雪や雨の中、外で寝ているとは書かない。`
                : `${tick.weather === "rain" ? "雨" : "雪"}が降っているが、まだ屋根がないので、大きな木の下で眠っている。`
              : ""
          }`;
          forcedFallback = {
            narration: `${name}は毛布にくるまって、本当に眠り始めた。`,
            lines: [{ speaker: args.characterId, text: NAP_FALLBACKS[args.characterId] }],
          };
        }
      } else if (directive === "wake") {
        if (collapsed) {
          directiveNote = `実際に起きたこと: ${name}は元気切れで深く眠っていて（気絶）、声をかけても起きられなかった。起きたとは絶対に書かず、起きられないことが伝わる様子にすること。`;
        } else if (tick.napping.includes(args.characterId)) {
          const [st] = await db.select().from(schema.worldState).limit(1);
          if (st) {
            const misc = parseMisc(st.miscState);
            misc.napIds = misc.napIds.filter((id) => id !== args.characterId);
            if (misc.napIds.length === 0) misc.napUntil = 0;
            await db
              .update(schema.worldState)
              .set({ miscState: JSON.stringify(misc) })
              .where(eq(schema.worldState.id, 1));
          }
          sleeping = false;
          directiveNote = `実際に起きたこと: ${name}はお昼寝を終えて、本当に目を覚ました。眠そうでも、起きている返事にすること。`;
          forcedFallback = {
            narration: `${name}が目をこすりながら起き上がった。`,
            lines: [{ speaker: args.characterId, text: STARTLED_FALLBACKS[args.characterId] }],
          };
        } else if (
          tick.phase === "night" &&
          !tick.owls.includes(args.characterId) &&
          !tick.startled.includes(args.characterId)
        ) {
          // A night sleeper woken by a direct call: a real startled
          // span, the same mechanism big world events use.
          const [st] = await db.select().from(schema.worldState).limit(1);
          if (st) {
            const misc = parseMisc(st.miscState);
            const nowMs = Date.now();
            misc.startled = misc.startled.filter((s) => s.id !== args.characterId);
            misc.startled.push({ id: args.characterId, fromMs: nowMs, untilMs: nowMs + STARTLED_SPAN_MS });
            await db
              .update(schema.worldState)
              .set({ miscState: JSON.stringify(misc) })
              .where(eq(schema.worldState.id, 1));
          }
          sleeping = false;
          directiveNote = `実際に起きたこと: ${name}は呼びかけで本当に目を覚ました（しばらく起きている）。眠そうでも、起きている返事にすること。`;
          forcedFallback = {
            narration: `${name}が目をこすりながら起き上がった。`,
            lines: [{ speaker: args.characterId, text: STARTLED_FALLBACKS[args.characterId] }],
          };
        } else if (tick.morningSleepers.includes(args.characterId)) {
          // Still in bed past six: the call pulls today's wake-up
          // forward (the alarm mechanism), so they are up for real.
          const [st] = await db.select().from(schema.worldState).limit(1);
          if (st) {
            const misc = parseMisc(st.miscState);
            if (misc.fxAlarm.day !== args.localDate) misc.fxAlarm = { day: args.localDate, ids: [] };
            if (!misc.fxAlarm.ids.includes(args.characterId)) misc.fxAlarm.ids.push(args.characterId);
            await db
              .update(schema.worldState)
              .set({ miscState: JSON.stringify(misc) })
              .where(eq(schema.worldState.id, 1));
          }
          sleeping = false;
          directiveNote = `実際に起きたこと: ${name}は呼びかけで本当に目を覚ました。眠そうでも、起きている返事にすること。`;
          forcedFallback = {
            narration: `${name}が目をこすりながら起き上がった。`,
            lines: [{ speaker: args.characterId, text: STARTLED_FALLBACKS[args.characterId] }],
          };
        } else {
          directiveNote = `実際に起きたこと: ${name}はもともと起きている。新たに起きたとは書かない。`;
        }
      } else if (directive === "eat") {
        if (sleeping) {
          directiveNote = `実際に起きたこと: ${name}は眠っていて、今は食べられない。食べたとは書かない。`;
        } else if (me.hunger >= 97) {
          directiveNote = `実際に起きたこと: ${name}はお腹いっぱいで、もう食べられなかった。食べたとは書かない。`;
          forcedFallback = {
            narration: `${name}はお腹をさすって首を振った。`,
            lines: [{ speaker: args.characterId, text: FULL_FALLBACKS[args.characterId] }],
          };
        } else {
          const stock = (await db.select().from(schema.pantry)).filter((p) => p.qty > 0);
          const chosen = stock.find((p) => args.message.includes(p.itemName)) ?? stock[0];
          if (chosen && (await pantryTakeOne(db, chosen.itemName))) {
            me.hunger = clamp(me.hunger + 30);
            await saveResident(db, me);
            directiveNote = `実際に起きたこと: ${name}は台所の「${chosen.itemName}」を本当に食べた（お腹が回復した）。食べている・食べた様子の返事にすること。`;
            forcedFallback = {
              narration: `${name}が台所の${chosen.itemName}をもぐもぐ食べた。`,
              lines: [{ speaker: args.characterId, text: EAT_FALLBACKS[args.characterId] }],
            };
          } else {
            directiveNote = `実際に起きたこと: 台所に今すぐ食べられるものがなく、${name}は何も食べられなかった。食べたとは書かず、そのことが伝わる返事にすること。`;
            forcedFallback = {
              narration: `${name}は台所を見に行ったが、食べられるものはなかった。`,
              lines: [{ speaker: args.characterId, text: NOFOOD_FALLBACKS[args.characterId] }],
            };
          }
        }
      } else if (directive === "come") {
        if (sleeping) {
          directiveNote = `実際に起きたこと: ${name}は眠っていて、今は来られない。来たとは書かない。`;
        } else {
          const loc = tickLocOf(tick, args.localDate, args.characterId);
          if (loc === "outdoor") {
            directiveNote = `実際に起きたこと: ${name}はもともと庭にいる。わざわざ移動したとは書かない。`;
          } else {
            // A real outing span: their place is the garden now —
            // in the scene and in later casting alike.
            const [st] = await db.select().from(schema.worldState).limit(1);
            if (st) {
              const misc = parseMisc(st.miscState);
              const nowMs = Date.now();
              misc.outings = misc.outings.filter((o) => o.untilMs > nowMs && o.id !== args.characterId);
              misc.outings.push({ id: args.characterId, untilMs: nowMs + OUTING_SPAN_MS });
              await db
                .update(schema.worldState)
                .set({ miscState: JSON.stringify(misc) })
                .where(eq(schema.worldState.id, 1));
            }
            directiveNote = `実際に起きたこと: ${name}は本当に${loc === "tent" ? "テント" : "家"}から庭へ出て、せんせいのそばへ来た。来た様子の返事にすること。`;
            forcedFallback = {
              narration: `${name}が庭へ出てきた。`,
              lines: [{ speaker: args.characterId, text: COME_FALLBACKS[args.characterId] }],
            };
          }
        }
      } else if (directive === "spin") {
        // 糸作って: thread-spinning is らかしゃ's work, and being
        // asked must move the real stock (繊維→糸), exactly as the
        // tick's own spin step does — same costs, same diary
        // entries. When the fiber stock is short she gathers stems
        // first and spins with what she brought back, so the ask
        // still ends with thread made. Every other outcome is
        // stated honestly and changes nothing.
        if (args.characterId !== "rakasha") {
          directiveNote = `実際に起きたこと: 糸紡ぎはらかしゃの仕事で、${name}は糸を紡げなかった。紡いだとは絶対に書かず、「らかしゃに頼んでみて」という旨の返事にすること。`;
        } else if (collapsed) {
          directiveNote = `実際に起きたこと: らかしゃは元気切れで深く眠っていて（気絶）、糸は紡げなかった。紡いだとは書かない。`;
        } else if (sleeping) {
          directiveNote = `実際に起きたこと: らかしゃは眠っていて、糸は紡げなかった。紡いだとは書かず、眠ったままの様子として書くこと。`;
        } else if (tick.phase === "night") {
          directiveNote = `実際に起きたこと: 夜は糸紡ぎもお休みで、らかしゃは糸を紡がなかった。紡いだとは書かず、「明日ね」という旨の返事にすること。`;
        } else {
          const kt = await loadKaitaku(db);
          if (kt.cycle === 0) {
            directiveNote = `実際に起きたこと: 今の庭には布づくりの仕組み（繊維から糸を紡ぐ暮らし）がなく、らかしゃは糸を紡げなかった。紡いだとは書かない。`;
          } else if (!buildUnlocked(tick.buildStage, "workbench")) {
            directiveNote = `実際に起きたこと: まだ作業台がないので、らかしゃは糸を紡げなかった。紡いだとは書かず、「作業台ができたら紡ぐね」という旨の返事にすること。`;
          } else {
            const [spinSt] = await db.select().from(schema.worldState).limit(1);
            const spinMisc = parseMisc(spinSt?.miscState);
            const lucky =
              !!kt.fortune && kt.fortune.day === args.localDate && kt.fortune.act === "weave";
            let gathered = 0;
            if (kt.fiber < 2) {
              gathered = 2 + (Math.random() < 0.4 ? 1 : 0) + (lucky ? 1 : 0);
              kt.fiber += gathered;
              gainSkillXp(spinMisc, "rakasha", "observing");
              await addLog(
                db,
                "weave",
                `繊維あつめ：🌾繊維 +${gathered}`,
                "らかしゃが丈夫な草の茎を集めて、繊維をとった。糸を紡ぐための準備。",
                [{ speaker: "rakasha", text: "糸を紡ぐ前に、まず繊維を集めてきますね。" }],
                ["rakasha"],
              );
            }
            kt.fiber -= 2;
            let spun = 1 + (lucky ? 1 : 0);
            let scrap = false;
            if (!kt.milestones.yarnScrap) {
              const row = await itemBoxTake(db, "毛糸の切れ端");
              if (row) {
                scrap = true;
                spun += 1;
                kt.milestones.yarnScrap = args.localDate;
              }
            }
            kt.thread += spun;
            gainSkillXp(spinMisc, "rakasha", "cooking");
            await saveKaitaku(db, kt);
            if (spinSt) {
              await db
                .update(schema.worldState)
                .set({ miscState: JSON.stringify(spinMisc) })
                .where(eq(schema.worldState.id, 1));
            }
            await addLog(
              db,
              "weave",
              `糸紡ぎ：🧵糸 +${spun}`,
              `らかしゃが繊維をよって、糸を紡いだ。${scrap ? "持ち物箱の毛糸の切れ端も、つないで糸にした。" : ""}`,
              [{ speaker: "rakasha", text: "くるくる…ゆっくり紡げば、ちゃんと糸になりますね。" }],
              ["rakasha"],
            );
            directiveNote = `実際に起きたこと: らかしゃは頼まれて本当に糸を紡いだ（🧵糸 +${spun}）。${gathered > 0 ? `繊維が足りなかったので、先に草の茎を集めて繊維を${gathered}ぶん取ってから紡いだ。` : ""}紡ぎたての糸を見せながら、嬉しそうに報告する返事にすること。`;
            forcedFallback = {
              narration: `らかしゃが繊維をよって、糸を紡いだ。`,
              lines: [{ speaker: "rakasha", text: "できましたよ。くるくる紡いだ糸、見てください。" }],
            };
          }
        }
      }

      const fallback: { narration: string; lines: Line[] } = forcedFallback ?? (sleeping
        ? {
            narration: `${NAMES[args.characterId]}はすやすや眠っている。声をかけると、寝言みたいに小さく返事をした。`,
            lines: [{ speaker: args.characterId, text: "んん…あした…あそぼ…。" }],
          }
        : {
            narration: `${NAMES[args.characterId]}が顔を上げて、こちらを向いた。`,
            lines: [
              { speaker: args.characterId, text: "ん？呼んだ？聞いてるよ。" },
              ...(bystander && !bystanderAsleep && tick.phase !== "night"
                ? [{ speaker: bystander.id, text: "なになに、楽しそうな話？混ぜて混ぜて。" }]
                : []),
            ],
          });

      // Current buffs / debuffs flavour the reply (a sulky resident
      // answers sulkily, a focused one brightly, and so on).
      const [talkSt] = await db.select().from(schema.worldState).limit(1);
      const talkFx = statusFxView(
        parseMisc(talkSt?.miscState),
        args.characterId,
        args.localDate,
        tick.coldIds.includes(args.characterId),
      );
      const statusNote =
        talkFx.length > 0
          ? `\n今の状態効果: ${talkFx.map((s) => `${s.label}（出所: ${s.source}）`).join("、")} — 様子やノリにさりげなく反映してよい`
          : "";

      // What the resident remembers — above all about せんせい, and
      // about the bystander standing here — tilts the reply's tone
      // (wariness, clinginess, a small grudge). Context only.
      const memoryNote = await senseiMemoryNote(
        db,
        args.characterId,
        bystander ? [bystander.id] : [],
      );

      // How the bystander may take part, stated to the writer:
      // nobody eligible → the target answers alone; an awake
      // same-place bystander → the usual 相づち； a same-place
      // bystander in ordinary sleep → sleep-talk only, never an
      // awake observer's comment and never an action toward
      // someone else (no tucking anyone in).
      const bystanderNote = !bystander
        ? ""
        : bystanderAsleep
          ? `\n${NAMES[bystander.id as ResidentId]}は同じ場所で眠っている（気絶ではない）。加える場合は寝言としてのみ1行まで。起きている観察者のようなコメントや、他者への動作（毛布をかける等）のセリフは絶対に言わせないこと。`
          : `\n必要なら近くにいた${NAMES[bystander.id as ResidentId]}の相づちを1行まで足してください。`;
      const out = await genDialogue(
        ctx,
        "あなたは小さな箱庭で暮らすちびキャラたちの会話を書く作家です。日本語で、各キャラの口調と性格を守って、短く（1〜3行）自然な返事を書いてください。",
        `登場キャラ:\n${personaBlock(bystander ? [args.characterId, bystander.id] : [args.characterId])}\n\n今の状態:\n${statLine(me)}${me.bond >= 75 ? `\nなつき度: ${NAMES[args.characterId]}はせんせいにすっかり懐いていて、甘えた・嬉しそうな様子がにじむ` : ""}${statusNote}${memoryNote}\n時間帯: ${PHASE_LABEL[tick.phase]}${sleeping ? "（このキャラは眠っている。寝言のような返事にする）" : ""}${directiveNote ? `\n${directiveNote}` : ""}\n\n庭の外から見守っている人（せんせい）が${NAMES[args.characterId]}に話しかけた: 「${args.message}」\n${NAMES[args.characterId]}の返事を中心に書いてください。${bystanderNote}speakerにはキャラのidを使ってください。`,
        fallback,
      );

      const entry = await addLog(db, "talk", `${NAMES[args.characterId]}との会話`, out.narration, [
        { speaker: "sensei", text: args.message },
        ...out.lines,
      ], [args.characterId]);
      if (!sleeping) {
        me.mood = clamp(me.mood + 3);
        me.bond = clamp(me.bond + 1);
        await saveResident(db, me);
        await bumpCount(db, args.characterId, "talk");
      }
      ctx.invalidateQueries();
      return { entry, ok: true as const };
    },
  }),

  giveItem: defineAction({
    description: "The user gives an item to one resident, drawn from a real source: the item box (found things, with provenance), the pantry (kitchen stock), or せんせい's once-a-day delivery for free-typed items. The gift is judged by the model (category, strength from 薄い to 規格外， effects, special effects like forced night-owl / sulky dislikes / shared feasts, with the reason recorded) under server-side tier guardrails, falling back to the keyword classification when the review fails. Applied deltas and special labels are returned for display.",
    request: z.object({
      characterId: z.enum(RESIDENT_IDS),
      itemName: z.string().trim().min(1).max(40),
      isFood: z.boolean(),
      source: z.enum(["box", "pantry", "delivery"]).optional(),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: giftResult,
    async handler(ctx, args): Promise<z.infer<typeof giftResult>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = ctx.db<typeof schema>();
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const me = tick.residents.find((r) => r.id === args.characterId) as ResidentRow;
      const sleeping =
        (tick.phase === "night" && !tick.owls.includes(args.characterId) && !tick.startled.includes(args.characterId)) ||
        tick.morningSleepers.includes(args.characterId) ||
        tick.napping.includes(args.characterId) ||
        tick.collapsed.some((c) => c.id === args.characterId);

      // --- where the item comes from. Gifts are no longer
      // bottomless: the item box (things residents found, with
      // provenance), the pantry (kitchen stock), or せんせい's
      // once-a-day delivery for anything else. The stock is taken
      // before any effect is applied; an empty source refuses.
      const source = args.source ?? "delivery";
      let provenance = "";
      let questDone = false;
      let furnishNote = "";
      {
        const [stRow] = await db.select().from(schema.worldState).limit(1);
        const miscPre = parseMisc(stRow?.miscState);
        let miscTouched = false;
        if (source === "box") {
          const taken = await itemBoxTake(db, args.itemName);
          if (!taken) throw new Error(`持ち物箱に「${args.itemName}」がありません`);
          provenance = taken.foundBy
            ? `${NAMES[taken.foundBy as ResidentId] ?? taken.foundBy}が${taken.foundWhere || "庭"}で拾ってきたもの`
            : taken.foundWhere || "持ち物箱のもの";
        } else if (source === "pantry") {
          if (!(await pantryTakeOne(db, args.itemName))) {
            throw new Error(`台所の在庫に「${args.itemName}」がありません`);
          }
          provenance = "台所の在庫から";
        } else {
          if (miscPre.deliveryDay === args.localDate) {
            throw new Error("せんせいのお届け物は1日1回までです（また明日どうぞ）");
          }
          miscPre.deliveryDay = args.localDate;
          miscTouched = true;
          provenance = "せんせいのお届け物";
        }
        // An open おねだり for exactly this item, completed.
        if (miscPre.quest && miscPre.quest.id === args.characterId && miscPre.quest.itemName === args.itemName) {
          miscPre.quest = null;
          miscTouched = true;
          questDone = true;
          me.mood = clamp(me.mood + 12);
          me.bond = clamp(me.bond + 8);
          await saveResident(db, me);
          if (Math.random() < 0.4) {
            await itemBoxAdd(db, pick(PICKUP_POOLS[args.characterId]), {
              foundBy: args.characterId,
              foundWhere: "おねだりのお礼",
            });
          }
        }
        // A furnishing gift raises the current home's interior level.
        if (FURNISH_KEYWORDS.some((k) => args.itemName.includes(k))) {
          const which = buildUnlocked(tick.buildStage, "house")
            ? "house"
            : buildUnlocked(tick.buildStage, "bonfire")
              ? "tent"
              : null;
          if (which) {
            const cur = furnishLevelFor(miscPre, tick.buildStage, which);
            if (cur < FURNISH_MAX) {
              miscPre.furnish[which] = cur + 1;
              miscTouched = true;
              furnishNote = `${args.itemName}は${which === "house" ? "家" : "テント"}の備品になった（備品レベル${cur + 1}）。`;
              await markInteriorPending(db, `${which}-${cur + 1}`);
            }
          }
        }
        if (miscTouched) {
          await db.update(schema.worldState)
            .set({ miscState: JSON.stringify(miscPre) })
            .where(eq(schema.worldState.id, 1));
        }
      }

      await db.insert(schema.gifts).values({
        characterId: args.characterId,
        itemName: args.itemName,
        isFood: args.isFood ? 1 : 0,
      });

      // The gift is judged first (see reviewGift): the item itself,
      // its strength, this resident's likes / dislikes and name-origin
      // associations decide the effects and any special effect. A
      // sleeping recipient just gets the item by their pillow (the
      // legacy path below, no review), and a failed review falls back
      // to the legacy keyword path unchanged.
      const pre = classifyGift(args.itemName, args.isFood, args.characterId);
      if (!sleeping) {
        const review = await reviewGift(ctx, {
          itemName: args.itemName,
          isFood: args.isFood,
          characterId: args.characterId,
          pre,
          me,
          phase: tick.phase,
          weather: tick.weather,
          localDate: args.localDate,
        });
        if (review) {
          return await applyJudgedGift(ctx, db, tick, {
            characterId: args.characterId,
            itemName: args.itemName,
            isFood: args.isFood,
            localHour: args.localHour,
            localDate: args.localDate,
            me,
            review,
            pre,
            provenance,
            questDone,
            furnishNote,
          });
        }
      }

      // Stat effects by item kind (see classifyGift). Deltas are
      // planned per kind, then the actually-applied amounts (after
      // the 0–100 clamp) are what gets reported and logged.
      const { kind, energizing, favorite } = pre;
      const meta = GIFT_KIND_META[kind];
      const planned: Record<GiftStat, number> = { hunger: 0, energy: 0, mood: 0, bond: 0 };
      switch (kind) {
        case "meal":
          planned.hunger = 30; planned.mood = 8; planned.bond = 2;
          break;
        case "sweet":
          planned.hunger = 8;
          planned.mood = args.characterId === "rakasha" ? 18 : 14; // 甘党ボーナス
          planned.bond = 2;
          break;
        case "drink":
          planned.mood = 10; planned.bond = 2;
          if (energizing) planned.energy = 5;
          break;
        case "pretty":
          planned.mood = 10; planned.bond = 2;
          break;
        case "thing":
          planned.mood = favorite ? 14 : 8;
          planned.bond = favorite ? 8 : 4;
          break;
        case "material":
          planned.mood = 4;
          break;
        default: // other — the legacy generic gift
          planned.mood = 6; planned.bond = 2;
      }
      // A gift alone never fills the energy bar (cap the result at
      // 90): sleep stays the main way to recover energy.
      if (planned.energy > 0) {
        planned.energy = Math.max(0, Math.min(planned.energy, 90 - me.energy));
      }
      const before = { hunger: me.hunger, energy: me.energy, mood: me.mood, bond: me.bond };
      me.hunger = clamp(me.hunger + planned.hunger);
      me.energy = clamp(me.energy + planned.energy);
      me.mood = clamp(me.mood + planned.mood);
      me.bond = clamp(me.bond + planned.bond);
      const effects = (Object.keys(GIFT_STAT_META) as GiftStat[])
        .map((stat) => ({ stat, delta: me[stat] - before[stat] }))
        .filter((e) => e.delta !== 0);
      await saveResident(db, me);
      await bumpCount(db, args.characterId, "gift");

      // The gift is remembered: a favourite fondly and for long, an
      // ordinary kind gift lightly. (The judged path records its own
      // memories, including disliked gifts, in applyJudgedGift.)
      if (!sleeping) {
        if (favorite) {
          await remember(db, args.characterId, {
            actor: "sensei",
            text: `せんせいに好物の「${args.itemName}」をもらった`,
            feeling: "うれしい",
            strength: 3,
          });
        } else if (kind === "meal" || kind === "sweet" || kind === "drink" || kind === "pretty" || kind === "thing") {
          await remember(db, args.characterId, {
            actor: "sensei",
            text: `せんせいに「${args.itemName}」をもらった`,
            feeling: "うれしい",
            strength: 1,
          });
        }
      }

      // Something edible or drinkable (a meal, sweets, a warm drink /
      // soup) is care for a cold: enough care cures it early. This is
      // the same care path warm food gifts always used.
      let curedCold = false;
      if (
        (kind === "meal" || kind === "sweet" || kind === "drink") &&
        !sleeping &&
        (await careForCold(db, args.localDate, args.characterId))
      ) {
        curedCold = true;
        await logColdCure(db, args.characterId);
      }

      // A building-material gift goes straight into the current build:
      // the resident carries it to the site and construction jumps.
      // The completion celebration is cast from the residents who
      // are at the site (outside) plus the carrier — nobody
      // celebrates from another scene.
      if (kind === "material") {
        const awakeRes = tick.residents.filter(
          (r) =>
            !(tick.phase === "night" && !tick.owls.includes(r.id) && !tick.startled.includes(r.id)) &&
            !tick.collapsed.some((c) => c.id === r.id),
        );
        const atSite = awakeRes.filter((r) => tickLocOf(tick, args.localDate, r.id) === "outdoor");
        const cast = [...atSite];
        if (!sleeping && !cast.some((r) => r.id === me.id)) cast.push(me);
        await addGiftMaterials(db, args.itemName);
        await applyBuildProgress(
          ctx, db, 12,
          cast.length > 0 ? cast : awakeRes.length > 0 ? awakeRes : tick.residents,
          tick.phase, tick.weather, args.localDate,
        );
      }

      const fallback: { narration: string; lines: Line[] } = sleeping
        ? {
            narration: `${NAMES[args.characterId]}の枕元に${args.itemName}をそっと置いた。朝、起きたら気づくはず。`,
            lines: [{ speaker: args.characterId, text: "…すー…すー…。" }],
          }
        : {
            narration: `${NAMES[args.characterId]}に${args.itemName}を渡した。`,
            lines: [
              {
                speaker: args.characterId,
                text: args.isFood
                  ? `わぁ、${args.itemName}！いただきます…おいしい！ありがとう、せんせい！`
                  : `${args.itemName}！ほんとにいいの？ありがとう、大事にするね！`,
              },
            ],
          };

      const giftMemoryNote = sleeping ? "" : await senseiMemoryNote(db, args.characterId);
      const out = sleeping
        ? fallback
        : await genDialogue(
            ctx,
            "あなたは小さな箱庭で暮らすちびキャラたちの会話を書く作家です。日本語で、キャラの口調と性格を守って短い反応（1〜2行）を書いてください。",
            `登場キャラ:\n${personaBlock([args.characterId])}\n\n今の状態:\n${statLine(me)}\n時間帯: ${PHASE_LABEL[tick.phase]}${giftMemoryNote}\n\n庭を見守るせんせいが${NAMES[args.characterId]}に「${args.itemName}」（${meta.label}）をくれた。${favorite ? "どうやら相手の好物らしい。ひときわ嬉しそうな反応にしてください。" : ""}喜びの反応を書いてください。speakerにはキャラのidを使ってください。`,
            fallback,
          );

      // The diary keeps the applied stat changes next to the reaction,
      // in the same chip wording the client shows.
      const fxText = effects
        .map((e) => `${GIFT_STAT_META[e.stat].icon}${GIFT_STAT_META[e.stat].label} ${e.delta >= 0 ? `+${e.delta}` : `${e.delta}`}`)
        .join(" ");
      const narration =
        `${out.narration}（${provenance}）` +
        (questDone ? "おねだりしていたものだった！特別に喜んでいる。" : "") +
        (furnishNote ? furnishNote : "") +
        (fxText ? `（${favorite ? "⭐好物だったみたい！ " : ""}${fxText}）` : "");

      const entry = await addLog(
        db,
        "gift",
        `${NAMES[args.characterId]}へ${args.itemName}`,
        narration,
        out.lines,
        [args.characterId],
      );
      ctx.invalidateQueries();
      return {
        entry,
        ok: true as const,
        kindLabel: meta.label,
        kindEmoji: meta.emoji,
        favorite,
        curedCold,
        effects,
        strengthLabel: "普通",
        disliked: false,
        specials: [],
        reason: "",
        spreadTo: [],
        actorPoses: [],
      };
    },
  }),

  touchCharacter: defineAction({
    description: "The user touches a resident directly (poke / lift / pet / tickle / hug / jump / swung dizzy / dropped in the pond): returns one generated in-character reaction line, applies a small mood effect, and throttled-logs the interaction to the diary. Rough handling （高い所からの落下・振り回し・水落下） piles up inside a rolling 2-hour window: each repeat raises the streak tier (max 3), the mood cost multiplies by the tier, the reaction line is told the resident is getting fed up, and at tier 3 they go properly ぷんぷん (a timed grumpy status badge, a sulking memory, a crosser diary title) until kind touches (pet / hug / dizzy-comfort / gentle set-down) talk the streak back down a level at a time or the window lapses. Placing a carried resident next to another can also start a pair conversation. A normally sleeping resident can also be swung dizzy: they are carried around still asleep, then woken for real on landing (nap cleared / startled span / morning wake pulled forward — the same machinery as a direct wake call) and the dizzy plays out exactly like an awake one, always filed to the diary. With thrownOut, the landing is in the garden outside the tent / house: the resident's place really moves outdoors (a thrown-out span for the awake / owls / nappers; tonight's sleepSpots rewritten to outdoor for night and morning sleepers, so no indoor bed keeps claiming them), with the landing kind (landGentle / landHard / dizzy) deciding the reaction as usual. A splash landing (kind splash, or splashWake for a sleeper) is a pond / river dunking in the garden: the resident climbs out soaked, and in cold conditions (rain, snow, winter) gains the chilly status through the existing cold path (chilly grant + the morning cold roll's caught list); a sleeper splashed wakes with the cold shock under its own record, not the dizziness. A collapsed (unconscious) resident is never swung, thrown or woken this way — their touches stay sleepy murmurs. Rough landings also tire the body: a hard drop costs 2 energy and a dunking 3, plus (streak tier − 1) while a rough streak is live. A pet or hug landing on a resident who is mid big-cry ends the fit as せんせい's comfort (mood recovered to the comforted level, remembered, cooldown started). A rough touch that lands on a live sulk streak sets off a tantrum at the tier it reaches — tier 2 flails and stamps on the spot (tantrum \"stomp\"), tier 3 （ぷんぷん) tears around in a rage (\"rampage\") — returned in the response so the client can play the outburst; a rampage blows off steam and vents the streak one level (lifting the grumpy status), while a stomp is the warning flail and leaves the sulk standing so the next rough touch tips them over; either costs a little extra energy (stomp 1 / rampage 2), is remembered as sulking, and always files its own diary entry (「○○、いじけて大暴れ」 / 「○○、ジタバタ大暴れ」).",
    request: z.object({
      characterId: z.enum(RESIDENT_IDS),
      kind: z.enum(TOUCH_KINDS),
      nearCharacterId: z.enum(RESIDENT_IDS).optional(),
      thrownOut: z.boolean().optional(),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({
      ok: z.literal(true),
      line: z.string(),
      speaker: z.string(),
      conversation: z.boolean(),
      tantrum: z.enum(["stomp", "rampage"]).nullable(),
    }),
    async handler(ctx, args): Promise<{ ok: true; line: string; speaker: string; conversation: boolean; tantrum: "stomp" | "rampage" | null }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = ctx.db<typeof schema>();
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const me = tick.residents.find((r) => r.id === args.characterId) as ResidentRow;
      const collapsed = tick.collapsed.some((c) => c.id === args.characterId);
      let sleeping =
        (tick.phase === "night" && !tick.owls.includes(args.characterId) && !tick.startled.includes(args.characterId)) ||
        tick.morningSleepers.includes(args.characterId) ||
        tick.napping.includes(args.characterId) ||
        collapsed;
      const name = NAMES[args.characterId];

      // --- swung while asleep （寝たまま振り回し）: a normally
      // sleeping resident who gets swung dizzy is carried around
      // still asleep and wakes with a start the moment they land.
      // Wake them for real first — the same machinery a direct
      // 「起きて」 uses (nap span cleared / startled span recorded /
      // morning wake-up pulled forward via the alarm) — then the
      // dizzy plays out exactly like an awake one below: same line
      // shape, same mood / bond / count effects, nothing else moves.
      // A collapsed resident is NOT woken and NOT swung: unconscious
      // is not sleep, so their dizzy still coerces to sleepyTouch.
      // A splashWake sent for a resident who is not actually
      // asleep is just a splash.
      const effectiveKind: TouchKind =
        args.kind === "splashWake" && !sleeping ? "splash" : args.kind;
      let swungAwake = false;
      let splashedAwake = false;
      if ((effectiveKind === "dizzy" || effectiveKind === "splashWake") && sleeping && !collapsed) {
        const [st] = await db.select().from(schema.worldState).limit(1);
        if (st) {
          const misc = parseMisc(st.miscState);
          const nowMs = Date.now();
          let woke = false;
          if (tick.napping.includes(args.characterId)) {
            misc.napIds = misc.napIds.filter((id) => id !== args.characterId);
            if (misc.napIds.length === 0) misc.napUntil = 0;
            woke = true;
          } else if (
            tick.phase === "night" &&
            !tick.owls.includes(args.characterId) &&
            !tick.startled.includes(args.characterId)
          ) {
            misc.startled = misc.startled.filter((s) => s.id !== args.characterId);
            misc.startled.push({ id: args.characterId, fromMs: nowMs, untilMs: nowMs + STARTLED_SPAN_MS });
            woke = true;
          } else if (tick.morningSleepers.includes(args.characterId)) {
            if (misc.fxAlarm.day !== args.localDate) misc.fxAlarm = { day: args.localDate, ids: [] };
            if (!misc.fxAlarm.ids.includes(args.characterId)) misc.fxAlarm.ids.push(args.characterId);
            woke = true;
          }
          if (woke) {
            await db
              .update(schema.worldState)
              .set({ miscState: JSON.stringify(misc) })
              .where(eq(schema.worldState.id, 1));
            sleeping = false;
            if (effectiveKind === "splashWake") splashedAwake = true;
            else swungAwake = true;
          }
        }
      }
      const kind: TouchKind = sleeping ? "sleepyTouch" : effectiveKind;

      // --- thrown outside （室内から外へ）: the landing is in the
      // garden, so the resident's place really moves outdoors
      // before anything else reads it. The awake, the owls and the
      // nappers ride a thrown-out span (which also beats the
      // wet-day shelter split and any wet-nap shelter span); a
      // night / morning sleeper's bed tonight becomes the garden
      // itself — sleepSpots rewritten to "outdoor", so the indoor
      // scenes stop claiming them and the ordinary outdoor-sleep
      // rules (さむい, the wet-night shelter move, the morning
      // cold roll) judge the night from there. A sleeper carried
      // out gently stays asleep out there; a swung one was already
      // woken by the wake block above.
      if (args.thrownOut && !collapsed) {
        const [st] = await db.select().from(schema.worldState).limit(1);
        if (st) {
          const misc = parseMisc(st.miscState);
          const nowMs = Date.now();
          misc.thrownOut = misc.thrownOut.filter((o) => o.id !== args.characterId);
          misc.thrownOut.push({ id: args.characterId, untilMs: nowMs + OUTING_SPAN_MS });
          misc.napShelter = misc.napShelter.filter((s) => s.id !== args.characterId);
          const patch: { miscState: string; sleepSpots?: string } = {
            miscState: JSON.stringify(misc),
          };
          const beddedSleeper =
            (tick.phase === "night" && !tick.owls.includes(args.characterId)) ||
            tick.morningSleepers.includes(args.characterId);
          if (beddedSleeper) {
            const spots = parseJson<Record<string, SleepSpot>>(st.sleepSpots ?? "{}", {});
            spots[args.characterId] = "outdoor";
            patch.sleepSpots = JSON.stringify(spots);
          }
          await db.update(schema.worldState).set(patch).where(eq(schema.worldState.id, 1));
        }
      }

      // --- splashed （水落下）: a dunking in cold conditions joins
      // the existing cold path — the chilly status at once, and
      // the caught list the morning cold roll judges (the wet-
      // napper's route, never a parallel one). Warm weather stays
      // a light soaking: the shivering line and the small mood
      // dip in TOUCH_MOOD are the whole of it.
      if ((effectiveKind === "splash" || splashedAwake) && !collapsed) {
        const coldWet =
          tick.weather === "snow" || tick.weather === "rain" || seasonOf(args.localDate) === "冬";
        if (coldWet) {
          const [st] = await db.select().from(schema.worldState).limit(1);
          if (st) {
            const misc = parseMisc(st.miscState);
            grantStatusFx(misc, args.characterId, "chilly", 3, "池の水");
            removeStatusFx(misc, args.characterId, "warm");
            await db
              .update(schema.worldState)
              .set({ miscState: JSON.stringify(misc) })
              .where(eq(schema.worldState.id, 1));
            const health = parseHealth(st.healthState);
            const cKey = `n-${args.localDate}`;
            if (health.caughtKey !== cKey) {
              health.caughtKey = cKey;
              health.caughtIds = [];
            }
            if (!health.caughtIds.includes(args.characterId)) {
              health.caughtIds.push(args.characterId);
              await db
                .update(schema.worldState)
                .set({ healthState: JSON.stringify(health) })
                .where(eq(schema.worldState.id, 1));
            }
          }
        }
      }

      // --- placed next to someone: start a pair conversation (both awake)
      if (args.kind === "landGentle" && args.nearCharacterId && !sleeping) {
        const otherId = args.nearCharacterId;
        const otherAsleep =
          (tick.phase === "night" && !tick.owls.includes(otherId) && !tick.startled.includes(otherId)) ||
          tick.morningSleepers.includes(otherId) ||
          tick.napping.includes(otherId) ||
          tick.collapsed.some((c) => c.id === otherId);
        const other = tick.residents.find((r) => r.id === otherId);
        if (other && !otherAsleep && otherId !== args.characterId) {
          const lastPair = lastPairTalkAt.get([args.characterId, otherId].sort().join("+")) ?? 0;
          if (Date.now() - lastPair > 60_000) {
            lastPairTalkAt.set([args.characterId, otherId].sort().join("+"), Date.now());
            const c = pick(CONVERSATIONS);
            const out = await genEventDialogue(ctx, {
              participants: [me, other],
              situation: `せんせいが${name}を運んで、${NAMES[otherId]}の隣にそっと置いた。隣同士になった二人が、置かれた場所の近くでそのままおしゃべりを始める場面。テーマの種は「${c.title}」でもよいし、置かれた場所の話でもよい。`,
              phase: tick.phase,
              weather: tick.weather,
              fallback: {
                narration: `${name}が${NAMES[otherId]}の隣に着地した。そのまま二人でおしゃべりが始まった。`,
                lines: [
                  { speaker: args.characterId, text: "わ、隣だね！せんせいが連れてきてくれたんだ。" },
                  { speaker: otherId, text: "ほんとだ。じゃあここでお話ししようか。" },
                ],
              },
            });
            await addLog(db, "conversation", `${name}と${NAMES[otherId]}のおしゃべり`, out.narration, out.lines, [args.characterId, otherId]);
            // The gentle carry that brought them here is remembered.
            await remember(db, args.characterId, {
              actor: "sensei",
              text: `せんせいに運ばれて、${NAMES[otherId]}の隣にそっと置いてもらった`,
              feeling: "ありがたい",
              strength: 1,
            });
            const first = out.lines[0];
            ctx.invalidateQueries();
            return { ok: true as const, line: first?.text ?? "", speaker: first?.speaker ?? args.characterId, conversation: true, tantrum: null };
          }
        }
      }

      // --- rough streak （積み重ね）: this touch lands on top of
      // whatever せんせい has already done to this resident inside
      // the window (see ROUGH_TOUCH_KINDS). The tier is settled
      // BEFORE the reaction line is generated, so the words, the
      // mood cost and the state all tell the same story: tier 2
      // grumbles harder, tier 3 is properly ぷんぷん. A kind touch
      // instead talks the streak one level back down. Sleeping
      // touches never reach here as themselves (they coerce to
      // sleepyTouch), so nothing is counted for a sleeper — the
      // swung / splashed awake arrive with sleeping already false.
      let roughTier = 0;
      let sulkStarted = false;
      let tantrum: "stomp" | "rampage" | null = null;
      if (!sleeping) {
        const [streakRow] = await db.select().from(schema.worldState).limit(1);
        if (streakRow) {
          const misc = parseMisc(streakRow.miscState);
          const nowMs = Date.now();
          const prev = misc.roughStreak[args.characterId];
          let count =
            prev && nowMs - prev.lastMs <= ROUGH_STREAK_WINDOW_MS ? prev.count : 0;
          let dirty = false;
          if (ROUGH_TOUCH_KINDS.includes(effectiveKind)) {
            count += 1;
            roughTier = Math.min(3, count);
            sulkStarted = count === 3;
            misc.roughStreak[args.characterId] = { count, lastMs: nowMs };
            if (roughTier >= 3) {
              grantStatusFx(misc, args.characterId, "grumpy", 2, "何度も乱暴に扱われた");
            }
            // --- sulk tantrum （大暴れ）: a rough touch landing on
            // an already-piling streak (the tier it reaches is 2+)
            // sets off an outburst — a flail on the spot at tier 2,
            // a full rampage at tier 3. Blowing off steam at full
            // ぷんぷん vents the streak one level right here, the
            // same step a kind touch talks down (grumpy badge
            // included); the tier 2 stomp is only the warning and
            // leaves the sulk standing, so the next rough touch is
            // what tips them over. The sting itself still lands at
            // the full tier either way: the mood cost below
            // multiplies by roughTier as before.
            if (roughTier >= 2) {
              tantrum = roughTier >= 3 ? "rampage" : "stomp";
              if (tantrum === "rampage") {
                count -= 1;
                if (count <= 0) delete misc.roughStreak[args.characterId];
                else misc.roughStreak[args.characterId] = { count, lastMs: nowMs };
                if (count < 3) removeStatusFx(misc, args.characterId, "grumpy");
              }
            }
            dirty = true;
          } else if (COMFORT_TOUCH_KINDS.includes(effectiveKind) && count > 0) {
            count -= 1;
            if (count === 0) delete misc.roughStreak[args.characterId];
            else misc.roughStreak[args.characterId] = { count, lastMs: prev?.lastMs ?? nowMs };
            if (count < 3) removeStatusFx(misc, args.characterId, "grumpy");
            dirty = true;
          }
          if (dirty) {
            await db
              .update(schema.worldState)
              .set({ miscState: JSON.stringify(misc) })
              .where(eq(schema.worldState.id, 1));
          }
        }
      }
      // --- せんせい's own comfort ends a crying fit: a pet or a
      // hug landing on a resident who is mid-sob counts as being
      // comforted — the span closes right here (the mood recovery
      // is applied with the touch's own mood effect below), and
      // the usual 30-minute cooldown starts from now.
      let senseiComforted = false;
      if (!sleeping && (effectiveKind === "pet" || effectiveKind === "hug")) {
        const [cryRow] = await db.select().from(schema.worldState).limit(1);
        if (cryRow) {
          const misc = parseMisc(cryRow.miscState);
          const nowMs = Date.now();
          const span = misc.crySpans.find(
            (s) => s.id === args.characterId && s.fromMs <= nowMs && nowMs < s.untilMs,
          );
          if (span) {
            misc.crySpans = misc.crySpans.filter((s) => s !== span);
            misc.cryCooldownUntil[args.characterId] = nowMs + CRY_COOLDOWN_MS;
            await db
              .update(schema.worldState)
              .set({ miscState: JSON.stringify(misc) })
              .where(eq(schema.worldState.id, 1));
            senseiComforted = true;
          }
        }
      }
      const streakNote =
        roughTier === 2
          ? "（せんせいには短い間にこれで2回も乱暴に扱われた。少しむっとしていて、文句はさっきより強めになる）"
          : roughTier >= 3
            ? "（せんせいには短い間に何度も乱暴に扱われて、とうとうすねてぷんぷんしている。強めに抗議するけれど、根は可愛い小さな怒り方で）"
            : "";
      // A tantrum, when one fired, is what the line must sound like:
      // not a grumble about the landing but the outburst itself.
      const tantrumNote =
        tantrum === "rampage"
          ? "（我慢の限界で、庭をビュンビュン走り回って大暴れし始めたところ。走り回りながらの、怒りと抗議を込めた叫びにすること）"
          : tantrum === "stomp"
            ? "（我慢できず、その場でジタバタ地団駄を踏んで抗議し始めたところ。ジタバタしながらの、怒りと抗議を込めた一言にすること）"
            : "";

      // --- one generated reaction line (fallback: per-character fixed line)
      const fallbackText =
        tantrum === "rampage"
          ? TANTRUM_FALLBACKS[args.characterId]
          : tantrum === "stomp"
            ? STOMP_FALLBACKS[args.characterId]
            : roughTier >= 3
              ? GRUMPY_FALLBACKS[args.characterId]
              : splashedAwake
                ? TOUCH_FALLBACKS[args.characterId].splashWake
                : swungAwake
                  ? DIZZY_WAKE_FALLBACKS[args.characterId]
                  : TOUCH_FALLBACKS[args.characterId][kind];
      // What this resident remembers about せんせい tilts the
      // reaction: dropped yesterday → a small brace before today's
      // lift; petted kindly → leaning in. Context only, never stats.
      const touchMemoryNote = sleeping ? "" : await senseiMemoryNote(db, args.characterId);
      const out = await genDialogue(
        ctx,
        "あなたは小さな箱庭で暮らすちびキャラたちの会話を書く作家です。日本語で、キャラの口調と性格を厳密に守って、短い反応を1行だけ書いてください。",
        `登場キャラ:\n${personaBlock([args.characterId])}\n\n今の状態:\n${statLine(me)}\n時間帯: ${PHASE_LABEL[tick.phase]}${sleeping ? "（このキャラは眠っている。起こさず、寝言のような反応にする）" : ""}${swungAwake ? "（さっきまで眠っていたが、振り回されて今まさに目を覚ましたところ）" : ""}${splashedAwake ? "（さっきまで眠っていたが、水に落とされて今まさに目を覚ましたところ。びしょ濡れ）" : ""}${touchMemoryNote}${streakNote}${tantrumNote}\n\n場面: ${splashedAwake ? SPLASH_WAKE_SITUATION : swungAwake ? DIZZY_WAKE_SITUATION : TOUCH_SITUATIONS[kind]}\n${name}の反応を1行だけ書いてください。speakerにはキャラのidを使ってください。`,
        { narration: "", lines: [{ speaker: args.characterId, text: fallbackText }] },
      );
      const line = out.lines.find((l) => l.speaker === args.characterId) ?? out.lines[0];
      const text = line?.text ?? fallbackText;

      // --- small mood effect (not while asleep: touching never wakes).
      // A rough touch on a live streak costs its tier times the base:
      // the third hard drop in a row is not three separate ouches, it
      // is the one that finally makes them sulk.
      const baseDelta = sleeping ? 0 : (TOUCH_MOOD[effectiveKind] ?? 0);
      const delta = roughTier > 0 && baseDelta < 0 ? baseDelta * roughTier : baseDelta;
      if (delta !== 0) {
        me.mood = clamp(me.mood + delta);
        await saveResident(db, me);
      }
      // --- rough handling tires the body too （元気コスト）: a hard
      // drop costs 2 energy, a pond dunking 3, and a live streak
      // tier adds (tier − 1) on top — the same pile-up the mood
      // cost multiplies by. A tantrum adds its own little cost on
      // top of that (flailing / tearing around is exercise), and it
      // is the one part a swung-dizzy landing pays too: its base is
      // 0, but the outburst still happened. (A tower collapse never
      // comes through here — that fall is a resident's own doing,
      // and stays free of this cost, as before.) The sustained-zero
      // collapse guard downstream is what keeps this from being
      // spammed into a faint loop.
      if (!sleeping) {
        const energyBase =
          effectiveKind === "landHard"
            ? 2
            : effectiveKind === "splash" || effectiveKind === "splashWake"
              ? 3
              : 0;
        const energyCost =
          energyBase +
          (energyBase > 0 && roughTier > 0 ? roughTier - 1 : 0) +
          (tantrum ? TANTRUM_ENERGY[tantrum] : 0);
        if (energyCost > 0) {
          me.energy = clamp(me.energy - energyCost);
          await saveResident(db, me);
        }
      }
      // --- comforted by せんせい: the fit is over, the tears dry
      // to the comforted recovery level, and it is remembered.
      if (senseiComforted) {
        const goal = CRY_COMFORTED_MOOD + Math.floor(Math.random() * 5) - 2;
        if (me.mood < goal) {
          me.mood = clamp(goal);
          await saveResident(db, me);
        }
        await remember(db, args.characterId, {
          actor: "sensei",
          text: "泣いていたら、せんせいがなぐさめてくれた",
          feeling: "ありがたい",
          strength: 2,
        });
      }
      // --- なつき度 + 図鑑 counts (sleeping touches change nothing)
      if (!sleeping) {
        const bd = (TOUCH_BOND[effectiveKind] ?? 0) - (roughTier > 0 ? roughTier - 1 : 0);
        if (bd !== 0) await bumpBond(db, me, bd);
        await bumpCount(db, args.characterId, effectiveKind);
        // Memorable touches are remembered (see TOUCH_MEMORY): the
        // next reaction to せんせい is generated with this in mind.
        const tm = TOUCH_MEMORY[effectiveKind];
        if (tm) await remember(db, args.characterId, { actor: "sensei", ...tm });
        // The moment the pile-up tips into sulking is its own
        // memory, distinct from each drop that built it.
        if (sulkStarted) {
          await remember(db, args.characterId, {
            actor: "sensei",
            text: "せんせいに何度も落とされたり沈められたりして、すねてしまった",
            feeling: "すねてる",
            strength: 3,
          });
        }
        // The tantrum itself is remembered too: blowing up is a
        // bigger deal than any single drop that built up to it.
        if (tantrum) {
          await remember(db, args.characterId, {
            actor: "sensei",
            text:
              tantrum === "rampage"
                ? "せんせいにいじられて、たまらず庭を走り回って大暴れした"
                : "せんせいにいじられて、その場でジタバタしてしまった",
            feeling: "すねてる",
            strength: 2,
          });
        }
      }

      // --- petting / hugging a resident with a cold is care: enough
      // care cures the cold early (the recovery gets its own diary row).
      if (
        !sleeping &&
        (args.kind === "pet" || args.kind === "hug" || args.kind === "dizzyPet") &&
        (await careForCold(db, args.localDate, args.characterId))
      ) {
        await logColdCure(db, args.characterId);
      }

      // --- diary, throttled: at most one touch entry per character per
      // 30 s, so poke/pet spam never floods the record. A swung-awake
      // entry always files: the wake is the moment worth recording,
      // and the gentle lift that carried them up (a sleepyTouch a
      // second earlier) must not swallow it.
      const key = args.characterId;
      const last = lastTouchLogAt.get(key) ?? 0;
      const alwaysFile =
        swungAwake || splashedAwake || effectiveKind === "splash" || !!args.thrownOut || !!tantrum;
      if (alwaysFile || Date.now() - last > 30_000) {
        lastTouchLogAt.set(key, Date.now());
        const thrownTitle = args.thrownOut ? THROWN_OUT_TITLES[effectiveKind] : undefined;
        await addLog(
          db,
          "touch",
          tantrum === "rampage"
            ? `${name}、いじけて大暴れ`
            : tantrum === "stomp"
              ? `${name}、ジタバタ大暴れ`
              : roughTier >= 3
                ? `${name}、何度もやられてすねる`
                : splashedAwake
                  ? SPLASH_WAKE_TITLE(name)
                  : swungAwake
                    ? DIZZY_WAKE_TITLE(name)
                    : thrownTitle
                      ? thrownTitle(name)
                      : TOUCH_TITLES[effectiveKind](name),
          "",
          [{ speaker: args.characterId, text }],
          [args.characterId],
        );
      }
      ctx.invalidateQueries();
      return { ok: true as const, line: text, speaker: args.characterId, conversation: false, tantrum };
    },
  }),

  postWorldPrompt: defineAction({
    description: "The user posts a prompt to the whole garden (weather, an event, a wish); the world reacts with a short scene saved to the diary. The wish's intent is judged semantically (a model judgment merged with the keyword pass under fixed priority rules), so phrasing variants — ご飯作って・何か食べて・魚を釣ってきて — still count: a prompt asking for a concrete activity （釣り・畑仕事・料理・工事・かくれんぼ・おにごっこ・拾い物・石拾い・小枝集め・木集め・伐採・採集・探検・洞窟・雪だるま・お昼寝・工作・布づくり・糸紡ぎ・占い） runs that activity as a real event through the land's own machinery (participants, item box, pantry, materials, progress) — a thread-making ask （糸作って・糸を紡いで） is its own activity, not the whole cloth chain: らかしゃ spins thread specifically (gathering fiber first when the stock is short), and never weaves cloth instead, and a prompt naming the sky （雨・雪・晴れ・虹・流れ星） changes the world's actual weather state for the day. A request no event can honour gets an honest could-not reaction; the diary scene only ever claims what really happened. The prompt's own diary row is filed before anything it triggers runs (its reaction text is filled in afterwards), so in the newest-first diary a cause never sorts after its effect. A clear go-to-sleep instruction is likewise executed rather than merely answered: everyone genuinely awake goes to sleep for real (nap spans by day, tonight's bed for the night owls), and an explicit wake instruction in the morning pulls the woken residents' wake-up forward in state as well as in the scene. A resident left behind by a fired activity because they are worn out (energy nearly 0 — not collapsed, but their body will not follow) answers in that vein: that they wanted to go but are too tired to move and will rest / cheer from here, never as if they had joined in. Gathering work （伐採・採集・洞窟探検・釣り・探検） is the one exception to the instant pattern: the prompt only starts a job — everyone who is free goes out together on a real outing span (anyone asleep, collapsed or worn out stays behind; being busy is a fine excuse), the prompt's own scene narrates the setting-out and never the results, and the haul (materials / pantry / finds) plus the work's own diary entry land minutes later, when a tick at or after the job's due time runs the event for real. While a job is pending, another gathering wish starts nothing and the scene honestly says the crew is already out working. A wish naming something that warms the body （湯たんぽ・毛布・カイロ・温かい飲み物） or asking to warm the residents is a delivery, not an activity: the thing is actually delivered before the scene is written — everyone asleep and everyone carrying the さむい status receives it （さむい lifted, the あったか status granted for the night, chill minutes reset; on a mild day with nobody asleep or cold it is shared with everyone awake), the item itself is left in the item box as せんせいのお届け物, and each warmed sleeper keeps a resident memory of it. Sleepers are warmed in their sleep, never woken by the delivery.",
    request: z.object({
      prompt: z.string().trim().min(1).max(200),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: actionResult,
    async handler(ctx, args): Promise<z.infer<typeof actionResult>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = ctx.db<typeof schema>();
      await ensureSeeded(db);
      // Reserve this prompt's diary row FIRST, before anything it
      // causes is processed. The diary reads newest-first (id desc),
      // and this handler runs the triggered activity and only then
      // generates the reaction scene — a row written at that point
      // landed ABOVE the activity's own entry, so the record read
      // backwards: the return from the cave filed ahead of the
      // setting-out that caused it, the finished meal ahead of the
      // call to eat. The row goes in now carrying just the せんせい
      // line; the scene branches below fill in its narration /
      // lines / participants via updateLog once what really
      // happened is known, so the text still only claims what
      // occurred. (If generation somehow never runs, the row stays
      // as the plain fact that the words reached the garden.)
      const reservedEntry = await addLog(
        db,
        "world",
        "せんせいのひとこと",
        `せんせいの声が庭に届いた。「${args.prompt}」`,
        [{ speaker: "sensei", text: args.prompt }],
        [],
      );
      // --- interpret the prompt before the world ticks: what it
      // names concretely is applied to the real world first, and the
      // scene written afterwards may only claim what actually
      // happened (the sleep fix's rule, generalized: words and state
      // must agree — for activities and for the sky alike). Which
      // real event a gathering wish maps to depends on the land the
      // residents live on, so read the cycle before detecting.
      const [intentState] = await db.select().from(schema.worldState).limit(1);
      const onFrontier = parseKaitaku(intentState?.kaitakuState).cycle > 0;
      const { intent, unfulfilledLabel } = await resolveWorldIntent(ctx, args.prompt, onFrontier);
      // Sky wishes are written into misc state first, so the ticks
      // below already run under the new sky (rain gathers residents
      // indoors, a clearing can raise the rainbow, a wished star is
      // due tonight). The debug weather override outranks a wish:
      // while one stands, a wish changes nothing and claims nothing.
      let weatherChange: { from: Weather; to: Weather } | null = null;
      let rainbowWished = false;
      let starWished = false;
      if (intent.weather || intent.rainbow || intent.star) {
        const [st] = await db.select().from(schema.worldState).limit(1);
        const overrideSet =
          !!st?.weatherOverride && ["sunny", "rain", "snow"].includes(st.weatherOverride);
        if (st && !overrideSet) {
          const misc = parseMisc(st.miscState);
          let dirty = false;
          const naturalNow: Weather =
            st.weatherKey === args.localDate && st.weather
              ? (st.weather as Weather)
              : rollWeather(args.localDate);
          const before: Weather =
            misc.promptWeather && misc.promptWeather.day === args.localDate
              ? (misc.promptWeather.weather as Weather)
              : naturalNow;
          const target: Weather | null = intent.rainbow ? "sunny" : (intent.weather ?? null);
          if (target && before !== target) {
            misc.promptWeather = { weather: target, day: args.localDate };
            weatherChange = { from: before, to: target };
            dirty = true;
          }
          if (intent.rainbow) {
            rainbowWished = true;
            if (phaseOf(args.localHour) !== "night" && misc.rainbowDay !== args.localDate) {
              // Prime the existing rain→clearing transition so the
              // rainbow itself comes from the usual mechanism.
              misc.prevWeather = "rain";
              misc.promptWeather = { weather: "sunny", day: args.localDate };
              dirty = true;
            }
          }
          if (intent.star && phaseOf(args.localHour) === "night") {
            // A star wished for tonight is due right away; the
            // tick's shooting-star block (outdoor owls, the
            // constellation notebook) takes it from there.
            starWished = true;
            misc.starPending = Date.now();
            dirty = true;
          }
          if (dirty) {
            await db
              .update(schema.worldState)
              .set({ miscState: JSON.stringify(misc) })
              .where(eq(schema.worldState.id, 1));
          }
        }
      }
      // An activity wish runs as a real event first (its own forced
      // tick — the dailyMoment pattern): the event machinery casts
      // by the location rules, moves the pantry / farm / build
      // progress, and files its own diary entry. A prompted fishing
      // trip rolls at natural odds: an empty catch is still a real
      // trip to the pond.
      // One exception: a snowman needs snow actually on the ground.
      // The forced builder skips that check (a debug convenience),
      // so a prompted snowman is dispatched only when the sky after
      // any sky wish in the same prompt is snow — otherwise the
      // scene below honestly says it couldn't be built.
      // Gathering work （伐採・採集・洞窟・釣り・探検・繊維あつめ） is the
      // other exception, in the opposite direction: it does NOT
      // run here at all. Being asked starts a job (the work-job
      // block below); the crew goes out, and the haul lands only
      // when the work has actually been done — a later tick runs
      // the event for real at the job's due time. (It used to run
      // in this same request, so 「木材を集めて」 and 「🪵木材 +4」
      // shared a timestamp: the wood was picked up in the very
      // moment of asking, before anyone had done any work.)
      const isWorkRequest = !!intent.activity && WORK_JOB_KINDS.has(intent.activity);
      let activityAllowed = true;
      if (intent.activity === "snowman") {
        const overrideSet =
          !!intentState?.weatherOverride &&
          ["sunny", "rain", "snow"].includes(intentState.weatherOverride);
        const wishedSky: Weather | null = intent.rainbow ? "sunny" : (intent.weather ?? null);
        const sky = overrideSet
          ? skyInForce(intentState, args.localDate)
          : (wishedSky ?? skyInForce(intentState, args.localDate));
        activityAllowed = sky === "snow";
      }
      let activityTick: TickResult | null = null;
      if (intent.activity && activityAllowed && !isWorkRequest) {
        activityTick = await runTick(ctx, db, {
          localHour: args.localHour,
          localDate: args.localDate,
          forceKind: intent.activity,
          forceNatural: intent.activity === "fishing",
        });
      }
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const allNewEvents = [...(activityTick?.newEvents ?? []), ...tick.newEvents];
      // A spin ask files under the diary kind "weave" (its entries
      // are the chain's 糸紡ぎ / 繊維あつめ records); prefer the
      // 糸紡ぎ entry itself when both steps ran.
      const firedEvent = intent.activity
        ? intent.activity === "spin"
          ? (allNewEvents.find((e) => e.kind === "weave" && e.title.includes("糸紡ぎ")) ??
            allNewEvents.find((e) => e.kind === "weave"))
          : allNewEvents.find((e) => e.kind === intent.activity)
        : undefined;
      const rainbowFired = rainbowWished && allNewEvents.some((e) => e.kind === "rainbow");
      const starFired = starWished && allNewEvents.some((e) => e.kind === "shootingstar");
      // A clear go-to-sleep instruction to the whole garden is a
      // directive, not a wish: everyone genuinely awake goes to
      // sleep for real — a nap span by day; tonight's bed for the
      // night owls (applyTonight) and closed startled spans at
      // night — so the scene written below murmurs for them
      // instead of chatting. (The nap activity above may already
      // have put the sleepiest one or two down; they read as
      // napping in this tick and are skipped.) The slept are
      // folded into the casting below via directiveSlept.
      const directiveSlept: string[] = [];
      if (/寝なさい|寝て|眠って|眠りなさい|寝る時間|もう寝|そろそろ寝|おやすみ/.test(args.prompt)) {
        const awakeIds = tick.residents
          .filter(
            (r) =>
              !tick.collapsed.some((c) => c.id === r.id) &&
              !tick.morningSleepers.includes(r.id) &&
              !tick.napping.includes(r.id) &&
              !(tick.phase === "night" && !tick.owls.includes(r.id) && !tick.startled.includes(r.id)),
          )
          .map((r) => r.id);
        if (awakeIds.length > 0) {
          if (tick.phase === "night") {
            const startledToBed = awakeIds.filter((id) => tick.startled.includes(id));
            if (startledToBed.length > 0) {
              const [st] = await db.select().from(schema.worldState).limit(1);
              if (st) {
                const misc = parseMisc(st.miscState);
                misc.startled = misc.startled.filter((s) => !startledToBed.includes(s.id));
                await db
                  .update(schema.worldState)
                  .set({ miscState: JSON.stringify(misc) })
                  .where(eq(schema.worldState.id, 1));
              }
            }
            const owlsToBed = awakeIds.filter((id) => tick.owls.includes(id));
            if (owlsToBed.length > 0) {
              await applyTonight(db, args.localDate, args.localHour, {
                addSleeps: owlsToBed,
                buildStage: tick.buildStage,
              });
            }
          } else {
            const [st] = await db.select().from(schema.worldState).limit(1);
            if (st) {
              const misc = parseMisc(st.miscState);
              const nowMs = Date.now();
              const live = misc.napUntil > nowMs ? misc.napIds : [];
              misc.napIds = [...new Set([...live, ...awakeIds])];
              misc.napUntil = Math.max(misc.napUntil > nowMs ? misc.napUntil : 0, nowMs + 30 * 60_000);
              misc.napDay = args.localDate;
              await db
                .update(schema.worldState)
                .set({ miscState: JSON.stringify(misc) })
                .where(eq(schema.worldState.id, 1));
            }
          }
          directiveSlept.push(...awakeIds);
        }
      }
      // Who is genuinely up right now: night owls, residents inside
      // a startled span, and (outside the night) everyone past their
      // wake minute. Everyone else is asleep — and an asleep
      // resident must never be handed a wide-awake line while their
      // state stays asleep (the old cast fell back to all residents
      // when fewer than two were up, which is how sleepers ended up
      // announcing they were wide awake in the diary). Computed
      // here, before the facts, because the work-job block below
      // casts its crew from the same list.
      const isUp = (id: string) =>
        !(tick.phase === "night" && !tick.owls.includes(id) && !tick.startled.includes(id)) &&
        !tick.morningSleepers.includes(id) &&
        !directiveSlept.includes(id) &&
        !tick.collapsed.some((c) => c.id === id);
      const up = tick.residents.filter((r) => isUp(r.id));
      const sleepers = tick.residents.filter((r) => !isUp(r.id));

      // --- warmth delivery （湯たんぽ・毛布・温かいもの）: a wish to
      // warm the residents is a delivery, not an activity, and it
      // lands as real state BEFORE the scene is written — the same
      // rule as a sky wish, and for the same reason: せんせい once
      // said just 「湯たんぽ」 and nothing at all happened, because
      // the word fell between the activity table and the sky and
      // dissolved into narration. Now the thing is actually
      // delivered: everyone asleep (they cannot warm themselves)
      // and everyone carrying さむい receives it — さむい comes
      // off, あったか goes on for the night, the chill minutes
      // reset — the thing itself stays behind in the item box, and
      // a sleeper keeps a memory of having been warmed. On a mild
      // day with nobody asleep or cold, the delivery is shared with
      // everyone awake instead, so the words still land somewhere
      // real. Sleepers are NOT woken: they warm in their sleep, and
      // the scene below murmurs for them as always.
      let warmDelivered: { item: string; targets: ResidentRow[]; chillyCleared: string[] } | null = null;
      if (intent.warmItem) {
        const item = intent.warmItem;
        const [wst] = await db.select().from(schema.worldState).limit(1);
        if (wst) {
          const wmisc = parseMisc(wst.miscState);
          const chillyIds = tick.residents
            .filter((r) => hasStatusFx(wmisc, r.id, "chilly"))
            .map((r) => r.id);
          let targets = tick.residents.filter(
            (r) => sleepers.some((s) => s.id === r.id) || chillyIds.includes(r.id),
          );
          if (targets.length === 0) targets = [...up];
          const chillyCleared: string[] = [];
          for (const r of targets) {
            if (hasStatusFx(wmisc, r.id, "chilly")) {
              removeStatusFx(wmisc, r.id, "chilly");
              chillyCleared.push(r.id);
            }
            wmisc.chillMins[r.id] = 0;
            grantStatusFx(wmisc, r.id, "warm", 8, item);
            if (sleepers.some((s) => s.id === r.id)) {
              // Awake targets get the scene's own mood lift below;
              // sleepers get theirs here, quietly.
              r.mood = clamp(r.mood + 3);
              await saveResident(db, r);
            }
          }
          await db
            .update(schema.worldState)
            .set({ miscState: JSON.stringify(wmisc) })
            .where(eq(schema.worldState.id, 1));
          // The delivered thing stays in the world afterwards.
          await itemBoxAdd(db, item, { foundBy: "", foundWhere: "せんせいのお届け物" });
          for (const r of targets) {
            if (sleepers.some((s) => s.id === r.id)) {
              await remember(db, r.id, {
                actor: "sensei",
                text: `眠っている間に、せんせいが${item}を届けて温めてくれた`,
                feeling: "ありがたい",
                strength: 2,
              });
            }
          }
          warmDelivered = { item, targets, chillyCleared };
        }
      }

      // --- work jobs （作業）: a gathering wish starts real work
      // instead of landing its haul on the spot. The crew goes out
      // now (an outing span covers the whole job, so they are
      // outdoors in the scene while they work), and the event
      // itself — materials, pantry, the diary entry carrying the
      // results — runs in a later tick once the work time has
      // elapsed (runTick's completion step). The crew is everyone
      // who is free: みんなで集めに行く is せんせい's standing wish,
      // so a gathering job is a group outing, not a one-or-two
      // person errand. Free means awake and not worn out — anyone
      // asleep, collapsed or running on empty stays behind, and
      // being busy resting is a fine excuse (忙しいときはいい).
      // While a job is already pending, a new gathering wish
      // starts nothing: the crew is out working, and the scene
      // below says exactly that.
      let jobStarted: WorkJob | null = null;
      let jobPending: WorkJob | null = null;
      if (isWorkRequest && intent.activity && activityAllowed) {
        const gateBlocked = !!intent.gate && !buildUnlocked(tick.buildStage, intent.gate);
        if (!gateBlocked) {
          const [jst] = await db.select().from(schema.worldState).limit(1);
          const jmisc = parseMisc(jst?.miscState);
          if (jmisc.workJob) {
            jobPending = jmisc.workJob;
          } else if (tick.phase !== "night" && up.length > 0) {
            const kind = intent.activity;
            // みんなで集めに行く: the crew is everyone who is free.
            // `up` already leaves out the asleep, the napping and
            // the collapsed; a resident whose energy is nearly gone
            // is busy resting and stays behind too — 忙しいときは
            // いい, they are excused, never forced along. みとら
            // still sorts first for an exploration or a cave party
            // (the completion events prefer her in front anyway).
            const leadScore = (r: ResidentRow) =>
              kind === "explore" || kind === "cave"
                ? r.id === "mitora"
                  ? 2
                  : r.id === "mekabu" && kind === "cave"
                    ? 1
                    : 0
                : 0;
            const crewRows = up
              .filter((r) => r.energy > EXHAUSTED_ENERGY)
              .sort((a, b) => leadScore(b) - leadScore(a));
            if (crewRows.length > 0) {
              const nowMs = Date.now();
              const job: WorkJob = {
                kind,
                label: intent.activityLabel ?? "作業",
                crew: crewRows.map((r) => r.id),
                startedAt: nowMs,
                dueAt: nowMs + (WORK_JOB_MS[kind] ?? 5 * 60_000),
                natural: kind === "fishing",
              };
              jmisc.workJob = job;
              for (const r of crewRows) {
                const ex = jmisc.outings.find((o) => o.id === r.id);
                if (ex) ex.untilMs = Math.max(ex.untilMs, job.dueAt);
                else jmisc.outings.push({ id: r.id, untilMs: job.dueAt });
              }
              await db
                .update(schema.worldState)
                .set({ miscState: JSON.stringify(jmisc) })
                .where(eq(schema.worldState.id, 1));
              jobStarted = job;
            }
          }
        }
      }

      // What actually happened, stated plainly for the narrator.
      const factLines: string[] = [];
      if (directiveSlept.length > 0) {
        const names = directiveSlept.map((id) => NAMES[id as ResidentId]).join("と");
        factLines.push(
          `実際に起きたこと: せんせいの言葉で、起きていた${names}は本当に眠り始めた（寝床に戻った／その場で横になった）。彼らはこの場面では眠っているものとして書き、しっかりした会話はさせない（寝言程度まで）。${
            tick.weather !== "sunny"
              ? buildUnlocked(tick.buildStage, "house") || buildUnlocked(tick.buildStage, "bonfire")
                ? `${tick.weather === "rain" ? "雨" : "雪"}が降っているので、眠っている子たちは屋根の下にいる。外で寝ているとは書かない。`
                : `${tick.weather === "rain" ? "雨" : "雪"}が降っているが、まだ屋根がないので、大きな木の下で眠っている。`
              : ""
          }`,
        );
      }
      if (weatherChange) {
        factLines.push(
          `実際に起きたこと: 空模様が${WEATHER_JA[weatherChange.from]}から${WEATHER_JA[weatherChange.to]}に変わった（せんせいのひとことで、その日の間はこの天気が続く）。ナレーションには、この天気の変化（天気: ${WEATHER_JA[weatherChange.to]}に変更）を必ず含めること。セリフも、新しい天気への反応にすること。起きていない出来事は書かない。`,
        );
      }
      if (warmDelivered) {
        const warmNames = warmDelivered.targets.map((r) => NAMES[r.id as ResidentId]).join("と");
        const warmAsleepNames = warmDelivered.targets
          .filter((r) => sleepers.some((s) => s.id === r.id))
          .map((r) => NAMES[r.id as ResidentId])
          .join("と");
        const clearedNames = warmDelivered.chillyCleared
          .map((id) => NAMES[id as ResidentId])
          .join("と");
        factLines.push(
          `実際に起きたこと: せんせいが${warmDelivered.item}を届けた。${warmNames}は実際に${warmDelivered.item}で温まり、体に「あったか」が残っている${clearedNames ? `（${clearedNames}の「さむい」は取れた）` : ""}。ナレーションには、${warmDelivered.item}が届いて温まったことを必ず含めること。${warmAsleepNames ? `${warmAsleepNames}は眠ったまま温まった（目を覚ましていないので、反応は寝言程度まで）。` : ""}温まったのは${warmNames}だけなので、それ以外の子が温まった・受け取ったとは書かない。`,
        );
      }
      if (rainbowWished) {
        factLines.push(
          rainbowFired
            ? "実際に起きたこと: 雨上がりの空に虹がかかった（様子は別の記録にある）。ナレーションで虹が出たことに触れてよい。"
            : "虹は実際には出なかった（今日はもう出たあと、あるいは空の条件が合わなかった）。虹が出たとは書かない。",
        );
      }
      if (starWished) {
        factLines.push(
          starFired
            ? "実際に起きたこと: 流れ星が流れた（様子は別の記録にある）。流れ星が見えたことに触れてよい。"
            : "流れ星は実際には流れなかった（外で空を見られる子がいなかった等）。流れ星が見えたとは書かない。",
        );
      }
      if (intent.activity && firedEvent) {
        const names = firedEvent.participants
          .map((id) => NAMES[id as ResidentId])
          .join("と");
        factLines.push(
          `実際に起きたこと: せんせいの呼びかけで、${names}が実際に「${intent.activityLabel}」をした（詳しい様子や結果は、すぐ近くにある別の記録に書かれている）。この記録のナレーションとセリフは、呼びかけへの反応と実際に動き出したところまでに留め、結果（何が釣れた・何ができた等）は書かないこと。`,
        );
        if (OUTING_FORCE_KINDS.has(intent.activity)) {
          // Who stayed under the roof: their lines must match
          // staying in (seeing the party off, warming by the fire)
          // — never 「一緒に行く」 for someone who did not go.
          const stayedIn = tick.residents.filter(
            (r) =>
              !firedEvent.participants.includes(r.id) &&
              !tick.morningSleepers.includes(r.id) &&
              !tick.collapsed.some((c) => c.id === r.id) &&
              tickLocOf(tick, args.localDate, r.id) !== "outdoor",
          );
          if (stayedIn.length > 0) {
            const stayedNames = stayedIn.map((r) => NAMES[r.id as ResidentId]).join("と");
            factLines.push(
              `${stayedNames}は屋根の下に残っていて、出かけていない。彼らのセリフは、見送る・中で過ごす・焚き火にあたる等の内容にすること（「一緒に行く」「探しに行く」とは言わせない）。`,
            );
          }
        }
      } else if (intent.activity && !jobStarted && !jobPending) {
        const reason =
          intent.activity === "cooking" && tick.kaitaku.cycle > 0 && !buildUnlocked(tick.buildStage, "bonfire")
            ? "開拓地にはまだ焚き火（工事①）がないので、料理は実際にはできない。火を通さずに採ったものをそのまま食べることはあっても、料理をした・焼いた・煮たとは絶対に書かない。「早く焚き火を作ろう」という反応にすること。"
            : intent.gate && !buildUnlocked(tick.buildStage, intent.gate)
            ? `${intent.gateName}はまだ庭にないので、「${intent.activityLabel}」は実際にはできない。できないことが分かる反応にすること（残念がる、真似だけする、等）。できた・している最中だとは絶対に書かない。`
            : intent.activity === "snowman" && tick.weather !== "snow"
              ? "雪が積もっていないので、雪だるまは実際には作れなかった。作ったとは絶対に書かず、「雪が積もったら作ろう」という反応にすること。"
              : intent.activity === "craft"
                ? "工作は実際には行われなかった（作れるものがもう無いか、材料が足りなかった）。何かを作ったとは書かず、次は何を作ろうか・材料を集めよう、という反応にすること。"
                : intent.activity === "fortune"
                  ? "占いは実際には行われなかった（ノクスが眠っている等）。占いの結果が出たとは書かず、そのことが分かる反応にすること。"
                  : tick.phase === "night"
                    ? `夜なので「${intent.activityLabel}」は実際には行われなかった。行われたとは書かない。`
                    : intent.activity === "building" && tick.buildStage >= activeProjects().length
                      ? "作るものはもう全部完成しているので、工事は行われなかった。そのことが分かる反応にすること。"
                      : `「${intent.activityLabel}」は、条件が合わず実際には行われなかった。行われたとは書かず、誘ったのに今はできなかった、という反応にすること。`;
        factLines.push(`実際に起きたこと: ${reason}`);
      }
      if (jobStarted) {
        const crewNames = jobStarted.crew.map((id) => NAMES[id as ResidentId]).join("と");
        factLines.push(
          `実際に起きたこと: せんせいの呼びかけで、${crewNames}が「${jobStarted.label}」の作業に出かけたところだ。作業はまだ続いていて、成果（集めたもの・釣れたもの等）はまだ何も届いていない。この記録では、呼びかけへの反応と作業に出かけるところまでを書き、成果の量や結果は絶対に書かないこと（成果は、作業が終わったときに別の記録になる）。`,
        );
        // Awake but worn out: excused from the outing （忙しいとき
        // はいい). They stayed behind to rest — never write them
        // as having gone along.
        const stayedBack = up.filter((r) => !jobStarted.crew.includes(r.id));
        if (stayedBack.length > 0) {
          const stayedNames = stayedBack.map((r) => NAMES[r.id as ResidentId]).join("と");
          factLines.push(
            `実際に起きたこと: ${stayedNames}は疲れがたまっていて体がついてこず、今回は出かけずに残って休んでいる。一緒に出かけたとは書かず、見送る・ここで休むという反応にすること。`,
          );
        }
      } else if (jobPending && intent.activity) {
        const crewNames = jobPending.crew.map((id) => NAMES[id as ResidentId]).join("と");
        factLines.push(
          jobPending.kind === intent.activity
            ? `実際に起きたこと: 「${jobPending.label}」の作業は、${crewNames}がもう始めていて、今も続けているところだ。成果はまだ届いていない。新しい作業が始まった・成果が集まったとは書かず、作業の途中であることが分かる反応にすること。`
            : `実際に起きたこと: 今は${crewNames}が「${jobPending.label}」の作業に出ている最中で、「${intent.activityLabel}」はまだ始まっていない。始まった・できたとは書かず、作業中のみんなの様子や、終わったらやろうという反応にすること。`,
        );
      }
      if (!intent.activity && unfulfilledLabel) {
        // The wish asked for something the garden has no event for:
        // the scene must say so, never act it out as if it happened.
        factLines.push(
          `実際に起きたこと: せんせいは「${unfulfilledLabel}」をしてほしそうだったが、それは今の庭では実際には行われなかった。行われた・できたとは絶対に書かず、やってみたい気持ちと、今はできないことが伝わる反応にすること。`,
        );
      }
      let factNote = factLines.join("\n");
      // (Who is genuinely up was computed before the facts — the
      // work-job block casts its crew from the same `up` list.)

      // Worn out and left behind: the activity really went out, but
      // a resident whose energy is nearly gone did not — their body
      // would not follow, however much they wanted to go. Their
      // reply in this scene must say exactly that (wanting to go,
      // too tired to move, staying behind to rest / cheer), never a
      // cheerful line that reads as if they had joined in. They are
      // also cast right after the participants below, so the reply
      // actually appears instead of being cut from the scene.
      const tooTired = firedEvent
        ? up.filter((r) => !firedEvent.participants.includes(r.id) && r.energy <= EXHAUSTED_ENERGY)
        : [];
      if (tooTired.length > 0 && intent.activity) {
        const tiredNames = tooTired.map((r) => NAMES[r.id as ResidentId]).join("と");
        factNote += `\n実際に起きたこと: ${tiredNames}は元気が尽きていて（元気ほぼ0）、本当は「${intent.activityLabel}」に行きたかったが体がついてこず、実際には行っていない。${tiredNames}のセリフは「行きたいけど、もう疲れて体が動かない。ここで休んで見送る」という旨にすること（「行くよ」「頑張る」と参加するような言い方は絶対にさせない）。`;
      }
      // One reply line for a cast member: a worn-out resident left
      // behind answers in the worn-out vein even in the fallback.
      const replyLineFor = (r: ResidentRow): Line =>
        tooTired.some((t) => t.id === r.id)
          ? { speaker: r.id, text: EXHAUSTED_FALLBACKS[r.id as ResidentId] }
          : {
              speaker: r.id,
              text: r.id === "mozuku" ? "なになに、今のすごくない！？" : "…なにかが、変わった気がする。",
            };

      // --- nobody asleep: the original free reaction.
      if (sleepers.length === 0) {
        // When a real event fired, its participants lead the cast:
        // the voices in this entry are the ones who actually moved.
        // A worn-out resident who stayed behind comes next, so
        // their honest "too tired to go" reply is not cut.
        const cast = firedEvent
          ? [
              ...firedEvent.participants
                .map((id) => up.find((r) => r.id === id))
                .filter((r): r is ResidentRow => !!r),
              ...tooTired,
              ...up.filter(
                (r) => !firedEvent.participants.includes(r.id) && !tooTired.some((t) => t.id === r.id),
              ),
            ].slice(0, 3)
          : jobStarted
            ? [
                ...jobStarted.crew
                  .map((id) => up.find((r) => r.id === id))
                  .filter((r): r is ResidentRow => !!r),
                ...up.filter((r) => !jobStarted.crew.includes(r.id)),
              ].slice(0, 3)
            : up.slice(0, 3);
        const genericLines: Line[] = cast.slice(0, 2).map(replyLineFor);
        const fallback: { narration: string; lines: Line[] } =
          firedEvent && intent.activity
            ? {
                narration: `せんせいの「${args.prompt}」の声に、${firedEvent.participants.map((id) => NAMES[id as ResidentId]).join("と")}が「${intent.activityLabel}」へと動き出した。`,
                lines: cast.slice(0, 3).map(replyLineFor),
              }
            : jobStarted
              ? {
                  narration: `せんせいの「${args.prompt}」の声に、${jobStarted.crew.map((id) => NAMES[id as ResidentId]).join("と")}が「${jobStarted.label}」の作業に出かけていった。成果が届くのは、作業が終わってからだ。`,
                  lines: cast.slice(0, 3).map((r) =>
                    jobStarted.crew.includes(r.id)
                      ? {
                          speaker: r.id,
                          text:
                            r.id === "mekabu"
                              ? `よーし、「${jobStarted.label}」だね。行ってくる！`
                              : `「${jobStarted.label}」だね。しっかり働いてくるよ。`,
                        }
                      : replyLineFor(r),
                  ),
                }
              : jobPending
                ? {
                    narration: `「${args.prompt}」——けれど今は、${jobPending.crew.map((id) => NAMES[id as ResidentId]).join("と")}が「${jobPending.label}」の作業に出ている最中だ。新しい作業は、そのあとで。`,
                    lines: cast.slice(0, 2).map(replyLineFor),
                  }
                : intent.activity && intent.gate && !buildUnlocked(tick.buildStage, intent.gate)
              ? {
                  narration: `「${args.prompt}」——けれど、${intent.gateName}はまだ庭にない。「${intent.activityLabel}」は、庭がもう少し育ってからのお楽しみだ。`,
                  lines: cast.slice(0, 2).map((r, i) => ({
                    speaker: r.id,
                    text: i === 0 ? `あれ…まだ${intent.gateName}、ないんだった。` : "じゃあ今日は、真似だけしよっか。",
                  })),
                }
              : unfulfilledLabel
                ? {
                    narration: `「${args.prompt}」——けれど、${unfulfilledLabel}は今の庭ではまだできないことだった。みんなは顔を見合わせ、どうしたらできるか考えている。`,
                    lines: genericLines,
                  }
                : warmDelivered
                ? {
                    narration: `せんせいの「${args.prompt}」——${warmDelivered.item}が届いて、${warmDelivered.targets.map((r) => NAMES[r.id as ResidentId]).join("と")}がほっと温まった。`,
                    lines: genericLines,
                  }
                : weatherChange
                ? {
                    narration: `せんせいの「${args.prompt}」——空模様が${WEATHER_JA[weatherChange.to]}に変わった。${WEATHER_JA[weatherChange.from]}の空を見慣れた庭に、新しい空気が流れ込む。`,
                    lines: genericLines,
                  }
                : {
                    narration: `庭に、小さな変化の風が吹いた。「${args.prompt}」——みんなが空を見上げたり、耳を澄ませたりしている。`,
                    lines: genericLines,
                  };
        const memBlock = await memoryContextBlock(db, cast.map((r) => r.id));
        const out = await genDialogue(
          ctx,
          "あなたは小さな箱庭の世界の語り手です。日本語で、キャラの口調を守りながら、短い情景（会話2〜4行）で世界の反応を書いてください。",
          `登場キャラ:\n${personaBlock(cast.map((r) => r.id))}\n\n今の状態:\n${cast.map(statLine).join("\n")}\n時間帯: ${PHASE_LABEL[tick.phase]}${factNote ? `\n${factNote}` : ""}${memBlock ? `\n${memBlock}` : ""}\n\n庭を見守るせんせいが世界に投げかけた: 「${args.prompt}」\nこれを受けて庭で起きた小さな出来事と、キャラたちの反応を書いてください。speakerにはキャラのidを使ってください。`,
          fallback,
        );
        const entry = await updateLog(db, reservedEntry.id, out.narration, [
          { speaker: "sensei", text: args.prompt },
          ...out.lines,
        ], cast.map((r) => r.id));
        for (const r of cast) {
          r.mood = clamp(r.mood + 4);
          await saveResident(db, r);
        }
        ctx.invalidateQueries();
        return { entry, ok: true as const };
      }

      // --- someone is asleep: judge first, record the waking as
      // state, and only then write lines. A wake-class event records
      // startled spans for the woken (they are awake for ~30 real
      // minutes, sprite and energy billing included, then drift back
      // to sleep). Anything else leaves every sleeper asleep: they
      // may murmur in their sleep, and the narration must agree.
      const judge = await judgeWorldPromptWake(ctx, args.prompt);
      let woken: ResidentRow[] = [];
      if (judge.wakes && (tick.phase === "night" || tick.phase === "morning")) {
        // A collapsed resident is never startled awake — exhaustion
        // is not undone by a noise; they wake when their rest is done.
        const wakeable = sleepers.filter((r) => !tick.collapsed.some((c) => c.id === r.id));
        woken = judge.everyone ? wakeable : wakeable.length > 0 ? [pick(wakeable)] : [];
        if (woken.length > 0) {
          const nowMs = Date.now();
          const [st] = await db.select().from(schema.worldState).limit(1);
          const misc = parseMisc(st?.miscState);
          if (tick.phase === "night") {
            for (const r of woken) {
              misc.startled = misc.startled.filter((s) => s.id !== r.id);
              misc.startled.push({ id: r.id, fromMs: nowMs, untilMs: nowMs + STARTLED_SPAN_MS });
            }
          } else {
            // Morning: the woken are still in bed only because of
            // the wake-up stagger — pull today's wake-up forward
            // for them (the alarm mechanism), so they are up in
            // state and not only in the scene's lines.
            if (misc.fxAlarm.day !== args.localDate) misc.fxAlarm = { day: args.localDate, ids: [] };
            for (const r of woken) {
              if (!misc.fxAlarm.ids.includes(r.id)) misc.fxAlarm.ids.push(r.id);
            }
          }
          await db
            .update(schema.worldState)
            .set({ miscState: JSON.stringify(misc) })
            .where(eq(schema.worldState.id, 1));
        }
      }
      const stillAsleep = sleepers.filter((r) => !woken.includes(r));
      // Full-voice speakers: the already-up plus the genuinely
      // woken. Murmurers: sleepers who stay asleep — at most a
      // sleepy line each, and only when someone awake can carry the
      // scene (or when nobody is awake at all). When an activity
      // fired, its participants — and a worn-out resident who
      // stayed behind — lead the awake speakers, as in the
      // nobody-asleep branch.
      const orderedUp = firedEvent
        ? [
            ...firedEvent.participants
              .map((id) => up.find((r) => r.id === id))
              .filter((r): r is ResidentRow => !!r),
            ...tooTired,
            ...up.filter(
              (r) => !firedEvent.participants.includes(r.id) && !tooTired.some((t) => t.id === r.id),
            ),
          ]
        : jobStarted
          ? [
              ...jobStarted.crew
                .map((id) => up.find((r) => r.id === id))
                .filter((r): r is ResidentRow => !!r),
              ...up.filter((r) => !jobStarted.crew.includes(r.id)),
            ]
          : up;
      const speakers = [...woken, ...orderedUp].slice(0, 3);
      const murmurers = (speakers.length > 0 ? stillAsleep.slice(0, 2) : stillAsleep.slice(0, 3));
      const cast = [...speakers, ...murmurers];
      const absent = stillAsleep.filter((r) => !murmurers.includes(r));
      const nameList = (rows: ResidentRow[]) => rows.map((r) => NAMES[r.id as ResidentId]).join("、");

      const sleepNote = [
        woken.length > 0
          ? `就寝中の出来事: ${nameList(woken)}は眠っていたが、この出来事で実際に目を覚ました（今は起きている。驚いて飛び起きた反応や、眠そうな声でよい）。`
          : "",
        murmurers.length > 0
          ? `${nameList(murmurers)}は今も眠ったまま。彼らのセリフは寝言・むにゃむにゃ・小さなうめきのような寝ぼけ反応を1人1行まで。それ以外のしっかりした会話はさせない。ナレーションでも彼らが目を覚ました・飛び起きたとは書かず、眠ったままの様子として書くこと。`
          : "",
        absent.length > 0 ? `${nameList(absent)}も眠っていて、この場面には出てこない。` : "",
      ]
        .filter(Boolean)
        .join("\n");

      const fallback: { narration: string; lines: Line[] } =
        woken.length > 0
          ? {
              narration: `「${args.prompt}」——眠っていた${nameList(woken)}が飛び起きた。`,
              lines: [
                ...woken.slice(0, 2).map((r) => ({
                  speaker: r.id,
                  text: STARTLED_FALLBACKS[r.id as ResidentId],
                })),
                ...up.slice(0, 1).map((r) => ({
                  speaker: r.id,
                  text: "…なにかが、変わった気がする。",
                })),
              ],
            }
          : speakers.length > 0
            ? {
                narration: `庭で小さな出来事が起きた。「${args.prompt}」——${nameList(stillAsleep)}は気づかず、すやすや眠ったままだ。`,
                lines: [
                  ...speakers.slice(0, 2).map(replyLineFor),
                  ...murmurers.slice(0, 1).map((r) => ({
                    speaker: r.id,
                    text: TOUCH_FALLBACKS[r.id as ResidentId].sleepyTouch,
                  })),
                ],
              }
            : {
                narration: `庭に「${args.prompt}」の気配が満ちた。みんなは気づかず、すやすや眠っている。`,
                lines: murmurers.slice(0, 2).map((r) => ({
                  speaker: r.id,
                  text: TOUCH_FALLBACKS[r.id as ResidentId].sleepyTouch,
                })),
              };

      // A real sky change belongs in the scene even at night — the
      // narration names it, while the sleepers stay asleep.
      if (weatherChange && woken.length === 0) {
        fallback.narration =
          speakers.length > 0
            ? `「${args.prompt}」——空模様が${WEATHER_JA[weatherChange.to]}に変わった。${nameList(stillAsleep)}は気づかず、すやすや眠ったままだ。`
            : `庭に「${args.prompt}」の気配が満ち、空模様が${WEATHER_JA[weatherChange.to]}に変わった。みんなは気づかず、すやすや眠っている。`;
      }

      // A warmth delivery likewise: the narration names what
      // arrived, and the warmed sleepers stay asleep in it.
      if (warmDelivered && woken.length === 0) {
        fallback.narration =
          speakers.length > 0
            ? `「${args.prompt}」——せんせいが${warmDelivered.item}をそっと届けた。${nameList(stillAsleep)}は目を覚まさず、温かさに包まれて眠っている。`
            : `庭に「${args.prompt}」の声が届き、せんせいが${warmDelivered.item}をそっと置いていった。みんなは目を覚まさず、温かさに包まれて眠っている。`;
      }

      const memBlock = await memoryContextBlock(db, cast.map((r) => r.id));
      const out = await genDialogue(
        ctx,
        "あなたは小さな箱庭の世界の語り手です。日本語で、キャラの口調を守りながら、短い情景（会話2〜4行）で世界の反応を書いてください。",
        `登場キャラ:\n${personaBlock(cast.map((r) => r.id))}\n\n今の状態:\n${cast.map(statLine).join("\n")}\n時間帯: ${PHASE_LABEL[tick.phase]}\n${sleepNote}${factNote ? `\n${factNote}` : ""}${memBlock ? `\n${memBlock}` : ""}\n\n庭を見守るせんせいが世界に投げかけた: 「${args.prompt}」\nこれを受けて庭で起きた小さな出来事と、キャラたちの反応を書いてください。speakerにはキャラのidを使ってください。`,
        fallback,
      );

      const entry = await updateLog(db, reservedEntry.id, out.narration, [
        { speaker: "sensei", text: args.prompt },
        ...out.lines,
      ], cast.map((r) => r.id));
      // The already-up enjoy the moment as before; the startled
      // woken pay a small startle instead of gaining mood from it.
      for (const r of up) {
        if (!speakers.includes(r)) continue;
        r.mood = clamp(r.mood + 4);
        await saveResident(db, r);
      }
      for (const r of woken) {
        r.mood = clamp(r.mood - 3);
        await saveResident(db, r);
      }
      ctx.invalidateQueries();
      return { entry, ok: true as const };
    },
  }),

  dailyMoment: defineAction({
    description: "Daily refresh: advances the simulation and guarantees one new in-world moment (conversation or event) in the diary.",
    request: z.object({
      localHour: z.number().int().min(0).max(23).optional(),
      localMinute: z.number().int().min(0).max(59).optional(),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }),
    response: z.object({ ok: z.literal(true), added: z.number() }),
    async handler(ctx, args): Promise<{ ok: true; added: number }> {
      requireOwnerOrSystem(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = ctx.db<typeof schema>();
      // The scheduled caller passes no viewer clock. Deriving one from
      // server time and a default hour (the old behaviour: UTC date +
      // hour 14) fabricates a wall clock hours away from the viewer's,
      // and the tick then bills the small hours of the night as awake
      // time — eating the sleep recovery before the viewer ever opens
      // the garden. Rebuild the viewer's local time from the offset
      // learned from their real ticks instead; only a never-opened
      // world (no offset learned yet) falls back to the old defaults.
      let localHour = args.localHour;
      let localMinute = args.localMinute;
      let localDate = args.localDate;
      if (localHour === undefined || localDate === undefined) {
        await ensureSeeded(db);
        const [st] = await db.select().from(schema.worldState).limit(1);
        const learnedShift = parseMisc(st?.miscState).wallShiftMs;
        if (learnedShift !== null) {
          const wall = new Date(Date.now() + learnedShift);
          localDate = localDate ?? wall.toISOString().slice(0, 10);
          localHour = localHour ?? wall.getUTCHours();
          localMinute = localMinute ?? wall.getUTCMinutes();
        } else {
          localDate = localDate ?? new Date().toISOString().slice(0, 10);
          localHour = localHour ?? 14;
        }
      }
      const tick = await runTick(ctx, db, {
        localHour,
        localMinute,
        localDate,
        forceEvent: true,
      });
      let added = tick.newEvents.length;
      // The daily visit also moves construction along: if this tick
      // didn't already include a building session, run one.
      let buildStageNow = tick.buildStage;
      if (buildStageNow < activeProjects().length && !tick.newEvents.some((e) => e.kind === "building")) {
        const tick2 = await runTick(ctx, db, {
          localHour,
          localMinute,
          localDate,
          forceKind: "building",
        });
        added += tick2.newEvents.length;
        buildStageNow = tick2.buildStage;
      }
      // Play events (hide-and-seek / tag) carry a little extra weight
      // in the daily visit: on about half of days, when neither came
      // up on its own, the morning delivery deals one in directly
      // (alternating by date, so both games get their turn).
      if (
        !tick.newEvents.some((e) => e.kind === "hideandseek" || e.kind === "tag") &&
        Math.random() < 0.5
      ) {
        const playKind = hashStr(localDate) % 2 === 0 ? "hideandseek" : "tag";
        const tickPlay = await runTick(ctx, db, {
          localHour,
          localMinute,
          localDate,
          forceKind: playKind,
        });
        added += tickPlay.newEvents.length;
      }
      if (added === 0) {
        // Guarantee a fresh (generated) moment even if every roll
        // missed — under the same casting rule as the tick's events:
        // the speakers must be awake and together in one place (the
        // old code logged any template with its fixed cast, which is
        // how a garden resident and a tent resident ended up
        // "chatting" across scenes in the daily delivery).
        const stateOf = (id: string): "awake" | "asleep" | "nightowl" =>
          tick.collapsed.some((c) => c.id === id)
            ? "asleep"
            : tick.phase === "night"
              ? tick.owls.includes(id) || tick.startled.includes(id)
                ? "nightowl"
                : "asleep"
              : tick.morningSleepers.includes(id)
                ? "asleep"
                : "awake";
        const locOfId = (id: string): SleepSpot => tickLocOf(tick, localDate, id);
        const isUp = (id: string) => stateOf(id) !== "asleep" && !tick.napping.includes(id);
        const availConv = CONVERSATIONS.filter((c, i) => {
          if (buildStageNow < (CONV_MIN_STAGE[i] ?? 0)) return false;
          const speakers = [...new Set(c.lines.map((l) => l[0]))];
          if (speakers.some((s) => !isUp(s))) return false;
          return new Set(speakers.map((s) => locOfId(s))).size === 1;
        });
        if (availConv.length > 0) {
          const c = pick(availConv);
          const speakers = [...new Set(c.lines.map((l) => l[0]))];
          const parts = tick.residents.filter((r) => speakers.includes(r.id));
          let pairNote: string | undefined;
          if (speakers.length === 2) {
            const rows = await db.select().from(schema.affinities);
            const row = rows.find(
              (r) =>
                (r.a === speakers[0] && r.b === speakers[1]) ||
                (r.a === speakers[1] && r.b === speakers[0]),
            );
            pairNote = `${NAMES[speakers[0] as ResidentId]}と${NAMES[speakers[1] as ResidentId]}の仲の良さは ${row?.value ?? 60}/100`;
          }
          const place =
            locOfId(speakers[0] as string) === "tent"
              ? "テントの中"
              : locOfId(speakers[0] as string) === "indoor"
                ? "おうちの中"
                : "広場";
          const out = await genEventDialogue(ctx, {
            participants: parts.length > 0 ? parts : tick.residents.slice(0, 2),
            situation: `${place}での日常のおしゃべり。テーマは「${c.title}」。参加者の今の気分やお腹の具合も、さりげなく会話ににじませて。`,
            weather: tick.weather,
            phase: tick.phase,
            affinityNote: pairNote,
            fallback: {
              narration: "",
              lines: c.lines.map(([speaker, text]) => ({ speaker, text })),
            },
          });
          await addLog(db, "conversation", c.title, out.narration, out.lines, speakers);
          added = 1;
        } else {
          // No template cast is together right now: gather the
          // largest group that IS together and let them chat freely.
          const byLoc = new Map<SleepSpot, ResidentRow[]>();
          for (const r of tick.residents) {
            if (!isUp(r.id)) continue;
            const loc = locOfId(r.id);
            const arr = byLoc.get(loc) ?? [];
            arr.push(r);
            byLoc.set(loc, arr);
          }
          const biggest = [...byLoc.entries()].sort((a, b) => b[1].length - a[1].length)[0];
          if (biggest && biggest[1].length >= 2) {
            const [loc, members] = biggest;
            const place = loc === "tent" ? "テントの中" : loc === "indoor" ? "おうちの中" : "広場";
            const cast = members.slice(0, 3);
            const out = await genEventDialogue(ctx, {
              participants: cast,
              situation: `${place}での日常のおしゃべり。テーマは「今日の${place === "広場" ? "庭" : "様子"}」。参加者の今の気分やお腹の具合も、さりげなく会話ににじませて。`,
              weather: tick.weather,
              phase: tick.phase,
              fallback: {
                narration: `${place}で、${cast.map((r) => NAMES[r.id as ResidentId]).join("と")}がのんびりおしゃべりしていた。`,
                lines: [],
              },
            });
            await addLog(db, "conversation", "今日のおしゃべり", out.narration, out.lines, cast.map((r) => r.id));
            added = 1;
          }
        }
      }
      ctx.invalidateQueries();
      return { ok: true as const, added };
    },
  }),

  tendFarm: defineAction({
    description: "The user tends one farm plot: watering grows it a stage (once per day per plot); tapping a ripe plot harvests it into the pantry and replants. Returns a generated line from a nearby resident.",
    request: z.object({
      plotId: z.number().int().min(1).max(3),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({
      ok: z.literal(true),
      action: z.enum(["watered", "alreadyWatered", "harvested"]),
      cropName: z.string(),
      line: z.string(),
      speaker: z.string(),
    }),
    async handler(ctx, args): Promise<{ ok: true; action: "watered" | "alreadyWatered" | "harvested"; cropName: string; line: string; speaker: string }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = ctx.db<typeof schema>();
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      if (!buildUnlocked(tick.buildStage, "farm")) {
        throw new Error("畑はまだありません（「畑」の建築が完成すると使えます）");
      }
      await ensureFarm(db);
      const plots = await db.select().from(schema.farmPlots).orderBy(asc(schema.farmPlots.id));
      const plot = plots.find((p) => p.id === args.plotId);
      if (!plot) throw new Error("その畑は見つかりませんでした");
      const awake = tick.residents.filter(
        (r) =>
          !(tick.phase === "night" && !tick.owls.includes(r.id) && !tick.startled.includes(r.id)) &&
          !tick.collapsed.some((c) => c.id === r.id),
      );
      const watcher = (awake[0] ?? tick.residents[0]) as ResidentRow;

      let action: "watered" | "alreadyWatered" | "harvested";
      let cropName = plot.cropName;
      let situation: string;
      let fallbackLine: string;
      if (plot.stage >= 2) {
        action = "harvested";
        await pantryAdd(db, plot.cropName, "crop");
        const nextCrop = pick(CROP_KINDS);
        await db.update(schema.farmPlots)
          .set({ cropName: nextCrop, stage: 0, wateredKey: null })
          .where(eq(schema.farmPlots.id, plot.id));
        await addLog(db, "farm", `収穫：${plot.cropName}`, `せんせいが畑の${plot.cropName}を収穫した。次は${nextCrop}の種をまいた。`, [], []);
        if (tick.kaitaku.cycle > 0 && !tick.kaitaku.milestones.firstHarvest) {
          const kt = await loadKaitaku(db);
          kt.milestones.firstHarvest = args.localDate;
          await saveKaitaku(db, kt);
          await writeKaitakuJournal(ctx, db, kt, args.localDate, "畑の初収穫", `せんせいと一緒に、柵の中の畑で${plot.cropName}を初めて収穫した。`, tick.phase, tick.weather);
        }
        situation = `せんせいが畑で実った${plot.cropName}を収穫してくれた場面。近くで見ていた${NAMES[watcher.id as ResidentId]}の、喜びや今夜のごはんへの期待の一言を1行だけ。`;
        fallbackLine = `${plot.cropName}、収穫ありがとう！今夜のごはんが楽しみだね。`;
      } else if (plot.wateredKey === args.localDate) {
        action = "alreadyWatered";
        situation = `せんせいが畑の${plot.cropName}を見に来た場面。今日はもう水やり済みで、土はしっとりしている。近くで見ていた${NAMES[watcher.id as ResidentId]}の一言を1行だけ。`;
        fallbackLine = `${plot.cropName}、今日はもうお水もらったよ。ありがとね。`;
      } else {
        action = "watered";
        await db.update(schema.farmPlots)
          .set({ wateredKey: args.localDate, stage: plot.stage + 1 })
          .where(eq(schema.farmPlots.id, plot.id));
        situation = `せんせいが畑の${plot.cropName}に水やりをしてくれた場面。近くで見ていた${NAMES[watcher.id as ResidentId]}の、嬉しい一言を1行だけ。`;
        fallbackLine = `水やりありがとう！${plot.cropName}、ぐんぐん育ちそう。`;
      }

      const out = await genDialogue(
        ctx,
        "あなたは小さな箱庭で暮らすちびキャラたちの会話を書く作家です。日本語で、キャラの口調と性格を厳密に守って、短い反応を1行だけ書いてください。",
        `登場キャラ:\n${personaBlock([watcher.id])}\n\n今の状態:\n${statLine(watcher)}\n時間帯: ${PHASE_LABEL[tick.phase]}・天気: ${WEATHER_LABEL[tick.weather]}\n\n場面: ${situation}`,
        { narration: "", lines: [{ speaker: watcher.id, text: fallbackLine }] },
      );
      const line = out.lines.find((l) => l.speaker === watcher.id) ?? out.lines[0];
      ctx.invalidateQueries();
      return { ok: true as const, action, cropName, line: line?.text ?? fallbackLine, speaker: watcher.id };
    },
  }),

  towerEvent: defineAction({
    description: "Reports a resident tower (shoulder-ride stack) formed or collapsed in the garden: forming logs a diary entry, collapsing makes everyone dizzy in the record, saves a memory, and returns a generated reaction line.",
    request: z.object({
      kind: z.enum(["form", "collapse"]),
      memberIds: z.array(z.enum(RESIDENT_IDS)).min(2).max(3),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), line: z.string(), speaker: z.string() }),
    async handler(ctx, args): Promise<{ ok: true; line: string; speaker: string }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = ctx.db<typeof schema>();
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const members = args.memberIds
        .map((id) => tick.residents.find((r) => r.id === id))
        .filter((r): r is ResidentRow => !!r);
      const names = members.map((r) => NAMES[r.id as ResidentId]).join("と");
      const speaker = (members[members.length - 1] ?? members[0]) as ResidentRow;

      if (args.kind === "form") {
        const last = lastTowerFormAt;
        if (Date.now() - last > 30_000) {
          lastTowerFormAt = Date.now();
          await addLog(
            db, "tower", "肩車タワー！",
            `${names}が重なって、小さなタワーになった。下の子はそろそろ歩き、上ではしゃいでいる。`,
            [], members.map((r) => r.id),
          );
        }
        for (const r of members) { r.mood = clamp(r.mood + 3); await saveResident(db, r); }
        ctx.invalidateQueries();
        return { ok: true as const, line: "", speaker: speaker.id };
      }

      const out = await genEventDialogue(ctx, {
        participants: members,
        situation: `肩車タワーが崩れて、${names}がみんな目を回してしまった場面。痛がるより笑いが勝つ、大騒ぎの一言ずつを2〜3行。`,
        phase: tick.phase,
        weather: tick.weather,
        fallback: {
          narration: `タワーがぐらりと傾いて、どさっと崩れた！${names}はみんな目を回している。`,
          lines: [
            { speaker: speaker.id, text: "うぅ…星がぐるぐる回ってる…でも楽しかった！" },
            { speaker: members[0]?.id ?? speaker.id, text: "下で支えるの、重かったけど…もう一回やる？" },
          ],
        },
      });
      await addLog(db, "tower", "タワー崩壊！", out.narration, out.lines, members.map((r) => r.id));
      await addMemory(
        db, "tower", "タワー崩壊！",
        out.lines[0]?.text ?? `${names}のタワーが崩れた大騒ぎ。`,
        snapScene(members.map((r, i) => ({ id: r.id, spot: "plaza", state: "dizzy", dx: (i - 1) * 6, dy: 2 }))),
        tick.weather, tick.phase,
        { stage: gidOf(tick.buildStage), location: "outdoor" },
      );
      for (const r of members) { r.mood = clamp(r.mood - 2); await saveResident(db, r); }
      const first = out.lines[0];
      ctx.invalidateQueries();
      return { ok: true as const, line: first?.text ?? "", speaker: first?.speaker ?? speaker.id };
    },
  }),

  buildCheer: defineAction({
    description: "The user taps the construction site to cheer the builders on: small build progress (+5%), one generated worker reaction line, and a throttled diary entry. Completing a project fires its celebration and files a memory.",
    request: z.object({
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({
      ok: z.literal(true),
      line: z.string(),
      speaker: z.string(),
      stage: z.number(),
      progress: z.number(),
      completedName: z.string().nullable(),
    }),
    async handler(ctx, args): Promise<{ ok: true; line: string; speaker: string; stage: number; progress: number; completedName: string | null }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = ctx.db<typeof schema>();
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const awake = tick.residents.filter(
        (r) =>
          !(tick.phase === "night" && !tick.owls.includes(r.id) && !tick.startled.includes(r.id)) &&
          !tick.collapsed.some((c) => c.id === r.id),
      );
      // The cheer lands at the garden building site: the reacting
      // worker (and any completion celebration) is cast from the
      // residents who are actually there. When nobody is outside,
      // the largest same-place group answers instead — never a mix
      // of scenes.
      const atSite = awake.filter((r) => tickLocOf(tick, args.localDate, r.id) === "outdoor");
      let cast = atSite;
      if (cast.length === 0 && awake.length > 0) {
        const byLoc = new Map<SleepSpot, ResidentRow[]>();
        for (const r of awake) {
          const loc = tickLocOf(tick, args.localDate, r.id);
          const arr = byLoc.get(loc) ?? [];
          arr.push(r);
          byLoc.set(loc, arr);
        }
        cast = [...byLoc.values()].sort((a, b) => b.length - a.length)[0] ?? awake;
      }
      if (cast.length === 0) cast = tick.residents;
      if (tick.buildStage >= activeProjects().length) {
        return {
          ok: true as const,
          line: "もう全部完成してるよー！見て見て、この庭ぜんぶ、みんなで作ったんだよ！",
          speaker: "mozuku",
          stage: tick.buildStage,
          progress: 0,
          completedName: null,
        };
      }
      const project = activeProjects()[tick.buildStage] as BuildProject;
      const done = await applyBuildProgress(ctx, db, 5, cast, tick.phase, tick.weather, args.localDate);
      const [st] = await db.select().from(schema.worldState).limit(1);
      const stage = st?.buildStage ?? tick.buildStage;
      const progress = st?.buildProgress ?? tick.buildProgress;
      const worker = cast[Math.floor(Math.random() * cast.length)] as ResidentRow;
      const out = await genDialogue(
        ctx,
        "あなたは小さな箱庭で暮らすちびキャラたちの会話を書く作家です。日本語で、キャラの口調と性格を厳密に守って、短い反応を1行だけ書いてください。",
        `登場キャラ:\n${personaBlock([worker.id])}\n\n今の状態:\n${statLine(worker)}\n時間帯: ${PHASE_LABEL[tick.phase]}\n\n場面: 「${project.name}」の工事現場を、庭を見守るせんせいがタップして応援してくれた。${NAMES[worker.id as ResidentId]}の、嬉しくてやる気の出る一言を1行だけ。`,
        { narration: "", lines: [{ speaker: worker.id, text: CHEER_FALLBACKS[worker.id as ResidentId] }] },
      );
      const line = out.lines.find((l) => l.speaker === worker.id) ?? out.lines[0];
      const text = line?.text ?? CHEER_FALLBACKS[worker.id as ResidentId];
      if (!done && Date.now() - lastCheerLogAt > 30_000) {
        lastCheerLogAt = Date.now();
        await addLog(db, "building", `応援：${project.name}の工事`, "", [{ speaker: worker.id, text }], [worker.id]);
      }
      ctx.invalidateQueries();
      return { ok: true as const, line: text, speaker: worker.id, stage, progress, completedName: done?.name ?? null };
    },
  }),

  // ---------------------------------------------------------- debug
  // The debug panel: direct control over the world's state. Weather and
  // phase overrides persist in world_state until returned to auto.
  // Every operation is diary-logged with kind "debug".

  debugSetWeather: defineAction({
    description: "Debug: override the garden's weather (sunny / rain / snow), or clear the override to return to the calendar's automatic weather. Persists until cleared.",
    request: z.object({ weather: z.enum(["sunny", "rain", "snow"]).nullable() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      await db.update(schema.worldState)
        .set({ weatherOverride: args.weather })
        .where(eq(schema.worldState.id, 1));
      await debugLog(db, args.weather ? `天気を「${WEATHER_LABEL[args.weather]}」に上書きした。` : "天気の上書きを解除して、自動（カレンダー判定）に戻した。");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  debugSetPhase: defineAction({
    description: "Debug: override the time-of-day phase (morning / day / evening / night), or clear the override to return to the viewer's real clock. Persists until cleared.",
    request: z.object({ phase: z.enum(["morning", "day", "evening", "night"]).nullable() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      await db.update(schema.worldState)
        .set({ phaseOverride: args.phase })
        .where(eq(schema.worldState.id, 1));
      await debugLog(db, args.phase ? `時間帯を「${PHASE_LABEL[args.phase]}」に上書きした。` : "時間帯の上書きを解除して、自動（実際の時計）に戻した。");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  debugSetStats: defineAction({
    description: "Debug: set one resident's barometers (hunger / energy / mood / bond) to exact values.",
    request: z.object({
      characterId: z.enum(RESIDENT_IDS),
      hunger: z.number().int().min(0).max(100),
      energy: z.number().int().min(0).max(100),
      mood: z.number().int().min(0).max(100),
      bond: z.number().int().min(0).max(100),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      await saveResident(db, {
        id: args.characterId,
        hunger: args.hunger,
        energy: args.energy,
        mood: args.mood,
        bond: args.bond,
      });
      await debugLog(
        db,
        `${NAMES[args.characterId]}のバロメータを変更した（お腹 ${args.hunger}・元気 ${args.energy}・機嫌 ${args.mood}・なつき ${args.bond}）。`,
        `stats:${args.characterId}`,
      );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  debugPreset: defineAction({
    description: "Debug: apply a stat preset to all residents at once (full bellies / max energy / very sleepy / very hungry / max cheer).",
    request: z.object({ preset: z.enum(["full", "genki", "sleepy", "hungry", "cheer"]) }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const residents = await loadResidents(db);
      const labels: Record<string, string> = {
        full: "全員満腹にした",
        genki: "全員元気MAXにした",
        sleepy: "全員を眠くした",
        hungry: "全員をお腹ペコペコにした",
        cheer: "全員をごきげんMAXにした",
      };
      for (const r of residents) {
        if (args.preset === "full") r.hunger = 100;
        if (args.preset === "genki") r.energy = 100;
        if (args.preset === "sleepy") r.energy = 5;
        if (args.preset === "hungry") r.hunger = 12;
        if (args.preset === "cheer") r.mood = 100;
        await saveResident(db, r);
      }
      await debugLog(db, `${labels[args.preset]}。`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  debugSetAffinity: defineAction({
    description: "Debug: set the affinity （仲の良さ） between one pair of residents to an exact value.",
    request: z.object({
      a: z.enum(RESIDENT_IDS),
      b: z.enum(RESIDENT_IDS),
      value: z.number().int().min(0).max(100),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      if (args.a === args.b) throw new Error("同じキャラ同士の仲の良さはありません");
      const rows = await db.select().from(schema.affinities);
      const row = rows.find((r) => (r.a === args.a && r.b === args.b) || (r.a === args.b && r.b === args.a));
      if (!row) throw new Error("そのペアが見つかりませんでした");
      await db.update(schema.affinities).set({ value: clamp(args.value) }).where(eq(schema.affinities.id, row.id));
      await debugLog(
        db,
        `${NAMES[args.a]}と${NAMES[args.b]}の仲の良さを ${args.value} に変更した。`,
        `aff:${[args.a, args.b].sort().join("+")}`,
      );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  debugForceEvent: defineAction({
    description: "Debug: force one autonomous event to fire right now (conversation / cooking / fight / reconcile / party / fishing with a guaranteed big catch / hide-and-seek / tag / snowman / farm care / building / companion visit / afternoon nap / puddle play / shooting star, and on a frontier land: logging / forage / cave / smithing / preserve / boar / raw meal before the camp / twig hut / もづく's craft / らかしゃ's cloth / みとら's exploring / ノクス's fortune). Reports honestly when the event's own conditions prevent it.",
    request: z.object({
      kind: z.enum(["conversation", "cooking", "fight", "reconcile", "party", "fishing", "hideandseek", "tag", "snowman", "farm", "building", "companion", "nap", "puddle", "shootingstar", "pickup", "peergift", "traveler", "shop", "birthday", "logging", "forage", "cave", "smithing", "preserve", "boar", "meal", "hut", "craft", "weave", "spin", "explore", "fortune"]),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), fired: z.boolean(), entry: logEntrySchema.nullable() }),
    async handler(ctx, args): Promise<{ ok: true; fired: boolean; entry: LogEntryOut | null }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, {
        localHour: args.localHour,
        localDate: args.localDate,
        forceKind: args.kind,
      });
      const labels: Record<string, string> = {
        conversation: "日常会話", cooking: "自炊", fight: "喧嘩", reconcile: "仲直り",
        party: "どんちゃん騒ぎ", fishing: "釣り（大物確定）", hideandseek: "かくれんぼ",
        tag: "おにごっこ", snowman: "雪だるま", farm: "畑のお世話", building: "建築工事",
        companion: "相棒の訪問", nap: "お昼寝", puddle: "水たまり遊び", shootingstar: "流れ星",
        pickup: "拾い物", peergift: "住民同士のプレゼント", traveler: "旅人の訪問",
        shop: "お店屋さん", birthday: "誕生日",
        logging: "伐採", forage: "採集", cave: "洞窟探検（遺物確定・最深部のみ）", smithing: "鍛冶（道具の進化）",
        preserve: "保存食づくり", boar: "畑荒らし（畑と柵の工事中のみ）",
        meal: "そのまま食べる（焚き火の前のみ）", hut: "枝の簡易小屋（焚き火の前のみ）", craft: "もづくの工作",
        weave: "らかしゃの布づくり（作業台のあと）", spin: "らかしゃの糸紡ぎ（作業台のあと）",
        explore: "みとらの探検", fortune: "ノクスの占い",
      };
      // Some forced kinds file under a different diary kind.
      const diaryKind = args.kind === "peergift" ? "gift" : args.kind === "birthday" ? "party" : args.kind === "spin" ? "weave" : args.kind;
      const entry = tick.newEvents.find((e) => e.kind === diaryKind) ?? null;
      const fired = !!entry;
      await debugLog(db, `イベント「${labels[args.kind]}」を強制発火した${fired ? "" : "（条件が合わず、発火しなかった）"}。`);
      ctx.invalidateQueries();
      return { ok: true as const, fired, entry };
    },
  }),

  debugSleep: defineAction({
    description: "Debug: jump to the sleep scene — overrides the phase to night and puts everyone to sleep. Mode jump uses the natural distribution (mostly indoors, occasionally an outdoor sleeper), allIndoor puts everyone in bed, mixOutdoor forces one chosen resident to sleep outside. On rain / snow nights the weather gate wins over every mode: nobody sleeps outside (house beds, or the tent / big tree before the house exists).",
    request: z.object({
      mode: z.enum(["jump", "allIndoor", "mixOutdoor"]),
      outdoorId: z.enum(RESIDENT_IDS).optional(),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), entry: logEntrySchema.nullable() }),
    async handler(ctx, args): Promise<{ ok: true; entry: LogEntryOut | null }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const residents = await loadResidents(db);
      const sleepers = RESIDENT_IDS as readonly string[];
      const [st0] = await db.select().from(schema.worldState).limit(1);
      const buildStage0 = st0?.buildStage ?? 0;
      const houseBuilt = buildUnlocked(buildStage0, "house");
      const tentBuilt = buildUnlocked(buildStage0, "bonfire");
      const weather: Weather =
        st0?.weatherOverride && ["sunny", "rain", "snow"].includes(st0.weatherOverride)
          ? (st0.weatherOverride as Weather)
          : st0?.weatherKey === args.localDate && st0.weather
            ? (st0.weather as Weather)
            : rollWeather(args.localDate);
      const wet = weather !== "sunny";
      const wetWord = weather === "rain" ? "雨" : "雪";
      let spots: Record<string, SleepSpot>;
      if (wet || args.mode === "allIndoor") {
        // Weather gate first: rain / snow nights shelter everyone, in
        // every mode — mixOutdoor included. Without a house the shelter
        // is the tent (or the big tree's shade before even that).
        spots = Object.fromEntries(
          sleepers.map((id) => [id, (houseBuilt ? "indoor" : tentBuilt ? "tent" : "outdoor") as SleepSpot]),
        );
      } else if (args.mode === "mixOutdoor") {
        const outId = args.outdoorId ?? "mitora";
        const sheltered: SleepSpot = houseBuilt ? "indoor" : tentBuilt ? "tent" : "outdoor";
        spots = Object.fromEntries(sleepers.map((id) => [id, (id === outId ? "outdoor" : sheltered) as SleepSpot]));
      } else {
        spots = rollSleepSpots([...sleepers], weather);
        // The jump always shows the distribution: if the roll came up
        // all-indoor, mix one outdoor sleeper in so both scenes appear.
        if (houseBuilt && !Object.values(spots).includes("outdoor")) {
          const weights = [...sleepers].sort(
            (x, y) => (OUTDOOR_SLEEP_WEIGHT[y as ResidentId] ?? 0) - (OUTDOOR_SLEEP_WEIGHT[x as ResidentId] ?? 0),
          );
          spots[weights[0] as string] = "outdoor";
        }
        // Before the house, a sunny jump night follows the real
        // roll's rule: inside the tent / lean-to once it stands (the
        // narration below already says so), outdoors on the grass
        // before any shelter exists.
        if (!houseBuilt) {
          for (const id of sleepers) spots[id] = tentBuilt ? "tent" : "outdoor";
        }
      }
      const nk = nightKeyFor(args.localDate, args.localHour);
      await db.update(schema.worldState)
        .set({
          phaseOverride: "night",
          nightOwls: "[]",
          sleepSpots: JSON.stringify(spots),
          ...(nk ? { nightKey: nk } : {}),
        })
        .where(eq(schema.worldState.id, 1));
      const residentOf = (id: string) => residents.find((r) => r.id === id) as ResidentRow;
      const shelterNarration = houseBuilt
        ? wet
          ? `夜になった。外は${wetWord}。みんなは家の中のベッドに入って、すやすや眠りはじめた。今夜は外で寝る子はいない。`
          : "夜になった。みんなは家の中のベッドに入って、すやすや眠りはじめた。"
        : wet
          ? tentBuilt
            ? `夜になった。外は${wetWord}。みんなはテントに入って、${wetWord}音を聞きながら眠りはじめた。`
            : `夜になった。外は${wetWord}。みんなは大きな木の下に集まって、枝葉の屋根の下で眠りはじめた。`
          : tentBuilt
            ? "夜になった。みんなはテントに入って、すやすや眠りはじめた。"
            : "夜になった。みんなは大きな木の下の草の上で、すやすや眠りはじめた。";
      const sleepOut = await genEventDialogue(ctx, {
        participants: sleepers.slice(0, 3).map(residentOf),
        situation: houseBuilt
          ? wet
            ? `夜になって、みんなが寝る時間。外は${wetWord}の夜なので、全員が家の中のベッドに入る。今夜は外で寝る子はいない。眠そうに「おやすみ」を言い合う、静かで温かい場面。会話は短く2行程度に。`
            : "夜になって、みんなが寝る時間。家の中のベッドに入る子たちを中心に、眠そうに「おやすみ」を言い合う、静かで温かい場面。会話は短く2行程度に。"
          : wet
            ? `夜になって、みんなが寝る時間（家はまだ無い）。外は${wetWord}なので、${tentBuilt ? "全員テントに入って" : "全員が大きな木の下で"}雨宿り・雪宿りをしながら寝る。眠そうに「おやすみ」を言い合う、静かで温かい場面。会話は短く2行程度に。`
            : tentBuilt
              ? "夜になって、みんなが寝る時間（家はまだ無い）。全員テントに入って寝る。眠そうに「おやすみ」を言い合う、静かで温かい場面。会話は短く2行程度に。"
              : "夜になって、みんなが寝る時間（家はまだ無い）。全員、大きな木の下の草の上で寝る。眠そうに「おやすみ」を言い合う、静かで温かい場面。会話は短く2行程度に。",
        phase: "night",
        weather,
        fallback: {
          narration: shelterNarration,
          lines: sleepers.slice(0, 2).map((id) => ({
            speaker: id,
            text: id === "rakasha" ? "おやすみなさい…明日も良い日になりますように。" : "おやすみー…また明日…。",
          })),
        },
      });
      const entry = await addLog(db, "sleep", "おやすみの時間", sleepOut.narration, sleepOut.lines, [...sleepers]);
      for (const id of houseBuilt && !wet ? sleepers.filter((s) => spots[s] === "outdoor") : []) {
        const outOut = await genEventDialogue(ctx, {
          participants: [residentOf(id)],
          situation:
            id === "mitora"
              ? "星見をしていたら、そのまま外で寝落ちしてしまった場面。寝言のような短い一言を1行。"
              : "遊び疲れて、布団に入らず外のデッキや木の下でそのまま寝落ちしてしまった場面。寝言のような短い一言を1行。",
          phase: "night",
          weather,
          fallback: {
            narration: `${NAMES[id as ResidentId]}は家に帰らず、外でそのまま寝てしまった。`,
            lines: [{ speaker: id, text: id === "mitora" ? "…星…かぞえてたのに…すー…。" : "…ここ、きもちいい…すー…。" }],
          },
        });
        await addLog(db, "sleep", `${NAMES[id as ResidentId]}は外で寝ちゃった`, outOut.narration, outOut.lines, [id]);
      }
      const outdoorNames = houseBuilt && !wet
        ? sleepers.filter((s) => spots[s] === "outdoor").map((s) => NAMES[s as ResidentId])
        : [];
      await debugLog(
        db,
        wet
          ? `就寝シーンへジャンプした（時間帯を夜に上書き）。${wetWord}の夜のため外寝はなし：${houseBuilt ? "全員、家の中のベッドで寝ている" : tentBuilt ? "全員、テントの中で寝ている" : "全員、大きな木の下で雨宿り・雪宿りをしながら寝ている"}。`
          : `就寝シーンへジャンプした（時間帯を夜に上書き）。${outdoorNames.length > 0 ? `外で寝ているのは${outdoorNames.join("、")}。` : houseBuilt ? "全員、家の中のベッドで寝ている。" : tentBuilt ? "全員、テントの中で寝ている。" : "全員、野外で寝ている（家はまだ無い）。"}`,
      );
      ctx.invalidateQueries();
      return { ok: true as const, entry };
    },
  }),

  debugAddItem: defineAction({
    description: "Debug: add an item to the item box （持ち物箱） so gift-source behaviour can be verified without waiting for a pickup event.",
    request: z.object({
      itemName: z.string().trim().min(1).max(40),
      qty: z.number().int().min(1).max(9).optional(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const n = args.qty ?? 1;
      for (let i = 0; i < n; i++) {
        await itemBoxAdd(db, args.itemName, { foundBy: "", foundWhere: "デバッグ追加" });
      }
      await debugLog(db, `持ち物箱に「${args.itemName}」を${n}個追加した。`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  debugStatusFx: defineAction({
    description: "Debug: grant or clear a timed buff / debuff (focus / inspiration / warm / refreshed / fragrant / sleepy / tummy / sulky / crash) on one resident, so status-effect behaviour can be verified.",
    request: z.object({
      characterId: z.enum(RESIDENT_IDS),
      key: z.enum(["focus", "inspiration", "warm", "refreshed", "fragrant", "sleepy", "tummy", "sulky", "crash", "chilly"]),
      mode: z.enum(["add", "remove"]),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const [st] = await db.select().from(schema.worldState).limit(1);
      const misc = parseMisc(st?.miscState);
      if (args.mode === "add") grantStatusFx(misc, args.characterId, args.key, 3, "デバッグ");
      else removeStatusFx(misc, args.characterId, args.key);
      await db.update(schema.worldState)
        .set({ miscState: JSON.stringify(misc) })
        .where(eq(schema.worldState.id, 1));
      await debugLog(
        db,
        `${NAMES[args.characterId]}の状態効果「${STATUS_FX_DEFS[args.key]?.label ?? args.key}」を${args.mode === "add" ? "付与" : "解除"}した。`,
      );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  debugCollapse: defineAction({
    description: "Debug: prime one resident for a collapse （気絶） — sets their energy to 0 and backdates the sustained-zero countdown (clearing any post-wake grace), so the next world tick makes them fall asleep where they stand. Whether a friend carries them to a bed follows the normal rules (a same-place resident with energy to spare); set everyone else's energy to 0 as well to see the nobody-could-help branch.",
    request: z.object({ characterId: z.enum(RESIDENT_IDS) }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const residents = await loadResidents(db);
      const me = residents.find((r) => r.id === args.characterId);
      if (me) {
        me.energy = 0;
        await saveResident(db, me);
      }
      const [st] = await db.select().from(schema.worldState).limit(1);
      const misc = parseMisc(st?.miscState);
      misc.collapseZeroSince[args.characterId] = Date.now() - COLLAPSE_SUSTAIN_MS - 60_000;
      delete misc.collapseGraceUntil[args.characterId];
      misc.collapseLastAt = 0; // the garden-wide spacing gate must not swallow a primed fall
      await db.update(schema.worldState)
        .set({ miscState: JSON.stringify(misc) })
        .where(eq(schema.worldState.id, 1));
      await debugLog(
        db,
        `${NAMES[args.characterId]}の元気を0にして、気絶の下準備をした（次の表示更新で、その場に眠り落ちる）。`,
        `collapse:${args.characterId}`,
      );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  debugTantrum: defineAction({
    description: "Debug: fire one resident's sulk tantrum （すねたんとらむ） on demand — kind \"stomp\" plays the tier 2 on-the-spot flail, kind \"rampage\" the tier 3 ぷんぷん tear-around. Applies the same bookkeeping a real tantrum leaves behind (the rough streak standing at tier 2 afterwards, the tantrum's energy cost, the sulking memories, the tantrum's own diary entry with a generated outburst line) and returns the line + tantrum kind so the client plays the outburst animation. A resident who is asleep or collapsed cannot blow up: the response then carries tantrum null and nothing changes.",
    request: z.object({
      characterId: z.enum(RESIDENT_IDS),
      kind: z.enum(["stomp", "rampage"]),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({
      ok: z.literal(true),
      line: z.string(),
      speaker: z.enum(RESIDENT_IDS),
      tantrum: z.enum(["stomp", "rampage"]).nullable(),
    }),
    async handler(ctx, args): Promise<{ ok: true; line: string; speaker: ResidentId; tantrum: "stomp" | "rampage" | null }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const me = tick.residents.find((r) => r.id === args.characterId) as ResidentRow;
      const collapsed = tick.collapsed.some((c) => c.id === args.characterId);
      const sleeping =
        collapsed ||
        (tick.phase === "night" && !tick.owls.includes(args.characterId) && !tick.startled.includes(args.characterId)) ||
        tick.morningSleepers.includes(args.characterId) ||
        tick.napping.includes(args.characterId);
      if (sleeping) {
        return { ok: true as const, line: "", speaker: args.characterId, tantrum: null };
      }
      const name = NAMES[args.characterId];
      const tantrum = args.kind;
      const nowMs = Date.now();
      // --- the pile-up, as the touch path would have left it: a
      // stomp stands at tier 2; a rampage reached tier 3 and vented
      // straight back to tier 2 (the ぷんぷん badge burns off with
      // the fury), so both end with the streak standing at 2.
      const [stRow] = await db.select().from(schema.worldState).limit(1);
      if (stRow) {
        const misc = parseMisc(stRow.miscState);
        misc.roughStreak[args.characterId] = { count: 2, lastMs: nowMs };
        await db.update(schema.worldState)
          .set({ miscState: JSON.stringify(misc) })
          .where(eq(schema.worldState.id, 1));
      }
      // --- the outburst tires the body, same cost as the real one.
      me.energy = clamp(me.energy - TANTRUM_ENERGY[tantrum]);
      await saveResident(db, me);
      // --- memories: a rampage passed through full ぷんぷん first,
      // so it keeps the sulk memory as well as the tantrum's own.
      if (tantrum === "rampage") {
        await remember(db, args.characterId, {
          actor: "sensei",
          text: "せんせいに何度も落とされたり沈められたりして、すねてしまった",
          feeling: "すねてる",
          strength: 3,
        });
      }
      await remember(db, args.characterId, {
        actor: "sensei",
        text:
          tantrum === "rampage"
            ? "せんせいにいじられて、たまらず庭を走り回って大暴れした"
            : "せんせいにいじられて、その場でジタバタしてしまった",
        feeling: "すねてる",
        strength: 2,
      });
      // --- the outburst line, generated like the touch path's.
      const fallbackText = tantrum === "rampage" ? TANTRUM_FALLBACKS[args.characterId] : STOMP_FALLBACKS[args.characterId];
      const streakNote =
        tantrum === "rampage"
          ? "（せんせいには短い間に何度も乱暴に扱われて、とうとうすねてぷんぷんしている。強めに抗議するけれど、根は可愛い小さな怒り方で）"
          : "（せんせいには短い間にこれで2回も乱暴に扱われた。少しむっとしていて、文句はさっきより強めになる）";
      const tantrumNote =
        tantrum === "rampage"
          ? "（我慢の限界で、庭をビュンビュン走り回って大暴れし始めたところ。走り回りながらの、怒りと抗議を込めた叫びにすること）"
          : "（我慢できず、その場でジタバタ地団駄を踏んで抗議し始めたところ。ジタバタしながらの、怒りと抗議を込めた一言にすること）";
      const out = await genDialogue(
        ctx,
        "あなたは小さな箱庭で暮らすちびキャラたちの会話を書く作家です。日本語で、キャラの口調と性格を厳密に守って、短い反応を1行だけ書いてください。",
        `登場キャラ:\n${personaBlock([args.characterId])}\n\n今の状態:\n${statLine(me)}\n時間帯: ${PHASE_LABEL[tick.phase]}${streakNote}${tantrumNote}\n\n場面: ${tantrum === "rampage" ? "庭を走り回って大暴れしている場面" : "その場でジタバタして抗議している場面"}\n${name}の反応を1行だけ書いてください。speakerにはキャラのidを使ってください。`,
        { narration: "", lines: [{ speaker: args.characterId, text: fallbackText }] },
      );
      const line = out.lines.find((l) => l.speaker === args.characterId) ?? out.lines[0];
      const text = line?.text ?? fallbackText;
      // --- the tantrum's own diary entry, plus the debug note.
      await addLog(
        db,
        "touch",
        tantrum === "rampage" ? `${name}、いじけて大暴れ` : `${name}、ジタバタ大暴れ`,
        "",
        [{ speaker: args.characterId, text }],
        [args.characterId],
      );
      await debugLog(db, `${name}のたんとらむ（${tantrum === "rampage" ? "大暴れ" : "ジタバタ"}）をデバッグで発火した。`);
      ctx.invalidateQueries();
      return { ok: true as const, line: text, speaker: args.characterId, tantrum };
    },
  }),

  debugNightOwl: defineAction({
    description: "Debug: force one resident's night-owl event — overrides the phase to night, keeps only that resident awake with their signature night activity, everyone else asleep in bed, and logs the generated night-owl moment.",
    request: z.object({
      characterId: z.enum(RESIDENT_IDS),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), entry: logEntrySchema.nullable() }),
    async handler(ctx, args): Promise<{ ok: true; entry: LogEntryOut | null }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const residents = await loadResidents(db);
      const residentOf = (id: string) => residents.find((r) => r.id === id) as ResidentRow;
      const sleepers = RESIDENT_IDS.filter((id) => id !== args.characterId);
      const [stN] = await db.select().from(schema.worldState).limit(1);
      const shelteredN: SleepSpot = buildUnlocked(stN?.buildStage ?? 0, "house")
        ? "indoor"
        : buildUnlocked(stN?.buildStage ?? 0, "bonfire")
          ? "tent"
          : "outdoor";
      const spots = Object.fromEntries(sleepers.map((id) => [id, shelteredN]));
      const nk = nightKeyFor(args.localDate, args.localHour);
      await db.update(schema.worldState)
        .set({
          phaseOverride: "night",
          nightOwls: JSON.stringify([args.characterId]),
          sleepSpots: JSON.stringify(spots),
          ...(nk ? { nightKey: nk } : {}),
        })
        .where(eq(schema.worldState.id, 1));
      const [st] = await db.select().from(schema.worldState).limit(1);
      const weather: Weather =
        st?.weatherOverride && ["sunny", "rain", "snow"].includes(st.weatherOverride)
          ? (st.weatherOverride as Weather)
          : st?.weatherKey === args.localDate && st.weather
            ? (st.weather as Weather)
            : rollWeather(args.localDate);
      const sleepOut = await genEventDialogue(ctx, {
        participants: sleepers.slice(0, 3).map(residentOf),
        situation: "夜になって、みんなが家の中のベッドに入る時間。眠そうに「おやすみ」を言い合う、静かで温かい場面。会話は短く2行程度に。",
        phase: "night",
        weather,
        fallback: {
          narration: "夜になった。みんなは家の中のベッドに入って、すやすや眠りはじめた。",
          lines: sleepers.slice(0, 2).map((id) => ({
            speaker: id,
            text: id === "rakasha" ? "おやすみなさい…明日も良い日になりますように。" : "おやすみー…また明日…。",
          })),
        },
      });
      await addLog(db, "sleep", "おやすみの時間", sleepOut.narration, sleepOut.lines, sleepers);
      const act = NIGHT_OWL_ACTIVITIES[args.characterId];
      let entry: LogEntryOut | null = null;
      if (act) {
        const owlOut = await genEventDialogue(ctx, {
          participants: [residentOf(args.characterId)],
          situation: `夜更かし。みんなが寝静まったあと一人起きていて、「${act.title}」をしている場面。独り言のような短いセリフを1〜2行。`,
          phase: "night",
          weather,
          fallback: {
            narration: `みんなが寝静まったあと、${NAMES[args.characterId]}だけが起きていた。`,
            lines: [{ speaker: args.characterId, text: act.line }],
          },
        });
        entry = await addLog(db, "nightowl", act.title, owlOut.narration, owlOut.lines, [args.characterId]);
      }
      await debugLog(db, `${NAMES[args.characterId]}の夜更かしを強制発火した（時間帯を夜に上書き）。`);
      ctx.invalidateQueries();
      return { ok: true as const, entry };
    },
  }),

  debugWake: defineAction({
    description: "Debug: wake everyone up — overrides the phase to morning so all residents are awake and active.",
    request: z.object({}),
    response: okResponse,
    async handler(ctx): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      await db.update(schema.worldState)
        .set({ phaseOverride: "morning" })
        .where(eq(schema.worldState.id, 1));
      await debugLog(db, "全員を起こした（時間帯を朝に上書き）。");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  takePhoto: defineAction({
    description: "Photo mode: the user photographs the scene currently on screen (garden or indoors). The client sends the displayed figures; the server files the snapshot in the memory album as a 「せんせいの写真」 with a generated one-line caption describing the moment.",
    request: z.object({
      localHour: z.number().int().min(0).max(23),
      localMinute: z.number().int().min(0).max(59).optional(),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      view: z.enum(["garden", "indoor", "tent"]),
      scene: z
        .array(
          z.object({
            id: z.string().min(1).max(20),
            x: z.number().min(0).max(100),
            y: z.number().min(0).max(100),
            state: z.string().min(1).max(20),
          }),
        )
        .max(8),
    }),
    response: z.object({ ok: z.literal(true), memory: memorySchema }),
    async handler(ctx, args): Promise<{ ok: true; memory: z.infer<typeof memorySchema> }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, {
        localHour: args.localHour,
        localMinute: args.localMinute,
        localDate: args.localDate,
      });
      // Keep only figures the album knows how to draw (residents and
      // the two companions); anything else is dropped, never stored.
      const known = new Set<string>([...RESIDENT_IDS, "kuroneko", "tsukurobot"]);
      let figures: SnapFigure[] = args.scene
        .filter((f) => known.has(f.id))
        .map((f) => ({ id: f.id, x: Math.round(f.x * 10) / 10, y: Math.round(f.y * 10) / 10, state: f.state }));
      if (figures.length === 0) {
        // No client snapshot (shouldn't happen): compose a plausible
        // frame from the simulation state instead of failing.
        const world = await buildWorld(db, tick, args.localDate);
        const inView = world.residents.filter((r) =>
          args.view === "indoor" ? r.location === "indoor" : args.view === "tent" ? r.location === "tent" : r.location === "outdoor",
        );
        figures = snapScene(
          inView.map((r, i) => ({
            id: r.id,
            spot: args.view === "indoor" ? "house" : i % 2 === 0 ? "plaza" : "meadow",
            state: r.state === "asleep" ? "sleep" : "idle",
            dx: (i - 1.5) * 6,
            dy: (i % 2) * 3,
          })),
        );
      }
      const namesInFrame = figures
        .map((f) =>
          f.id === "kuroneko" ? "くろねこ" : f.id === "tsukurobot" ? "つくろボット" : NAMES[f.id as ResidentId] ?? f.id,
        )
        .join("、");
      const latest = tick.newEvents[0];
      const photoSchema = z.object({ title: z.string(), caption: z.string() });
      let title = args.view === "indoor" ? "おうちのひとこま" : args.view === "tent" ? "テントのひとこま" : "庭のひとこま";
      let caption = latest?.lines[0]?.text ?? "みんなでのんびり過ごしていた。";
      try {
        const out = await ctx.inference.complete(
          [
            `小さな箱庭の観察記録。せんせいが今の場面を写真に撮った。`,
            `場所: ${args.view === "indoor" ? "おうちの中" : args.view === "tent" ? "テントの中" : "庭"}`,
            `時間帯: ${PHASE_LABEL[tick.phase]} / 天気: ${WEATHER_LABEL[tick.weather]}`,
            `写っている子: ${namesInFrame || "（誰もいない静かな場面）"}`,
            latest ? `直近のできごと: ${latest.title}` : "",
            `この写真の短いタイトル（10文字ほど）と、その場の様子を伝える一言キャプション（40文字ほど）を書いてください。キャプションは眺める人の感想ではなく、場面の描写にしてください。`,
          ]
            .filter(Boolean)
            .join("\n"),
          { schema: photoSchema },
        );
        if (out.title.trim()) title = out.title.trim().slice(0, 30);
        if (out.caption.trim()) caption = out.caption.trim().slice(0, 120);
      } catch {
        // Fallbacks above already describe the scene honestly.
      }
      await addMemory(db, "photo", `せんせいの写真：${title}`, caption, figures, tick.weather, tick.phase, {
        stage: gidOf(tick.buildStage),
        location: args.view === "indoor" ? "indoor" : args.view === "tent" ? "tent" : "outdoor",
        slot:
          args.view === "indoor"
            ? `house-${tick.furnish.house}`
            : args.view === "tent"
              ? `tent-${tick.furnish.tent}`
              : undefined,
      });
      const [row] = await db.select().from(schema.memories).orderBy(desc(schema.memories.id)).limit(1);
      if (!row) throw new Error("写真を保存できませんでした");
      ctx.invalidateQueries();
      return {
        ok: true as const,
        memory: {
          id: row.id,
          kind: row.kind,
          title: row.title,
          caption: row.caption,
          snapshot: parseJson<z.infer<typeof memorySchema>["snapshot"]>(row.snapshot, {
            scene: figures,
            weather: tick.weather,
            phase: tick.phase,
          }),
          created_at: row.createdAt.toISOString(),
        },
      };
    },
  }),

  deleteMemory: defineAction({
    description: "Delete one memory-album entry (the user taps delete on an album card and confirms). Only that memories row is removed — the diary (world_log) and every other memory are untouched.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await db.delete(schema.memories).where(eq(schema.memories.id, args.id));
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  debugCompanion: defineAction({
    description: "Debug: call a companion to the garden right now （くろねこ for めかぶ / つくろボット for もづく）, or send the current visitor home. The visit runs its normal length from this moment and is written to the diary like a natural visit.",
    request: z.object({
      kind: z.enum(["cat", "bot", "bye"]),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), active: z.enum(["cat", "bot"]).nullable() }),
    async handler(ctx, args): Promise<{ ok: true; active: CompanionKind | null }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const [st] = await db.select().from(schema.worldState).limit(1);
      const misc = parseMisc(st?.miscState);
      const residents = await loadResidents(db);
      if (args.kind === "bye") {
        if (misc.visitorKind !== "") {
          const ended = misc.visitorKind as CompanionKind;
          misc.visitorKind = "";
          misc.visitorUntil = 0;
          misc.visitorPlayed = false;
          await db.update(schema.worldState)
            .set({ miscState: JSON.stringify(misc) })
            .where(eq(schema.worldState.id, 1));
          await logCompanionGoodbye(ctx, db, ended, residents, tick.phase, tick.weather);
          await debugLog(db, `相棒「${COMPANIONS[ended].name}」を帰らせた（デバッグ）。`);
        } else {
          await debugLog(db, "相棒を帰そうとしたが、今は誰も来ていない（デバッグ）。");
        }
        ctx.invalidateQueries();
        return { ok: true as const, active: null };
      }
      const kind = args.kind as CompanionKind;
      misc.visitorKind = kind;
      misc.visitorUntil = Date.now() + VISIT_MINUTES * 60_000;
      misc.visitorPlayed = false;
      await db.update(schema.worldState)
        .set({ miscState: JSON.stringify(misc) })
        .where(eq(schema.worldState.id, 1));
      await logCompanionArrival(ctx, db, kind, residents, tick.phase, tick.weather);
      await debugLog(db, `相棒「${COMPANIONS[kind].name}」を呼んだ（デバッグ）。`);
      ctx.invalidateQueries();
      return { ok: true as const, active: kind };
    },
  }),

  debugGiveCold: defineAction({
    description: "Debug: give one resident a cold right now (verification for the rain-sleep cold path): fires the full cold sequence — sneeze diary entry with a worried friend, the 🤧 state for the rest of the day, slowed energy recovery, and early cure after two care actions (pet / hug / warm food).",
    request: z.object({
      characterId: z.enum(RESIDENT_IDS),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), entry: logEntrySchema.nullable(), alreadyCold: z.boolean() }),
    async handler(ctx, args): Promise<{ ok: true; entry: LogEntryOut | null; alreadyCold: boolean }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const residents = await loadResidents(db);
      const residentOf = (id: string) => residents.find((r) => r.id === id) as ResidentRow;
      const [st] = await db.select().from(schema.worldState).limit(1);
      const health = parseHealth(st?.healthState);
      if (health.coldDay === args.localDate && health.coldIds.includes(args.characterId)) {
        await debugLog(db, `${NAMES[args.characterId]}は今日すでに風邪気味（デバッグで再確認）。`);
        ctx.invalidateQueries();
        return { ok: true as const, entry: null, alreadyCold: true };
      }
      if (health.coldDay !== args.localDate) {
        health.coldDay = args.localDate;
        health.coldIds = [];
        health.care = {};
      }
      health.coldIds = [...new Set([...health.coldIds, args.characterId])];
      delete health.care[args.characterId];
      await db.update(schema.worldState)
        .set({ healthState: JSON.stringify(health) })
        .where(eq(schema.worldState.id, 1));
      const sickId = args.characterId as ResidentId;
      const watcher = RESIDENT_IDS.find((id) => id !== sickId && !health.coldIds.includes(id));
      const coldParts = [residentOf(sickId), ...(watcher ? [residentOf(watcher)] : [])];
      const coldOut = await genEventDialogue(ctx, {
        participants: coldParts,
        situation: `${NAMES[sickId]}が風邪をひいてしまった場面（デバッグで発症を確認中）。くしゃみの一言と、それを心配するもう一人の一言。重くしすぎず、ほのぼのと短く。`,
        phase: "day",
        weather: "sunny",
        fallback: {
          narration: `${NAMES[sickId]}がくしゃみをした。風邪をひいてしまったみたい。`,
          lines: [
            { speaker: sickId, text: SNEEZE_FALLBACKS[sickId] },
            ...(watcher ? [{ speaker: watcher, text: WORRY_FALLBACKS[watcher as ResidentId] }] : []),
          ],
        },
      });
      const entry = await addLog(
        db, "cold", "風邪ひいちゃった", coldOut.narration, coldOut.lines,
        watcher ? [sickId, watcher] : [sickId],
      );
      await debugLog(db, `${NAMES[sickId]}に風邪をひかせた（デバッグ）。🤧表示・回復鈍化・世話2回で早期治癒までの一連を確認できる。`);
      ctx.invalidateQueries();
      return { ok: true as const, entry, alreadyCold: false };
    },
  }),

  replyLetter: defineAction({
    description: "Reply to a resident's letter: the reply is saved with the letter, the writer's bond rises, and the writer's joyful reaction can fire as an event the next day.",
    request: z.object({
      letterId: z.number().int().positive(),
      text: z.string().trim().min(1).max(300),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), entry: logEntrySchema }),
    async handler(ctx, args): Promise<{ ok: true; entry: LogEntryOut }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const [st] = await db.select().from(schema.worldState).limit(1);
      const misc = parseMisc(st?.miscState);
      const letter = misc.letters.find((l) => l.id === args.letterId);
      if (!letter) throw new Error("その手紙が見つかりませんでした");
      if (letter.reply) throw new Error("その手紙にはもう返事を書きました");
      letter.reply = args.text;
      letter.replyDay = args.localDate;
      await db.update(schema.worldState)
        .set({ miscState: JSON.stringify(misc) })
        .where(eq(schema.worldState.id, 1));
      const writer = tick.residents.find((r) => r.id === letter.from) as ResidentRow;
      writer.bond = clamp(writer.bond + 6);
      writer.mood = clamp(writer.mood + 4);
      await saveResident(db, writer);
      const entry = await addLog(
        db, "letter", `✉️ ${NAMES[letter.from as ResidentId]}への返事`,
        `せんせいが、${NAMES[letter.from as ResidentId]}の手紙「${letter.title}」に返事を書いてポストに入れた。`,
        [{ speaker: "sensei", text: args.text }],
        [letter.from],
      );
      ctx.invalidateQueries();
      return { ok: true as const, entry };
    },
  }),

  pickLostItem: defineAction({
    description: "せんせい picks up the glittering lost item in the garden: food goes to the pantry, a resident's part is returned to its owner, and a nearby resident reacts.",
    request: z.object({
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), itemName: z.string(), line: z.string(), speaker: z.string() }),
    async handler(ctx, args): Promise<{ ok: true; itemName: string; line: string; speaker: string }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const [st] = await db.select().from(schema.worldState).limit(1);
      const misc = parseMisc(st?.miscState);
      const item = misc.lostItem;
      if (!item) throw new Error("いま庭に落とし物はないみたい");
      misc.lostItem = null;
      await db.update(schema.worldState)
        .set({ miscState: JSON.stringify(misc) })
        .where(eq(schema.worldState.id, 1));
      if (item.category === "food") {
        await pantryAdd(db, item.itemName.replace(/^落とした/, "").replace(/^包みの/, ""), "crop");
      }
      const outdoor = tick.residents.filter((r) => tickLocOf(tick, args.localDate, r.id) === "outdoor");
      const reactor =
        (item.category === "part" ? outdoor.find((r) => r.id === item.ownerId) : undefined) ??
        outdoor[0] ??
        tick.residents[0] as ResidentRow;
      if (item.category === "part") {
        const ownerRow = tick.residents.find((r) => r.id === item.ownerId);
        if (ownerRow) {
          ownerRow.mood = clamp(ownerRow.mood + 5);
          await saveResident(db, ownerRow);
        }
      }
      const out = await genEventDialogue(ctx, {
        participants: [reactor],
        situation:
          item.category === "part"
            ? `庭で光っていた落とし物「${item.itemName}」を、せんせいが拾って持ち主の${NAMES[item.ownerId as ResidentId]}に届けてくれた場面。近くにいた${NAMES[reactor.id as ResidentId]}の短い反応を1行。`
            : `庭で光っていた落とし物「${item.itemName}」を、せんせいが拾った場面。近くにいた${NAMES[reactor.id as ResidentId]}の短い反応を1行。`,
        phase: tick.phase,
        weather: tick.weather,
        fallback: {
          narration: `せんせいが、庭で光っていた「${item.itemName}」を拾った。`,
          lines: [{ speaker: reactor.id, text: LOST_FIND_FALLBACKS[reactor.id as ResidentId] }],
        },
      });
      await addLog(db, "lostitem", `落とし物：${item.itemName}`, out.narration, out.lines, [reactor.id]);
      const line = out.lines[0];
      ctx.invalidateQueries();
      return { ok: true as const, itemName: item.itemName, line: line?.text ?? "", speaker: line?.speaker ?? reactor.id };
    },
  }),

  debugDream: defineAction({
    description: "Debug: make one resident dream right now (nice dream / nightmare / shared dream with a partner). Overrides the phase to night, puts the dreamer(s) to sleep, logs the generated dream as kind \"dream\", and registers it so the morning retelling / nightmare follow-ups can fire after waking.",
    request: z.object({
      characterId: z.enum(RESIDENT_IDS),
      mode: z.enum(["nice", "nightmare", "shared"]),
      partnerId: z.enum(RESIDENT_IDS).optional(),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), entry: logEntrySchema.nullable() }),
    async handler(ctx, args): Promise<{ ok: true; entry: LogEntryOut | null }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const residents = await loadResidents(db);
      const residentOf = (id: string) => residents.find((r) => r.id === id) as ResidentRow;
      const shared = args.mode === "shared";
      const partner = shared
        ? (args.partnerId && args.partnerId !== args.characterId
            ? args.partnerId
            : (RESIDENT_IDS.find((id) => id !== args.characterId) as ResidentId))
        : null;
      const dreamerIds = partner ? [args.characterId, partner] : [args.characterId];
      const [st0] = await db.select().from(schema.worldState).limit(1);
      const weather: Weather =
        st0?.weatherOverride && ["sunny", "rain", "snow"].includes(st0.weatherOverride)
          ? (st0.weatherOverride as Weather)
          : st0?.weatherKey === args.localDate && st0.weather
            ? (st0.weather as Weather)
            : rollWeather(args.localDate);
      const daySummary = await todaysDiarySummary(db);
      const { entry, narration } = await logDream(ctx, db, {
        dreamers: dreamerIds.map(residentOf),
        shared,
        nightmare: args.mode === "nightmare",
        phase: "night",
        weather,
        daySummary,
      });
      const nk = nightKeyFor(args.localDate, args.localHour) || `n-${args.localDate}`;
      const misc = parseMisc(st0?.miscState);
      misc.dreamNight = nk;
      misc.dreams = [
        ...misc.dreams.filter((d) => !d.ids.some((id) => dreamerIds.includes(id as ResidentId))),
        {
          ids: [...dreamerIds],
          shared,
          nightmare: args.mode === "nightmare",
          title: entry.title,
          narration,
          entryId: entry.id,
          talkRolled: false,
          willTell: false,
          told: false,
          moodApplied: false,
          comforted: false,
        },
      ];
      const sleepSpots = parseJson<Record<string, SleepSpot>>(st0?.sleepSpots ?? "{}", {});
      // A dreamer with no rolled spot yet gets the sheltered spot of
      // the current era (a bare "indoor" would read as outdoors on a
      // pre-house clear night — the same mismatch the tent-sleep fix
      // removed from the night roll).
      const shelteredDream: SleepSpot = buildUnlocked(st0?.buildStage ?? 0, "house")
        ? "indoor"
        : buildUnlocked(st0?.buildStage ?? 0, "bonfire")
          ? "tent"
          : "outdoor";
      for (const id of dreamerIds) if (!sleepSpots[id]) sleepSpots[id] = shelteredDream;
      await db.update(schema.worldState)
        .set({
          phaseOverride: "night",
          nightKey: nk,
          nightOwls: "[]",
          sleepSpots: JSON.stringify(sleepSpots),
          miscState: JSON.stringify(misc),
        })
        .where(eq(schema.worldState.id, 1));
      await debugLog(
        db,
        shared
          ? `${NAMES[args.characterId]}と${NAMES[partner as ResidentId]}に共有夢を見させた（デバッグ）。`
          : args.mode === "nightmare"
            ? `${NAMES[args.characterId]}に悪夢を見させた（デバッグ）。`
            : `${NAMES[args.characterId]}に夢を見させた（デバッグ）。`,
      );
      ctx.invalidateQueries();
      return { ok: true as const, entry };
    },
  }),

  debugLetter: defineAction({
    description: "Debug: have one resident write a letter to せんせい right now (generated from their personality and recent events).",
    request: z.object({
      characterId: z.enum(RESIDENT_IDS),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), entry: logEntrySchema.nullable() }),
    async handler(ctx, args): Promise<{ ok: true; entry: LogEntryOut | null }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const [st] = await db.select().from(schema.worldState).limit(1);
      const misc = parseMisc(st?.miscState);
      const writer = tick.residents.find((r) => r.id === args.characterId) as ResidentRow;
      const entry = await writeLetter(ctx, db, writer, tick.phase, tick.weather, misc, args.localDate);
      misc.letterDay = args.localDate;
      await db.update(schema.worldState)
        .set({ miscState: JSON.stringify(misc) })
        .where(eq(schema.worldState.id, 1));
      await debugLog(db, `${NAMES[args.characterId]}に手紙を書かせた（デバッグ）。`);
      ctx.invalidateQueries();
      return { ok: true as const, entry };
    },
  }),

  debugDiary: defineAction({
    description: "Debug: have one resident write today's page of the exchange diary right now.",
    request: z.object({
      characterId: z.enum(RESIDENT_IDS),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), entry: logEntrySchema.nullable() }),
    async handler(ctx, args): Promise<{ ok: true; entry: LogEntryOut | null }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const [st] = await db.select().from(schema.worldState).limit(1);
      const misc = parseMisc(st?.miscState);
      const writer = tick.residents.find((r) => r.id === args.characterId) as ResidentRow;
      const entry = await writeDiaryEntry(ctx, db, writer, tick.phase, tick.weather);
      misc.diaryDay = args.localDate;
      await db.update(schema.worldState)
        .set({ miscState: JSON.stringify(misc) })
        .where(eq(schema.worldState.id, 1));
      await debugLog(db, `${NAMES[args.characterId]}に交換日記を書かせた（デバッグ）。`);
      ctx.invalidateQueries();
      return { ok: true as const, entry };
    },
  }),

  debugLostItem: defineAction({
    description: "Debug: drop a glittering lost item at a random garden spot right now (a resident's part, a food item, or a trinket). A resident may find it, or せんせい can tap it in the garden.",
    request: z.object({
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), itemName: z.string() }),
    async handler(ctx, args): Promise<{ ok: true; itemName: string }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const [st] = await db.select().from(schema.worldState).limit(1);
      const misc = parseMisc(st?.miscState);
      const roll = Math.random();
      const spot = pick(["plaza", "tree", "flowers", "gate", "meadow", "bench"]);
      if (roll < 0.4) {
        const part = pick(LOST_PARTS);
        misc.lostItem = { itemName: part.item, category: "part", ownerId: part.owner, spot, day: args.localDate };
      } else if (roll < 0.7) {
        misc.lostItem = { itemName: pick(LOST_FOODS), category: "food", ownerId: "", spot, day: args.localDate };
      } else {
        misc.lostItem = { itemName: pick(LOST_TRINKETS), category: "trinket", ownerId: "", spot, day: args.localDate };
      }
      misc.lostDay = args.localDate;
      await db.update(schema.worldState)
        .set({ miscState: JSON.stringify(misc) })
        .where(eq(schema.worldState.id, 1));
      await addLog(db, "lostitem", "何か光っている…", `庭の片隅で、何か小さなものがキラッと光っていた。誰かの落とし物みたいだ。`, [], []);
      await debugLog(db, `落とし物「${misc.lostItem.itemName}」を庭に出現させた（デバッグ）。`);
      ctx.invalidateQueries();
      return { ok: true as const, itemName: misc.lostItem.itemName };
    },
  }),

  debugCreature: defineAction({
    description: "Debug: call a small garden creature right now (butterfly / bird / pond frog — the frog needs the pond built). An outdoor resident reacts in character; the visit lasts about 20 minutes.",
    request: z.object({
      kind: z.enum(["butterfly", "bird", "frog"]),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), active: z.enum(["butterfly", "bird", "frog"]) }),
    async handler(ctx, args): Promise<{ ok: true; active: CreatureKind }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      if (args.kind === "frog" && !buildUnlocked(tick.buildStage, "pond")) {
        throw new Error("カエルは池が完成してから来ます");
      }
      const [st] = await db.select().from(schema.worldState).limit(1);
      const misc = parseMisc(st?.miscState);
      misc.creatureKind = args.kind;
      misc.creatureUntil = Date.now() + 20 * 60_000;
      misc.creatureReacted = false;
      await db.update(schema.worldState)
        .set({ miscState: JSON.stringify(misc) })
        .where(eq(schema.worldState.id, 1));
      await debugLog(db, `庭のいきもの「${CREATURES[args.kind].name}」を呼んだ（デバッグ）。`);
      ctx.invalidateQueries();
      return { ok: true as const, active: args.kind };
    },
  }),

  debugSeasonal: defineAction({
    description: "Debug: fire one seasonal event right now by id (hanami / tanabata / suika / hanabi / ochiba / tsukimi / yakiimo), with its normal outdoor cast, diary entry and album memory.",
    request: z.object({
      eventId: z.enum(["hanami", "tanabata", "suika", "hanabi", "ochiba", "tsukimi", "yakiimo"]),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), fired: z.boolean(), entry: logEntrySchema.nullable() }),
    async handler(ctx, args): Promise<{ ok: true; fired: boolean; entry: LogEntryOut | null }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, {
        localHour: args.localHour,
        localDate: args.localDate,
        forceKind: `seasonal:${args.eventId}`,
      });
      const entry = tick.newEvents.find((e) => e.kind === "seasonal") ?? null;
      const def = SEASONAL_EVENTS.find((d) => d.id === args.eventId);
      await debugLog(db, `季節の行事「${def?.label ?? args.eventId}」を強制発火した${entry ? "" : "（屋外に2人以上いないため発火しなかった）"}。`);
      ctx.invalidateQueries();
      return { ok: true as const, fired: !!entry, entry };
    },
  }),

  debugPromise: defineAction({
    description: "Debug: register a promise between two residents that comes due today, so the next world read fires the kept (or occasionally forgotten) follow-up event when the pair is together.",
    request: z.object({
      a: z.enum(RESIDENT_IDS),
      b: z.enum(RESIDENT_IDS),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      if (args.a === args.b) throw new Error("約束は二人でするものです");
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const [st] = await db.select().from(schema.worldState).limit(1);
      const misc = parseMisc(st?.miscState);
      const acts = promiseActsFor(tick.buildStage);
      const act = pick(acts.length > 0 ? acts : PROMISE_ACTIVITIES);
      misc.promises.push({
        a: args.a,
        b: args.b,
        activity: act.key,
        activityLabel: act.label,
        madeDay: args.localDate,
        dueDay: args.localDate,
        status: "pending",
      });
      await db.update(schema.worldState)
        .set({ miscState: JSON.stringify(misc) })
        .where(eq(schema.worldState.id, 1));
      await debugLog(db, `${NAMES[args.a]}と${NAMES[args.b]}の約束「${act.label}」を今日が期限として登録した（デバッグ）。`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  debugPantry: defineAction({
    description: "Debug: adjust the shared kitchen pantry stock of one item by a small delta (+/−).",
    request: z.object({
      itemName: z.string().trim().min(1).max(20),
      kind: z.enum(["fish", "crop", "forage", "preserved"]),
      delta: z.number().int().min(-5).max(5),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      if (args.delta > 0) {
        for (let i = 0; i < args.delta; i++) await pantryAdd(db, args.itemName, args.kind);
      } else if (args.delta < 0) {
        const rows = await db.select().from(schema.pantry);
        const row = rows.find((r) => r.itemName === args.itemName && r.kind === args.kind);
        if (row) {
          const qty = row.qty + args.delta;
          if (qty <= 0) await db.delete(schema.pantry).where(eq(schema.pantry.id, row.id));
          else await db.update(schema.pantry).set({ qty }).where(eq(schema.pantry.id, row.id));
        }
      }
      await debugLog(db, `台所の在庫「${args.itemName}」を ${args.delta > 0 ? "+" : ""}${args.delta} した。`, `pantry:${args.kind}:${args.itemName}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  debugFarmRipen: defineAction({
    description: "Debug: bring every farm plot straight to the ripe stage.",
    request: z.object({}),
    response: okResponse,
    async handler(ctx): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      await ensureFarm(db);
      const plots = await db.select().from(schema.farmPlots);
      for (const p of plots) {
        await db.update(schema.farmPlots).set({ stage: 2 }).where(eq(schema.farmPlots.id, p.id));
      }
      await debugLog(db, "畑を全部、即・実りの段階にした。");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  debugResetCounts: defineAction({
    description: "Debug: reset all per-resident touch counts （ふれあい図鑑）. The diary itself is never deleted.",
    request: z.object({}),
    response: okResponse,
    async handler(ctx): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      await db.delete(schema.touchCounts);
      await debugLog(db, "ふれあい回数をリセットした。");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  debugResetBonds: defineAction({
    description: "Debug: reset every resident's bond （なつき度） back to the neutral 50.",
    request: z.object({}),
    response: okResponse,
    async handler(ctx): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const residents = await loadResidents(db);
      for (const r of residents) {
        r.bond = 50;
        await saveResident(db, r);
      }
      await debugLog(db, "全員のなつき度を50（ふつう）に戻した。");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  chooseBuildDesign: defineAction({
    description: "Adopt one of the current project's design proposals （設計会議の案) as the design the project will be built to. Without a choice, the residents vote at completion time.",
    request: z.object({
      index: z.number().int().min(0).max(2),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), entry: logEntrySchema.nullable() }),
    async handler(ctx, args): Promise<{ ok: true; entry: LogEntryOut | null }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const [st] = await db.select().from(schema.worldState).limit(1);
      const cur = parseDesignState(st?.buildDesign);
      if (!cur || cur.forStage !== gidOf(tick.buildStage) || !cur.proposals[args.index]) {
        return { ok: true as const, entry: null };
      }
      cur.adopted = args.index;
      await db
        .update(schema.worldState)
        .set({ buildDesign: JSON.stringify(cur) })
        .where(eq(schema.worldState.id, 1));
      const chosen = cur.proposals[args.index] as DesignProposal;
      const project = activeProjects()[tick.buildStage] as BuildProject;
      const proposer = tick.residents.find((r) => r.id === chosen.proposer) ?? tick.residents[0] as ResidentRow;
      const friend = tick.residents.find((r) => r.id !== chosen.proposer) ?? proposer;
      const out = await genEventDialogue(ctx, {
        participants: [proposer, friend],
        situation: `せんせいが「${project.name}」の設計案の中から、${NAMES[chosen.proposer as ResidentId]}案『${chosen.name}』（${chosen.desc}）を選んでくれた場面。提案者の嬉しそうな一言と、もう一人の応援の一言を短く。`,
        phase: tick.phase,
        weather: tick.weather,
        fallback: {
          narration: `せんせいが「${project.name}」の設計に、${NAMES[chosen.proposer as ResidentId]}案『${chosen.name}』を選んだ。${chosen.desc}`,
          lines: [
            { speaker: chosen.proposer, text: `選んでくれてありがとう！『${chosen.name}』、絶対いいものにするね！` },
            { speaker: friend.id, text: "いい案だと思う！完成が楽しみだね。" },
          ],
        },
      });
      const entry = await addLog(db, "design", `${project.name}の設計が決まった`, out.narration, out.lines, [chosen.proposer, friend.id]);
      ctx.invalidateQueries();
      return { ok: true as const, entry };
    },
  }),

  generateStagePainting: defineAction({
    description: "Generate a candidate painting for a stage whose project just completed with an adopted design. The candidate is NOT adopted yet: the client must send it to verifyStagePainting, which vision-checks that every pre-existing landmark survived before the painting may replace the built-in one.",
    request: z.object({}),
    response: z.object({
      ok: z.literal(true),
      status: z.enum(["candidate", "none"]),
      stage: z.number().nullable(),
      url: z.string().nullable(),
      attempt: z.number(),
    }),
    async handler(ctx): Promise<{ ok: true; status: "candidate" | "none"; stage: number | null; url: string | null; attempt: number }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const [st] = await db.select().from(schema.worldState).limit(1);
      const bg = parseBgState(st?.buildBg);
      if (bg.pending == null || bg.failed[String(bg.pending)]) {
        return { ok: true as const, status: "none" as const, stage: null, url: null, attempt: 0 };
      }
      const stage = bg.pending;
      if (bg.candidate && bg.candidate.stage === stage) {
        return {
          ok: true as const,
          status: "candidate" as const,
          stage,
          url: await ctx.blobs.getUrl(bg.candidate.key),
          attempt: bg.candidate.attempt,
        };
      }
      const designs = parseDesigns(st?.buildDesigns);
      const attempt = bg.retryMissing.length > 0 ? 2 : 1;
      const ktNow = parseKaitaku(st?.kaitakuState);
      const prompt = stagePaintingPrompt(stage, designs, bg.retryMissing, {
        variant: ktNow.variant,
        cleared: ktNow.cleared,
        tentTier: tentTierOf(ktNow),
      });
      const media = await ctx.tool.generate_media(prompt, {
        orientation: "landscape",
        key: `stage-bg-${stage}-a${attempt}-${Date.now()}`,
      });
      bg.candidate = { stage, key: media.blobKey, attempt };
      await db
        .update(schema.worldState)
        .set({ buildBg: JSON.stringify(bg) })
        .where(eq(schema.worldState.id, 1));
      ctx.invalidateQueries();
      return { ok: true as const, status: "candidate" as const, stage, url: media.url, attempt };
    },
  }),

  verifyStagePainting: defineAction({
    description: "Vision-check a candidate stage painting (sent by the client as a JPEG) against the landmarks that must still exist. Only a painting that passes is adopted as the stage's background; a failed candidate is retried once with the missing landmarks emphasized, then given up on — the built-in painting always survives a failed check.",
    request: z.object({
      // A global stage id: 1-10 in the original garden, cycle*100 + 0-10
      // on a frontier land (whose bare stage 0 is generated too).
      stage: z.number().int().min(0).max(99_999),
      image: z.object({ dataBase64: z.string().min(1), mimeType: z.string() }),
    }),
    response: z.object({
      ok: z.literal(true),
      status: z.enum(["adopted", "rejected", "failed", "none"]),
      missing: z.array(z.string()),
    }),
    async handler(ctx, args): Promise<{ ok: true; status: "adopted" | "rejected" | "failed" | "none"; missing: string[] }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const [st] = await db.select().from(schema.worldState).limit(1);
      const bg = parseBgState(st?.buildBg);
      if (!bg.candidate || bg.candidate.stage !== args.stage || bg.pending !== args.stage) {
        return { ok: true as const, status: "none" as const, missing: [] };
      }
      if (args.image.mimeType !== "image/jpeg" && args.image.mimeType !== "image/png") {
        return { ok: true as const, status: "rejected" as const, missing: [] };
      }
      // The camp landmark follows the land's current tent tier: a
      // candidate drawn as a lean-to must not be checked for a canvas
      // tent (or the other way round after the first cloth).
      const ktVerify = parseKaitaku(st?.kaitakuState);
      const landVerify = landOfGid(args.stage);
      const tierVerify: 0 | 1 =
        landVerify.cycle > 0 && landVerify.cycle === ktVerify.cycle ? tentTierOf(ktVerify) : 1;
      const landmarks = stageLandmarks(args.stage, tierVerify);
      const checkSchema = z.object({
        checks: z.array(z.object({ key: z.string(), present: z.boolean() })),
      });
      let missing: string[] | null = null;
      try {
        const out = await ctx.inference.complete(
          [
            `This is a watercolor illustration of a small ${landOfGid(args.stage).cycle > 0 ? "frontier clearing" : "garden"}. Check carefully whether each of these landmarks is clearly visible in the picture:`,
            ...landmarks.map((l) => `- key "${l.key}": ${l.desc}`),
            `Answer with one check per landmark key: present=true only when the landmark is actually drawn and recognizable, false when it is missing, deformed beyond recognition, or replaced by something else.`,
          ].join("\n"),
          {
            schema: checkSchema,
            images: [{ dataBase64: args.image.dataBase64, mimeType: args.image.mimeType as "image/jpeg" | "image/png", caption: "candidate garden painting" }],
          },
        );
        const present = new Map(out.checks.map((c) => [c.key, c.present]));
        missing = landmarks.filter((l) => present.get(l.key) !== true).map((l) => l.key);
      } catch {
        // Verification itself failed: never adopt an unverified
        // painting. Count it as a rejection without missing info.
        missing = null;
      }
      if (missing !== null && missing.length === 0) {
        bg.keys[String(args.stage)] = bg.candidate.key;
        if (landVerify.cycle > 0) {
          bg.tentTiers[String(args.stage)] = tierVerify;
          delete bg.tentFailedTier[String(args.stage)];
        }
        bg.candidate = null;
        bg.pending = null;
        bg.retryMissing = [];
        // Measure this painting's own layout before it goes on
        // screen, so the garden's interactive anchors follow the
        // picture (a generated composition puts the farm, pond and
        // kitchen where it likes, not where the built-in paintings
        // have them). Failure just leaves the built-in layout.
        const layout = await measurePaintingLayout(
          ctx,
          {
            dataBase64: args.image.dataBase64,
            mimeType: args.image.mimeType as "image/jpeg" | "image/png",
          },
          landOfGid(args.stage).cycle > 0,
        );
        if (layout) bg.anchors[String(args.stage)] = layout;
        await db
          .update(schema.worldState)
          .set({ buildBg: JSON.stringify(bg) })
          .where(eq(schema.worldState.id, 1));
        ctx.invalidateQueries();
        return { ok: true as const, status: "adopted" as const, missing: [] };
      }
      const miss = missing ?? [];
      if (bg.candidate.attempt >= 2) {
        bg.failed[String(args.stage)] = true;
        if (landVerify.cycle > 0) bg.tentFailedTier[String(args.stage)] = tierVerify;
        bg.candidate = null;
        bg.pending = null;
        bg.retryMissing = [];
        await db
          .update(schema.worldState)
          .set({ buildBg: JSON.stringify(bg) })
          .where(eq(schema.worldState.id, 1));
        ctx.invalidateQueries();
        return { ok: true as const, status: "failed" as const, missing: miss };
      }
      bg.retryMissing = miss;
      bg.candidate = null;
      await db
        .update(schema.worldState)
        .set({ buildBg: JSON.stringify(bg) })
        .where(eq(schema.worldState.id, 1));
      ctx.invalidateQueries();
      return { ok: true as const, status: "rejected" as const, missing: miss };
    },
  }),

  seedStageAnchors: defineAction({
    description: "One-time backfill: store the hand-measured facility layout (anchors) for the stage paintings this world already adopted, matched by their exact blob keys, so the garden's farm chips, spots and pond line up with the paintings actually on screen. Idempotent; paintings adopted later are measured at adoption time instead.",
    request: z.object({}),
    response: z.object({ ok: z.literal(true), seeded: z.number() }),
    async handler(ctx): Promise<{ ok: true; seeded: number }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const [st] = await db.select().from(schema.worldState).limit(1);
      const bg = parseBgState(st?.buildBg);
      let seeded = 0;
      for (const [stageKey, blobKey] of Object.entries(bg.keys)) {
        const known = KNOWN_BG_ANCHORS[blobKey];
        if (known && !bg.anchors[stageKey]) {
          bg.anchors[stageKey] = known;
          seeded++;
        }
      }
      if (seeded > 0) {
        await db
          .update(schema.worldState)
          .set({ buildBg: JSON.stringify(bg) })
          .where(eq(schema.worldState.id, 1));
        ctx.invalidateQueries();
      }
      return { ok: true as const, seeded };
    },
  }),

  generateInteriorPainting: defineAction({
    description: "Generate a candidate painting for a furnishing slot (tent/house level) whose level just rose. Not adopted until verifyInteriorPainting vision-checks that every existing furnishing survived; until then the current interior stays on screen.",
    request: z.object({}),
    response: z.object({
      ok: z.literal(true),
      status: z.enum(["candidate", "none"]),
      slot: z.string().nullable(),
      url: z.string().nullable(),
      attempt: z.number(),
    }),
    async handler(ctx): Promise<{ ok: true; status: "candidate" | "none"; slot: string | null; url: string | null; attempt: number }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const [st] = await db.select().from(schema.worldState).limit(1);
      const bg = parseInteriorBg(st?.interiorBg);
      if (bg.pending == null || bg.failed[bg.pending]) {
        return { ok: true as const, status: "none" as const, slot: null, url: null, attempt: 0 };
      }
      const slot = bg.pending;
      if (bg.candidate && bg.candidate.slot === slot) {
        return {
          ok: true as const,
          status: "candidate" as const,
          slot,
          url: await ctx.blobs.getUrl(bg.candidate.key),
          attempt: bg.candidate.attempt,
        };
      }
      const attempt = bg.retryMissing.length > 0 ? 2 : 1;
      const found = interiorDesignFor(bg, slot);
      const media = await ctx.tool.generate_media(
        interiorPaintingPrompt(slot, bg.retryMissing, found?.design ?? null, found?.inherited ?? false),
        {
          orientation: "landscape",
          key: `interior-bg-${slot}-a${attempt}-${Date.now()}`,
        },
      );
      // Store the candidate with a compare-and-swap on the raw
      // interior_bg string, re-checking fresh state each round:
      // generation is slow, and if a racing invocation adopted a
      // painting or closed the pending slot meanwhile, writing this
      // stale snapshot would resurrect the finished cycle (pending,
      // remodelSlot and the celebrated marker all rewound) and let
      // its completion be celebrated a second time. On a lost race,
      // defer to whatever state won.
      for (let i = 0; i < 3; i++) {
        const [fresh] = await db.select().from(schema.worldState).limit(1);
        const raw = fresh?.interiorBg ?? null;
        const cur = parseInteriorBg(raw);
        if (cur.pending !== slot || cur.failed[slot]) {
          return { ok: true as const, status: "none" as const, slot: null, url: null, attempt: 0 };
        }
        if (cur.candidate && cur.candidate.slot === slot) {
          return {
            ok: true as const,
            status: "candidate" as const,
            slot,
            url: await ctx.blobs.getUrl(cur.candidate.key),
            attempt: cur.candidate.attempt,
          };
        }
        cur.candidate = { slot, key: media.blobKey, attempt };
        const next = JSON.stringify(cur);
        if (raw == null) {
          await db.update(schema.worldState).set({ interiorBg: next }).where(eq(schema.worldState.id, 1));
          ctx.invalidateQueries();
          return { ok: true as const, status: "candidate" as const, slot, url: media.url, attempt };
        }
        const rows = await db
          .update(schema.worldState)
          .set({ interiorBg: next })
          .where(and(eq(schema.worldState.id, 1), eq(schema.worldState.interiorBg, raw)))
          .returning({ id: schema.worldState.id });
        if (rows.length > 0) {
          ctx.invalidateQueries();
          return { ok: true as const, status: "candidate" as const, slot, url: media.url, attempt };
        }
      }
      return { ok: true as const, status: "none" as const, slot: null, url: null, attempt: 0 };
    },
  }),

  verifyInteriorPainting: defineAction({
    description: "Vision-check a candidate interior painting against the furnishings that must still exist at that level. Only a passing candidate is adopted; a failed one is retried once, then given up on — the current interior always survives a failed check. Adoption is claimed atomically per candidate, so racing or retried invocations adopt the painting — and celebrate a remodel completion in the diary and album — exactly once.",
    request: z.object({
      slot: z.string().min(3).max(12),
      image: z.object({ dataBase64: z.string().min(1), mimeType: z.string() }),
      // Optional viewer-local time, used only to give the remodel
      // completion celebration the right time-of-day context.
      localHour: z.number().int().min(0).max(23).optional(),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }),
    response: z.object({
      ok: z.literal(true),
      status: z.enum(["adopted", "rejected", "failed", "none"]),
      missing: z.array(z.string()),
    }),
    async handler(ctx, args): Promise<{ ok: true; status: "adopted" | "rejected" | "failed" | "none"; missing: string[] }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const [st] = await db.select().from(schema.worldState).limit(1);
      const bg = parseInteriorBg(st?.interiorBg);
      if (!bg.candidate || bg.candidate.slot !== args.slot || bg.pending !== args.slot) {
        return { ok: true as const, status: "none" as const, missing: [] };
      }
      if (args.image.mimeType !== "image/jpeg" && args.image.mimeType !== "image/png") {
        return { ok: true as const, status: "rejected" as const, missing: [] };
      }
      const candidateKey = bg.candidate.key;
      const candidateAttempt = bg.candidate.attempt;
      // The vision check below is slow, so a second invocation for
      // the same candidate (another device showing the room, or the
      // client driver's retry firing while a first verify is still
      // in flight) can pass the gate above on the same snapshot and
      // reach a terminal branch too — that is how one remodel
      // completion once wrote its diary entry and its album memory
      // twice, a minute apart. Terminal transitions therefore claim
      // the state atomically: re-read the row, re-check that this
      // exact candidate is still the pending one, and write back
      // with a compare-and-swap on the raw interior_bg string. Only
      // the claim winner runs the branch's side effects (diary /
      // album / mood), so each candidate painting is adopted — and
      // each remodel cycle celebrated — exactly once.
      type TerminalClaim =
        | { won: true }
        | { won: false; alreadyAdopted: boolean };
      const claimTransition = async (mutate: (cur: InteriorBgState) => void): Promise<TerminalClaim> => {
        for (let i = 0; i < 3; i++) {
          const [fresh] = await db.select().from(schema.worldState).limit(1);
          const raw = fresh?.interiorBg ?? null;
          const cur = parseInteriorBg(raw);
          if (!cur.candidate || cur.candidate.slot !== args.slot || cur.pending !== args.slot || cur.candidate.key !== candidateKey) {
            return { won: false, alreadyAdopted: cur.keys[args.slot] === candidateKey };
          }
          mutate(cur);
          const next = JSON.stringify(cur);
          if (raw == null) {
            await db.update(schema.worldState).set({ interiorBg: next }).where(eq(schema.worldState.id, 1));
            return { won: true };
          }
          const rows = await db
            .update(schema.worldState)
            .set({ interiorBg: next })
            .where(and(eq(schema.worldState.id, 1), eq(schema.worldState.interiorBg, raw)))
            .returning({ id: schema.worldState.id });
          if (rows.length > 0) return { won: true };
          // Lost the write race to a concurrent interior_bg update;
          // loop to re-read and re-check the gate on fresh state.
        }
        const [fresh] = await db.select().from(schema.worldState).limit(1);
        const cur = parseInteriorBg(fresh?.interiorBg);
        return { won: false, alreadyAdopted: cur.keys[args.slot] === candidateKey };
      };
      const landmarks = interiorLandmarks(args.slot);
      const checkSchema = z.object({
        checks: z.array(z.object({ key: z.string(), present: z.boolean() })),
      });
      let missing: string[] | null = null;
      try {
        const out = await ctx.inference.complete(
          [
            `This is a watercolor illustration of a small interior. Check carefully whether each of these furnishings is clearly visible in the picture:`,
            ...landmarks.map((l) => `- key "${l.key}": ${l.desc}`),
            `Answer with one check per landmark key: present=true only when the furnishing is actually drawn and recognizable.`,
          ].join("\n"),
          {
            schema: checkSchema,
            images: [{ dataBase64: args.image.dataBase64, mimeType: args.image.mimeType as "image/jpeg" | "image/png", caption: "candidate interior painting" }],
          },
        );
        const present = new Map(out.checks.map((c) => [c.key, c.present]));
        missing = landmarks.filter((l) => present.get(l.key) !== true).map((l) => l.key);
      } catch {
        missing = null;
      }
      if (missing !== null && missing.length === 0) {
        // Measure this painting's sleeping layout before it goes on
        // screen, so beds / sleeping bags in the adopted picture —
        // not the built-in paintings' — decide where sleepers lie.
        // Failure just leaves the built-in per-level layout.
        const layout = await measureInteriorLayout(ctx, {
          dataBase64: args.image.dataBase64,
          mimeType: args.image.mimeType as "image/jpeg" | "image/png",
        }, args.slot);
        // A remodel completion is celebrated like a garden project's:
        // generated lines, a diary entry and an album memory. A plain
        // level-up adoption stays silent, as before. The celebration
        // belongs to this candidate's remodel cycle only, and the
        // claim records remodelCelebratedKey in the same atomic write
        // that adopts the painting — a racing duplicate invocation
        // either loses the claim or sees the cycle already celebrated,
        // and stays silent either way.
        const outcome: { design: AdoptedDesign | null; celebrate: boolean } = { design: null, celebrate: false };
        const claim = await claimTransition((cur) => {
          cur.keys[args.slot] = candidateKey;
          cur.candidate = null;
          cur.pending = null;
          cur.retryMissing = [];
          delete cur.failed[args.slot];
          outcome.design = cur.remodelSlot === args.slot ? (cur.designs[args.slot] ?? null) : null;
          if (cur.remodelSlot === args.slot) cur.remodelSlot = null;
          outcome.celebrate = outcome.design != null && cur.remodelCelebratedKey !== candidateKey;
          if (outcome.design != null) cur.remodelCelebratedKey = candidateKey;
          if (layout) cur.anchors[args.slot] = layout;
        });
        if (!claim.won) {
          // A racing invocation already adopted this very candidate
          // and ran any celebration. Report the adoption without
          // repeating its side effects.
          if (claim.alreadyAdopted) {
            ctx.invalidateQueries();
            return { ok: true as const, status: "adopted" as const, missing: [] };
          }
          return { ok: true as const, status: "none" as const, missing: [] };
        }
        const remodelDesign = outcome.celebrate ? outcome.design : null;
        if (remodelDesign) {
          const residents = await loadResidents(db);
          const proposer = residents.find((r) => r.id === remodelDesign.proposer) ?? residents[0];
          if (proposer) {
            const cast = [proposer, ...residents.filter((r) => r.id !== proposer.id)].slice(0, 4);
            const phase = phaseOf(args.localHour ?? 12);
            const weather = (st?.weather ?? "sunny") as Weather;
            const isTent = args.slot.startsWith("tent");
            const roomName = isTent ? "テントの中" : "おうちの中";
            const proposerName = NAMES[remodelDesign.proposer as ResidentId] ?? remodelDesign.proposer;
            const out = await genEventDialogue(ctx, {
              participants: cast,
              situation: `${roomName}の模様替えが完成した場面。新しい内装は${proposerName}案『${remodelDesign.name}』（${remodelDesign.desc}）。備品は全部そのままに、色や雰囲気が生まれ変わった。新しい部屋への喜びのお祝いの会話を2〜3行。`,
              phase,
              weather,
              fallback: {
                narration: `せんせいが選んだ${proposerName}案『${remodelDesign.name}』で、${roomName}の模様替えが完成した。備品はそのままに、部屋の雰囲気が生まれ変わった。`,
                lines: [
                  { speaker: remodelDesign.proposer, text: `見て見て！『${remodelDesign.name}』、完成だよ！思った通りの部屋になった！` },
                  { speaker: cast[1]?.id ?? "mozuku", text: "わぁ、新しい部屋みたい！落ち着くね。" },
                ],
              },
            });
            await addLog(db, "remodel", `🎉 ${roomName}の模様替えが完成！`, out.narration, out.lines, cast.map((r) => r.id));
            await addMemory(
              db, "remodel", `${proposerName}案の${roomName}の模様替えが完成！`,
              out.lines[0]?.text ?? `${roomName}の模様替えが完成した日。`,
              cast.map((r, i) => ({ id: r.id, x: 22 + i * 17, y: 68, state: "celebrate" })),
              weather, phase,
              { location: isTent ? "tent" : "indoor", slot: args.slot },
            );
            for (const r of cast) {
              r.mood = clamp(r.mood + 6);
              await saveResident(db, r);
            }
          }
        }
        ctx.invalidateQueries();
        return { ok: true as const, status: "adopted" as const, missing: [] };
      }
      const miss = missing ?? [];
      if (candidateAttempt >= 2) {
        const outcome = { givenUp: false };
        const claim = await claimTransition((cur) => {
          cur.failed[args.slot] = true;
          cur.candidate = null;
          cur.pending = null;
          cur.retryMissing = [];
          outcome.givenUp = cur.remodelSlot === args.slot;
          if (outcome.givenUp) cur.remodelSlot = null;
        });
        if (!claim.won) {
          // A racing invocation resolved this candidate first; its
          // outcome stands and this one adds nothing.
          if (claim.alreadyAdopted) {
            ctx.invalidateQueries();
            return { ok: true as const, status: "adopted" as const, missing: [] };
          }
          return { ok: true as const, status: "none" as const, missing: miss };
        }
        const remodelGivenUp = outcome.givenUp;
        if (remodelGivenUp) {
          // The diary says honestly that the new painting was not
          // adopted and the current interior stays as it is. The
          // adopted design itself is kept — the next level's painting
          // inherits its direction.
          const roomName = args.slot.startsWith("tent") ? "テントの中" : "おうちの中";
          await addLog(
            db, "remodel", `${roomName}の模様替えの絵は見送りに`,
            `新しい内装の絵は、前の備品が全部残っているか確かめられなかったので、採用は見送りになった。${roomName}は今の絵のまま、もうしばらく暮らすことになった。選んだデザインは、次の備品レベルの絵に引き継がれる。`,
            [], [],
          );
        }
        ctx.invalidateQueries();
        return { ok: true as const, status: "failed" as const, missing: miss };
      }
      // Rejection (first attempt): also go through the claim, so a
      // stale snapshot write can never clobber a racing invocation's
      // adoption of the same candidate.
      const claim = await claimTransition((cur) => {
        cur.retryMissing = miss;
        cur.candidate = null;
      });
      if (!claim.won) {
        if (claim.alreadyAdopted) {
          ctx.invalidateQueries();
          return { ok: true as const, status: "adopted" as const, missing: [] };
        }
        return { ok: true as const, status: "none" as const, missing: miss };
      }
      ctx.invalidateQueries();
      return { ok: true as const, status: "rejected" as const, missing: miss };
    },
  }),

  startInteriorRemodel: defineAction({
    description: "Open the interior remodel design meeting for the house (or tent): three residents propose redecoration designs for the room's current furnishing level. Returns the standing meeting when one is already open, and refuses on a day a remodel was already adopted (one remodel per day).",
    request: z.object({
      which: z.enum(["house", "tent"]),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: remodelMeetingResponse,
    async handler(ctx, args): Promise<z.infer<typeof remodelMeetingResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const built = args.which === "house" ? buildUnlocked(tick.buildStage, "house") : tick.buildStage >= 1;
      if (!built) {
        return { ok: true as const, status: "notBuilt" as const, proposals: [], adopted: null };
      }
      const level = tick.furnish[args.which];
      const slot = `${args.which}-${level}`;
      const [st] = await db.select().from(schema.worldState).limit(1);
      const bg = parseInteriorBg(st?.interiorBg);
      const standing = bg.remodel && bg.remodel.forSlot === slot ? bg.remodel : null;
      if (bg.remodelDay === args.localDate) {
        return {
          ok: true as const,
          status: "doneToday" as const,
          proposals: standing?.proposals ?? [],
          adopted: standing?.adopted ?? null,
        };
      }
      if (standing) {
        return { ok: true as const, status: "meeting" as const, proposals: standing.proposals, adopted: standing.adopted };
      }
      const proposals = await holdInteriorRemodelMeeting(ctx, db, {
        which: args.which,
        level,
        residents: tick.residents,
        phase: tick.phase,
        weather: tick.weather,
        localDate: args.localDate,
      });
      ctx.invalidateQueries();
      return { ok: true as const, status: "meeting" as const, proposals, adopted: null };
    },
  }),

  adoptInteriorRemodel: defineAction({
    description: "Adopt one proposal from the interior remodel meeting. The design is recorded for the slot, the daily remodel gate is consumed, and the slot's painting is queued for a design-woven regeneration through the usual vision-check preservation gate; on adoption of the painting, the completion is celebrated in the diary and the album.",
    request: z.object({
      which: z.enum(["house", "tent"]),
      index: z.number().int().min(0).max(2),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: remodelAdoptResponse,
    async handler(ctx, args): Promise<z.infer<typeof remodelAdoptResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const level = tick.furnish[args.which];
      const slot = `${args.which}-${level}`;
      const [st] = await db.select().from(schema.worldState).limit(1);
      const bg = parseInteriorBg(st?.interiorBg);
      const meeting = bg.remodel;
      if (!meeting || meeting.forSlot !== slot || !meeting.proposals[args.index]) {
        return { ok: true as const, status: "none" as const, entry: null };
      }
      if (bg.remodelDay === args.localDate) {
        return { ok: true as const, status: "doneToday" as const, entry: null };
      }
      // One painting at a time: another slot's regeneration (or an
      // already-generated candidate for this slot, painted without
      // the design) must finish first.
      if ((bg.pending != null && bg.pending !== slot) || (bg.pending === slot && bg.candidate)) {
        return { ok: true as const, status: "busy" as const, entry: null };
      }
      const chosen = meeting.proposals[args.index] as DesignProposal;
      bg.designs[slot] = { name: chosen.name, desc: chosen.desc, proposer: chosen.proposer, by: "sensei" };
      meeting.adopted = args.index;
      bg.remodel = meeting;
      bg.remodelDay = args.localDate;
      bg.remodelSlot = slot;
      if (bg.pending == null) {
        bg.pending = slot;
        bg.candidate = null;
        bg.retryMissing = [];
      }
      delete bg.failed[slot];
      await db.update(schema.worldState).set({ interiorBg: JSON.stringify(bg) }).where(eq(schema.worldState.id, 1));
      const roomName = args.which === "house" ? "おうちの中" : "テントの中";
      const proposer = tick.residents.find((r) => r.id === chosen.proposer) ?? tick.residents[0] as ResidentRow;
      const friend = tick.residents.find((r) => r.id !== chosen.proposer) ?? proposer;
      const out = await genEventDialogue(ctx, {
        participants: [proposer, friend],
        situation: `せんせいが${roomName}の模様替えの案の中から、${NAMES[chosen.proposer as ResidentId]}案『${chosen.name}』（${chosen.desc}）を選んでくれた場面。提案者の嬉しそうな一言と、もう一人の応援の一言を短く。`,
        phase: tick.phase,
        weather: tick.weather,
        fallback: {
          narration: `せんせいが${roomName}の模様替えに、${NAMES[chosen.proposer as ResidentId]}案『${chosen.name}』を選んだ。${chosen.desc}これから絵に描き直して、新しい部屋に生まれ変わる。`,
          lines: [
            { speaker: chosen.proposer, text: `選んでくれてありがとう！『${chosen.name}』、絶対いい部屋にするね！` },
            { speaker: friend.id, text: "いい案だと思う！生まれ変わるの、楽しみだね。" },
          ],
        },
      });
      const entry = await addLog(db, "design", `${roomName}の模様替えが決まった`, out.narration, out.lines, [chosen.proposer, friend.id]);
      ctx.invalidateQueries();
      return { ok: true as const, status: "adopted" as const, entry };
    },
  }),

  debugInteriorRemodel: defineAction({
    description: "Debug: force a fresh interior remodel meeting for the house (new proposals even if a meeting is standing) and lift the one-per-day remodel gate, so an adoption can be tested the same day.",
    request: z.object({
      which: z.enum(["house", "tent"]),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), proposals: z.number() }),
    async handler(ctx, args): Promise<{ ok: true; proposals: number }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const built = args.which === "house" ? buildUnlocked(tick.buildStage, "house") : tick.buildStage >= 1;
      if (!built) return { ok: true as const, proposals: 0 };
      const [st] = await db.select().from(schema.worldState).limit(1);
      const bg = parseInteriorBg(st?.interiorBg);
      bg.remodel = null;
      bg.remodelDay = null;
      await db.update(schema.worldState).set({ interiorBg: JSON.stringify(bg) }).where(eq(schema.worldState.id, 1));
      const proposals = await holdInteriorRemodelMeeting(ctx, db, {
        which: args.which,
        level: tick.furnish[args.which],
        residents: tick.residents,
        phase: tick.phase,
        weather: tick.weather,
        localDate: args.localDate,
      });
      const roomName = args.which === "house" ? "おうちの中" : "テントの中";
      await debugLog(db, `${roomName}の改築案を強制生成した（1日1回の制限も解除）。`);
      ctx.invalidateQueries();
      return { ok: true as const, proposals: proposals.length };
    },
  }),

  debugBuildProgress: defineAction({
    description: "Debug: add +10% progress to the current construction project (celebrating normally if that completes it).",
    request: z.object({
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), stage: z.number(), progress: z.number(), completedName: z.string().nullable() }),
    async handler(ctx, args): Promise<{ ok: true; stage: number; progress: number; completedName: string | null }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const awake = tick.residents.filter((r) => !(tick.phase === "night" && !tick.owls.includes(r.id) && !tick.startled.includes(r.id)) && !tick.collapsed.some((c) => c.id === r.id));
      const done = await applyBuildProgress(ctx, db, 10, awake.length > 0 ? awake : tick.residents, tick.phase, tick.weather, args.localDate);
      const [st] = await db.select().from(schema.worldState).limit(1);
      await debugLog(db, done ? `建築進捗を+10%して「${done.name}」が完成した。` : "建築進捗を+10%した。");
      ctx.invalidateQueries();
      return { ok: true as const, stage: st?.buildStage ?? 0, progress: st?.buildProgress ?? 0, completedName: done?.name ?? null };
    },
  }),

  debugBuildComplete: defineAction({
    description: "Debug: instantly complete the current construction project, with its normal celebration, diary entry and memory.",
    request: z.object({
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), stage: z.number(), progress: z.number(), completedName: z.string().nullable() }),
    async handler(ctx, args): Promise<{ ok: true; stage: number; progress: number; completedName: string | null }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      if (tick.buildStage >= activeProjects().length) {
        return { ok: true as const, stage: tick.buildStage, progress: 0, completedName: null };
      }
      const awake = tick.residents.filter((r) => !(tick.phase === "night" && !tick.owls.includes(r.id) && !tick.startled.includes(r.id)) && !tick.collapsed.some((c) => c.id === r.id));
      const done = await applyBuildProgress(ctx, db, 100 - tick.buildProgress, awake.length > 0 ? awake : tick.residents, tick.phase, tick.weather, args.localDate);
      const [st] = await db.select().from(schema.worldState).limit(1);
      await debugLog(db, done ? `建築プロジェクト「${done.name}」を即完成させた。` : "建築の即完成はできなかった。");
      ctx.invalidateQueries();
      return { ok: true as const, stage: st?.buildStage ?? 0, progress: st?.buildProgress ?? 0, completedName: done?.name ?? null };
    },
  }),

  debugBuildReset: defineAction({
    description: "Debug: reset the current land's stage back to its start (all of this land's construction undone). Residents, stats, affinities, bonds, counts, memories and the diary are kept; the farm plots return to seeds. On a frontier land only that land's designs and paintings above its bare stage are dropped — the original garden's and earlier lands' paintings stay.",
    request: z.object({}),
    response: okResponse,
    async handler(ctx): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const kt = await loadKaitaku(db);
      if (kt.cycle > 0) {
        const [st] = await db.select().from(schema.worldState).limit(1);
        const base = gidOf(0);
        const inLand = (k: string) => {
          const n = Number(k);
          return Number.isInteger(n) && n > base && n < base + GID_STRIDE;
        };
        const bg = parseBgState(st?.buildBg);
        for (const k of Object.keys(bg.keys)) if (inLand(k)) delete bg.keys[k];
        for (const k of Object.keys(bg.anchors)) if (inLand(k)) delete bg.anchors[k];
        for (const k of Object.keys(bg.failed)) if (inLand(k)) delete bg.failed[k];
        if (bg.pending != null && bg.pending !== base) {
          bg.pending = null;
          bg.candidate = null;
          bg.retryMissing = [];
        }
        const designs = parseDesigns(st?.buildDesigns);
        for (const k of Object.keys(designs)) if (inLand(k) || Number(k) === base) delete designs[k];
        kt.completedDay = "";
        await db.update(schema.worldState)
          .set({
            buildStage: 0, buildProgress: 0, buildInitialized: 1, buildDesign: null,
            buildDesigns: JSON.stringify(designs), buildBg: JSON.stringify(bg), kaitakuState: JSON.stringify(kt),
          })
          .where(eq(schema.worldState.id, 1));
      } else {
        await db.update(schema.worldState)
          .set({ buildStage: 0, buildProgress: 0, buildInitialized: 1, buildDesign: null, buildDesigns: null, buildBg: null })
          .where(eq(schema.worldState.id, 1));
      }
      await db.delete(schema.farmPlots);
      await ensureFarm(db);
      await addLog(
        db, "building",
        kt.cycle > 0 ? "開拓地を荒野から再スタート" : "更地から再スタート",
        kt.cycle > 0
          ? "デバッグ操作で、開拓地は着いた日の荒野に戻った。みんなの記録や関係はそのままに、また一から開拓し直しだ。"
          : "デバッグ操作で、庭は更地に戻った。みんなの記録や関係はそのままに、また一から作り直しだ。",
        [], [],
      );
      await debugLog(db, kt.cycle > 0 ? "開拓段階を荒野（0）に再リセットした（住民・ステータス・記録・思い出・素材・道具は保持）。" : "ステージを更地に再リセットした（住民・ステータス・記録・思い出は保持）。");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  // ------------------------------------------------------- 開拓編
  startKaitaku: defineAction({
    description: "Set out for new land （開拓に出る / 次の土地へ旅立つ）. Only ever runs when the user explicitly confirms it (confirm: true) AND the current land's ten projects are all complete (or the debug unlock flag is on) — there is no automatic departure. Residents, stats, affinities, bonds, the touch zukan, the album, the diary, the item box, the field guides and skill levels all come along; construction progress, facilities and the pantry start over, and the frontier's materials start at zero. Files the arrival ceremony (diary kind \"kaitaku\" + an album memory) and keeps the previous land's final painting in the album as 「前の庭」.",
    request: z.object({
      confirm: z.literal(true),
      localHour: z.number().int().min(0).max(23),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true), started: z.boolean(), cycle: z.number(), entry: logEntrySchema.nullable() }),
    async handler(ctx, args): Promise<{ ok: true; started: boolean; cycle: number; entry: LogEntryOut | null }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      const tick = await runTick(ctx, db, { localHour: args.localHour, localDate: args.localDate });
      const [st] = await db.select().from(schema.worldState).limit(1);
      const kt = parseKaitaku(st?.kaitakuState);
      ACTIVE_CYCLE = kt.cycle;
      if (!kaitakuUnlocked(kt, tick.buildStage)) {
        return { ok: true as const, started: false, cycle: kt.cycle, entry: null };
      }
      const prevCycle = kt.cycle;
      const prevGid = gidOf(tick.buildStage, prevCycle);
      const all = tick.residents;

      // 「前の庭」: the land being left, as it finally stood, kept in the
      // album for good (the painting resolves from the stored keys, which
      // the departure never touches).
      await addMemory(
        db, "prevgarden",
        prevCycle === 0 ? "前の庭" : `前の土地（開拓${prevCycle}つ目）`,
        prevCycle === 0
          ? "みんなで一から作った庭。旅立つ前に、最後にもう一度ながめた。"
          : "荒野から暮らせる場所にした土地。旅立つ前に、最後にもう一度ながめた。",
        snapScene(all.map((r, i) => ({ id: r.id, spot: "plaza", state: "happy", dx: (i - 2) * 6 }))),
        tick.weather, tick.phase,
        { stage: prevGid, location: "outdoor" },
      );

      // The interiors' furnishings travel with them: freeze the levels
      // so the frontier's (empty) stage count can't re-derive them.
      const misc = parseMisc(st?.miscState);
      for (const which of ["tent", "house"] as const) {
        if (misc.furnish[which] < 0) misc.furnish[which] = furnishLevelFor(misc, tick.buildStage, which);
      }
      misc.fxPlanted = null; // the old farm's gift seed stays behind

      const cycle = prevCycle + 1;
      const next: KaitakuState = {
        ...kt,
        cycle,
        unlockForce: null,
        arrivedDay: args.localDate,
        variant: (cycle - 1) % LAND_VARIANTS.length,
        materials: emptyMaterials(),
        tools: { axe: 1, pick: 1, rod: 1 },
        // Every new land starts by hand: もづく makes the first stone
        // tools again from what the land provides.
        made: { axe: "", pick: "", rod: "" },
        hut: "",
        hutNight: "",
        fortune: null,
        fiber: 0,
        thread: 0,
        cloth: 0,
        gadgets: [],
        explored: [],
        mekabuCheerDay: "",
        fireWarmDay: "",
        cleared: 0,
        deepest: 0,
        milestones: {},
        fireKeeper: null,
        floodLogDay: "",
        boarDay: "",
        completedDay: "",
        relicReact: [],
        prevGid,
        history: [...kt.history, { cycle, arrivedDay: args.localDate, completedDay: "" }],
      };
      const bg = parseBgState(st?.buildBg);
      bg.pending = gidOf(0, cycle); // the new land's wild painting
      bg.candidate = null;
      bg.retryMissing = [];
      await db.update(schema.worldState)
        .set({
          buildStage: 0,
          buildProgress: 0,
          buildInitialized: 1,
          buildDesign: null,
          buildBg: JSON.stringify(bg),
          miscState: JSON.stringify(misc),
          kaitakuState: JSON.stringify(next),
        })
        .where(eq(schema.worldState.id, 1));
      // The pantry starts from zero; the new land's field starts as seeds.
      await db.delete(schema.pantry);
      await db.delete(schema.farmPlots);
      await ensureFarm(db);
      ACTIVE_CYCLE = cycle;

      const v = LAND_VARIANTS[next.variant] as { ja: string };
      const out = await genEventDialogue(ctx, {
        participants: all,
        situation: `${prevCycle === 0 ? "みんなで作り上げた庭" : "開拓を終えた土地"}をあとにして、新しい土地に到着した開拓1日目。そこは${v.ja}。家も畑もまだ何もない、食べ物も持ってきていない。けれど川には魚がいて、森には木の実がある。不安よりワクワクが勝つ、5人それぞれの第一声を1行ずつ。`,
        phase: tick.phase,
        weather: tick.weather,
        fallback: {
          narration: `5人は${prevCycle === 0 ? "完成した庭" : "前の土地"}をあとにして、新しい土地にたどり着いた。${v.ja}。何もないところから、また始まる。`,
          lines: [
            { speaker: "mitora", text: "着いたー！見て見て、川がある！洞窟もある！探検しがいがありそう！" },
            { speaker: "mekabu", text: "ぼく、まずは小枝集めからだね！いっぱい集めて、焚き火と野営地つくるよ！" },
            { speaker: "mozuku", text: "なんにもないー！…ってことは、またぜんぶ作れるってことだよね！" },
            { speaker: "rakasha", text: "食べ物もゼロからですね…。まずは木の実と魚から。日誌、新しいページにしますね。" },
            { speaker: "nox", text: "作り終えたものと、これから作るもの。どちらも、ちゃんと持ってきた。" },
          ],
        },
      });
      const entry = await addLog(db, "kaitaku", "🏕️ 新しい土地に到着", out.narration, out.lines, [...RESIDENT_IDS]);
      await addMemory(
        db, "kaitaku", prevCycle === 0 ? "開拓地に到着" : `${cycle}つ目の土地に到着`,
        out.lines[0]?.text ?? "新しい土地に着いた日。",
        snapScene(all.map((r, i) => ({ id: r.id, spot: "meadow", state: i % 2 === 0 ? "happy" : "celebrate", dx: (i - 2) * 6 }))),
        tick.weather, tick.phase,
        { stage: gidOf(0, cycle), location: "outdoor" },
      );
      await writeKaitakuJournal(ctx, db, next, args.localDate, "到着", `${v.ja}に着いた。食べ物も家もゼロから。`, tick.phase, tick.weather);
      ctx.invalidateQueries();
      return { ok: true as const, started: true, cycle, entry };
    },
  }),

  debugKaitakuUnlock: defineAction({
    description: "Debug: force the 「開拓に出る」 unlock flag on or off (null = back to the natural rule: all ten projects complete). Never departs by itself — the departure still needs the user's confirmed startKaitaku.",
    request: z.object({ force: z.boolean().nullable() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const kt = await loadKaitaku(db);
      kt.unlockForce = args.force;
      await saveKaitaku(db, kt);
      await debugLog(db, args.force === null ? "開拓解放フラグを自動（全工事完成で解放）に戻した。" : `開拓解放フラグを強制${args.force ? "ON" : "OFF"}にした。`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  debugKaitakuMaterial: defineAction({
    description: "Debug: add or remove frontier materials （木材・石・粘土・銅鉱石・鉄鉱石）.",
    request: z.object({
      material: z.enum(["wood", "stone", "clay", "copper", "iron"]),
      delta: z.number().int().min(-100).max(100),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const kt = await loadKaitaku(db);
      kt.materials[args.material] = Math.max(0, kt.materials[args.material] + args.delta);
      await saveKaitaku(db, kt);
      await debugLog(db, `素材「${MATERIAL_META[args.material].label}」を ${args.delta > 0 ? "+" : ""}${args.delta} した（現在 ${kt.materials[args.material]}）。`, `kmat:${args.material}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  debugKaitakuTool: defineAction({
    description: "Debug: set a frontier tool's tier (0 = 素手 / not made yet, 1 = 石, 2 = 銅, 3 = 鉄) for the axe, pick or fishing rod.",
    request: z.object({ tool: z.enum(["axe", "pick", "rod"]), tier: z.number().int().min(0).max(3) }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const kt = await loadKaitaku(db);
      if (args.tier === 0) {
        kt.made[args.tool] = "";
        kt.tools[args.tool] = 1;
      } else {
        kt.made[args.tool] = kt.made[args.tool] || "debug";
        kt.tools[args.tool] = args.tier;
      }
      await saveKaitaku(db, kt);
      await debugLog(db, `道具「${TOOL_META[args.tool].label}」を${TOOL_TIER_LABEL[args.tier]}の段階にした。`, `ktool:${args.tool}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  debugKaitakuStage: defineAction({
    description: "Debug: jump the current frontier land to a given stage (0-10 projects complete, progress 0). Only on a frontier land. The jumped-to stage's painting is queued for generation when it has none yet.",
    request: z.object({ stage: z.number().int().min(0).max(10) }),
    response: z.object({ ok: z.literal(true), jumped: z.boolean() }),
    async handler(ctx, args): Promise<{ ok: true; jumped: boolean }> {
      requireOwner(ctx);
      ctx = withHandlerInferenceTimeout(ctx);
      const db = getDb(ctx);
      await ensureSeeded(db);
      const kt = await loadKaitaku(db);
      if (kt.cycle === 0) return { ok: true as const, jumped: false };
      const [st] = await db.select().from(schema.worldState).limit(1);
      const bg = parseBgState(st?.buildBg);
      const gid = gidOf(args.stage);
      if (!bg.keys[String(gid)] && !bg.failed[String(gid)]) {
        bg.pending = gid;
        bg.candidate = null;
        bg.retryMissing = [];
      }
      if (args.stage < KAITAKU_PROJECTS.length) kt.completedDay = "";
      await db.update(schema.worldState)
        .set({ buildStage: args.stage, buildProgress: 0, buildDesign: null, buildBg: JSON.stringify(bg), kaitakuState: JSON.stringify(kt) })
        .where(eq(schema.worldState.id, 1));
      await debugLog(db, `開拓段階を ${args.stage}/10 にジャンプした。`);
      ctx.invalidateQueries();
      return { ok: true as const, jumped: true };
    },
  }),
} satisfies ActionsModule;
