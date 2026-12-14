// 探検マップの動き (せんせい, 2026-12-14): 「探検マップでも庭と
// 同じように動き回ってるのがいいな」「オブジェクトにインタラクト
// してる様子が見たいよね」。
//
// The expedition scene is a little map, not a lineup: the party
// walks around it the way they stroll the garden, and most walks
// end at an object — a rock to dig at, an ore vein / ice crystal
// to chip, an old chest to open, a sleeping bear to peek at from a
// respectful distance. Arriving switches the sprite to the
// object's pose （掘る build / 採る farm / 調べる listen / びっくり
// surprised…) with a small fx + verb pill （⛏️ 掘ってる), then they
// idle a breath and head somewhere else.
//
// This module is only the planner: which objects stand on the map,
// where each resident heads next, and which phase (walk / act /
// cheer / idle) they are in. It does not move sprites — movement,
// rendering and touch are the garden's shared scene system
// (scene-system.ts: useSteppedGlide + useResidentTouch), so the
// cave has no separate stepping timer or fractional-% positions
// of its own （せんせい「洞窟だけ別システムで動いてるよね？重い」,
// 2026-12-14). App.tsx wires planner + glide together.

export type ExpMode = "cave" | "bath" | "hunt" | "explore";

export interface ExpObject {
  key: string;
  emoji: string;
  label: string; // 岩 / 鉱石 / 古い宝箱 …
  x: number; // % across the stage
  y: number; // % down the stage (the object's base)
  size: number; // emoji font-size px
  pose: string; // pixel-atlas state while interacting
  fx: string; // emoji shown over the resident while interacting
  verb: string; // 掘ってる / 調べてる …
  approach?: number; // how far beside the object they stop (default 7)
  cheer?: boolean; // a find worth celebrating after interacting
}

export interface ExpActor {
  id: string;
  x: number;
  y: number;
  tx: number;
  ty: number;
  phase: "walk" | "act" | "cheer" | "idle";
  until: number; // epoch ms the act / cheer / idle phase ends
  objKey: string | null;
  pose: string;
  fx: string;
  verb: string;
  objLabel: string;
}

type Rng = () => number;

// The objects standing on each expedition map. Positions are the
// same on every visit (a map you can learn), spread so walks cross
// the stage; labels follow the land's theme.
export function expeditionObjects(mode: ExpMode, theme: string, depth: number): ExpObject[] {
  if (mode === "cave") {
    const snow = theme === "snow";
    const desert = theme === "desert";
    const seaside = theme === "seaside";
    const objs: ExpObject[] = [
      { key: "rock", emoji: "🪨", label: "岩", x: 14, y: 64, size: 34, pose: "build", fx: "⛏️", verb: "掘ってる" },
      {
        key: "ore",
        emoji: snow ? "💎" : desert ? "⭐" : "🟠",
        label: snow ? "氷の結晶" : desert ? "星図のかけら" : "鉱石",
        x: 85, y: 56, size: 30, pose: "build", fx: snow ? "❄️" : "✨", verb: snow ? "削ってる" : "掘ってる", cheer: true,
      },
      { key: "chest", emoji: "📦", label: "古い宝箱", x: 66, y: 82, size: 32, pose: "farm", fx: "✨", verb: "開けてる", cheer: true },
      {
        key: "mural",
        emoji: desert ? "🪦" : seaside ? "⚓" : "🖼️",
        label: desert ? "遺跡の石板" : seaside ? "沈船の舵" : "壁の絵",
        x: 46, y: 46, size: 28, pose: "listen", fx: "👀", verb: "調べてる",
      },
      {
        key: "water",
        emoji: snow ? "🧊" : "💧",
        label: snow ? "氷柱" : desert ? "泉の水" : seaside ? "潮だまり" : "地底湖",
        x: 30, y: 88, size: 30, pose: snow ? "build" : "farm", fx: snow ? "❄️" : "💦", verb: snow ? "削ってる" : "触ってる",
      },
    ];
    if (snow && depth >= 3) {
      objs.push({
        key: "bear", emoji: "🐻", label: "冬眠中のクマ", x: 90, y: 88, size: 38,
        pose: "listen", fx: "💤", verb: "そっと見てる", approach: 13,
      });
    }
    return objs;
  }
  if (mode === "explore") {
    if (theme === "snow") {
      return [
        { key: "tree", emoji: "🌲", label: "針葉樹", x: 13, y: 58, size: 38, pose: "listen", fx: "👀", verb: "見上げてる" },
        { key: "ice", emoji: "🧊", label: "氷のかたまり", x: 84, y: 54, size: 32, pose: "build", fx: "❄️", verb: "削ってる" },
        { key: "rabbit", emoji: "🐇", label: "雪うさぎ", x: 64, y: 80, size: 28, pose: "frolic", fx: "💨", verb: "追いかけてる" },
        { key: "snowman", emoji: "⛄", label: "雪だるま", x: 34, y: 86, size: 32, pose: "happy", fx: "⛄", verb: "なでてる" },
        { key: "rock", emoji: "🪨", label: "雪の岩", x: 50, y: 48, size: 30, pose: "build", fx: "⛏️", verb: "掘ってる" },
      ];
    }
    if (theme === "desert") {
      return [
        { key: "cactus", emoji: "🌵", label: "サボテン", x: 13, y: 60, size: 36, pose: "listen", fx: "👀", verb: "眺めてる" },
        { key: "pot", emoji: "🏺", label: "古い壺", x: 84, y: 58, size: 30, pose: "farm", fx: "✨", verb: "のぞいてる", cheer: true },
        { key: "lizard", emoji: "🦎", label: "トカゲ", x: 62, y: 82, size: 26, pose: "frolic", fx: "💨", verb: "追いかけてる" },
        { key: "palm", emoji: "🌴", label: "ヤシの木", x: 32, y: 86, size: 36, pose: "listen", fx: "🌴", verb: "見上げてる" },
        { key: "rock", emoji: "🪨", label: "砂の岩", x: 50, y: 48, size: 30, pose: "build", fx: "⛏️", verb: "掘ってる" },
      ];
    }
    if (theme === "seaside") {
      return [
        { key: "shell", emoji: "🐚", label: "貝殻", x: 15, y: 66, size: 28, pose: "farm", fx: "🐚", verb: "拾ってる" },
        { key: "crab", emoji: "🦀", label: "カニ", x: 84, y: 60, size: 28, pose: "surprised", fx: "🦀", verb: "びっくりしてる" },
        { key: "star", emoji: "⭐", label: "ヒトデ", x: 62, y: 84, size: 26, pose: "farm", fx: "✨", verb: "拾ってる", cheer: true },
        { key: "wave", emoji: "🌊", label: "波打ち際", x: 34, y: 88, size: 34, pose: "frolic", fx: "💦", verb: "水遊びしてる" },
        { key: "reef", emoji: "🪨", label: "岩礁", x: 50, y: 48, size: 32, pose: "build", fx: "⛏️", verb: "掘ってる" },
      ];
    }
    return [
      { key: "tree", emoji: "🌳", label: "大きな木", x: 13, y: 58, size: 40, pose: "listen", fx: "👀", verb: "見上げてる" },
      { key: "mushroom", emoji: "🍄", label: "きのこ", x: 84, y: 60, size: 28, pose: "farm", fx: "🍄", verb: "採ってる" },
      { key: "butterfly", emoji: "🦋", label: "ちょうちょ", x: 62, y: 80, size: 24, pose: "frolic", fx: "🦋", verb: "追いかけてる" },
      { key: "flower", emoji: "🌸", label: "花畑", x: 32, y: 88, size: 30, pose: "happy", fx: "🌸", verb: "眺めてる" },
      { key: "rock", emoji: "🪨", label: "岩", x: 50, y: 48, size: 32, pose: "build", fx: "⛏️", verb: "掘ってる" },
    ];
  }
  if (mode === "hunt") {
    const snow = theme === "snow";
    return [
      { key: "prey", emoji: snow ? "🐇" : "🦌", label: snow ? "雪うさぎ" : "鹿", x: 86, y: 58, size: 32, pose: "build", fx: "🏹", verb: "狙ってる", approach: 14 },
      { key: "tracks", emoji: "🐾", label: "足跡", x: 30, y: 84, size: 26, pose: "listen", fx: "👀", verb: "足跡を調べてる" },
      { key: "bush", emoji: "🌿", label: "草むら", x: 58, y: 78, size: 32, pose: "farm", fx: "🌿", verb: "かき分けてる" },
      { key: "tree", emoji: snow ? "🌲" : "🌳", label: snow ? "針葉樹" : "木陰", x: 14, y: 56, size: 38, pose: "listen", fx: "👀", verb: "見張ってる" },
      { key: "rock", emoji: "🪨", label: "岩", x: 46, y: 48, size: 30, pose: "build", fx: "⛏️", verb: "登って見てる" },
    ];
  }
  // bath: the onsen itself — gentle objects in and around the pool.
  return [
    { key: "steam", emoji: "♨️", label: "湯気", x: 18, y: 66, size: 30, pose: "happy", fx: "♨️", verb: "湯気に包まれてる" },
    { key: "duck", emoji: "🦆", label: "あひるのおもちゃ", x: 82, y: 70, size: 26, pose: "frolic", fx: "💦", verb: "遊んでる" },
    { key: "rock", emoji: "🪨", label: "岩風呂の岩", x: 58, y: 88, size: 32, pose: "happy", fx: "♨️", verb: "もたれてる" },
    ...(theme === "snow"
      ? [{ key: "snowman", emoji: "⛄", label: "雪だるま", x: 38, y: 56, size: 30, pose: "happy", fx: "⛄", verb: "眺めてる" } as ExpObject]
      : [{ key: "petal", emoji: "🌸", label: "花びら", x: 38, y: 56, size: 26, pose: "happy", fx: "🌸", verb: "眺めてる" } as ExpObject]),
  ];
}

export const EXP_BOUNDS: Record<ExpMode, { xMin: number; xMax: number; yMin: number; yMax: number }> = {
  cave: { xMin: 8, xMax: 92, yMin: 44, yMax: 90 },
  explore: { xMin: 8, xMax: 92, yMin: 44, yMax: 90 },
  hunt: { xMin: 8, xMax: 92, yMin: 44, yMax: 90 },
  bath: { xMin: 12, xMax: 88, yMin: 58, yMax: 90 },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

// The spot beside an object where a resident stops to interact:
// on whichever side they are coming from, a little in front of it.
function approachPoint(obj: ExpObject, fromX: number, mode: ExpMode): { x: number; y: number } {
  const b = EXP_BOUNDS[mode];
  const side = fromX <= obj.x ? -1 : 1;
  const dist = obj.approach ?? 7;
  return {
    x: clamp(obj.x + side * dist, b.xMin, b.xMax),
    y: clamp(obj.y + 3, b.yMin, b.yMax),
  };
}

// Choose the next destination: mostly an object (that is the point
// of the map), sometimes just a stroll, garden-style. Prefer
// objects nobody else is already heading for, and never the one
// just used. Sets the actor walking; the glide driver owns the
// actual movement to (tx, ty).
export function planNext(
  actor: ExpActor,
  actors: ExpActor[],
  objects: ExpObject[],
  mode: ExpMode,
  rng: Rng,
): void {
  const b = EXP_BOUNDS[mode];
  const taken = new Set(
    actors.filter((a) => a.id !== actor.id && a.phase === "walk").map((a) => a.objKey),
  );
  const fresh = objects.filter((o) => o.key !== actor.objKey && !taken.has(o.key));
  const pool = fresh.length > 0 ? fresh : objects.filter((o) => o.key !== actor.objKey);
  if (pool.length > 0 && rng() < 0.78) {
    const obj = pool[Math.floor(rng() * pool.length)] as ExpObject;
    const p = approachPoint(obj, actor.x, mode);
    actor.tx = p.x;
    actor.ty = p.y;
    actor.objKey = obj.key;
    actor.objLabel = obj.label;
    actor.verb = obj.verb;
    actor.fx = obj.fx;
    actor.pose = obj.pose;
  } else {
    actor.tx = b.xMin + rng() * (b.xMax - b.xMin);
    actor.ty = b.yMin + rng() * (b.yMax - b.yMin);
    actor.objKey = null;
    actor.objLabel = "";
    actor.verb = "";
    actor.fx = "";
    actor.pose = "idle";
  }
  actor.phase = "walk";
}

// The party enters from the map's edge (the cave mouth / the path
// in), staggered, each already heading for a first object.
export function spawnActors(ids: string[], objects: ExpObject[], mode: ExpMode, rng: Rng): ExpActor[] {
  const b = EXP_BOUNDS[mode];
  const actors: ExpActor[] = ids.map((id, i) => ({
    id,
    x: mode === "bath" ? 30 + i * 10 : b.xMin + 2 + (i % 3) * 4,
    y: clamp(78 + (i % 2) * 8, b.yMin, b.yMax),
    tx: 50,
    ty: 70,
    phase: "idle",
    until: 0,
    objKey: null,
    pose: "idle",
    fx: "",
    verb: "",
    objLabel: "",
  }));
  for (const a of actors) planNext(a, actors, objects, mode, rng);
  return actors;
}

// Walking pace in stage-% per second (the glide's duration for a
// map walk is derived from it, depth compressed as before).
export function walkSpeedPct(mode: ExpMode): number {
  return mode === "bath" ? 4.5 : 10;
}

// The glide arrived: settle at the destination and start
// interacting (or idle a breath after a plain stroll).
export function arriveActor(a: ExpActor, mode: ExpMode, now: number, rng: Rng): void {
  a.x = a.tx;
  a.y = a.ty;
  if (a.objKey) {
    a.phase = "act";
    a.until = now + 2400 + rng() * 1800;
    // pose / fx / verb were set when the object was chosen.
  } else {
    a.phase = "idle";
    a.pose = mode === "bath" ? "swimwear" : rng() < 0.5 ? "idle" : "listen";
    a.until = now + 900 + rng() * 1800;
  }
}

// An act / cheer / idle phase ran out: celebrate a find, idle a
// breath between interactions, or head somewhere else. Returns
// true when the actor changed phase (the caller re-renders and,
// on a fresh walk, starts the glide).
export function expireActor(
  a: ExpActor,
  actors: ExpActor[],
  objects: ExpObject[],
  mode: ExpMode,
  now: number,
  rng: Rng,
): boolean {
  if (a.phase === "walk" || now < a.until) return false;
  if (a.phase === "act") {
    const obj = objects.find((o) => o.key === a.objKey);
    if (obj?.cheer && rng() < 0.85) {
      a.phase = "cheer";
      a.pose = "celebrate";
      a.fx = "✨";
      a.verb = "見つけた！";
      a.until = now + 1500;
      return true;
    }
  }
  if (a.phase !== "idle") {
    // A breath between interactions, looking around.
    a.phase = "idle";
    a.pose = mode === "bath" ? "swimwear" : rng() < 0.5 ? "idle" : "listen";
    a.fx = "";
    a.verb = "";
    a.until = now + 700 + rng() * 1400;
    return true;
  }
  planNext(a, actors, objects, mode, rng);
  return true;
}

// The sprite state for an actor right now: run rows while walking
// (direction by travel), the object's pose while interacting.
export function actorPose(a: ExpActor, mode: ExpMode): string {
  if (a.phase === "walk") {
    if (mode === "bath") return "swimwear";
    return a.tx >= a.x ? "runR" : "runL";
  }
  return a.pose;
}
