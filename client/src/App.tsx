import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MutableRefObject, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, setFailureNoticeText, useSpaceViewer } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

import mekabuImg from "./assets/mekabu.png";
import mozukuImg from "./assets/mozuku.png";
import rakashaImg from "./assets/rakasha.png";
import mitoraImg from "./assets/mitora.png";
import noxImg from "./assets/nox.png";
import mekabuPixel from "./assets/mekabu-pixel.webp";
import mozukuPixel from "./assets/mozuku-pixel.webp";
import rakashaPixel from "./assets/rakasha-pixel.webp";
import mitoraPixel from "./assets/mitora-pixel.webp";
import noxPixel from "./assets/nox-pixel.webp";
import atlasOverviewAll from "./assets/atlas-overview-all.png";
import atlasOverviewMekabu from "./assets/atlas-overview-mekabu.png";
import atlasOverviewMozuku from "./assets/atlas-overview-mozuku.png";
import atlasOverviewRakasha from "./assets/atlas-overview-rakasha.png";
import atlasOverviewMitora from "./assets/atlas-overview-mitora.png";
import atlasOverviewNox from "./assets/atlas-overview-nox.png";
import kuronekoPixel from "./assets/kuroneko-pixel.webp";
import tsukurobotPixel from "./assets/tsukurobot-pixel.webp";
import gardenBare from "./assets/garden-bare.webp";
import gardenStage1 from "./assets/garden-stage1.webp";
import gardenStage2 from "./assets/garden-stage2.webp";
import gardenStage3 from "./assets/garden-stage3.webp";
import gardenStage4 from "./assets/garden-stage4.webp";
import gardenStage5 from "./assets/garden-stage5.webp";
import gardenStage6 from "./assets/garden-stage6.webp";
import gardenStage7 from "./assets/garden-stage7.webp";
import gardenStage8 from "./assets/garden-stage8.webp";
import gardenStage9 from "./assets/garden-stage9.webp";
import gardenStage10 from "./assets/garden-stage10.webp";
import houseInterior from "./assets/house-interior.webp";
import tentInterior from "./assets/tent-interior.webp";
import leantoInterior from "./assets/leanto-interior.webp";
import tentInterior0 from "./assets/tent-interior-0.webp";
import tentInterior1 from "./assets/tent-interior-1.webp";
import tentInterior2 from "./assets/tent-interior-2.webp";
import houseInterior0 from "./assets/house-interior-0.webp";
import houseInterior1 from "./assets/house-interior-1.webp";
import houseInterior2 from "./assets/house-interior-2.webp";
import { PIXEL_ATLASES, COMPANION_ATLASES } from "./pixel-data";

// Interior paintings per furnishing level: the tent / house start
// bare (level 0: sleeping bags / futons only) and gain furnishings
// level by level; the original paintings are the finished level 3.
// A world's own verified generated painting (world.interiors) sits
// on top of these when one has been adopted for the current level.
const TENT_INTERIORS = [tentInterior0, tentInterior1, tentInterior2, tentInterior];
const HOUSE_INTERIORS = [houseInterior0, houseInterior1, houseInterior2, houseInterior];

// One generated backdrop per build stage: each stage's painting is the
// previous one redrawn with the newly finished project built into the
// scene (tent → plaza → workbench → kitchen → pond → farm → house →
// deck → bridge/lanterns → treehouse), so the garden picture itself
// grows and a stage rollback (debug reset) returns to the matching
// earlier painting. The time of day is a light tint over the painting.
const STAGE_BACKDROPS = [
  gardenBare, gardenStage1, gardenStage2, gardenStage3, gardenStage4,
  gardenStage5, gardenStage6, gardenStage7, gardenStage8, gardenStage9,
  gardenStage10,
];

setFailureNoticeText((_error, message) => message);

const FIELDS = actionFields<typeof Actions>();

type World = ApiResponse<typeof api, "getWorld">;
type Resident = World["residents"][number];
type LogEntry = World["log"][number];
type ResidentId = (typeof IDS)[number];

const IDS = ["mekabu", "mozuku", "rakasha", "mitora", "nox"] as const;

// `color` is the fixed brand colour (white-on-colour tags and buttons);
// `ink` is the same hue as a theme-aware TEXT colour (theme.css lightens
// it in dark mode, where the brand colours sink into the surface).
const CHAR: Record<string, { name: string; full: string; role: string; color: string; ink: string; img: string; pixel: string }> = {
  mekabu: { name: "めかぶ", full: "めかぶちゃん", role: "始まりの子", color: "#1f6f4a", ink: "var(--ink-mekabu)", img: mekabuImg, pixel: mekabuPixel },
  mozuku: { name: "もづく", full: "もづく", role: "創造の子", color: "#0e9bb5", ink: "var(--ink-mozuku)", img: mozukuImg, pixel: mozukuPixel },
  rakasha: { name: "らかしゃ", full: "らかしゃちゃん", role: "記録の子", color: "#2a9d8f", ink: "var(--ink-rakasha)", img: rakashaImg, pixel: rakashaPixel },
  mitora: { name: "みとら", full: "みとらちゃん", role: "探求の子", color: "#43538c", ink: "var(--ink-mitora)", img: mitoraImg, pixel: mitoraPixel },
  nox: { name: "ノクス", full: "ノクスちゃん", role: "均衡の子", color: "#6b5b2e", ink: "var(--ink-nox)", img: noxImg, pixel: noxPixel },
};

// The two companions （相棒）: visitors, not residents. The cat follows
// めかぶ, the little repair robot follows もづく.
const COMPANION_META: Record<string, { name: string; spriteId: string; img: string; color: string }> = {
  cat: { name: "くろねこ", spriteId: "kuroneko", img: kuronekoPixel, color: "#3a3648" },
  bot: { name: "つくろボット", spriteId: "tsukurobot", img: tsukurobotPixel, color: "#5b7a8c" },
};

// A photo-mode snapshot of the scene currently on screen, reported by
// the Garden / IndoorScene up to the App (which owns the photo button).
type SceneFigure = { id: string; x: number; y: number; state: string };
type SceneSnapshot = { view: "garden" | "indoor" | "tent"; figures: SceneFigure[] };

// Spots are FEET positions (where the sprite's ground line lands),
// tuned to the built-in stage paintings: the tent and campfire on the
// left, the stone plaza at the center, the pond at the big tree's base
// on the right. Every spot sits on grass / shore / deck at the stage
// where it unlocks, so feet never end up on a roof, a table top or the
// pond water (the pond is visited from its west shore, pondside).
// When an adopted generated painting is displayed, its measured
// anchors (world.build.bgAnchors) override these per spot — see the
// layout block at the top of Garden.
const SPOTS: Record<string, { x: number; y: number; label: string }> = {
  house: { x: 24, y: 60, label: "おうち" },
  kitchen: { x: 35, y: 64, label: "台所" },
  tree: { x: 74, y: 58, label: "大きな木" },
  pondside: { x: 56, y: 74, label: "池のほとり" },
  plaza: { x: 47, y: 76, label: "広場" },
  flowers: { x: 41, y: 69, label: "花畑" },
  bench: { x: 54, y: 88, label: "作業台" },
  gate: { x: 43, y: 90, label: "庭の入口" },
  meadow: { x: 50, y: 56, label: "草原" },
  bonfire: { x: 32, y: 71, label: "焚き火" },
  farm: { x: 26, y: 84, label: "畑" },
  deck: { x: 22, y: 89, label: "布団デッキ" },
  bridge: { x: 53, y: 67, label: "池の橋" },
  treehouse: { x: 70, y: 63, label: "ツリーハウス" },
};
const SPOT_KEYS = Object.keys(SPOTS);
// The facility each spot's place needs (world.build.unlocked lists
// the facility keys standing right now — the server answers the
// garden's keys for a frontier land too, e.g. "kitchen" = the
// storehouse, "pond" = the river, which is there from day one).
// Spots whose facility isn't built are never wandered to, gathered at
// or landed on; spots with no entry exist from the start.
const SPOT_NEED: Record<string, string> = {
  house: "house", kitchen: "kitchen", pondside: "pond", plaza: "path",
  bench: "workbench", bonfire: "bonfire", farm: "farm", deck: "deck",
  bridge: "bridge", treehouse: "treehouse", smithy: "smithy", farshore: "bridge",
};
function unlockedSpotKeys(
  unlocked: readonly string[],
  spots: Record<string, { x: number; y: number }> = SPOTS,
): string[] {
  return Object.keys(spots).filter((k) => !SPOT_NEED[k] || unlocked.includes(SPOT_NEED[k] as string));
}
void SPOT_KEYS;

// The 10 build projects, in order (mirrors BUILD_PROJECTS on the
// server). sx/sy is the construction-site spot while the project is
// being built; completing it adds its layer to the garden picture.
const BUILD_LIST: { key: string; name: string; emoji: string; desc: string; sx: number; sy: number; spot: string }[] = [
  { key: "bonfire", name: "焚き火とテント", emoji: "🔥", desc: "寝床と焚き火の簡易料理", sx: 30, sy: 68, spot: "bonfire" },
  { key: "path", name: "石畳の小道と広場", emoji: "🪨", desc: "みんなが集まる広場", sx: 48, sy: 72, spot: "plaza" },
  { key: "workbench", name: "作業台", emoji: "🔨", desc: "以後の建築が少し速くなる", sx: 60, sy: 82, spot: "bench" },
  { key: "kitchen", name: "屋外台所", emoji: "🍳", desc: "通常の自炊が解放", sx: 35, sy: 58, spot: "kitchen" },
  { key: "pond", name: "池", emoji: "💧", desc: "釣りと池のほとりが解放", sx: 74, sy: 70, spot: "pondside" },
  { key: "farm", name: "畑", emoji: "🌱", desc: "畑と水やり・収穫が解放", sx: 25, sy: 78, spot: "farm" },
  { key: "house", name: "おうち", emoji: "🏠", desc: "室内ビューと室内ベッドが解放", sx: 15, sy: 55, spot: "house" },
  { key: "deck", name: "布団デッキ", emoji: "🛏️", desc: "外寝スポットの格上げ", sx: 13, sy: 88, spot: "deck" },
  { key: "bridge", name: "池の橋とランタン", emoji: "🌉", desc: "池を渡れる・夜の明かり", sx: 52, sy: 64, spot: "bridge" },
  { key: "treehouse", name: "ツリーハウス", emoji: "🌳", desc: "新しい隠れ場所と星見スポット", sx: 70, sy: 60, spot: "treehouse" },
];

// The pond's water surface in the built-in stage paintings (percent
// space), as an ellipse: the painted pond sits at the big tree's base,
// spanning roughly x 58–97, y 68–85. Wander destinations never enter
// it, and glide paths are routed around it. When an adopted generated
// painting is on screen, its own measured ellipse (world.build
// .bgAnchors) replaces this one — generated compositions move the
// water, and the keep-out has to move with it.
const POND = { cx: 78, cy: 76, rx: 19, ry: 8.5 };

function segClipsPond(
  a: { x: number; y: number },
  b: { x: number; y: number },
  pond: { cx: number; cy: number; rx: number; ry: number } = POND,
): boolean {
  // The water ellipse inflated by roughly a sprite half-width: a
  // straight glide whose feet line would clip this zone detours.
  const keepRx = pond.rx + 5;
  const keepRy = pond.ry + 4;
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    const dx = (x - pond.cx) / keepRx;
    const dy = (y - pond.cy) / keepRy;
    if (dx * dx + dy * dy < 1) return true;
  }
  return false;
}

// Feet-space route from a to b: normally the straight pair; when the
// straight line would cross the pond, detour via a shore waypoint on
// the stepping-stone path west of the water (or the grass north /
// south of it when both ends are already on that side). Waypoints are
// derived from the active pond ellipse so they hug whichever shore
// the displayed painting actually drew.
function routeAroundPond(
  a: { x: number; y: number },
  b: { x: number; y: number },
  pond: { cx: number; cy: number; rx: number; ry: number } = POND,
): { x: number; y: number }[] {
  if (!segClipsPond(a, b, pond)) return [b];
  const wp =
    a.y < pond.cy - pond.ry + 4 && b.y < pond.cy - pond.ry + 4
      ? { x: pond.cx - 8, y: pond.cy - pond.ry - 6 }
      : a.y > pond.cy + pond.ry - 4 && b.y > pond.cy + pond.ry - 4
        ? { x: pond.cx - 6, y: Math.min(97, pond.cy + pond.ry + 8) }
        : { x: pond.cx - pond.rx - 9, y: pond.cy };
  return [wp, b];
}
// Sleeping spots on the painted futon deck, bottom-left: two staggered
// rows so all five sleepers (and their name tags) stay visible on the
// deck boards.
const FUTON_SPOTS = [
  { x: 7, y: 90 }, { x: 17, y: 88 }, { x: 27, y: 91 }, { x: 11, y: 95 }, { x: 22, y: 94 },
];
// Before the deck: sleepers use the tent (stage 1-7) or, before even
// that, open grass (stage 0). Lying sprites are a full cell wide
// (≈13% of the garden on a phone), so the spots keep ~13% spacing in
// a y-staggered row — nobody stacks on anybody and every name tag
// stays readable. The grass row
// runs across the foreground meadow of the bare painting (checked
// against the generated backdrop: feet on the ground surface, well
// below the tree canopy — sleeping under the tree's shade, never in
// its branches).
const TENT_SPOTS = [
  { x: 7, y: 69 }, { x: 19, y: 66 }, { x: 30, y: 70 }, { x: 13, y: 76 }, { x: 24, y: 75 },
];
const GRASS_SLEEP_SPOTS = [
  { x: 20, y: 75 }, { x: 33, y: 81 }, { x: 46, y: 75 }, { x: 59, y: 81 }, { x: 72, y: 75 },
];
// Rain / snow shelter before even a tent exists (stage 0): everyone
// crowds under the big tree on the right of the bare painting, beneath
// the canopy's drip line but with feet on the ground at the trunk side
// of the meadow — never up in the branches. Same ~13% stagger as the
// grass row so bodies and name tags stay separate.
const TREE_SLEEP_SPOTS = [
  { x: 56, y: 75 }, { x: 69, y: 81 }, { x: 82, y: 75 }, { x: 62, y: 84 }, { x: 75, y: 84 },
];
// Afternoon-nap spots: under the big tree's shade (grounded at the
// meadow's edge, west of the trunk — clear of the pond), or on the
// futon deck once it exists. Wet-day naps move indoors server-side, so
// the garden only ever shows fair-weather naps.
const NAP_TREE_SPOTS = [
  { x: 63, y: 62 }, { x: 56, y: 67 },
];
const NAP_DECK_SPOTS = [
  { x: 17, y: 87 }, { x: 26, y: 90 },
];

// ------------------------------------------------------- shared layout
// Sleep-spot ordering by affinity: start from the closest pair and
// keep appending whoever is closest to the last resident placed, so
// high-affinity pairs end up in neighbouring futons / beds / blankets
// in every sleeping scene (garden rows and indoor beds alike).
function sleepChainOrder(
  ids: string[],
  affinities: { a: string; b: string; value: number }[],
): string[] {
  if (ids.length <= 2) return [...ids];
  const aff = (x: string, y: string) =>
    affinities.find((p) => (p.a === x && p.b === y) || (p.a === y && p.b === x))?.value ?? 60;
  let start: [string, string] = [ids[0] as string, ids[1] as string];
  let best = -1;
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const v = aff(ids[i] as string, ids[j] as string);
      if (v > best) {
        best = v;
        start = [ids[i] as string, ids[j] as string];
      }
    }
  }
  const order: string[] = [...start];
  const rest = ids.filter((id) => !order.includes(id));
  while (rest.length > 0) {
    const last = order[order.length - 1] as string;
    let bi = 0;
    let bv = -1;
    rest.forEach((id, i) => {
      const v = aff(last, id);
      if (v > bv) {
        bv = v;
        bi = i;
      }
    });
    order.push(rest.splice(bi, 1)[0] as string);
  }
  return order;
}

// Name-tag separation, shared by every scene (garden, house interior,
// gatherings, towers, touch landings). Two defences, in order:
//  1. Horizontal: when two residents' anchors end up close enough that
//     their name tags would stack into one unreadable blob, nudge the
//     movable one sideways. The required clearance is width-aware —
//     each tag carries its own estimated width in % of the scene, so
//     the gap stays honest on a narrow phone garden (where one tag is
//     ~16% of the width) as well as on desktop (~8%).
//  2. Vertical stagger: pairs that still collide after the horizontal
//     passes (both fixed, or clamped at a scene edge) get different
//     `row` values; the renderer lifts the tag itself by one tag
//     height per row, so the words stay readable without moving any
//     sprite. Fixed entries (sleepers in their futon/bed rows, tower
//     riders glued to their base) are never moved sideways — the other
//     side moves instead — but their tags can still take a row.
interface TagItem {
  id: string;
  x: number;
  y: number;
  fixed: boolean;
  w: number; // this tag's estimated width, in % of the scene width
  row: number; // output: vertical stagger row for the tag (0 = normal)
}

// Estimated rendered width of a name tag in px: 10px font with
// full-width kana ≈ 10px per character, px-1.5 padding on both sides,
// plus room for each status suffix (💤 / 🦉 / 🤧).
function tagWidthPx(name: string, suffixCount: number): number {
  return name.length * 10 + 12 + suffixCount * 14;
}

function separateTagPositions(items: TagItem[], rowHPct: number): void {
  const need = (a: TagItem, b: TagItem) => (a.w + b.w) / 2 + 1.5;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        if (!a || !b) continue;
        if (Math.abs(b.y - a.y) >= rowHPct) continue;
        const dx = b.x - a.x;
        const gap = need(a, b);
        if (Math.abs(dx) >= gap) continue;
        const dir = dx === 0 ? (j % 2 === 0 ? 1 : -1) : Math.sign(dx);
        const shift = dir * (gap - Math.abs(dx));
        if (!b.fixed) b.x = Math.max(6, Math.min(94, b.x + shift));
        else if (!a.fixed) a.x = Math.max(6, Math.min(94, a.x - shift));
      }
    }
  }
  // Whatever still overlaps on the same row gets staggered upward.
  for (let pass = 0; pass < 4; pass++) {
    let bumped = false;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        if (!a || !b) continue;
        if (a.row !== b.row) continue;
        if (Math.abs(b.y - a.y) >= rowHPct) continue;
        if (Math.abs(b.x - a.x) >= need(a, b)) continue;
        if (b.row < 3) {
          b.row += 1;
          bumped = true;
        }
      }
    }
    if (!bumped) break;
  }
}

// ------------------------------------------------------- touch gestures
// Landing spots for a carried resident: only places that exist at the
// current build stage — the unlocked wander spots plus a few aprons.
// A drop NEVER lands on the pond water or on a not-yet-built place: the
// release point snaps to the nearest of these, and glide routing around
// the pond still applies afterwards.
function landSpotsFor(
  unlocked: readonly string[],
  spots: Record<string, { x: number; y: number }> = SPOTS,
): { x: number; y: number; key: string }[] {
  // The far bank / bridge are on the water's other side: never a
  // landing spot for a dropped resident.
  const base = unlockedSpotKeys(unlocked, spots)
    .filter((k) => k !== "farshore" && k !== "bridge")
    .map((k) => ({ ...(spots[k] as { x: number; y: number }), key: k }));
  // Aprons around the plaza / kitchen / house, derived from the
  // active layout's own spots so they stay glued to those facilities
  // in whichever painting is on screen.
  const plaza = spots.plaza ?? { x: 47, y: 76 };
  const kitchen = spots.kitchen ?? { x: 35, y: 64 };
  const house = spots.house ?? { x: 24, y: 60 };
  const extras: { x: number; y: number; key: string; need: string }[] = [
    { x: plaza.x - 7, y: plaza.y - 4, key: "plaza", need: "path" },
    { x: plaza.x + 7, y: plaza.y - 4, key: "plaza", need: "path" },
    { x: plaza.x, y: plaza.y + 5, key: "plaza", need: "path" },
    { x: kitchen.x - 5, y: kitchen.y - 4, key: "kitchen", need: "kitchen" },
    { x: house.x + 4, y: house.y - 4, key: "house", need: "house" },
  ];
  return [...base, ...extras.filter((e) => unlocked.includes(e.need)).map(({ x, y, key }) => ({ x, y, key }))];
}

function nearestLandSpot(
  p: { x: number; y: number },
  unlocked: readonly string[],
  spots: Record<string, { x: number; y: number }> = SPOTS,
): { x: number; y: number; key: string } {
  const land = landSpotsFor(unlocked, spots);
  let best = land[0] as { x: number; y: number; key: string };
  let bd = Infinity;
  for (const s of land) {
    const d = (s.x - p.x) ** 2 + ((s.y - p.y) * 1.4) ** 2;
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}

// Farm plots in the built-in stage paintings: three tilled beds at the
// lower left, west of the flower beds. Feet/percent space like every
// other spot; the plots themselves are drawn as overlay chips. When an
// adopted generated painting is on screen, its measured beds
// (anchors.farmPlots) replace these — generated compositions move the
// farm (the current painting keeps it at the upper left).
const FARM_PLOTS: { id: number; x: number; y: number }[] = [
  { id: 1, x: 17, y: 82 },
  { id: 2, x: 25, y: 84 },
  { id: 3, x: 33, y: 79 },
];
const CROP_EMOJI: Record<string, string> = {
  トマト: "🍅", にんじん: "🥕", かぼちゃ: "🎃", キャベツ: "🥬", だいこん: "🌿",
};
const STAGE_LABEL = ["種", "芽", "実り"];

// Hiding spots for かくれんぼ: behind the big tree, in the house's shadow,
// behind the workbench, inside the flower beds. Hiders render peeking
// (lower half covered by a foliage/prop chip) until found.
const HIDE_SPOTS: { x: number; y: number; cover: string }[] = [
  { x: 82, y: 62, cover: "🌳" },
  { x: 14, y: 58, cover: "🏠" },
  { x: 56, y: 87, cover: "🪑" },
  { x: 42, y: 74, cover: "🌷" },
];

// ------------------------------------------------------- 開拓編 layout
// The frontier's default layout (before its generated painting is
// adopted and measured): a river down the right side with its far
// bank beyond, the cave mouth up in the rocks at the upper left, the
// forest edge on the left, and the camp in the left foreground where
// the garden had its tent — so the tent / futon / farm rows carry
// over. Odd land variants mirror the whole layout (river on the left).
const FRONTIER_SPOTS: Record<string, { x: number; y: number; label: string }> = {
  house: { x: 24, y: 60, label: "おうち" },
  kitchen: { x: 40, y: 63, label: "貯蔵庫" },
  tree: { x: 60, y: 57, label: "大きな木" },
  pondside: { x: 69, y: 76, label: "川辺" },
  plaza: { x: 47, y: 76, label: "野営地" },
  flowers: { x: 53, y: 67, label: "野原" },
  bench: { x: 55, y: 88, label: "作業台" },
  gate: { x: 40, y: 92, label: "けもの道" },
  meadow: { x: 48, y: 60, label: "草原" },
  bonfire: { x: 32, y: 71, label: "焚き火" },
  farm: { x: 22, y: 84, label: "畑" },
  deck: { x: 14, y: 90, label: "布団デッキ" },
  bridge: { x: 83, y: 66, label: "丸太橋" },
  treehouse: { x: 61, y: 51, label: "星見のツリーハウス" },
  cave: { x: 23, y: 42, label: "洞窟の入口" },
  forest: { x: 9, y: 62, label: "森のはずれ" },
  smithy: { x: 37, y: 52, label: "鍛冶場" },
  farshore: { x: 95, y: 72, label: "対岸" },
};
// The river's water as a keep-out ellipse (a tall band on the right).
const FRONTIER_RIVER = { cx: 84, cy: 70, rx: 6, ry: 42 };
// Wet stage-0 shelter on the frontier: under the rocks and the forest
// edge on the left (there is no big tree by the river to crowd under).
const FRONTIER_SHELTER_SPOTS = [
  { x: 11, y: 67 }, { x: 23, y: 71 }, { x: 35, y: 67 }, { x: 17, y: 77 }, { x: 29, y: 77 },
];
const FRONTIER_HIDE_SPOTS: { x: number; y: number; cover: string }[] = [
  { x: 8, y: 58, cover: "🌳" },
  { x: 19, y: 46, cover: "🪨" },
  { x: 56, y: 86, cover: "🌿" },
  { x: 62, y: 58, cover: "🌳" },
];
// The frontier's ten projects (mirrors KAITAKU_PROJECTS on the server).
const KAITAKU_LIST: { key: string; name: string; emoji: string; desc: string; sx: number; sy: number; spot: string }[] = [
  { key: "camp", name: "焚き火と野営地", emoji: "🔥", desc: "テントと寝袋・焚き火料理・松明", sx: 30, sy: 68, spot: "bonfire" },
  { key: "kbench", name: "作業台", emoji: "🔨", desc: "以後の工事が少し速くなる", sx: 58, sy: 84, spot: "bench" },
  { key: "storehouse", name: "貯蔵庫と干し棚", emoji: "🧺", desc: "保存食づくり・調理場", sx: 42, sy: 58, spot: "kitchen" },
  { key: "logbridge", name: "川の丸太橋", emoji: "🌉", desc: "増水の日も対岸へ渡れる", sx: 74, sy: 62, spot: "pondside" },
  { key: "field", name: "畑と柵", emoji: "🌱", desc: "畑と水やり・収穫・イノシシよけ", sx: 26, sy: 80, spot: "farm" },
  { key: "smithy", name: "鍛冶場", emoji: "⚒️", desc: "道具を銅・鉄に進化", sx: 37, sy: 49, spot: "smithy" },
  { key: "cabin", name: "おうち", emoji: "🏠", desc: "室内ビューと布団", sx: 17, sy: 56, spot: "house" },
  { key: "futondeck", name: "布団デッキ", emoji: "🛏️", desc: "外寝スポットの格上げ", sx: 13, sy: 88, spot: "deck" },
  { key: "mineshaft", name: "洞窟の坑道整備", emoji: "🕳️", desc: "最深部への道", sx: 27, sy: 44, spot: "cave" },
  { key: "stargazer", name: "星見のツリーハウス", emoji: "🌌", desc: "開拓地いちばんの星見スポット", sx: 61, sy: 53, spot: "treehouse" },
];
const MATERIAL_UI: Record<string, { label: string; emoji: string }> = {
  wood: { label: "木材", emoji: "🪵" },
  stone: { label: "石", emoji: "🪨" },
  clay: { label: "粘土", emoji: "🟫" },
  copper: { label: "銅鉱石", emoji: "🟠" },
  iron: { label: "鉄鉱石", emoji: "⚙️" },
};
const TOOL_UI: Record<string, { label: string; emoji: string }> = {
  axe: { label: "斧", emoji: "🪓" },
  pick: { label: "ツルハシ", emoji: "⛏️" },
  rod: { label: "釣り竿", emoji: "🎣" },
};
// 作業中 (a gathering job せんせい asked for): the crew is out
// working and the haul lands only when the work finishes.
const WORK_JOB_UI: Record<string, string> = {
  logging: "🪓",
  forage: "🍄",
  cave: "⛏️",
  fishing: "🎣",
  explore: "🧭",
  fiber: "🌾",
};
// 材料集めの定型文: one-tap gathering orders. Each chip posts its
// phrase through postWorldPrompt — exactly as if せんせい had typed
// it — so the work-job machinery (crew, duration, honest "already
// out working" replies) applies unchanged. The phrases are worded to
// hit the intent detection squarely （魚釣り not 釣って, etc.).
const GATHER_PRESETS: { emoji: string; label: string; phrase: string }[] = [
  { emoji: "🪵", label: "木材", phrase: "木材を集めて" },
  { emoji: "🪨", label: "石", phrase: "石を集めて" },
  { emoji: "🍄", label: "採集", phrase: "採集してきて" },
  { emoji: "🌾", label: "繊維", phrase: "繊維を集めて" },
  { emoji: "🎣", label: "釣り", phrase: "魚釣りをしてきて" },
  { emoji: "🧭", label: "探検", phrase: "探検してきて" },
  { emoji: "⛏️", label: "洞窟", phrase: "洞窟探検してきて" },
];

// The 定型文 chip row for material gathering, shared by the 世界に
// ひとこと section and the 開拓 panel. While a gathering job is out,
// the chips rest: the server would only answer "already working"
// anyway, and the row says who is out and for how much longer.
function GatherPresetRow({
  job,
  pendingPhrase,
  note,
  error,
  onPost,
  showJobNote = true,
}: {
  job: { kind: string; label: string; crew: string[]; dueAt: number } | null;
  pendingPhrase: string | null;
  note: string;
  error: string;
  onPost: (phrase: string) => void;
  showJobNote?: boolean;
}) {
  const busy = job != null || pendingPhrase != null;
  return (
    <div>
      <p className="text-[12px] font-bold text-[var(--dim)]">🧺 材料集めの定型文（タップでそのまま声かけ）</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {GATHER_PRESETS.map((p) => (
          <button
            key={p.phrase}
            type="button"
            disabled={busy}
            onClick={() => onPost(p.phrase)}
            aria-label={`定型文「${p.phrase}」で声をかける`}
            className="font-display rounded-full border border-[var(--border)] bg-[var(--surface2)] px-3 py-1.5 text-[13px] font-bold shadow-sm disabled:opacity-50"
          >
            {pendingPhrase === p.phrase ? "届けてる…" : `${p.emoji} ${p.label}`}
          </button>
        ))}
      </div>
      {job && showJobNote && (
        <p role="status" className="mt-1.5 text-[12px] font-bold">
          {WORK_JOB_UI[job.kind] ?? "🛠️"} {job.crew.map((id) => CHAR[id]?.name ?? id).join("と")}が「{job.label}」の作業中
          <span className="ml-1 font-normal text-[var(--dim)]">（あと約{Math.max(1, Math.ceil((job.dueAt - Date.now()) / 60000))}分・終わったらまた頼めるよ）</span>
        </p>
      )}
      {note && !job && (
        <p role="status" className="mt-1.5 text-[12px] font-bold text-[var(--accent)]">{note}</p>
      )}
      {error && <p role="alert" className="mt-1 text-[12px] text-red-600">{error}</p>}
    </div>
  );
}
const TIER_UI = ["素手", "石", "銅", "鉄"];
const EXPLORE_UI: Record<string, string> = { forest: "森の奥", upstream: "川の上流", farshore: "対岸", hill: "丘の大木" };
const CAVE_LAYER_UI = ["—", "入口", "鉱脈層", "最深部"];

type Pt = { x: number; y: number };
const mirrorPt = <T extends Pt>(p: T): T => ({ ...p, x: 100 - p.x });

// One land's default layout: the garden's built-in layout, or the
// frontier's (mirrored for odd variants). Measured anchors of an
// adopted painting still override these per field in the Garden.
interface LandLayout {
  spots: Record<string, { x: number; y: number; label: string }>;
  water: { cx: number; cy: number; rx: number; ry: number };
  tentSpots: Pt[];
  grassSleep: Pt[];
  shelterSleep: Pt[];
  futon: Pt[];
  napTree: Pt[];
  napDeck: Pt[];
  farmPlots: { id: number; x: number; y: number }[];
  hideSpots: { x: number; y: number; cover: string }[];
  tentTap: { left: number; top: number; width: number; height: number };
  projects: typeof KAITAKU_LIST;
}
const GARDEN_LAYOUT: LandLayout = {
  spots: SPOTS,
  water: POND,
  tentSpots: TENT_SPOTS,
  grassSleep: GRASS_SLEEP_SPOTS,
  shelterSleep: TREE_SLEEP_SPOTS,
  futon: FUTON_SPOTS,
  napTree: NAP_TREE_SPOTS,
  napDeck: NAP_DECK_SPOTS,
  farmPlots: FARM_PLOTS,
  hideSpots: HIDE_SPOTS,
  tentTap: { left: 10, top: 56, width: 20, height: 16 },
  projects: BUILD_LIST,
};
const frontierLayoutCache = new Map<number, LandLayout>();
function frontierLayout(variant: number): LandLayout {
  const cached = frontierLayoutCache.get(variant);
  if (cached) return cached;
  const base: LandLayout = {
    spots: FRONTIER_SPOTS,
    water: FRONTIER_RIVER,
    tentSpots: TENT_SPOTS,
    grassSleep: GRASS_SLEEP_SPOTS.map((p) => ({ x: Math.min(p.x, 64), y: p.y })),
    shelterSleep: FRONTIER_SHELTER_SPOTS,
    futon: FUTON_SPOTS,
    napTree: NAP_TREE_SPOTS,
    napDeck: NAP_DECK_SPOTS,
    farmPlots: FARM_PLOTS,
    hideSpots: FRONTIER_HIDE_SPOTS,
    tentTap: { left: 10, top: 56, width: 20, height: 16 },
    projects: KAITAKU_LIST,
  };
  const out: LandLayout =
    variant % 2 === 1
      ? {
          spots: Object.fromEntries(Object.entries(base.spots).map(([k, v]) => [k, mirrorPt(v)])),
          water: { ...base.water, cx: 100 - base.water.cx },
          tentSpots: base.tentSpots.map(mirrorPt),
          grassSleep: base.grassSleep.map(mirrorPt),
          shelterSleep: base.shelterSleep.map(mirrorPt),
          futon: base.futon.map(mirrorPt),
          napTree: base.napTree.map(mirrorPt),
          napDeck: base.napDeck.map(mirrorPt),
          farmPlots: base.farmPlots.map(mirrorPt),
          hideSpots: base.hideSpots.map(mirrorPt),
          tentTap: { ...base.tentTap, left: 100 - base.tentTap.left - base.tentTap.width },
          projects: base.projects.map((p) => ({ ...p, sx: 100 - p.sx })),
        }
      : base;
  frontierLayoutCache.set(variant, out);
  return out;
}

// The frontier's own backdrop while its generated painting is still
// being drawn / verified (or if verification gave up): a soft
// storybook landscape — river, cave, forest — that opens up as the
// residents log the woods and shows each finished project as a small
// painted marker. Mirrored for odd land variants, like the layout.
const FrontierBackdrop = memo(function FrontierBackdrop({
  variant,
  cleared,
  unlocked,
  pending,
  tentTier,
}: {
  variant: number;
  cleared: number;
  unlocked: readonly string[];
  pending: boolean;
  // The camp shelter's tier: 0 = branch-and-leaf lean-to (no cloth
  // woven yet), 1 = the canvas tent.
  tentTier: number;
}) {
  const L = frontierLayout(variant);
  const flip = variant % 2 === 1;
  const dense = variant === 2 ? 1.25 : variant === 1 ? 0.7 : 1;
  const treeCount = Math.max(4, Math.round((16 - cleared / 8) * dense));
  const trees = Array.from({ length: treeCount }, (_, i) => {
    const t = (i * 37) % 100;
    const x = 2 + (t % 30) + (i % 3) * 2;
    const y = 30 + ((i * 53) % 40);
    return { x: flip ? 100 - x : x, y, s: 0.8 + ((i * 7) % 5) / 10 };
  });
  const sp = (k: string) => L.spots[k] as Pt;
  const marks: { k: string; e: string; need: string }[] = [
    { k: "bonfire", e: "🔥", need: "camp" },
    { k: "bench", e: "🪵", need: "kbench" },
    { k: "kitchen", e: "🧺", need: "storehouse" },
    { k: "bridge", e: "🌉", need: "logbridge" },
    { k: "farm", e: "🌱", need: "field" },
    { k: "smithy", e: "⚒️", need: "smithy" },
    { k: "house", e: "🏠", need: "cabin" },
    { k: "deck", e: "🛏️", need: "futondeck" },
    { k: "treehouse", e: "🌌", need: "stargazer" },
  ];
  const cave = sp("cave");
  const w = L.water;
  return (
    <div className="absolute inset-0" aria-hidden>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id="fr-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#bcd9e8" />
            <stop offset="1" stopColor="#e7efd9" />
          </linearGradient>
          <linearGradient id="fr-ground" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={variant === 3 ? "#a9b86a" : "#8fae5f"} />
            <stop offset="1" stopColor={variant === 3 ? "#8c9c4e" : "#6f9447"} />
          </linearGradient>
          <linearGradient id="fr-water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7fb4cf" />
            <stop offset="1" stopColor="#4f8fb3" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="100" height="30" fill="url(#fr-sky)" />
        <path d="M0 30 Q 20 18 40 26 T 80 22 T 100 26 V 34 H 0 Z" fill="#6f8f6a" opacity="0.8" />
        <rect x="0" y="30" width="100" height="70" fill="url(#fr-ground)" />
        {/* the clearing: a lighter, trampled patch that widens as the woods are logged */}
        <ellipse cx={flip ? 54 : 46} cy="72" rx={14 + cleared * 0.22} ry={8 + cleared * 0.12} fill="#b9c98a" opacity="0.55" />
        {/* the rocky hill and the cave mouth */}
        <ellipse cx={cave.x} cy={cave.y - 6} rx="15" ry="11" fill="#8a8476" />
        <ellipse cx={cave.x} cy={cave.y - 4} rx="5" ry="5.5" fill="#2c2620" />
        {unlocked.includes("mineshaft") && (
          <path d={`M ${cave.x - 6} ${cave.y + 1} V ${cave.y - 9} H ${cave.x + 6} V ${cave.y + 1}`} stroke="#6b4a2b" strokeWidth="1.4" fill="none" />
        )}
        {/* the river */}
        <path
          d={`M ${w.cx - w.rx} 26 C ${w.cx - w.rx - 3} 50, ${w.cx - w.rx + 3} 75, ${w.cx - w.rx - 2} 100 L ${w.cx + w.rx + 2} 100 C ${w.cx + w.rx + 4} 75, ${w.cx + w.rx - 2} 50, ${w.cx + w.rx} 26 Z`}
          fill="url(#fr-water)"
          opacity="0.95"
        />
        {/* the forest edge */}
        {trees.map((t, i) => (
          <g key={i} transform={`translate(${t.x} ${t.y}) scale(${t.s})`}>
            <rect x="-0.5" y="0" width="1" height="3" fill="#5b4330" />
            <path d="M -3.2 1 L 0 -7 L 3.2 1 Z" fill={variant === 1 ? "#7fa36a" : "#3f6b45"} />
          </g>
        ))}
      </svg>
      {marks
        .filter((m) => unlocked.includes(m.need))
        .map((m) => {
          const p = sp(m.k);
          return (
            <span key={m.k} className="absolute -translate-x-1/2 -translate-y-full text-[18px] leading-none drop-shadow" style={{ left: `${p.x}%`, top: `${p.y - 2}%` }}>
              {m.e}
            </span>
          );
        })}
      {unlocked.includes("camp") && (
        <span className="absolute -translate-x-1/2 -translate-y-full text-[22px] leading-none drop-shadow" style={{ left: `${L.tentTap.left + L.tentTap.width / 2}%`, top: `${L.tentTap.top + L.tentTap.height}%` }}>
          {tentTier === 0 ? "🛖" : "⛺"}
        </span>
      )}
      {pending && (
        <span className="absolute rounded-full bg-black/35 px-2 py-0.5 text-[9px] font-bold text-white" style={{ right: "2%", bottom: "2%" }}>
          🎨 開拓地の絵を描いています…
        </span>
      )}
    </div>
  );
});

type TouchKind =
  | "poke" | "angry" | "lift" | "landGentle" | "landHard" | "pet"
  | "dizzyPet" | "tickle" | "hug" | "jump" | "dizzy" | "sleepyTouch" | "found"
  | "splash" | "splashWake";

// One-shot whole-device-pixel offsets driven by the touch FX loop (poke
// hop, jump arc, hug bob, tickle wiggle, dizzy sway). Always integers of
// device pixels — the anti-shimmer rule applies to effects too.
interface FxState {
  dx: number;
  dy: number;
  pose?: string; // pixel-atlas state override while the effect runs
  hearts?: boolean;
  dizzyStars?: boolean;
  splash?: boolean; // 💦 burst while a pond / river dunking plays out
  dust?: boolean; // 💨 dust burst at the feet on a crash landing
  stars?: boolean; // ⭐ impact stars flying on a hard landing
  crashText?: string; // onomatopoeia pop (ストンッ / ガシャーン！) over the head
  squash?: boolean; // sprite squashes flat and rebounds on impact
}

const KIND_META: Record<string, { label: string; chip: string }> = {
  genesis: { label: "はじまり", chip: "✦" },
  conversation: { label: "おしゃべり", chip: "💬" },
  cooking: { label: "ごはん", chip: "🍳" },
  fight: { label: "けんか", chip: "💢" },
  reconcile: { label: "なかなおり", chip: "🤝" },
  party: { label: "どんちゃん騒ぎ", chip: "🎉" },
  sleep: { label: "おやすみ", chip: "🌙" },
  shelter: { label: "雨宿り", chip: "☔" },
  cold: { label: "風邪", chip: "🤧" },
  rainbow: { label: "虹", chip: "🌈" },
  wake: { label: "おはよう", chip: "🌅" },
  nightowl: { label: "夜更かし", chip: "🦉" },
  talk: { label: "お話", chip: "🗨️" },
  gift: { label: "プレゼント", chip: "🎁" },
  world: { label: "世界のできごと", chip: "🌍" },
  touch: { label: "ふれあい", chip: "🖐️" },
  fishing: { label: "釣り", chip: "🎣" },
  building: { label: "建築", chip: "🏗️" },
  design: { label: "設計会議", chip: "📐" },
  remodel: { label: "模様替え", chip: "🛋️" },
  hideandseek: { label: "かくれんぼ", chip: "🙈" },
  tag: { label: "おにごっこ", chip: "🏃" },
  farm: { label: "畑", chip: "🌱" },
  snowman: { label: "雪だるま", chip: "⛄" },
  tower: { label: "タワー", chip: "🗼" },
  companion: { label: "相棒の訪問", chip: "🐾" },
  shootingstar: { label: "流れ星", chip: "🌠" },
  nap: { label: "お昼寝", chip: "💤" },
  collapse: { label: "気絶", chip: "💤" },
  puddle: { label: "水たまり", chip: "💧" },
  photo: { label: "せんせいの写真", chip: "📷" },
  debug: { label: "デバッグ操作", chip: "🛠" },
  dream: { label: "夢", chip: "💭" },
  letter: { label: "お手紙", chip: "✉️" },
  lostitem: { label: "落とし物", chip: "✨" },
  seasonal: { label: "季節の行事", chip: "🎆" },
  creature: { label: "庭のいきもの", chip: "🦋" },
  diary: { label: "交換日記", chip: "📔" },
  promise: { label: "約束", chip: "🤞" },
  pickup: { label: "拾い物", chip: "🔍" },
  traveler: { label: "旅人", chip: "🧳" },
  shop: { label: "お店屋さん", chip: "🏪" },
  quest: { label: "おねだり", chip: "🙏" },
  status: { label: "状態効果", chip: "✨" },
  // 開拓編
  kaitaku: { label: "開拓", chip: "🏕️" },
  logging: { label: "伐採", chip: "🪓" },
  forage: { label: "採集", chip: "🍄" },
  cave: { label: "洞窟探検", chip: "⛏️" },
  smithing: { label: "鍛冶", chip: "⚒️" },
  preserve: { label: "保存食", chip: "🐟" },
  river: { label: "川の機嫌", chip: "🌊" },
  boar: { label: "畑荒らし", chip: "🐗" },
  firekeeper: { label: "火守り", chip: "🔥" },
  relic: { label: "遺物", chip: "🗝️" },
  prevgarden: { label: "前の庭", chip: "🌳" },
  meal: { label: "そのまま食べる", chip: "🫐" },
  hut: { label: "枝の小屋", chip: "🛖" },
  craft: { label: "工作", chip: "🔧" },
  weave: { label: "布づくり", chip: "🧵" },
  fiber: { label: "繊維あつめ", chip: "🌾" },
  explore: { label: "探検", chip: "🧭" },
  fortune: { label: "占い", chip: "🔮" },
};

const FILTERS: { key: string; label: string; kinds: string[] | null }[] = [
  { key: "all", label: "全部", kinds: null },
  { key: "talk", label: "おしゃべり", kinds: ["conversation", "genesis"] },
  { key: "food", label: "ごはん", kinds: ["cooking", "meal"] },
  { key: "drama", label: "けんか・仲直り", kinds: ["fight", "reconcile"] },
  { key: "party", label: "パーティー", kinds: ["party"] },
  { key: "play", label: "あそび・畑", kinds: ["fishing", "hideandseek", "tag", "farm", "snowman", "tower", "companion", "nap", "puddle", "lostitem", "creature", "promise"] },
  { key: "build", label: "庭づくり", kinds: ["building", "genesis", "design", "remodel"] },
  { key: "kaitaku", label: "開拓", kinds: ["kaitaku", "logging", "forage", "cave", "smithing", "preserve", "river", "boar", "firekeeper", "relic", "meal", "hut", "craft", "weave", "fiber", "explore", "fortune"] },
  { key: "night", label: "夜", kinds: ["sleep", "nightowl", "shelter", "cold", "wake", "shootingstar", "collapse"] },
  { key: "dream", label: "夢", kinds: ["dream"] },
  { key: "letter", label: "お手紙", kinds: ["letter"] },
  { key: "diary", label: "交換日記", kinds: ["diary"] },
  { key: "seasonal", label: "行事", kinds: ["seasonal"] },
  { key: "you", label: "あなたとの記録", kinds: ["talk", "gift", "world", "touch", "letter"] },
];

// Chip wording for gift stat effects (mirrors the server's labels).
const GIFT_STAT_CHIP: Record<string, { icon: string; label: string }> = {
  hunger: { icon: "🍙", label: "お腹" },
  energy: { icon: "⚡", label: "元気" },
  mood: { icon: "💗", label: "機嫌" },
  bond: { icon: "🌸", label: "なつき" },
};



const MAIN_TABS = ["people", "build", "log", "book"] as const;
type MainTab = (typeof MAIN_TABS)[number];
const OPEN_LETTERS_EVENT = "hakoniwa:open-letters";

const LOG_PAGE = 12;
const ALBUM_PAGE = 6;

function fmtDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function nowArgs() {
  const d = new Date();
  return { localHour: d.getHours(), localMinute: d.getMinutes(), localDate: fmtDate(d) };
}

function faceOf(r: Resident): string {
  if (r.state === "asleep") return "すやすや";
  if (r.state === "nightowl") return "夜更かし中";
  if (r.state === "startled") return "びっくりして起きた";
  if (r.hunger < 35) return "お腹ペコペコ";
  if (r.energy < 30) return "ねむい";
  if (r.mood < 35) return "ご機嫌ななめ";
  if (r.mood >= 80) return "るんるん";
  return "ごきげん";
}

// ------------------------------------------------------------ mini icons

// Bare barometer: just the bar, no icon, label or number. Used under the
// portraits in the phone status strip, where the user wants the gauges
// readable at a glance without any text.
function MiniBar({ value, color }: { value: number; color: string }) {
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/15">
      <span className="block h-full rounded-full transition-all duration-700" style={{ width: `${value}%`, background: color }} />
    </span>
  );
}

function Meter({ label, value, color, icon }: { label: string; value: number; color: string; icon: string }) {
  return (
    <div className="flex items-center gap-1.5" title={`${label} ${value}`}>
      <span aria-hidden className="w-4 text-center text-[13px]">{icon}</span>
      <span className="min-w-8 shrink-0 whitespace-nowrap text-[11px] text-[var(--dim)]">{label}</span>
      <div className="h-2 min-w-10 flex-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/15">
        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${value}%`, background: color }} />
      </div>
      <span className="w-6 text-right text-[11px] font-bold tabular-nums">{value}</span>
    </div>
  );
}

// ------------------------------------------------- pixel sprite player
// All five residents use pixel-art atlases (48x64 logical cells, 20 cols x
// 32 state rows) derived from their canon chibi references. Frames are
// stepped in JS using the per-state frame counts / frameMs.
//
// Rendering: CANVAS, one cell at a time. The previous approach — one
// giant <img> holding the whole sheet (20 x 32 cells), shifted by a CSS
// transform inside an overflow-hidden window — silently stopped
// painting on iPad Safari / WKWebView: at tablet widths with dpr 2 the
// sheet element reaches ~1920x4096 CSS px (3840x8192 device px), past
// what the compositor will rasterize, so the sprite layer vanished
// while the name tags and badges around it (separate small elements)
// kept showing. A canvas sized to a single cell never grows past the
// cell itself, on any viewport, so there is no oversized layer to lose.
//
// The anti-shimmer (プルプル防止) intent is preserved: callers still
// hand down a cell size snapped so every logical pixel covers a whole
// number of DEVICE pixels (cellW * dpr is a multiple of 48), and the
// canvas backing store is exactly cellW*dpr x cellH*dpr device pixels,
// so drawImage maps each logical pixel onto whole device pixels with
// smoothing off — no fractional phases, no trembling.
//
// Failure handling: atlas loads are tracked (see useAtlasImage); if an
// atlas fails to load or decode, the sprite falls back to the
// resident's regular portrait PNG so the character is never invisible.
// Display cell sizes are also floored (MIN_CELL_W / MIN_CELL_H) so a
// degenerate measurement can never collapse a sprite to nothing.

type AtlasLoad = { status: "loading" | "ready" | "failed"; img: HTMLImageElement | null };
const atlasImageCache = new Map<string, AtlasLoad & { listeners: Set<() => void> }>();

function atlasEntry(src: string) {
  const hit = atlasImageCache.get(src);
  if (hit) return hit;
  const img = new Image();
  const entry: AtlasLoad & { listeners: Set<() => void> } = {
    status: "loading",
    img: null,
    listeners: new Set(),
  };
  atlasImageCache.set(src, entry);
  const settle = (ok: boolean) => {
    // An image that "loads" with no decodable pixels counts as failed.
    entry.status = ok && img.naturalWidth > 0 ? "ready" : "failed";
    entry.img = entry.status === "ready" ? img : null;
    entry.listeners.forEach((fn) => fn());
  };
  img.onload = () => settle(true);
  img.onerror = () => settle(false);
  img.src = src;
  if (img.complete && img.naturalWidth > 0) settle(true);
  return entry;
}

// Shared, cached atlas loading with failure detection: every sprite
// using the same sheet shares one Image and one load outcome.
function useAtlasImage(src: string): AtlasLoad {
  const [load, setLoad] = useState<AtlasLoad>(() => {
    const e = atlasImageCache.get(src);
    return e ? { status: e.status, img: e.img } : { status: "loading", img: null };
  });
  useEffect(() => {
    const entry = atlasEntry(src);
    const sync = () => setLoad({ status: entry.status, img: entry.img });
    sync();
    entry.listeners.add(sync);
    return () => {
      entry.listeners.delete(sync);
    };
  }, [src]);
  return load;
}

// Floors for the display cell: a sprite never shrinks below a visible
// size, whatever a bad measurement hands down.
const MIN_CELL_W = 12;
const MIN_CELL_H = 16;

// Frame stepping shared by both sprite players: reset on state change,
// then advance one frame every frameMs * speedScale (min 40ms), held
// still while paused or when the viewer prefers reduced motion.
function useSpriteFrame(
  state: string,
  ownerKey: string,
  st: { frames: number; frameMs: number } | undefined,
  speedScale: number,
  paused?: boolean,
) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    setFrame(0);
  }, [state, ownerKey]);
  useEffect(() => {
    if (!st || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ms = Math.max(40, st.frameMs * speedScale);
    const t = setInterval(() => setFrame((f) => (f + 1) % st.frames), ms);
    return () => clearInterval(t);
  }, [st, speedScale, paused]);
  return frame;
}

function PixelSprite({
  charId,
  img,
  fallbackImg,
  state,
  speedScale,
  cellW,
  cellH,
  paused,
}: {
  charId: string;
  img: string;
  fallbackImg?: string; // regular portrait PNG, shown if the atlas fails to load
  state: string;
  speedScale: number;
  cellW: number;
  cellH: number;
  paused?: boolean; // hold the current frame (album cards scrolled off-screen)
}) {
  const def = PIXEL_ATLASES[charId];
  const st = def?.states[state] ?? def?.states.idle;
  const frame = useSpriteFrame(state, charId, st, speedScale, paused);
  const atlas = useAtlasImage(img);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Lower-bound guard: invalid or collapsed measurements fall back to
  // a sane cell, and a valid one never drops below the visible floor.
  const safeW = Number.isFinite(cellW) && cellW > 0 ? Math.max(cellW, MIN_CELL_W) : 48;
  const safeH = Number.isFinite(cellH) && cellH > 0 ? Math.max(cellH, MIN_CELL_H) : 64;
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const bw = Math.max(1, Math.round(safeW * dpr));
  const bh = Math.max(1, Math.round(safeH * dpr));
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !def || !st || atlas.status !== "ready" || !atlas.img) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const cellNatW = atlas.img.naturalWidth / def.cols;
    const cellNatH = atlas.img.naturalHeight / def.rows;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, bw, bh);
    ctx.drawImage(atlas.img, frame * cellNatW, st.row * cellNatH, cellNatW, cellNatH, 0, 0, bw, bh);
  }, [atlas.status, atlas.img, def, st, frame, bw, bh]);
  if (!def || !st) return null;
  if (atlas.status === "failed" && fallbackImg) {
    return (
      <span aria-hidden className="relative block overflow-hidden" style={{ width: safeW, height: safeH }}>
        <img src={fallbackImg} alt="" draggable={false} className="block h-full w-full object-contain" />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className="relative block overflow-hidden"
      style={{ width: safeW, height: safeH }}
    >
      <canvas
        ref={canvasRef}
        width={bw}
        height={bh}
        className="block [image-rendering:pixelated]"
        style={{ width: safeW, height: safeH }}
      />
    </span>
  );
}

// The companions' sprite player: same single-cell canvas blitting as
// PixelSprite, on their own smaller square atlases (32x32 cells).
function CompanionSprite({
  spriteId,
  img,
  state,
  cell,
  paused,
}: {
  spriteId: string;
  img: string;
  state: string;
  cell: number; // square cell size in CSS px, already device-snapped
  paused?: boolean; // hold the current frame (album cards scrolled off-screen)
}) {
  const def = COMPANION_ATLASES[spriteId];
  const st = def?.states[state] ?? def?.states.idle;
  const frame = useSpriteFrame(state, spriteId, st, 1, paused);
  const atlas = useAtlasImage(img);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const safe = Number.isFinite(cell) && cell > 0 ? Math.max(cell, MIN_CELL_W) : 32;
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const b = Math.max(1, Math.round(safe * dpr));
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !def || !st || atlas.status !== "ready" || !atlas.img) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const cellNatW = atlas.img.naturalWidth / def.cols;
    const cellNatH = atlas.img.naturalHeight / def.rows;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, b, b);
    ctx.drawImage(atlas.img, frame * cellNatW, st.row * cellNatH, cellNatW, cellNatH, 0, 0, b, b);
  }, [atlas.status, atlas.img, def, st, frame, b]);
  if (!def || !st) return null;
  return (
    <span aria-hidden className="relative block overflow-hidden" style={{ width: safe, height: safe }}>
      <canvas
        ref={canvasRef}
        width={b}
        height={b}
        className="block [image-rendering:pixelated]"
        style={{ width: safe, height: safe }}
      />
    </span>
  );
}

// Which pixel-atlas state a resident shows right now. Movement wins over
// event acting, event acting wins over mood/energy resting faces.
function pixelStateFor(
  r: Resident,
  opts: {
    sleeping: boolean;
    moving: boolean;
    facing: number;
    eventKind: string | null;
    eventTitle?: string; // completion entries （完成！) cheer instead of working
    isParticipant: boolean;
    isSpeaker: boolean;
    idx: number;
    fxPose?: string; // touch-gesture pose override (surprised/happy/dizzy…)
    groundSleep?: boolean; // sleeping outdoors on a ground blanket (no futon/deck yet)
    reading?: boolean; // lost in a book / manga (judged gift effect)
    collapsed?: boolean; // down with exhaustion （気絶）: the dedicated faint pose, never the sleep rows
    crying?: boolean; // mid big-cry （大泣き）: sitting down sobbing, tears streaming
  },
): string {
  if (opts.collapsed) return "faint";
  if (opts.crying) return "cry";
  if (opts.sleeping) return opts.groundSleep ? "sleepGround" : "sleep";
  if (opts.fxPose) return opts.fxPose;
  if (opts.moving) return opts.facing < 0 ? "runL" : "runR";
  if (opts.reading) return "read";
  if (opts.eventKind && opts.isParticipant) {
    switch (opts.eventKind) {
      case "cooking":
        return "cooking"; // frying pan in hand at the kitchen / campfire
      case "party":
        return "frolic"; // はしゃぐ: both hands up, little jumps
      case "fight":
        return "angry";
      case "reconcile":
        return opts.idx % 2 === 0 ? "sorry" : "happy"; // one side bows （ごめんね), the other warms
      case "fishing":
        return "fishing"; // rod held out over the water
      case "building":
        // A completion entry is a cheer, not work: はしゃぐ.
        return opts.eventTitle?.includes("完成") ? "frolic" : "build";
      case "remodel":
        return "frolic"; // 模様替えの完成お祝い
      case "snowman":
      case "tower":
        return "celebrate";
      case "farm":
        return "farm"; // watering can / hugging the harvest
      // 開拓編 outings reuse the closest existing poses.
      case "logging":
      case "cave":
      case "smithing":
        return "build"; // swinging the axe / pick / hammer
      case "forage":
      case "fiber":
      case "boar":
        return "farm";
      case "preserve":
        return "cooking";
      case "relic":
        return "frolic";
      case "hut":
      case "craft":
      case "weave":
        return "build"; // tying twigs / shaping stone / spinning at the bench
      case "explore":
        return "farm";
      case "meal":
        return "happy"; // eating what was gathered, as it is
      default:
        return opts.isSpeaker ? "speak" : "listen";
    }
  }
  // A night-owl's resting face is wide awake, not sleepy. A resident
  // startled awake by a big event gets the dedicated びっくり pose
  // (wide eyes + "!"), not the night-owl face.
  if (r.state === "startled") return "startled";
  if (r.state === "nightowl") return "owl";
  if (r.cold) return "sneeze";
  if (r.energy < 30) return "sleepy";
  if (r.mood < 35) return "sulk";
  if (r.mood >= 80) return "happy";
  return "idle";
}

// ------------------------------------------------------------ the garden

function Garden({
  world,
  selected,
  onSelect,
  onTouch,
  touchLine,
  onTendFarm,
  farmLine,
  onPickLostItem,
  lostLine,
  onTowerForm,
  onTowerCollapse,
  onBuildCheer,
  onEnterTent,
  bubblesVisible,
  hiddenIds,
  photoSceneRef,
  giftPoses,
  tantrumFx,
}: {
  world: World;
  giftPoses: { list: { id: string; pose: string }[]; key: number; dur?: number } | null;
  // A sulk tantrum reported by the touch action: this resident is
  // about to blow off steam (stomp = flail on the spot, rampage =
  // tear around the garden). Only the scene holding them plays it.
  tantrumFx: { id: string; kind: "stomp" | "rampage"; key: number } | null;
  selected: string;
  onSelect: (id: string) => void;
  onTouch: (id: string, kind: TouchKind, nearId?: string) => void;
  touchLine: { speaker: string; text: string; key: number } | null;
  onTendFarm: (plotId: number) => void;
  farmLine: { text: string; key: number } | null;
  onPickLostItem: () => void;
  lostLine: { text: string; key: number } | null;
  onTowerForm: (memberIds: string[]) => void;
  onTowerCollapse: (memberIds: string[]) => void;
  onBuildCheer: () => void;
  // Tapping the painted tent opens the tent interior scene (the same
  // destination as the ⛺ view-switch button).
  onEnterTent: () => void;
  bubblesVisible: boolean;
  // Photo mode: the scene currently on screen, reported up every
  // render so the App's photo button can file exactly this frame.
  photoSceneRef: MutableRefObject<SceneSnapshot | null>;
  // Residents currently indoors are not rendered in the garden at all
  // (they live in the IndoorScene); their simulation state is untouched.
  hiddenIds: string[];
}) {
  const phase = world.phase;
  const night = phase === "night";
  const evening = phase === "evening";
  const weatherRef = useRef(world.weather);
  weatherRef.current = world.weather;
  const stage = world.build?.stage ?? 0;
  // Facility gating by key (works for the garden and every frontier
  // land alike — see SPOT_NEED), and this land's default layout.
  const unlocked = world.build.unlocked;
  const has = (key: string) => unlocked.includes(key);
  const frontier = world.kaitaku.active;
  const LAND = frontier ? frontierLayout(world.kaitaku.variant) : GARDEN_LAYOUT;
  const unlockedRef = useRef(unlocked);
  unlockedRef.current = unlocked;
  // Water routing: the keep-out applies while the water stands and no
  // bridge crosses it (the garden's pond from stage 5, the frontier's
  // river from day one until the log bridge).
  const waterRef = useRef(false);
  waterRef.current = has("pond");
  const routeWaterRef = useRef(false);
  routeWaterRef.current = has("pond") && !has("bridge");
  // ---- painting-anchored layout ------------------------------------
  // The painting actually on screen is the newest adopted generated
  // painting at or below the current stage (see the backdrop pick
  // below). Generated compositions place the facilities freely — in
  // the current stage-6 painting the farm beds sit at the upper left,
  // not at the built-in paintings' lower-left — so when that painting
  // has measured anchors (world.build.bgAnchors, taken at adoption
  // time), every chip, tap target, wander spot and the pond keep-out
  // follows the anchors. Without anchors the built-in layout applies.
  const displayedBgStage = ((): number | null => {
    // (Stage 0 has a generated painting only on a frontier land — the
    // garden's bare ground is a built-in picture.)
    for (let s = stage; s >= 0; s--) {
      if (world.build.bgUrls[String(s)]) return s;
    }
    return null;
  })();
  const anchors = displayedBgStage != null ? world.build.bgAnchors[String(displayedBgStage)] ?? null : null;
  const SP: Record<string, { x: number; y: number; label: string }> = anchors
    ? {
        ...LAND.spots,
        ...Object.fromEntries(
          Object.entries(anchors.spots).map(([k, v]) => [
            k,
            { x: v.x, y: v.y, label: LAND.spots[k]?.label ?? k },
          ]),
        ),
      }
    : LAND.spots;
  const pondE = anchors?.pond ?? LAND.water;
  // An anchors record measured for an earlier stage's painting (still
  // on screen while the newest stage's painting is pending) has no
  // farm yet — fall back to the built-in beds rather than no chips.
  const farmPlotsE = anchors && anchors.farmPlots.length > 0 ? anchors.farmPlots : LAND.farmPlots;
  const plantedE =
    anchors?.planted ??
    (anchors?.spots.farm
      ? { x: anchors.spots.farm.x + 6, y: anchors.spots.farm.y + 4 }
      : { x: 41, y: 86 });
  const tentSpotsE = anchors && anchors.tentSpots.length >= 3 ? anchors.tentSpots : LAND.tentSpots;
  const hideSpotsE = anchors && anchors.hideSpots.length > 0 ? anchors.hideSpots : LAND.hideSpots;
  const tentTapE = anchors?.tentTap ?? LAND.tentTap;
  // Long-lived timers / glide drivers read the layout through this
  // ref so a painting swap mid-session re-anchors them too.
  const layoutRef = useRef({ SP, pond: pondE });
  layoutRef.current = { SP, pond: pondE };
  // Live bond / nap snapshots for the wander timers (which outlive any
  // single render): devoted residents drift toward the garden's front,
  // and napping residents don't stroll at all.
  const bondRef = useRef<Record<string, number>>({});
  bondRef.current = Object.fromEntries(world.residents.map((r) => [r.id, r.bond]));
  const nappingRef = useRef<string[]>([]);
  nappingRef.current = world.napping;
  // Collapsed （気絶） residents lie where they fell: no strolling.
  const collapsedRef = useRef<string[]>([]);
  collapsedRef.current = world.collapsed.map((c) => c.id);
  const cryingRef = useRef<string[]>([]);
  cryingRef.current = world.crying.map((c) => c.id);
  // Full collapse entries (who carries whom, to which spot) for the
  // carry choreography below, readable from its long-lived timers.
  const collapsedListRef = useRef(world.collapsed);
  collapsedListRef.current = world.collapsed;
  // Who is carrying something smelly today (and who doesn't mind):
  // everyone else keeps a little distance when picking a spot.
  const smellyRef = useRef<{ id: string; fans: string[] } | null>(null);
  smellyRef.current = world.giftFx.smelly
    ? { id: world.giftFx.smelly.id, fans: world.giftFx.smelly.fans }
    : null;
  const currentProject = stage < LAND.projects.length ? LAND.projects[stage] : undefined;

  // Measured garden size + devicePixelRatio, for device-pixel snapping of
  // sprite sizes and positions (see PixelSprite). Until the first measure
  // lands, sprites fall back to the old percentage layout for one frame.
  const gardenRef = useRef<HTMLElement | null>(null);
  const [gardenSize, setGardenSize] = useState({ w: 0, h: 0, dpr: 1 });
  useEffect(() => {
    const el = gardenRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setGardenSize({ w: rect.width, h: rect.height, dpr: window.devicePixelRatio || 1 });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const measured = gardenSize.w > 0;

  // Farm chips are small pills pinned to the measured beds, but some
  // paintings till their beds close together — closer than a pill.
  // After each render, measure the pills and nudge any that would
  // overlap the one above it straight down by the smallest amount
  // that clears it (anchors stay put; only the pill's paint position
  // shifts, and the button's tap area moves with it).
  const chipElRefs = useRef(new Map<string, HTMLElement>());
  const [chipDy, setChipDy] = useState<Record<string, number>>({});
  const setChipRef = (key: string) => (el: HTMLElement | null) => {
    if (el) chipElRefs.current.set(key, el);
    else chipElRefs.current.delete(key);
  };
  useLayoutEffect(() => {
    const garden = gardenRef.current;
    if (!garden) return;
    const gr = garden.getBoundingClientRect();
    if (gr.width === 0 || gr.height === 0) return;
    type ChipBox = { key: string; top: number; left: number; right: number; h: number };
    const items: ChipBox[] = [];
    chipElRefs.current.forEach((el, key) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0) return;
      const dy = chipDy[key] ?? 0;
      items.push({
        key,
        top: r.top - dy - gr.top,
        left: r.left - gr.left,
        right: r.right - gr.left,
        h: r.height,
      });
    });
    if (items.length === 0) return;
    items.sort((a, b) => a.top - b.top || a.left - b.left);
    const placed: ChipBox[] = [];
    const next: Record<string, number> = {};
    for (const it of items) {
      let dy = 0;
      for (const p of placed) {
        const pBottom = p.top + (next[p.key] ?? 0) + p.h;
        if (it.left < p.right - 4 && p.left < it.right - 4) {
          dy = Math.max(dy, pBottom + 2 - it.top);
        }
      }
      dy = Math.min(dy, Math.max(0, gr.height - 2 - (it.top + it.h)));
      next[it.key] = dy;
      placed.push(it);
    }
    setChipDy((prev) => {
      const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
      for (const k of keys) {
        if (Math.abs((prev[k] ?? 0) - (next[k] ?? 0)) > 0.5) return next;
      }
      return prev;
    });
  });
  const dpr = gardenSize.dpr;
  const snapPx = (v: number) => Math.round(v * dpr) / dpr;
  // One shared cell size for all residents: the standing target width
  // (~9.5% of the garden) rounded so each logical pixel is a whole number
  // of device pixels. Sleeping residents use the same cell — the lying
  // pose lives inside the same 48x64 cell.
  const cellScale = Math.max(1, Math.round(((gardenSize.w * 0.095) * dpr) / 48));
  const cellW = (cellScale * 48) / dpr;
  const cellH = (cellScale * 64) / dpr;

  // Latest speakable event drives bubbles + gathering spots.
  const latest = world.log.find((e) => e.lines.some((l) => l.speaker !== "sensei"));
  const latestAge = latest ? Date.now() - new Date(latest.created_at).getTime() : Infinity;
  const liveEvent = latest && latestAge < 4 * 60_000 ? latest : undefined;

  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((v) => v + 1), 4200);
    return () => clearInterval(t);
  }, []);

  // ---- direct-touch state (see the gesture engine below) ----
  // A touch bubble overrides the event bubble on that resident while it
  // lasts; fx holds the per-resident effect offsets/poses.
  const [touchBubble, setTouchBubble] = useState<{ id: string; text: string; key: number } | null>(null);
  const touchBubbleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showTouchBubble = (id: string, text: string) => {
    if (touchBubbleTimer.current) clearTimeout(touchBubbleTimer.current);
    setTouchBubble({ id, text, key: Date.now() });
    touchBubbleTimer.current = setTimeout(() => setTouchBubble(null), 4200);
  };
  const [fx, setFx] = useState<Record<string, FxState>>({});
  const fxRef = useRef<Record<string, FxState>>({});
  fxRef.current = fx;
  // Who is currently pinched up in the air (rendered at the pointer).
  const [held, setHeld] = useState<{ id: string; x: number; y: number } | null>(null);
  const heldRef = useRef<{ id: string; x: number; y: number } | null>(null);
  heldRef.current = held;
  // Post-swing dizziness per resident (until-timestamp), and how much
  // petting has already shortened it.
  const dizzyUntilRef = useRef<Record<string, number>>({});
  const dizzyPettedRef = useRef<Record<string, boolean>>({});
  // Sulk tantrums （大暴れ）: while a rampage runs, its resident tears
  // around the garden at dash speed (glideSegMs reads the until-time),
  // the wander scheduler leaves them alone, and a timer keeps throwing
  // fresh dash targets at them until the fit burns itself out.
  const rampageUntilRef = useRef<Record<string, number>>({});
  const rampageTimersRef = useRef<Record<string, ReturnType<typeof setInterval>>>({});
  const rampageStopRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  useEffect(
    () => () => {
      Object.values(rampageTimersRef.current).forEach(clearInterval);
      Object.values(rampageStopRef.current).forEach(clearTimeout);
    },
    [],
  );

  // ---- towers （肩車）: riderId -> baseId. A stack lives until its
  // collapse timer fires, its base is picked up, or a member is grabbed.
  const [stacks, setStacks] = useState<Record<string, string>>({});
  const stacksRef = useRef<Record<string, string>>({});
  stacksRef.current = stacks;
  const stackTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  // かくれんぼ: hiders the user has already found in the live game.
  const [foundIds, setFoundIds] = useState<string[]>([]);
  const foundIdsRef = useRef<string[]>([]);
  foundIdsRef.current = foundIds;
  useEffect(() => {
    setFoundIds([]);
  }, [liveEvent?.id]);
  // Farm feedback line (watered / harvested), shown as a caption chip.
  const [farmNote, setFarmNote] = useState<string | null>(null);
  const farmNoteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!farmLine) return;
    setFarmNote(farmLine.text);
    if (farmNoteTimer.current) clearTimeout(farmNoteTimer.current);
    farmNoteTimer.current = setTimeout(() => setFarmNote(null), 5000);
  }, [farmLine]);
  const showFarmNote = (text: string) => {
    setFarmNote(text);
    if (farmNoteTimer.current) clearTimeout(farmNoteTimer.current);
    farmNoteTimer.current = setTimeout(() => setFarmNote(null), 5000);
  };
  const [lostNote, setLostNote] = useState<string | null>(null);
  const lostNoteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!lostLine) return;
    setLostNote(lostLine.text);
    if (lostNoteTimer.current) clearTimeout(lostNoteTimer.current);
    lostNoteTimer.current = setTimeout(() => setLostNote(null), 5000);
  }, [lostLine]);

  // Bubble line: a fresh touch reaction wins; otherwise cycle through
  // the live event's resident lines.
  const bubble = useMemo(() => {
    if (!liveEvent) return null;
    const lines = liveEvent.lines.filter((l) => l.speaker !== "sensei");
    if (lines.length === 0) return null;
    return lines[tick % lines.length] ?? null;
  }, [liveEvent, tick]);

  // Wander positions: each resident strolls spot to spot on its own timer.
  // The rendered position glides via the stepped JS driver at a constant
  // stroll speed (see glideSegMs); the walk cycle in the sprite atlas
  // plays exactly while that glide runs.
  const [positions, setPositions] = useState<Record<string, { x: number; y: number; key: string }>>(() => {
    // Opening layout already reflects なつき度: the two most devoted
    // residents start at the front of the garden (the gate, the flower
    // beds — close to the viewer); everyone else takes the usual
    // scattered spots.
    const byBond = [...world.residents].sort((a, b) => b.bond - a.bond).map((r) => r.id);
    const frontKeys = ["gate", "flowers"];
    return Object.fromEntries(
      IDS.map((id, i) => {
        const rank = byBond.indexOf(id);
        const key =
          rank >= 0 && rank < frontKeys.length
            ? (frontKeys[rank] as string)
            : (["tree", "meadow", "flowers", "gate", "meadow"][i % 5] as string);
        const s = SP[key] as { x: number; y: number };
        return [id, { x: s.x, y: s.y, key }];
      }),
    );
  });
  const positionsRef = useRef(positions);
  positionsRef.current = positions;

  // ---- carry choreography （運ぶ様子）: when a collapse with a
  // rescuer newly appears in world.collapsed, the garden stages the
  // carry instead of teleporting the fallen resident to their bed:
  // the rescuer walks over, lifts the fallen one (faint pose) onto
  // their shoulders — the tower （肩車） attachment, NOT an
  // independent glide: the fallen one is re-pinned to the rescuer's
  // rendered position every frame, one tower level up, so the pair
  // moves as one body — walks to the shelter spot, and the rescuer
  // sets them down there. Scenes are
  // keyed by the fallen resident; a key is choreographed at most
  // once per collapse entry, and entries already down when the
  // garden opened are seeded as seen (no replay of old news).
  type CarryScene = {
    downId: string;
    carrierId: string;
    spot: string; // SleepSpot the pair is heading to (from the server entry)
    fall: { x: number; y: number }; // where the resident fell (% space)
    phase: "wait" | "approach" | "carry" | "settle";
    phaseAt: number;
  };
  const [carryScenes, setCarryScenes] = useState<CarryScene[]>([]);
  const carryRef = useRef<CarryScene[]>([]);
  carryRef.current = carryScenes;
  const seenCarryRef = useRef<Set<string>>(new Set());
  const carryInitRef = useRef(false);
  // The glide driver's current anchor targets, mirrored for the
  // carry phase machine (which lives after the driver below).
  const targetPxRef = useRef<Record<string, { x: number; y: number }>>({});
  // Everyone taking part in a live carry scene (either role): the
  // wander scheduler leaves them alone, exactly like held / dizzy /
  // collapsed residents.
  const carryBusyRef = useRef<Set<string>>(new Set());
  carryBusyRef.current = new Set(carryScenes.flatMap((s) => [s.downId, s.carrierId]));
  // While a scene is live its two participants stay visible in the
  // garden even when the server already counts the fallen one as
  // inside the tent / house: the audience watches them arrive at the
  // shelter before they "go in".
  const hiddenIdsEff = hiddenIds.filter((id) => !carryBusyRef.current.has(id));

  // Mirror of who is currently gliding, readable from the wander timers:
  // a stroll only starts while fewer than two residents are on the move,
  // so the usual composition is most of the garden standing still.
  const movingRef = useRef<Record<string, boolean>>({});
  // Calm wandering: after arriving, a resident stays put for a long dwell
  // (roughly half a minute to two minutes) before strolling again, and
  // the first strolls are staggered well apart so the garden opens still.
  useEffect(() => {
    let alive = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const schedule = (id: string, delay: number) => {
      const t = setTimeout(() => {
        if (!alive) return;
        // Held up in the air, still dizzy, or riding in a tower: no
        // autonomous strolling. A tower's BASE still strolls (slowly,
        // carrying its riders along).
        if (
          heldRef.current?.id === id ||
          (dizzyUntilRef.current[id] ?? 0) > Date.now() ||
          (rampageUntilRef.current[id] ?? 0) > Date.now() ||
          stacksRef.current[id] ||
          nappingRef.current.includes(id) ||
          collapsedRef.current.includes(id) ||
          cryingRef.current.includes(id) ||
          carryBusyRef.current.has(id)
        ) {
          schedule(id, 6000 + Math.random() * 6000);
          return;
        }
        const movers = Object.values(movingRef.current).filter(Boolean).length;
        if (movers >= 2) {
          schedule(id, 9000 + Math.random() * 9000);
          return;
        }
        const cur = positionsRef.current[id];
        let options = unlockedSpotKeys(unlockedRef.current, layoutRef.current.SP).filter((k) => k !== cur?.key);
        if (options.length === 0) options = ["meadow"];
        // Rainy days: everyone drifts toward the eaves and the house.
        if (weatherRef.current === "rain" && Math.random() < 0.65) {
          const shelter = options.filter((k) => k === "house" || k === "kitchen" || k === "plaza");
          if (shelter.length > 0) options = shelter;
        }
        // なつき度 shapes the wandering itself: a devoted resident
        // keeps drifting back toward the front of the garden (gate /
        // plaza / flower beds — close to the viewer), while a distant
        // one favours the back (the big tree, the meadow).
        const bond = bondRef.current[id] ?? 50;
        const FRONT = ["gate", "plaza", "flowers", "bench", "deck", "farm"];
        const BACK = ["tree", "meadow", "treehouse", "house"];
        // くさいものを持っている子からは少し距離を取る（平気な
        // 子＝好きな子だけは今までどおり寄っていく）。
        const smelly = smellyRef.current;
        if (smelly && smelly.id !== id && !smelly.fans.includes(id)) {
          const holderPos = positionsRef.current[smelly.id];
          if (holderPos) {
            const far = options.filter((k) => {
              const s = layoutRef.current.SP[k] as { x: number; y: number } | undefined;
              if (!s) return true;
              const dx = s.x - holderPos.x;
              const dy = s.y - holderPos.y;
              return Math.sqrt(dx * dx + dy * dy) > 18;
            });
            if (far.length > 0) options = far;
          }
        }
        const weighted: string[] = [];
        for (const k of options) {
          weighted.push(k);
          if (bond >= 65 && FRONT.includes(k)) weighted.push(k, k);
          if (bond <= 35 && BACK.includes(k)) weighted.push(k, k);
        }
        const key = weighted[Math.floor(Math.random() * weighted.length)] as string;
        const s = layoutRef.current.SP[key] as { x: number; y: number };
        setPositions((prev) => ({ ...prev, [id]: { x: s.x, y: s.y, key } }));
        schedule(id, 35000 + Math.random() * 75000);
      }, delay);
      timers.push(t);
    };
    IDS.forEach((id, i) => schedule(id, 8000 + i * 11000 + Math.random() * 12000));
    return () => {
      alive = false;
      timers.forEach(clearTimeout);
    };
  }, []);

  // Start a carry scene for each newly-appeared carried collapse.
  const collapsedSig = world.collapsed.map((c) => `${c.id}>${c.carriedBy}`).join("|");
  useEffect(() => {
    const entries = collapsedListRef.current;
    if (!carryInitRef.current) {
      // First sight of the world: everything already down is old
      // news — seed it as seen so the garden never replays a carry
      // that happened before it was opened.
      for (const c of entries) seenCarryRef.current.add(`${c.id}>${c.carriedBy}`);
      carryInitRef.current = true;
      return;
    }
    setCarryScenes((prev) => {
      // Scenes whose collapse span has ended dissolve quietly.
      let next = prev.filter((s) => entries.some((c) => c.id === s.downId && c.carriedBy === s.carrierId));
      for (const c of entries) {
        if (!c.carriedBy) continue;
        const key = `${c.id}>${c.carriedBy}`;
        if (seenCarryRef.current.has(key)) continue;
        seenCarryRef.current.add(key);
        if (next.some((s) => s.downId === c.id)) continue;
        const p = positionsRef.current[c.id];
        next = [
          ...next,
          {
            downId: c.id,
            carrierId: c.carriedBy,
            spot: c.spot,
            fall: p ? { x: p.x, y: p.y } : { x: 50, y: 52 },
            phase: "wait" as const,
            phaseAt: Date.now(),
          },
        ];
      }
      return next.length === prev.length && next.every((s, i) => s === prev[i]) ? prev : next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collapsedSig]);

  // なつき度が高い子は、庭を開いたときに近くへ寄ってくる (once per mount).
  const greetedRef = useRef(false);
  useEffect(() => {
    if (greetedRef.current) return;
    greetedRef.current = true;
    const near = ["plaza", "house", "kitchen"];
    let n = 0;
    for (const r of world.residents) {
      if (r.bond >= 75 && r.state !== "asleep") {
        const key = near[n++ % near.length] as string;
        const s = SP[key];
        if (s) setPositions((prev) => ({ ...prev, [r.id]: { x: s.x, y: s.y, key } }));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Moving / facing state, derived from actual rendered-position changes so
  // event gatherings (kitchen / plaza) animate the same way as wandering.
  const [moving, setMoving] = useState<Record<string, boolean>>({});
  const [facing, setFacing] = useState<Record<string, number>>({});
  useEffect(() => {
    movingRef.current = moving;
  }, [moving]);

  // Rendered anchor positions in px, always snapped to whole device
  // pixels. Movement is driven from JS (requestAnimationFrame below),
  // never a CSS transition: a transition interpolates fractional px for
  // the whole glide, which makes pixelated dots crawl/shimmer while
  // walking and as the sprite slows to a stop.
  const [rendered, setRendered] = useState<Record<string, { x: number; y: number }>>({});
  const renderedRef = useRef(rendered);
  renderedRef.current = rendered;
  // One glide = a chain of straight segments (waypoints from the pond
  // detour routing). Each segment gets its own duration from its length
  // at the shared stroll speed, so short hops and long crossings alike
  // move at the same unhurried pace.
  const animRef = useRef<
    Record<
      string,
      {
        pts: { x: number; y: number }[];
        seg: number;
        fromX: number;
        fromY: number;
        start: number;
        dur: number;
        // A free-fall (dropped from the hand, tumbled off a tower):
        // gravity easing instead of the stroll ease, and the landing
        // effects fire from onLand the moment the fall completes.
        fall?: { onLand: () => void };
      }
    >
  >({});
  // Landing callbacks waiting for the target-change effect to build
  // the next animation as a fall (keyed by resident id). Set by the
  // drop handler / tower collapse just before the position changes,
  // so the fall runs to the real (tag-separated) target.
  const fallNextRef = useRef<Record<string, () => void>>({});
  const rafRef = useRef(0);
  // Stroll speed: crossing the whole garden width takes ~16 s. During a
  // game of tag the same driver runs ~2.5x faster (see tagFastRef).
  const tagFastRef = useRef(false);
  const glideSegMs = (distPx: number, id?: string) => {
    // A rampaging resident dashes: several times the stroll pace,
    // whatever the tag state says.
    if (id && (rampageUntilRef.current[id] ?? 0) > Date.now()) {
      return Math.max(380, Math.min(6000, (distPx / Math.max(gardenSize.w, 1)) * 16000 * 0.22));
    }
    return Math.max(tagFastRef.current ? 320 : 900, Math.min(22000, (distPx / Math.max(gardenSize.w, 1)) * 16000 * (tagFastRef.current ? 0.4 : 1)));
  };
  // Free-fall timing: a short drop lands almost at once; a fall from
  // tower height takes a beat longer, and the driver's t² easing
  // makes it arrive much faster than it started — ストン, not a
  // stroll through the air.
  const fallDurMs = (dropPx: number) =>
    Math.round(Math.max(170, Math.min(600, 105 + Math.sqrt(Math.max(0, dropPx)) * 30)));

  // おにごっこ: while a tag event is live and fresh, its participants keep
  // darting spot to spot; everyone else keeps the calm wander rules.
  const tagEventId = liveEvent?.kind === "tag" ? liveEvent.id : 0;
  useEffect(() => {
    if (!tagEventId || !liveEvent) return;
    tagFastRef.current = true;
    const parts = liveEvent.participants;
    const iv = setInterval(() => {
      const id = parts[Math.floor(Math.random() * parts.length)] as string;
      if (!id || heldRef.current?.id === id || stacksRef.current[id]) return;
      const keys = unlockedSpotKeys(unlockedRef.current, layoutRef.current.SP).filter((k) => k !== "farshore");
      const key = keys[Math.floor(Math.random() * keys.length)] as string;
      const s = layoutRef.current.SP[key] as { x: number; y: number };
      setPositions((prev) => ({ ...prev, [id]: { x: s.x, y: s.y, key } }));
    }, 2100);
    const stop = setTimeout(() => {
      tagFastRef.current = false;
    }, 75000);
    return () => {
      clearInterval(iv);
      clearTimeout(stop);
      tagFastRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tagEventId]);

  // 開拓編 outings gather at their places: the woods for logging and
  // foraging (the far bank once the bridge stands), the cave mouth for
  // a cave trip (the explorers are shown at the entrance — nobody moves
  // to another map), the smithy, the drying racks, the field.
  const gatherSpot =
    liveEvent?.kind === "building" && currentProject
      ? currentProject.spot
      : liveEvent?.kind === "cooking"
        ? has("kitchen")
          ? "kitchen"
          : has("bonfire")
            ? "bonfire"
            : "meadow"
        : liveEvent?.kind === "shelter" && liveEvent.title.includes("焚き火")
          ? has("bonfire")
            ? "bonfire"
            : "meadow"
          : liveEvent?.kind === "fishing"
          ? "pondside"
          : liveEvent?.kind === "logging"
            ? "forest"
            : liveEvent?.kind === "forage"
              ? has("bridge") && !world.kaitaku.flood ? "farshore" : "forest"
              : liveEvent?.kind === "cave"
                ? "cave"
                : liveEvent?.kind === "smithing"
                  ? has("smithy") ? "smithy" : "bench"
                  : liveEvent?.kind === "preserve"
                    ? "kitchen"
                    : liveEvent?.kind === "meal" || liveEvent?.kind === "hut"
                    ? "meadow"
                    : liveEvent?.kind === "craft" || liveEvent?.kind === "weave"
                    ? has("workbench") ? "bench" : "meadow"
                    : liveEvent?.kind === "explore"
                    ? liveEvent.title.includes("対岸")
                      ? "farshore"
                      : liveEvent.title.includes("上流")
                        ? "pondside"
                        : liveEvent.title.includes("丘")
                          ? "tree"
                          : "forest"
                    : liveEvent?.kind === "boar"
                      ? "farm"
                      : liveEvent?.kind === "party" || liveEvent?.kind === "fight" || liveEvent?.kind === "reconcile" || liveEvent?.kind === "relic"
                        ? has("path")
                          ? "plaza"
                          : "meadow"
                        : null;

  // かくれんぼ layout: participants[0] seeks from the plaza; the rest
  // hide at HIDE_SPOTS until found.
  const hideEvent = liveEvent?.kind === "hideandseek" ? liveEvent : undefined;
  const seekerId = hideEvent?.participants[0];
  const hiderIndex = (id: string) =>
    hideEvent ? hideEvent.participants.slice(1).indexOf(id) : -1;

  // Final rendered position per resident: futon when asleep, the gathering
  // spot during a live group event, otherwise their own wander position.
  const posMap: Record<string, { x: number; y: number }> = {};
  // Wet nights change where "outside" sleep happens: with no tent yet
  // (stage 0) everyone shelters under the big tree instead of lying in
  // the open meadow. (Once the house exists, wet nights have no garden
  // sleepers at all — the server moves everyone into bed.)
  const sleepSpotsForStage =
    has("deck")
      ? LAND.futon
      : has("bonfire")
        ? tentSpotsE
        : world.weather === "sunny"
          ? LAND.grassSleep
          : LAND.shelterSleep;
  // Sleep spots are dealt in affinity-chain order (see
  // sleepChainOrder): the closest pair gets neighbouring blankets, so
  // good friends tend to sleep side by side in every sleeping scene.
  const sleepSpotIndex: Record<string, number> = Object.fromEntries(
    sleepChainOrder(
      world.residents.filter((r) => r.state === "asleep" && !hiddenIdsEff.includes(r.id)).map((r) => r.id),
      world.affinities,
    ).map((id, i) => [id, i]),
  );
  world.residents.forEach((r, idx) => {
    const downEntry = world.collapsed.find((c) => c.id === r.id);
    if (downEntry && !downEntry.carriedBy) {
      // Collapsed where they stood: they lie at their own wander
      // position — falling asleep on the spot, not teleporting to a
      // sleep spot. (A carried resident falls through to the asleep
      // branch below and rests at the bed spot they were taken to.)
      const p = positions[r.id];
      posMap[r.id] = p ? { x: p.x, y: p.y } : { x: 50, y: 52 };
      return;
    }
    if (r.state === "asleep") {
      posMap[r.id] = sleepSpotsForStage[(sleepSpotIndex[r.id] ?? idx) % sleepSpotsForStage.length] as { x: number; y: number };
      return;
    }
    if (hideEvent && hideEvent.participants.includes(r.id)) {
      if (r.id === seekerId) {
        posMap[r.id] = SP.plaza as { x: number; y: number };
      } else if (!foundIds.includes(r.id)) {
        const hs = hideSpotsE[hiderIndex(r.id) % hideSpotsE.length] as { x: number; y: number };
        posMap[r.id] = { x: hs.x, y: hs.y };
      } else {
        posMap[r.id] = SP.plaza as { x: number; y: number };
      }
      return;
    }
    if (world.napping.includes(r.id)) {
      // Afternoon nap: on the futon deck once it exists, otherwise in
      // the big tree's shade. (Wet-day naps are indoors — the server
      // places those residents inside, so they never reach this map.)
      const napSpots = has("deck") ? LAND.napDeck : LAND.napTree;
      const napIdx = world.napping.indexOf(r.id);
      posMap[r.id] = napSpots[napIdx % napSpots.length] as { x: number; y: number };
      return;
    }
    // Big crying: the crier sits where they are (their own wander
    // spot — they do not stroll mid-sob), and the friend comforting
    // them stands right beside them instead of wherever the wander
    // left them.
    const comfortsCry = world.crying.find((c) => c.comforterId === r.id);
    if (comfortsCry && !hiddenIdsEff.includes(comfortsCry.id)) {
      const cp = positions[comfortsCry.id];
      if (cp) {
        posMap[r.id] = { x: Math.max(4, Math.min(96, cp.x + 6.5)), y: cp.y + 1 };
        return;
      }
    }
    if (gatherSpot && liveEvent?.participants.includes(r.id)) {
      const spot = SP[gatherSpot] as { x: number; y: number };
      // Gatherings huddle around the spot: participant order, not
      // roster order (an absent resident leaves no gap in the row),
      // a tighter step than the old 5.5%, and a shallow two-depth
      // arc — neighbours alternate slightly in front of / behind
      // each other. The depth split also lands their name tags on
      // different rows, so the tag-separation pass no longer has to
      // shove the whole group sideways just to keep the tags apart.
      const parts = liveEvent.participants;
      const pi = parts.indexOf(r.id);
      const n = parts.length;
      posMap[r.id] = {
        x: spot.x + (pi - (n - 1) / 2) * 4.6,
        y: n > 1 ? spot.y + (pi % 2 === 0 ? 2 : -5) : spot.y,
      };
      return;
    }
    const p = positions[r.id];
    posMap[r.id] = p
      ? { x: p.x + ((idx * 7) % 5) - 2, y: p.y + ((idx * 3) % 4) }
      : { x: 50, y: 52 };
  });
  // Tower riders share their base's spot (second pass, so base order in
  // the roster doesn't matter); the vertical stack offset is applied in
  // device px when anchor targets are computed below.
  for (const [rider, base] of Object.entries(stacks)) {
    if (posMap[base]) posMap[rider] = posMap[base];
  }

  // Carry scenes override both participants' places (last word, so a
  // gathering or a sleep placement never steals the pair mid-carry):
  // waiting / walking over — the fallen one lies where they fell and
  // (from "approach" on) the rescuer heads there; carrying — both
  // share the shelter spot as their target and the fallen one rides
  // the rescuer's shoulders (the anchor pass lifts them one tower
  // level, and the glide driver pins them to the rescuer's rendered
  // position every frame — no glide of their own); settling — the
  // fallen one is already set down at the spot, on the ground. The
  // destination matches where the normal asleep placement would put
  // them (their dealt sleep spot; the house spot when the bed is
  // indoors, so arriving at the door reads as being carried inside).
  const carryLift: Record<string, string> = {}; // downId -> carrierId, while riding the shoulders
  const carrySettle = new Set<string>(); // downIds already set down at the spot (settle phase)
  for (const s of carryScenes) {
    const dest =
      s.spot === "indoor"
        ? ((SP.house ?? SP.plaza) as { x: number; y: number })
        : (sleepSpotsForStage[(sleepSpotIndex[s.downId] ?? 0) % sleepSpotsForStage.length] as { x: number; y: number });
    if (s.phase === "wait") {
      posMap[s.downId] = s.fall;
    } else if (s.phase === "approach") {
      posMap[s.downId] = s.fall;
      posMap[s.carrierId] = s.fall;
    } else if (s.phase === "carry") {
      posMap[s.carrierId] = dest;
      posMap[s.downId] = dest;
      carryLift[s.downId] = s.carrierId;
    } else {
      posMap[s.carrierId] = dest;
      posMap[s.downId] = dest;
      carrySettle.add(s.downId);
    }
  }

  const posMapRef = useRef(posMap);
  posMapRef.current = posMap;

  // ---- companion follow: while a partner is visiting, it putters
  // around its resident — a new hop target beside the owner's feet
  // every dozen seconds or so, never into the pond water.
  const visitor = world.visitor;
  const [compOffset, setCompOffset] = useState<{ dx: number; dy: number }>({ dx: -8, dy: 3 });
  const [compPose, setCompPose] = useState<string | null>(null);
  const compPoseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const compOffsetRef = useRef(compOffset);
  compOffsetRef.current = compOffset;
  useEffect(() => {
    if (!visitor) return;
    const OFFSETS = [
      { dx: -8, dy: 3 }, { dx: 8, dy: 3 }, { dx: -5, dy: 6 },
      { dx: 6, dy: 7 }, { dx: 0, dy: 9 }, { dx: -11, dy: 5 }, { dx: 11, dy: 5 },
    ];
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const hop = () => {
      if (!alive) return;
      const ownerPos = posMapRef.current[visitor.ownerId];
      const cur = compOffsetRef.current;
      let next = OFFSETS[Math.floor(Math.random() * OFFSETS.length)] as { dx: number; dy: number };
      if (next.dx === cur.dx && next.dy === cur.dy) {
        next = OFFSETS[(OFFSETS.indexOf(next) + 2) % OFFSETS.length] as { dx: number; dy: number };
      }
      // Never hop into the pond: if the landing point would be on the
      // painted water, mirror the hop to the owner's other side.
      if (ownerPos && waterRef.current) {
        const lx = ownerPos.x + next.dx;
        const ly = ownerPos.y + next.dy;
        const pondNow = layoutRef.current.pond;
        const inPond = ((lx - pondNow.cx) / (pondNow.rx + 3)) ** 2 + ((ly - pondNow.cy) / (pondNow.ry + 3)) ** 2 < 1;
        if (inPond) next = { dx: -next.dx, dy: next.dy };
      }
      setCompOffset(next);
      setCompPose(next.dx >= cur.dx ? "runR" : "runL");
      if (compPoseTimer.current) clearTimeout(compPoseTimer.current);
      compPoseTimer.current = setTimeout(() => setCompPose(null), 680);
      timer = setTimeout(hop, 11000 + Math.random() * 6000);
    };
    timer = setTimeout(hop, 5000 + Math.random() * 4000);
    return () => {
      alive = false;
      clearTimeout(timer);
      if (compPoseTimer.current) clearTimeout(compPoseTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visitor?.kind, visitor?.ownerId]);

  // Anchor targets in px (device-pixel snapped), from the % positions.
  // (17px ≈ the name tag's height, keeping the old anchor geometry.)
  const anchorH = cellH + 17;
  // Tower level per rider (1 = directly on the base's head, 2 = third row).
  const stackLevel: Record<string, number> = {};
  {
    const byBase = new Map<string, string[]>();
    for (const [rider, base] of Object.entries(stacks)) {
      const arr = byBase.get(base) ?? [];
      arr.push(rider);
      byBase.set(base, arr);
    }
    for (const arr of byBase.values()) arr.forEach((rider, i) => { stackLevel[rider] = i + 1; });
  }
  // Name-tag separation for every scene (shared helper): conversation
  // pairs, event gatherings, touch landings, sleepers, tower riders —
  // any two visible tags that would stack get separated, sideways when
  // possible and by tag row when not. Sleepers and tower riders are
  // fixed (riders are tested at their lifted height, since that is
  // where their tag actually hangs); everyone else can be nudged.
  // Unfound hiders render no tag and stay out of the pass.
  const tagRowMap: Record<string, number> = {};
  {
    const liftPct = gardenSize.h > 0 ? ((cellH * 0.82) / gardenSize.h) * 100 : 15;
    const tagItems: TagItem[] = [];
    for (const r of world.residents) {
      const p = posMap[r.id];
      if (!p || hiddenIdsEff.includes(r.id)) continue;
      const hidingNow =
        !!hideEvent && hideEvent.participants.includes(r.id) && r.id !== seekerId && !foundIds.includes(r.id);
      if (hidingNow) continue;
      const lvl = stackLevel[r.id] ?? 0;
      const suffixes = (r.state === "asleep" || r.state === "nightowl" ? 1 : 0) + (r.cold ? 1 : 0);
      tagItems.push({
        id: r.id,
        x: p.x,
        // A carried resident's tag hangs at their lifted height too.
        y: p.y - liftPct * lvl - (carryLift[r.id] ? liftPct * 0.82 : 0),
        fixed: r.state === "asleep" || lvl > 0 || world.napping.includes(r.id) || world.collapsed.some((c) => c.id === r.id) || world.crying.some((c) => c.id === r.id),
        w: gardenSize.w > 0 ? (tagWidthPx(CHAR[r.id]?.name ?? r.id, suffixes) / gardenSize.w) * 100 : 16,
        row: 0,
      });
    }
    separateTagPositions(tagItems, gardenSize.h > 0 ? (24 / gardenSize.h) * 100 : 9);
    for (const it of tagItems) {
      if (it.row > 0) tagRowMap[it.id] = it.row;
      if (it.fixed) continue;
      const p = posMap[it.id];
      if (p && p.x !== it.x) posMap[it.id] = { x: it.x, y: p.y };
    }
    // Sprites standing at the very bottom of the garden (farm row) hang
    // their tag into the phase-caption chip at bottom-left; lift those
    // tags one row so both stay readable.
    for (const r of world.residents) {
      const p = posMap[r.id];
      if (p && p.y >= 84 && (tagRowMap[r.id] ?? 0) < 1) tagRowMap[r.id] = 1;
    }
  }
  const targetPx: Record<string, { x: number; y: number }> = {};
  if (measured) {
    world.residents.forEach((r) => {
      const p = posMap[r.id];
      if (!p) return;
      const lvl = stackLevel[r.id] ?? 0;
      // A resident being carried rides on the rescuer's shoulders
      // （肩車）: exactly a tower rider's anchor — same x as the
      // carrier, one stack level (82% of a sprite height) up,
      // whole-device-px snapped. This target only settles the pair
      // when no glide is running; while the rescuer walks, the
      // glide driver's pin pass locks the rider to the rescuer's
      // rendered position every frame instead.
      const carrierId = carryLift[r.id];
      targetPx[r.id] = {
        x: snapPx((p.x / 100) * gardenSize.w - cellW / 2),
        // Each tower level lifts the rider by ~82% of a sprite height,
        // snapped like everything else.
        y: snapPx((p.y / 100) * gardenSize.h - anchorH * 0.92 - lvl * cellH * 0.82 - (carrierId ? cellH * 0.82 : 0)),
      };
    });
  }
  targetPxRef.current = targetPx;

  // Photo mode: report the frame currently on screen (visible
  // residents at their composed positions, plus the companion when
  // it is here) so the photo button files exactly this scene.
  {
    const figures: SceneFigure[] = [];
    world.residents.forEach((r, idx) => {
      if (hiddenIdsEff.includes(r.id)) return;
      const p = posMap[r.id];
      if (!p) return;
      figures.push({
        id: r.id,
        x: p.x,
        y: p.y,
        state: pixelStateFor(r, {
          sleeping: r.state === "asleep" || world.napping.includes(r.id),
          collapsed: world.collapsed.some((c) => c.id === r.id),
          crying: world.crying.some((c) => c.id === r.id),
          moving: false,
          facing: 1,
          eventKind: liveEvent && liveEvent.participants.includes(r.id) ? liveEvent.kind : null,
          eventTitle: liveEvent?.title,
          isParticipant: !!liveEvent?.participants.includes(r.id),
          isSpeaker: false,
          idx,
          groundSleep: !has("deck"),
          reading: world.giftFx.reading.includes(r.id),
        }),
      });
    });
    if (visitor) {
      const op = posMap[visitor.ownerId];
      const meta = COMPANION_META[visitor.kind];
      if (op && meta && !hiddenIdsEff.includes(visitor.ownerId)) {
        figures.push({
          id: meta.spriteId,
          x: Math.max(2, Math.min(98, op.x + compOffset.dx)),
          y: Math.max(4, Math.min(97, op.y + compOffset.dy)),
          state: "idle",
        });
      }
    }
    photoSceneRef.current = { view: "garden", figures };
  }

  // Stepped glide driver: every frame's position is snapped to a whole
  // device pixel before it is rendered, so the dots stay phase-aligned
  // for the entire walk — including the slow ease-out at arrival.
  const startGlides = () => {
    if (rafRef.current) return;
    const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const step = () => {
      rafRef.current = 0;
      const anims = animRef.current;
      let anyActive = false;
      const next = { ...renderedRef.current };
      for (const id of Object.keys(anims)) {
        const a = anims[id];
        if (!a) continue;
        const dest = a.pts[a.seg];
        if (!dest) {
          delete anims[id];
          continue;
        }
        // Progress from performance.now() only, clamped to [0, 1]: the
        // rAF callback timestamp and performance.now() can diverge in
        // virtual-time environments, and an unclamped negative t makes
        // the easing explode and flings the sprite off-screen.
        const t = Math.max(0, Math.min(1, (performance.now() - a.start) / a.dur));
        // Falls accelerate (t² — slow at the hand, fast at the
        // ground); strolls keep the gentle ease-in-out.
        const e = a.fall ? t * t : easeInOut(t);
        next[id] = {
          x: snapPx(a.fromX + (dest.x - a.fromX) * e),
          y: snapPx(a.fromY + (dest.y - a.fromY) * e),
        };
        if (t < 1) {
          anyActive = true;
        } else if (a.seg + 1 < a.pts.length) {
          // Arrived at a waypoint: chain straight into the next segment.
          const nd = a.pts[a.seg + 1] as { x: number; y: number };
          a.fromX = dest.x;
          a.fromY = dest.y;
          a.seg += 1;
          a.start = performance.now();
          a.dur = glideSegMs(Math.hypot(nd.x - dest.x, nd.y - dest.y), id);
          if (Math.abs(nd.x - dest.x) > dpr) {
            setFacing((f) => ({ ...f, [id]: nd.x < dest.x ? -1 : 1 }));
          }
          anyActive = true;
        } else {
          next[id] = { x: dest.x, y: dest.y };
          const onLand = a.fall?.onLand;
          delete anims[id];
          setMoving((m) => (m[id] ? { ...m, [id]: false } : m));
          // The fall has landed: crash effects (dust, squash, the
          // ガシャーン pop, the impact stagger) fire now, on the
          // ground, not back when the hand let go.
          if (onLand) onLand();
        }
      }
      // Shoulder-carry pin （肩車）: a carried resident runs no glide
      // of its own — every frame it is re-pinned to its carrier's
      // freshly computed position, one tower level up, exactly like
      // a tower rider locked to its base. The pair therefore moves
      // as one body; the fallen one can never drift or slide along
      // on an independent easing curve of its own.
      for (const s of carryRef.current) {
        if (s.phase !== "carry") continue;
        const c = next[s.carrierId] ?? renderedRef.current[s.carrierId];
        if (!c) continue;
        next[s.downId] = { x: c.x, y: snapPx(c.y - cellH * 0.82) };
      }
      // Positions are snapped to whole device pixels, so most frames of a
      // slow glide land on the same values: skip the re-render then.
      const prevRendered = renderedRef.current;
      const nextIds = Object.keys(next);
      const changed =
        nextIds.length !== Object.keys(prevRendered).length ||
        nextIds.some((id) => {
          const p = prevRendered[id];
          const n = next[id];
          return !p || !n || p.x !== n.x || p.y !== n.y;
        });
      if (changed) {
        renderedRef.current = next;
        setRendered(next);
      }
      if (anyActive) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  };

  // Whenever a target actually changes, start (or retarget) that
  // resident's glide and play the walk cycle for its duration. A target
  // shift under 2 device px is ignored while idle (arrival hysteresis),
  // so a settled sprite never re-triggers a micro-move.
  const sizeKey = `${gardenSize.w}x${gardenSize.h}`;
  const prevSizeKeyRef = useRef("");
  const targetSignature = measured
    ? world.residents.map((r) => `${r.id}:${targetPx[r.id]?.x},${targetPx[r.id]?.y}`).join("|") + `@${sizeKey}`
    : "";
  useEffect(() => {
    if (!measured) return;
    const sizeChanged = prevSizeKeyRef.current !== sizeKey;
    prevSizeKeyRef.current = sizeKey;
    const jumps: Record<string, { x: number; y: number }> = {};
    let needsGlide = false;
    for (const r of world.residents) {
      const tgt = targetPx[r.id];
      if (!tgt) continue;
      // Pinched up: the pointer owns this resident's position; cancel any
      // glide so the sprite never fights the hand.
      if (heldRef.current?.id === r.id) {
        delete animRef.current[r.id];
        if (movingRef.current[r.id]) setMoving((m) => ({ ...m, [r.id]: false }));
        continue;
      }
      // Shoulder-carried （肩車）: never start a glide for the fallen
      // one — the driver's pin pass locks it to the carrier every
      // frame. Here it only snaps onto the shoulders (the pickup
      // moment), from the carrier's current rendered position.
      const pinCarrier = carryLift[r.id];
      if (pinCarrier) {
        delete animRef.current[r.id];
        const c = renderedRef.current[pinCarrier];
        if (c) jumps[r.id] = { x: c.x, y: snapPx(c.y - cellH * 0.82) };
        if (movingRef.current[r.id]) setMoving((m) => ({ ...m, [r.id]: false }));
        continue;
      }
      // Settle phase: the fallen one has just been set down at the
      // spot — place them on the ground exactly, never glide them
      // down off the carrier's shoulders.
      if (carrySettle.has(r.id)) {
        delete animRef.current[r.id];
        jumps[r.id] = tgt;
        if (movingRef.current[r.id]) setMoving((m) => ({ ...m, [r.id]: false }));
        continue;
      }
      const cur = renderedRef.current[r.id];
      if (!cur || sizeChanged) {
        jumps[r.id] = tgt;
        delete animRef.current[r.id];
        continue;
      }
      const active = animRef.current[r.id];
      const activeDest = active?.pts[active.pts.length - 1];
      if (active && activeDest && activeDest.x === tgt.x && activeDest.y === tgt.y) continue;
      const dx = tgt.x - cur.x;
      const dy = tgt.y - cur.y;
      const distPx = Math.hypot(dx, dy);
      if (!active && distPx < 2 * dpr) {
        jumps[r.id] = tgt; // settle exactly, without a walk cycle
        continue;
      }
      // Route in feet/percent space: while the pond exists and the
      // bridge doesn't, a crossing that would cut over the water
      // detours along the shore instead (see routeAroundPond). Before
      // the pond is dug there is nothing to avoid, and once the bridge
      // is built residents simply walk across it.
      const fromPct = {
        x: ((cur.x + cellW / 2) / Math.max(gardenSize.w, 1)) * 100,
        y: ((cur.y + anchorH * 0.92) / Math.max(gardenSize.h, 1)) * 100,
      };
      const toPct = {
        x: ((tgt.x + cellW / 2) / Math.max(gardenSize.w, 1)) * 100,
        y: ((tgt.y + anchorH * 0.92) / Math.max(gardenSize.h, 1)) * 100,
      };
      const route =
        routeWaterRef.current ? routeAroundPond(fromPct, toPct, layoutRef.current.pond) : [toPct];
      const pts = route.map((p, i) =>
        i === route.length - 1
          ? tgt
          : {
              x: snapPx((p.x / 100) * gardenSize.w - cellW / 2),
              y: snapPx((p.y / 100) * gardenSize.h - anchorH * 0.92),
            },
      );
      const first = pts[0];
      if (!first) continue;
      // A fall was armed for this resident (dropped / tower tumble):
      // the new animation is a straight free-fall to the final target
      // — no pond detour, no walk cycle, gravity timing.
      const fallLand = fallNextRef.current[r.id];
      if (fallLand) {
        delete fallNextRef.current[r.id];
        if (movingRef.current[r.id]) setMoving((m) => ({ ...m, [r.id]: false }));
        animRef.current[r.id] = {
          pts: [tgt],
          seg: 0,
          fromX: cur.x,
          fromY: cur.y,
          start: performance.now(),
          dur: fallDurMs(tgt.y - cur.y),
          fall: { onLand: fallLand },
        };
        needsGlide = true;
        continue;
      }
      if (Math.abs(first.x - cur.x) > dpr) {
        setFacing((f) => ({ ...f, [r.id]: first.x < cur.x ? -1 : 1 }));
      }
      setMoving((m) => ({ ...m, [r.id]: true }));
      animRef.current[r.id] = {
        pts,
        seg: 0,
        fromX: cur.x,
        fromY: cur.y,
        start: performance.now(),
        dur: glideSegMs(Math.hypot(first.x - cur.x, first.y - cur.y), r.id),
      };
      needsGlide = true;
    }
    if (Object.keys(jumps).length > 0) {
      setRendered((prev) => ({ ...prev, ...jumps }));
    }
    if (needsGlide) startGlides();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetSignature]);

  // Stop the glide loop on unmount.
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
  }, []);

  // Advance the carry scenes: wait for a calm moment (the usual
  // fewer-than-two-movers rule, and one carry per rescuer at a time),
  // then walk over, then carry together, then a short settle while
  // the rescuer tucks the fallen one in. Arrival is read off the
  // glide driver's own targets, with generous timeouts so a scene
  // can never wedge (a held sprite, a view change, a span expiring).
  useEffect(() => {
    const iv = setInterval(() => {
      const scenes = carryRef.current;
      if (scenes.length === 0) return;
      const now = Date.now();
      let changed = false;
      const next: CarryScene[] = [];
      for (const s of scenes) {
        const age = now - s.phaseAt;
        if (age > 120_000) {
          changed = true;
          continue; // wedged scene: dissolve, the diary already told it
        }
        if (s.phase === "wait") {
          const carrierBusy = scenes.some(
            (o) => o !== s && o.carrierId === s.carrierId && o.phase !== "wait",
          );
          const movers = Object.entries(movingRef.current).filter(
            ([id, m]) => m && id !== s.carrierId && id !== s.downId,
          ).length;
          if (!carrierBusy && movers < 2) {
            next.push({ ...s, phase: "approach", phaseAt: now });
            changed = true;
          } else {
            next.push(s);
          }
          continue;
        }
        if (s.phase === "approach" || s.phase === "carry") {
          const rp = renderedRef.current[s.carrierId];
          const tp = targetPxRef.current[s.carrierId];
          const arrived = !!rp && !!tp && Math.hypot(rp.x - tp.x, rp.y - tp.y) <= 3 * dpr;
          if (arrived || age > 45_000) {
            next.push({ ...s, phase: s.phase === "approach" ? "carry" : "settle", phaseAt: now });
            changed = true;
          } else {
            next.push(s);
          }
          continue;
        }
        // settle: a breath at the bedside, then the scene hands the
        // fallen resident back to the normal asleep placement.
        if (age > 2000) {
          changed = true;
          continue;
        }
        next.push(s);
      }
      if (changed) setCarryScenes(next);
    }, 600);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ------------------------------------------------------ touch gestures
  // One pointer state machine for the whole garden. While a pointer is
  // down on a resident, the mode resolves with this priority:
  //   travel >= 46% of sprite height ......... LIFT (pinch up & carry)
  //   head zone + small horizontal reversals . PET （頭をなでなで)
  //   body zone + rapid small reversals ...... TICKLE
  //   held still for 600 ms .................. HUG (then drag = lift)
  // On release:
  //   fast upward flick (vertical-dominant) .. JUMP
  //   quick small tap ........................ POKE (spam -> ANGRY)
  //   after LIFT ............................. land: snap to walkable
  //     ground, gentle vs hard by drop height, pair talk when placed
  //     next to an awake, steady resident.
  // Sleeping residents can be picked up and carried still asleep, and
  // even swung — but the wake only lands with the landing: a sleeper
  // swung dizzy wakes startled into the dizziness when set down.
  // Gentle touches never wake anyone, and a collapsed resident is
  // never lifted at all (unconscious, not asleep).
  const worldRef = useRef(world);
  worldRef.current = world;
  const onTouchRef = useRef(onTouch);
  onTouchRef.current = onTouch;
  const callTouch = (id: string, kind: TouchKind, nearId?: string) =>
    onTouchRef.current(id, kind, nearId);
  const residentOf = (id: string) => worldRef.current.residents.find((r) => r.id === id);
  const isSleepingId = (id: string) =>
    residentOf(id)?.state === "asleep" || (worldRef.current.napping ?? []).includes(id);
  // Collapsed （気絶） is unconscious, not sleep: never liftable,
  // never swingable — the line the server touch handler also draws.
  const isCollapsedId = (id: string) =>
    (worldRef.current.collapsed ?? []).some((c) => c.id === id);
  const dizzyNow = (id: string) => (dizzyUntilRef.current[id] ?? 0) > Date.now();

  // A server-generated touch line arrives as the touchLine prop; show it
  // as that speaker's bubble (pair conversations use the diary bubble).
  const touchLineKeyRef = useRef(0);
  useEffect(() => {
    if (touchLine && touchLine.key !== touchLineKeyRef.current) {
      touchLineKeyRef.current = touchLine.key;
      showTouchBubble(touchLine.speaker, touchLine.text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [touchLine]);

  interface FxProg {
    kind: "hop" | "jump" | "bob" | "wiggle" | "sway" | "flail" | "petstill" | "landbounce" | "stomp";
    start: number;
    dur: number; // ms; Infinity while held / petted
    pose?: string;
    hearts?: boolean;
    dizzyStars?: boolean;
    splash?: boolean;
    dust?: boolean;
    stars?: boolean;
    crashText?: string;
    squash?: boolean;
    amp: number; // device px
  }
  const fxProgRef = useRef<Record<string, FxProg>>({});
  const fxRafRef = useRef(0);

  const runFxLoop = () => {
    if (fxRafRef.current) return;
    const step = () => {
      fxRafRef.current = 0;
      const now = performance.now();
      const next: Record<string, FxState> = {};
      let active = false;
      for (const [id, p] of Object.entries(fxProgRef.current)) {
        const t = Number.isFinite(p.dur) ? (now - p.start) / p.dur : 0;
        if (Number.isFinite(p.dur) && t >= 1) {
          delete fxProgRef.current[id];
          continue;
        }
        active = true;
        const A = p.amp;
        let dx = 0;
        let dy = 0;
        switch (p.kind) {
          case "hop":
          case "jump":
            dy = -Math.round(Math.sin(Math.min(1, t) * Math.PI) * A);
            break;
          case "landbounce":
            dy = -Math.round(Math.abs(Math.sin(Math.min(1, t) * Math.PI * 2)) * A * (1 - t));
            break;
          case "bob":
            dy = Math.round(Math.sin(now / 260) * A);
            break;
          case "wiggle":
            dx = Math.round(Math.sin(now / 55) * A);
            dy = -Math.round(Math.abs(Math.sin(now / 80)) * dpr);
            break;
          case "sway":
            dx = Math.round(Math.sin(now / 300) * A);
            break;
          case "flail":
            dy = Math.round(Math.sin(now / 90) * A);
            break;
          case "stomp":
            // 地団駄: fast little hops with a side-to-side shake —
            // the sulk-tantrum flail, played on the spot.
            dx = Math.round(Math.sin(now / 55) * A * 0.7);
            dy = -Math.round(Math.abs(Math.sin(now / 80)) * A);
            break;
          case "petstill":
            break;
        }
        next[id] = { dx, dy, pose: p.pose, hearts: p.hearts, dizzyStars: p.dizzyStars, splash: p.splash, dust: p.dust, stars: p.stars, crashText: p.crashText, squash: p.squash };
      }
      // Rounded offsets repeat across frames (and held poses never move):
      // skip the re-render when nothing changed for anyone.
      const prevFx = fxRef.current;
      const nextIds = Object.keys(next);
      const changed =
        nextIds.length !== Object.keys(prevFx).length ||
        nextIds.some((id) => {
          const p = prevFx[id];
          const n = next[id];
          return (
            !p || !n || p.dx !== n.dx || p.dy !== n.dy || p.pose !== n.pose ||
            p.hearts !== n.hearts || p.dizzyStars !== n.dizzyStars || p.splash !== n.splash ||
            p.dust !== n.dust || p.stars !== n.stars || p.crashText !== n.crashText || p.squash !== n.squash
          );
        });
      if (changed) {
        fxRef.current = next;
        setFx(next);
      }
      if (active) fxRafRef.current = requestAnimationFrame(step);
    };
    fxRafRef.current = requestAnimationFrame(step);
  };
  const startFx = (id: string, prog: Omit<FxProg, "start">) => {
    fxProgRef.current[id] = { ...prog, start: performance.now() };
    runFxLoop();
  };
  // Gift acting poses from the App (drink / read / sulk / music…):
  // hold the pose still for a few seconds when a gift lands.
  const giftPoseKeyRef = useRef(0);
  useEffect(() => {
    if (!giftPoses || giftPoses.key === giftPoseKeyRef.current) return;
    giftPoseKeyRef.current = giftPoses.key;
    for (const p of giftPoses.list) {
      startFx(p.id, { kind: "petstill", dur: giftPoses.dur ?? 3600, pose: p.pose, amp: 0 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [giftPoses]);
  // Sulk tantrums from the App: a stomp plays as a fast angry flail
  // on the spot; a rampage sends the resident tearing around the
  // garden — dash-speed glides to fresh spots for a few seconds,
  // dust puffs at their feet, and some dashes aimed right past a
  // housemate (a near-miss fly-by, never an actual collision). A
  // resident who is indoors right now is the indoor scene's show.
  const tantrumKeyRef = useRef(0);
  useEffect(() => {
    if (!tantrumFx || tantrumFx.key === tantrumKeyRef.current) return;
    tantrumKeyRef.current = tantrumFx.key;
    const id = tantrumFx.id;
    if (residentOf(id)?.location !== "outdoor") return;
    if (tantrumFx.kind === "stomp") {
      startFx(id, { kind: "stomp", dur: 2400, pose: "angry", amp: Math.round(3 * dpr) });
      return;
    }
    // Rampage: the fury snaps them out of any dizziness first.
    dizzyUntilRef.current[id] = 0;
    stopFx(id);
    rampageUntilRef.current[id] = Date.now() + 6500;
    startFx(id, { kind: "petstill", dur: 850, pose: "angry", amp: 0, crashText: "💢" });
    const dash = () => {
      if ((rampageUntilRef.current[id] ?? 0) <= Date.now()) return;
      if (heldRef.current?.id === id || collapsedRef.current.includes(id)) return;
      const cur = positionsRef.current[id];
      const options = unlockedSpotKeys(unlockedRef.current, layoutRef.current.SP).filter(
        (k) => k !== cur?.key && k !== "farshore",
      );
      if (options.length === 0) return;
      let key: string | undefined;
      // Four dashes in ten aim at a housemate's neighbourhood: the
      // closest unlocked spot to someone else, so the run reads as a
      // furious fly-by rather than a random patrol.
      if (Math.random() < 0.4) {
        const others = IDS.filter(
          (o) => o !== id && positionsRef.current[o] && !collapsedRef.current.includes(o),
        );
        const other = others[Math.floor(Math.random() * others.length)];
        const op = other ? positionsRef.current[other] : undefined;
        if (op) {
          let best = Infinity;
          for (const k of options) {
            const s = layoutRef.current.SP[k] as { x: number; y: number };
            const d = Math.hypot(s.x - op.x, s.y - op.y);
            if (d < best) {
              best = d;
              key = k;
            }
          }
        }
      }
      if (!key) key = options[Math.floor(Math.random() * options.length)];
      if (!key) return;
      const s = layoutRef.current.SP[key] as { x: number; y: number };
      setPositions((prev) => ({ ...prev, [id]: { x: s.x, y: s.y, key } }));
    };
    dash();
    if (rampageTimersRef.current[id]) clearInterval(rampageTimersRef.current[id]);
    rampageTimersRef.current[id] = setInterval(() => {
      dash();
      startFx(id, { kind: "petstill", dur: 620, dust: true, amp: 0 });
    }, 1050);
    if (rampageStopRef.current[id]) clearTimeout(rampageStopRef.current[id]);
    rampageStopRef.current[id] = setTimeout(() => {
      if (rampageTimersRef.current[id]) clearInterval(rampageTimersRef.current[id]);
      delete rampageTimersRef.current[id];
      delete rampageUntilRef.current[id];
    }, 6600);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tantrumFx]);
  const stopFx = (id: string) => {
    delete fxProgRef.current[id];
  };
  const startDizzy = (id: string, ms: number) => {
    dizzyUntilRef.current[id] = Date.now() + ms;
    dizzyPettedRef.current[id] = false;
    startFx(id, { kind: "sway", dur: ms, pose: "dizzy", amp: Math.round(3 * dpr), dizzyStars: true });
  };
  const restartSway = (id: string) => {
    startFx(id, {
      kind: "sway",
      dur: Math.max(300, (dizzyUntilRef.current[id] ?? 0) - Date.now()),
      pose: "dizzy",
      amp: Math.round(3 * dpr),
      dizzyStars: true,
    });
  };

  // A hard landing rattles the whole garden for a beat (WAAPI, so no
  // re-render and no remount — the sprites keep their state).
  const shakeGarden = () => {
    const el = gardenRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.animate(
      [
        { transform: "translate(0, 0)" },
        { transform: "translate(-3px, 2px)" },
        { transform: "translate(3px, -1px)" },
        { transform: "translate(-2px, 1px)" },
        { transform: "translate(1px, 0)" },
        { transform: "translate(0, 0)" },
      ],
      { duration: 340, easing: "ease-out" },
    );
  };
  // The crash a fall ends in, scaled by how far they fell:
  // tier 2 (a real drop) — dust, a squash and a ストンッ;
  // tier 3 (a long fall) — the full ガシャーン！: bigger bounce,
  // flying stars, the garden shakes. The impact stagger (dizzy) is
  // the caller's job, started once this crash has played out.
  const landImpact = (id: string, tier: 2 | 3, pose: string) => {
    if (tier === 2) {
      startFx(id, {
        kind: "landbounce",
        dur: 700,
        pose,
        amp: Math.round(4 * dpr),
        dust: true,
        squash: true,
        crashText: "ストンッ",
      });
      return;
    }
    startFx(id, {
      kind: "landbounce",
      dur: 850,
      pose,
      amp: Math.round(5 * dpr),
      dust: true,
      stars: true,
      squash: true,
      crashText: "ガシャーン！",
    });
    shakeGarden();
  };
  // Arm the next animation built for a resident as a free-fall with
  // this landing callback. If nothing consumes the arm within a
  // moment (the target never actually changed — dropped back onto
  // the very spot they were lifted from), it expires unused instead
  // of ambushing a later stroll.
  const armFall = (id: string, onLand: () => void) => {
    fallNextRef.current[id] = onLand;
    window.setTimeout(() => {
      if (fallNextRef.current[id] === onLand) delete fallNextRef.current[id];
    }, 600);
  };

  // ---- tower （肩車） helpers ----
  // Members of the stack whose base is `baseId`, base first.
  const stackMembers = (baseId: string): string[] => {
    const riders = Object.entries(stacksRef.current)
      .filter(([, b]) => b === baseId)
      .map(([r]) => r);
    return [baseId, ...riders];
  };
  const clearStackTimers = (baseId: string) => {
    const t = stackTimersRef.current[baseId];
    if (t) {
      clearTimeout(t);
      delete stackTimersRef.current[baseId];
    }
  };
  // Collapse: everyone in the stack lands on walkable ground near the
  // base and spins dizzy for a few seconds; the server logs the 大騒ぎ
  // and files a memory.
  const collapseStack = (baseId: string) => {
    const members = stackMembers(baseId);
    if (members.length < 2) return;
    clearStackTimers(baseId);
    setStacks((prev) => {
      const next = { ...prev };
      for (const m of members.slice(1)) delete next[m];
      return next;
    });
    const basePos = positionsRef.current[baseId] ?? { x: 50, y: 56, key: "plaza" };
    members.forEach((m, i) => {
      if (i === 0) return;
      const spot = nearestLandSpot({ x: basePos.x + (i - 1) * 7 - 3, y: basePos.y + 2 }, unlockedRef.current, layoutRef.current.SP);
      // Riders don't stroll down from the tower — they tumble off
      // it: arm a free-fall to their landing spot, crash on impact
      // (the higher they rode, the bigger the ガシャーン), and only
      // then start spinning dizzy. The stagger clock starts now, so
      // the whole tumble still lasts the usual ~5 s.
      dizzyUntilRef.current[m] = Date.now() + 5200;
      dizzyPettedRef.current[m] = false;
      stopFx(m);
      startFx(m, { kind: "petstill", dur: fallDurMs(i * cellH * 0.82), pose: "surprised", amp: 0 });
      armFall(m, () => {
        landImpact(m, i >= 2 ? 3 : 2, "surprised");
        window.setTimeout(() => {
          if (dizzyNow(m)) restartSway(m);
        }, i >= 2 ? 800 : 650);
      });
      setPositions((prev) => ({ ...prev, [m]: { x: spot.x, y: spot.y, key: spot.key } }));
    });
    stopFx(baseId);
    startDizzy(baseId, 5200);
    onTowerCollapseRef.current(members);
  };
  const armStackTimer = (baseId: string) => {
    clearStackTimers(baseId);
    stackTimersRef.current[baseId] = setTimeout(
      () => collapseStack(baseId),
      45000 + Math.random() * 35000,
    );
  };
  const onTowerCollapseRef = useRef(onTowerCollapse);
  onTowerCollapseRef.current = onTowerCollapse;
  const onTowerFormRef = useRef(onTowerForm);
  onTowerFormRef.current = onTowerForm;

  // Poke-spam tracking: the 4th poke inside 12 s turns the reaction
  // angry (tickling past the first laugh counts once toward it too).
  const pokeLogRef = useRef<Record<string, number[]>>({});
  const notePoke = (id: string): boolean => {
    const now = Date.now();
    const arr = (pokeLogRef.current[id] ?? []).filter((t) => now - t < 12000);
    arr.push(now);
    pokeLogRef.current[id] = arr;
    return arr.length >= 4;
  };

  interface Gesture {
    id: string;
    pointerId: number;
    startX: number;
    startY: number;
    startT: number;
    zone: "head" | "body";
    mode: "undecided" | "pet" | "tickle" | "lift" | "hug";
    lastX: number;
    lastY: number;
    lastMoveT: number;
    dirX: number;
    segTravel: number;
    reversals: { t: number; amp: number }[];
    moved: boolean;
    petMs: number;
    petCalledAt: number;
    tickleMs: number;
    tickleCalled: boolean;
    tickleCounted: boolean;
    swing: number;
    liftSleeping: boolean; // picked up while normally asleep (not collapsed)
    swingWoke: boolean; // swing meter filled while liftSleeping: wake + dizzy on landing
    samples: { t: number; x: number; y: number }[];
    grabDX: number;
    grabDY: number;
    liftCalled: boolean;
  }
  const gestureRef = useRef<Gesture | null>(null);
  const hugTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const gardenPoint = (e: ReactPointerEvent) => {
    const rect = gardenRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onSpriteDown = (id: string) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (gestureRef.current) return;
    e.preventDefault();
    onSelect(id);
    // Tower interactions at grab time: picking up a BASE collapses its
    // tower (everyone tumbles dizzy); picking up a RIDER simply lifts
    // them out of the stack.
    if (stackMembers(id).length > 1 && !isSleepingId(id)) {
      collapseStack(id);
    } else if (stacksRef.current[id]) {
      const base = stacksRef.current[id] as string;
      setStacks((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      if (stackMembers(base).length < 2) clearStackTimers(base);
    }
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* capture is best-effort */
    }
    const p = gardenPoint(e);
    const rect = el.getBoundingClientRect();
    const grect = gardenRef.current?.getBoundingClientRect();
    const now = performance.now();
    gestureRef.current = {
      id,
      pointerId: e.pointerId,
      startX: p.x,
      startY: p.y,
      startT: now,
      zone: e.clientY - rect.top < rect.height * 0.42 ? "head" : "body",
      mode: "undecided",
      lastX: p.x,
      lastY: p.y,
      lastMoveT: now,
      dirX: 0,
      segTravel: 0,
      reversals: [],
      moved: false,
      petMs: 0,
      petCalledAt: 0,
      tickleMs: 0,
      tickleCalled: false,
      tickleCounted: false,
      swing: 0,
      liftSleeping: false,
      swingWoke: false,
      samples: [{ t: now, x: p.x, y: p.y }],
      grabDX: p.x - (rect.left - (grect?.left ?? 0)),
      grabDY: p.y - (rect.top - (grect?.top ?? 0)),
      liftCalled: false,
    };
    if (hugTimerRef.current) clearTimeout(hugTimerRef.current);
    hugTimerRef.current = setTimeout(() => {
      const g = gestureRef.current;
      if (!g || g.id !== id || g.mode !== "undecided" || g.moved) return;
      g.mode = "hug";
      callTouch(id, "hug");
      if (!isSleepingId(id)) {
        startFx(id, {
          kind: "bob",
          dur: Infinity,
          pose: "happy",
          amp: Math.max(1, Math.round(1.5 * dpr)),
          hearts: true,
        });
      }
    }, 600);
  };

  const onSpriteMove = (id: string) => (e: ReactPointerEvent) => {
    const g = gestureRef.current;
    if (!g || g.id !== id || e.pointerId !== g.pointerId) return;
    const p = gardenPoint(e);
    const now = performance.now();
    const dx = p.x - g.lastX;
    const dy = p.y - g.lastY;
    const stepDist = Math.hypot(dx, dy);
    const dtMs = Math.max(1, now - g.lastMoveT);
    const sleeping = isSleepingId(id);
    g.samples.push({ t: now, x: p.x, y: p.y });
    if (g.samples.length > 24) g.samples.shift();
    const distFromStart = Math.hypot(p.x - g.startX, p.y - g.startY);
    if (distFromStart > 8) g.moved = true;

    if (g.mode === "lift") {
      // Swing meter: only fast pointer travel charges it, so a slow
      // careful carry never makes anyone dizzy.
      const speed = stepDist / dtMs; // garden px per ms
      if (speed > 0.55) g.swing += (speed - 0.55) * dtMs * 0.06;
      else g.swing = Math.max(0, g.swing - dtMs * 0.01);
      setHeld({ id, x: snapPx(p.x - g.grabDX), y: snapPx(p.y - g.grabDY) });
      if (Math.abs(dx) > 1) setFacing((f) => ({ ...f, [id]: dx < 0 ? -1 : 1 }));
      if (g.swing > 100 && !dizzyNow(id)) {
        if (g.liftSleeping) {
          // Swung around while fast asleep: no mid-air wake — they
          // stay asleep in the hand, and the startled wake + dizzy
          // lands with the landing (see endGesture).
          g.swingWoke = true;
        } else {
          startDizzy(id, 7000);
          callTouch(id, "dizzy");
        }
      }
      g.lastX = p.x;
      g.lastY = p.y;
      g.lastMoveT = now;
      return;
    }

    // Reversal tracking (the raw material for pet / tickle detection).
    if (Math.abs(dx) >= 2) {
      const s = Math.sign(dx);
      if (g.dirX !== 0 && s !== g.dirX) {
        g.reversals.push({ t: now, amp: g.segTravel });
        g.segTravel = 0;
        if (g.reversals.length > 8) g.reversals.shift();
      }
      g.dirX = s;
    }
    g.segTravel += stepDist;

    if (g.mode === "undecided" || g.mode === "hug") {
      // A normally sleeping resident can be picked up too (they stay
      // asleep in the air — the sleep pose outranks the touch pose);
      // only a collapsed resident is never lifted.
      if (!isCollapsedId(id) && distFromStart >= cellH * 0.46) {
        if (hugTimerRef.current) clearTimeout(hugTimerRef.current);
        g.mode = "lift";
        g.liftSleeping = sleeping;
        stopFx(id);
        setHeld({ id, x: snapPx(p.x - g.grabDX), y: snapPx(p.y - g.grabDY) });
        startFx(id, {
          kind: "flail",
          dur: Infinity,
          pose: dizzyNow(id) ? "dizzy" : "surprised",
          amp: Math.max(1, Math.round(1.2 * dpr)),
          dizzyStars: dizzyNow(id),
        });
        if (!g.liftCalled) {
          g.liftCalled = true;
          callTouch(id, "lift");
        }
      } else if (g.mode === "undecided" && g.zone === "head") {
        const recent = g.reversals.filter((r) => now - r.t < 1600 && r.amp >= 4 && r.amp <= cellW * 0.8);
        if (recent.length >= 2) g.mode = "pet";
      } else if (g.mode === "undecided" && g.zone === "body") {
        const rapid = g.reversals.filter((r) => now - r.t < 1200 && r.amp <= cellW * 0.55);
        if (rapid.length >= 3) g.mode = "tickle";
      }
    }

    if (g.mode === "pet") {
      if (dtMs < 300) g.petMs += dtMs;
      if (g.petMs > 300 && !fxProgRef.current[id]) {
        startFx(id, { kind: "petstill", dur: Infinity, pose: "happy", hearts: true, amp: 0 });
      }
      if (g.petMs - g.petCalledAt >= 1500) {
        g.petCalledAt = g.petMs;
        if (dizzyNow(id)) {
          // Petting a dizzy resident shortens the dizziness a lot.
          dizzyUntilRef.current[id] = Math.max(Date.now() + 400, (dizzyUntilRef.current[id] ?? 0) - 2600);
          dizzyPettedRef.current[id] = true;
          restartSway(id);
          const prog = fxProgRef.current[id];
          if (prog) prog.hearts = true;
          callTouch(id, "dizzyPet");
        } else {
          callTouch(id, "pet");
        }
      }
    }

    if (g.mode === "tickle" && !sleeping) {
      if (dtMs < 300) g.tickleMs += dtMs;
      if (g.tickleMs > 250 && !fxProgRef.current[id]) {
        startFx(id, { kind: "wiggle", dur: Infinity, pose: "happy", amp: Math.max(1, Math.round(1.6 * dpr)) });
      }
      if (!g.tickleCalled && g.tickleMs >= 700) {
        g.tickleCalled = true;
        callTouch(id, "tickle");
        if (!g.tickleCounted) {
          g.tickleCounted = true;
          notePoke(id);
        }
      }
    }

    g.lastX = p.x;
    g.lastY = p.y;
    g.lastMoveT = now;
  };

  const endGesture = (id: string) => (e: ReactPointerEvent, cancelled = false) => {
    const g = gestureRef.current;
    if (!g || g.id !== id || e.pointerId !== g.pointerId) return;
    gestureRef.current = null;
    if (hugTimerRef.current) {
      clearTimeout(hugTimerRef.current);
      hugTimerRef.current = null;
    }
    const now = performance.now();
    const sleeping = isSleepingId(id);

    if (g.mode === "lift") {
      const heldPos = heldRef.current;
      setHeld(null);
      const feetPct = heldPos
        ? {
            x: ((heldPos.x + cellW / 2) / Math.max(gardenSize.w, 1)) * 100,
            y: ((heldPos.y + anchorH * 0.92) / Math.max(gardenSize.h, 1)) * 100,
          }
        : (positionsRef.current[id] ?? { x: 50, y: 52 });
      // ---- water landing （水落下）: released with their feet over
      // the pond / river water itself, the carry ends in a dunking,
      // not a landing: a splash of panic, a scramble up the nearest
      // shore (the pondside spot), soaked through. A sleeper wakes
      // with the cold shock — its own record, not the dizziness —
      // even if they were also swung on the way. Nobody is ever
      // hurt; the server joins cold conditions to the さむい path.
      if (!cancelled && waterRef.current) {
        const pondNow = layoutRef.current.pond;
        const inWater =
          ((feetPct.x - pondNow.cx) / pondNow.rx) ** 2 +
            ((feetPct.y - pondNow.cy) / pondNow.ry) ** 2 <
          1;
        if (inWater) {
          const shoreSpots = layoutRef.current.SP;
          const shore =
            unlockedRef.current.includes("pond") && shoreSpots.pondside
              ? { x: shoreSpots.pondside.x, y: shoreSpots.pondside.y, key: "pondside" }
              : nearestLandSpot(feetPct, unlockedRef.current, shoreSpots);
          if (heldPos) {
            setRendered((prev) => ({ ...prev, [id]: { x: heldPos.x, y: heldPos.y } }));
          }
          setPositions((prev) => ({ ...prev, [id]: { x: shore.x, y: shore.y, key: shore.key } }));
          startFx(id, {
            kind: "wiggle",
            dur: 1500,
            pose: "surprised",
            amp: Math.max(1, Math.round(1.8 * dpr)),
            splash: true,
          });
          callTouch(id, sleeping ? "splashWake" : "splash");
          return;
        }
      }
      // ---- tower formation: released right above another resident's
      // head -> ride on them instead of landing. Max 3 high (base + 2).
      if (!sleeping && !cancelled && !dizzyNow(id)) {
        const base = worldRef.current.residents.find((o) => {
          if (o.id === id || o.state === "asleep" || dizzyNow(o.id)) return false;
          if (stacksRef.current[o.id]) return false; // a rider can't be a base
          if (stackMembers(o.id).length >= 3) return false;
          const op = renderedRef.current[o.id];
          if (!op) return false;
          const oFeet = {
            x: ((op.x + cellW / 2) / Math.max(gardenSize.w, 1)) * 100,
            y: ((op.y + anchorH * 0.92) / Math.max(gardenSize.h, 1)) * 100,
          };
          const dxPct = Math.abs(feetPct.x - oFeet.x);
          const above = oFeet.y - feetPct.y; // rider's feet above base's feet
          const levelHeight = (cellH * 0.82 / Math.max(gardenSize.h, 1)) * 100;
          const expected = levelHeight * stackMembers(o.id).length;
          return dxPct < 4.5 && Math.abs(above - expected) < levelHeight * 0.62;
        });
        if (base) {
          stopFx(id);
          if (heldPos) {
            setRendered((prev) => ({ ...prev, [id]: { x: heldPos.x, y: heldPos.y } }));
          }
          setStacks((prev) => ({ ...prev, [id]: base.id }));
          setPositions((prev) => ({
            ...prev,
            [id]: positionsRef.current[base.id] ?? prev[id] ?? { x: 50, y: 56, key: "plaza" },
          }));
          startFx(id, { kind: "bob", dur: 1600, pose: "celebrate", amp: Math.max(1, Math.round(1.5 * dpr)) });
          armStackTimer(base.id);
          onTowerFormRef.current(stackMembers(base.id).concat(id));
          return;
        }
      }
      const spot = nearestLandSpot(feetPct, unlockedRef.current, layoutRef.current.SP);
      // Drop height: how far the feet hang above the landing ground.
      const dropPx = ((spot.y - feetPct.y) / 100) * gardenSize.h;
      const wasDizzy = dizzyNow(id);
      if (heldPos) {
        // The fall starts where the hand let go, not where the glide
        // last left the sprite.
        setRendered((prev) => ({ ...prev, [id]: { x: heldPos.x, y: heldPos.y } }));
      }
      setPositions((prev) => ({ ...prev, [id]: { x: spot.x, y: spot.y, key: spot.key } }));
      if (g.swingWoke) {
        // Set down after being swung around in their sleep: the
        // landing startles them awake straight into the dizziness.
        // The server touch wakes them for real (startled span / nap
        // cleared / morning wake pulled forward) and files the
        // record; here the dizzy sway starts at the landing, not
        // mid-air.
        stopFx(id);
        startDizzy(id, 7000);
        callTouch(id, "dizzy");
        return;
      }
      // ---- the fall: released well above the ground, they don't
      // stroll down through the air — they drop, faster and faster,
      // and everything the landing used to do (the bounce, the
      // records, the impact stagger) happens in the landing
      // callback, on the ground, with a crash scaled by the height:
      // a ストンッ for a real drop, a full ガシャーン！ from high up.
      if (!cancelled && dropPx > cellH * 0.45) {
        if (!sleeping && !wasDizzy) {
          startFx(id, { kind: "petstill", dur: fallDurMs(dropPx), pose: "surprised", amp: 0 });
        } else {
          stopFx(id);
        }
        armFall(id, () => {
          if (sleeping) {
            // A sleeper dropped from a height thumps into the dust
            // and sleeps on — no record, no waking (the swung-awake
            // case was handled above).
            startFx(id, { kind: "petstill", dur: 520, amp: 0, dust: true });
            return;
          }
          if (wasDizzy) {
            startFx(id, {
              kind: "landbounce",
              dur: 430,
              pose: "dizzy",
              amp: Math.round(3 * dpr),
              dizzyStars: true,
              dust: true,
              squash: dropPx > cellH * 0.9,
            });
            window.setTimeout(() => {
              if (dizzyNow(id)) restartSway(id);
            }, 430);
            return;
          }
          if (dropPx > cellH * 0.9) {
            landImpact(id, 3, "surprised");
            callTouch(id, "landHard");
            // The impact stagger starts once the crash has played
            // out; the dizzy clock itself starts at the landing.
            dizzyUntilRef.current[id] = Date.now() + 2600;
            dizzyPettedRef.current[id] = false;
            window.setTimeout(() => {
              if (dizzyNow(id)) restartSway(id);
            }, 800);
          } else {
            landImpact(id, 2, "happy");
            const near = worldRef.current.residents.find((o) => {
              if (o.id === id || o.state === "asleep" || dizzyNow(o.id)) return false;
              const op = posMapRef.current[o.id];
              if (!op) return false;
              return Math.hypot(op.x - spot.x, (op.y - spot.y) * 1.4) <= 15;
            });
            callTouch(id, "landGentle", near?.id);
          }
        });
        return;
      }
      if (wasDizzy) restartSway(id);
      else stopFx(id);
      if (!sleeping && !cancelled) {
        if (!wasDizzy) {
          startFx(id, {
            kind: "landbounce",
            dur: 480,
            pose: dropPx > cellH * 0.9 ? "surprised" : "happy",
            amp: Math.round(3 * dpr),
          });
        }
        if (dropPx > cellH * 0.9) {
          callTouch(id, "landHard");
          if (!wasDizzy) startDizzy(id, 2600); // short impact stagger
        } else {
          const near = worldRef.current.residents.find((o) => {
            if (o.id === id || o.state === "asleep" || dizzyNow(o.id)) return false;
            const op = posMapRef.current[o.id];
            if (!op) return false;
            return Math.hypot(op.x - spot.x, (op.y - spot.y) * 1.4) <= 15;
          });
          callTouch(id, "landGentle", near?.id);
        }
      }
      return;
    }

    if (g.mode === "pet") {
      stopFx(id);
      if (dizzyNow(id)) restartSway(id);
    }
    if (g.mode === "tickle" || g.mode === "hug") stopFx(id);
    if (cancelled) return;

    // Upward flick -> JUMP. Vertical-dominant only: a sideways flick
    // never throws anyone anywhere.
    const s0 = g.samples.find((s) => now - s.t <= 130) ?? g.samples[0];
    const sN = g.samples[g.samples.length - 1];
    if (s0 && sN && sN.t > s0.t && !sleeping) {
      const vy = (sN.y - s0.y) / (sN.t - s0.t);
      const vx = (sN.x - s0.x) / (sN.t - s0.t);
      if (vy < -0.45 && Math.abs(vy) > 1.6 * Math.abs(vx)) {
        startFx(id, { kind: "jump", dur: 680, pose: "happy", amp: Math.round(cellH * 0.8 * dpr) });
        callTouch(id, "jump");
        return;
      }
    }

    // Quick small tap -> POKE (the 4th in 12 s turns angry). During
    // hide-and-seek, tapping a still-hidden resident FINDS them instead.
    if (g.mode === "undecided" && now - g.startT < 450 && !g.moved) {
      const ev = worldRef.current.log.find((e) => e.lines.some((l) => l.speaker !== "sensei"));
      const hidingNow =
        ev?.kind === "hideandseek" &&
        ev.participants[0] !== id &&
        ev.participants.includes(id) &&
        !foundIdsRef.current.includes(id) &&
        Date.now() - new Date(ev.created_at).getTime() < 4 * 60_000;
      if (hidingNow && !sleeping) {
        setFoundIds((prev) => [...prev, id]);
        startFx(id, { kind: "jump", dur: 620, pose: "surprised", amp: Math.round(4 * dpr) });
        callTouch(id, "found");
        return;
      }
      if (sleeping) {
        callTouch(id, "sleepyTouch");
        return;
      }
      if (notePoke(id)) {
        startFx(id, { kind: "hop", dur: 380, pose: "angry", amp: Math.round(2.5 * dpr) });
        callTouch(id, "angry");
        pokeLogRef.current[id] = [];
      } else {
        startFx(id, { kind: "hop", dur: 380, pose: "surprised", amp: Math.round(4 * dpr) });
        callTouch(id, "poke");
      }
    }
  };

  // Release the touch FX loop + timers on unmount.
  useEffect(() => {
    return () => {
      if (fxRafRef.current) cancelAnimationFrame(fxRafRef.current);
      if (hugTimerRef.current) clearTimeout(hugTimerRef.current);
      if (touchBubbleTimer.current) clearTimeout(touchBubbleTimer.current);
    };
  }, []);

  // The garden's picture is the painting for the current build stage
  // — each stage redraws the whole garden with the newly finished
  // project built into the scene. When a stage's completion painting
  // was regenerated around an adopted design AND passed the landmark
  // verification, its blob URL replaces the built-in painting here.
  // While the newest stage's painting is still pending (or gave up),
  // the newest adopted painting at or below the current stage stays
  // on screen: it carries every design adopted so far, so the garden
  // never drops back to a generic built-in painting — losing all its
  // designed features — just because a new project finished. The
  // built-in painting is only the fallback when no generated painting
  // has been adopted yet. The time of day is a light tint over the
  // painting, so the growing garden never clashes with the phase.
  // On a frontier land there is no built-in painting: until the land's
  // own generated painting is adopted, FrontierBackdrop stands in.
  const backdrop: string | undefined =
    (displayedBgStage != null ? world.build.bgUrls[String(displayedBgStage)] : undefined) ??
    (frontier ? undefined : STAGE_BACKDROPS[stage] ?? gardenBare);
  // The season, from the real calendar: expressed as light and small
  // grounded details over the painting (canopy colour, fallen leaves,
  // blossom flecks, a pale ground) — never as flat shapes.
  const season = (() => {
    const m = new Date().getMonth() + 1;
    return m >= 3 && m <= 5 ? "spring" : m >= 6 && m <= 8 ? "summer" : m >= 9 && m <= 11 ? "autumn" : "winter";
  })();
  // Companion placement: beside its owner's feet, tracked in the same
  // device-pixel space as the residents' glide driver.
  const compMeta = visitor ? COMPANION_META[visitor.kind] : undefined;
  const compOwner = visitor ? world.residents.find((r) => r.id === visitor.ownerId) : undefined;
  const compRp = visitor ? (rendered[visitor.ownerId] ?? targetPx[visitor.ownerId]) : undefined;
  const compScale = Math.max(1, Math.round(((cellW * 0.62) * dpr) / 32));
  const compCell = (compScale * 32) / dpr;
  const compLeft = compRp ? snapPx(compRp.x + cellW / 2 - compCell / 2 + (compOffset.dx / 100) * gardenSize.w) : 0;
  const compTop = compRp ? snapPx(compRp.y + anchorH * 0.92 - compCell + (compOffset.dy / 100) * gardenSize.h) : 0;
  const compState = !compOwner
    ? "idle"
    : compOwner.state === "asleep" || world.napping.includes(compOwner.id)
      ? "sleep"
      : compPose ?? (moving[compOwner.id] ? ((facing[compOwner.id] ?? 1) < 0 ? "runL" : "runR") : "idle");
  const compVisible = !!visitor && !!compMeta && !!compOwner && !hiddenIdsEff.includes(compOwner.id) && measured && !!compRp;
  const plazaE = SP.plaza ?? { x: 47, y: 76 };
  const hideCoverFor = (i: number): string => {
    const hs = hideSpotsE[i % hideSpotsE.length] as { cover: string };
    if (!frontier && i % hideSpotsE.length === 1 && !has("house")) return "🌿"; // no house shadow yet
    if (!frontier && i % hideSpotsE.length === 2 && !has("workbench")) return "🌿"; // no workbench yet
    return hs.cover;
  };

  return (
    <section ref={gardenRef} aria-label="箱庭" className="relative isolate overflow-hidden rounded-3xl border border-[var(--border)] shadow-sm" style={{ aspectRatio: "3 / 2", background: "#79a95c" }}>
      {/* the stage painting: grass, the big tree, and every building
          the residents have finished so far, all drawn into the one
          picture — nothing about the built world is a flat overlay. */}
      {backdrop ? (
        <img src={backdrop} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
      ) : (
        <FrontierBackdrop variant={world.kaitaku.variant} cleared={world.kaitaku.cleared} unlocked={unlocked} pending={world.build.bgPending != null} tentTier={world.kaitaku.tentTier} />
      )}
      {/* phase light over the painting */}
      {phase === "morning" && <div className="pointer-events-none absolute inset-0 bg-amber-200/20" aria-hidden />}
      {evening && <div className="pointer-events-none absolute inset-0 bg-orange-400/15" aria-hidden />}
      {night && (
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          <div className="absolute inset-0 bg-indigo-950/45" />
          <span className="star-twinkle absolute text-[10px] text-white" style={{ left: "12%", top: "8%" }}>✦</span>
          <span className="star-twinkle absolute text-[8px] text-white" style={{ left: "38%", top: "5%", animationDelay: "0.8s" }}>✦</span>
          <span className="star-twinkle absolute text-[9px] text-white" style={{ left: "58%", top: "11%", animationDelay: "1.5s" }}>✦</span>
          {!frontier && has("bridge") && <div className="absolute inset-0" style={{ background: "radial-gradient(circle at 36% 66%, rgba(255, 180, 80, 0.30), transparent 10%), radial-gradient(circle at 64% 62%, rgba(255, 180, 80, 0.30), transparent 10%)" }} />}
          {/* 開拓編: the camp's fire glows through the night (the fire keeper keeps it lit) */}
          {frontier && has("bonfire") && SP.bonfire && (
            <div className="absolute inset-0" style={{ background: `radial-gradient(circle at ${SP.bonfire.x}% ${SP.bonfire.y - 3}%, rgba(255, 160, 60, 0.38), transparent 9%)` }} />
          )}
        </div>
      )}

      {/* seasonal air over the painting: canopy colour for the big
          tree, light for the season, and small grounded details
          (blossom flecks in spring, fallen leaves in autumn, a pale
          ground in winter) — all soft gradients and specks that sit
          ON the painted ground, never flat shapes floating over it */}
      {season === "spring" && (
        <div className="pointer-events-none absolute inset-0 z-[1]" aria-hidden>
          <div className="absolute inset-0" style={{ background: "radial-gradient(circle at 80% 20%, rgba(255, 183, 197, 0.20), transparent 26%), radial-gradient(circle at 30% 90%, rgba(190, 230, 160, 0.12), transparent 40%)" }} />
          <span className="star-twinkle absolute text-[9px]" style={{ left: "74%", top: "30%" }}>🌸</span>
          <span className="star-twinkle absolute text-[8px]" style={{ left: "84%", top: "38%", animationDelay: "0.9s" }}>🌸</span>
          <span className="star-twinkle absolute text-[8px]" style={{ left: "38%", top: "66%", animationDelay: "1.6s" }}>🌸</span>
        </div>
      )}
      {season === "summer" && (
        <div className="pointer-events-none absolute inset-0 z-[1]" aria-hidden>
          <div className="absolute inset-0 bg-emerald-700/10" />
          <div className="absolute inset-0" style={{ background: "radial-gradient(circle at 50% 0%, rgba(255, 246, 190, 0.14), transparent 45%)" }} />
        </div>
      )}
      {season === "autumn" && (
        <div className="pointer-events-none absolute inset-0 z-[1]" aria-hidden>
          <div className="absolute inset-0 bg-orange-300/10" />
          <div className="absolute inset-0" style={{ background: "radial-gradient(circle at 80% 22%, rgba(216, 118, 40, 0.24), transparent 27%)" }} />
          <span className="absolute text-[9px] opacity-80" style={{ left: "70%", top: "57%" }} aria-hidden>🍂</span>
          <span className="absolute text-[8px] opacity-70" style={{ left: "85%", top: "63%" }} aria-hidden>🍂</span>
          <span className="absolute text-[8px] opacity-70" style={{ left: "63%", top: "66%" }} aria-hidden>🍁</span>
        </div>
      )}
      {season === "winter" && world.weather !== "snow" && (
        <div className="pointer-events-none absolute inset-0 z-[1]" aria-hidden>
          <div className="absolute inset-0 bg-sky-100/10" />
          <div className="absolute inset-x-0 bottom-0 h-[18%]" style={{ background: "linear-gradient(to top, rgba(240, 246, 252, 0.20), transparent)" }} />
        </div>
      )}

      {/* ---- the construction site of the current project: a wooden
          signboard planted in the ground at the site, with a pile of
          materials beside it. No floating zone outlines — the sign's
          post and shadow keep it standing on the grass. ---- */}
      {currentProject && (
        <button
          type="button"
          onClick={onBuildCheer}
          aria-label={`工事現場を応援する（${currentProject.name}、進捗${world.build.progress}%）`}
          className="absolute z-[6] -translate-x-1/2 -translate-y-full"
          style={{
            left: `${anchors?.buildSite?.x ?? currentProject.sx}%`,
            top: `${anchors?.buildSite?.y ?? currentProject.sy}%`,
          }}
        >
          <span className="flex flex-col items-center">
            <span className="rounded-md border border-amber-950/50 bg-amber-800/90 px-1.5 py-1 text-center shadow-md">
              <span className="block text-[15px] leading-none" aria-hidden>🚧{currentProject.emoji}</span>
              <span className="mt-0.5 block whitespace-nowrap text-[9px] font-bold leading-none text-amber-50">
                工事中 {world.build.progress}%
              </span>
            </span>
            <span className="block h-2.5 w-1 rounded-b bg-amber-950/70" aria-hidden />
            <span className="block h-1 w-10 rounded-[50%] bg-black/25 blur-[2px]" aria-hidden />
          </span>
          <span className="pointer-events-none absolute -right-4 bottom-0 text-[13px] leading-none drop-shadow-sm" aria-hidden>🪵</span>
        </button>
      )}

      {/* the painted tent is a doorway: tapping it opens the tent
          interior scene. The target hugs the tent body in whichever
          painting is on screen (the built-in paintings keep it at the
          left foreground; an adopted painting's measured tent box
          replaces it) and sits below the residents in DOM order, so
          anyone standing in front of the tent stays touchable. */}
      {has("bonfire") && (
        <button
          type="button"
          onClick={onEnterTent}
          aria-label={frontier && world.kaitaku.tentTier === 0 ? "仮小屋の中を見る" : "テントの中を見る"}
          className="absolute z-[5] rounded-lg"
          style={{
            left: `${tentTapE.left}%`,
            top: `${tentTapE.top}%`,
            width: `${tentTapE.width}%`,
            height: `${tentTapE.height}%`,
          }}
        />
      )}

      {/* build progress chip: always visible while a project is open */}
      {currentProject ? (
        <button
          type="button"
          onClick={onBuildCheer}
          aria-label={`建築中：${currentProject.name}（${world.build.progress}%）。タップで応援`}
          className="absolute left-2 top-2 z-[8] max-w-[calc(100%-6.5rem)] rounded-full sm:max-w-[62%] bg-black/40 py-1 pl-2.5 pr-2 text-left text-[11px] font-bold text-white backdrop-blur-sm"
        >
          <span className="flex items-center gap-1.5">
            <span aria-hidden>🏗️</span>
            <span className="truncate">{currentProject.emoji} {currentProject.name} {world.build.progress}%</span>
            <span className="h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-white/30">
              <span className="block h-full rounded-full bg-amber-300 transition-all duration-700" style={{ width: `${world.build.progress}%` }} />
            </span>
          </span>
        </button>
      ) : (
        <div className="absolute left-2 top-2 z-[8] rounded-full bg-black/40 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
          {frontier ? `🏕️ 開拓完了！（開拓${world.kaitaku.day}日目）` : "🌳 庭づくり完成！"}
        </div>
      )}

      {liveEvent?.kind === "party" && (
        <>
          <span className="party-note absolute text-lg" style={{ left: `${plazaE.x - 5}%`, top: `${plazaE.y - 18}%` }} aria-hidden>♪</span>
          <span className="party-note absolute text-lg" style={{ left: `${plazaE.x + 6}%`, top: `${plazaE.y - 22}%`, animationDelay: "0.7s" }} aria-hidden>♫</span>
          <span className="party-note absolute text-lg" style={{ left: `${plazaE.x + 1}%`, top: `${plazaE.y - 26}%`, animationDelay: "1.3s" }} aria-hidden>♪</span>
        </>
      )}

      {/* weather layer: rain streaks / snow fall over the painting, and
          ripples on the pond while it rains */}
      {world.weather === "rain" && (
        <div className="pointer-events-none absolute inset-0 z-[5]" aria-hidden>
          <div className="absolute inset-0 bg-slate-500/10" />
          {Array.from({ length: 16 }, (_, i) => (
            <span
              key={i}
              className="rain-drop"
              style={{
                left: `${(i * 61) % 100}%`,
                animationDelay: `${(i % 7) * 0.13}s`,
                animationDuration: `${0.55 + (i % 3) * 0.12}s`,
              }}
            />
          ))}
          {has("pond") && (
            <>
              <span className="pond-ripple absolute rounded-full border-2 border-white/50" style={{ left: `${pondE.cx - pondE.rx * 0.5}%`, top: `${pondE.cy + pondE.ry * 0.2}%`, width: 26, height: 12 }} />
              <span className="pond-ripple absolute rounded-full border-2 border-white/40" style={{ left: `${pondE.cx + pondE.rx * 0.3}%`, top: `${pondE.cy + pondE.ry * 0.5}%`, width: 20, height: 9, animationDelay: "1.2s" }} />
              <span className="pond-ripple absolute rounded-full border-2 border-white/40" style={{ left: `${pondE.cx + pondE.rx * 0.6}%`, top: `${pondE.cy - pondE.ry * 0.3}%`, width: 16, height: 8, animationDelay: "2.1s" }} />
            </>
          )}
        </div>
      )}
      {world.weather === "snow" && (
        <div className="pointer-events-none absolute inset-0 z-[5]" aria-hidden>
          <div className="absolute inset-0 bg-white/10" />
          {Array.from({ length: 18 }, (_, i) => (
            <span
              key={i}
              className="snow-flake"
              style={{
                left: `${(i * 53) % 100}%`,
                fontSize: 8 + (i % 3) * 3,
                animationDelay: `${(i % 9) * 0.7}s`,
                animationDuration: `${5 + (i % 4)}s`,
              }}
            >
              ❄
            </span>
          ))}
          {/* a dusting of snow on the ground */}
          <div className="absolute inset-x-0 bottom-0 h-[16%] bg-white/25" style={{ maskImage: "linear-gradient(to top, black, transparent)" }} />
        </div>
      )}

      {/* puddles left behind by the rain: soft sky-sheen patches lying
          flat on the stone path and plaza, with a sparkle or two —
          wet ground, not shapes */}
      {world.puddle && !night && (
        <div className="pointer-events-none absolute inset-0 z-[4]" aria-hidden>
          <div className="absolute rounded-[50%] blur-[3px]" style={{ left: "39%", top: "76%", width: "16%", height: "5%", background: "radial-gradient(ellipse at center, rgba(216, 236, 248, 0.55), rgba(165, 200, 228, 0.20) 65%, transparent 75%)" }} />
          <div className="absolute rounded-[50%] blur-[3px]" style={{ left: "27%", top: "68%", width: "11%", height: "3.8%", background: "radial-gradient(ellipse at center, rgba(216, 236, 248, 0.45), rgba(165, 200, 228, 0.16) 65%, transparent 75%)" }} />
          <div className="absolute rounded-[50%] blur-[2px]" style={{ left: "55%", top: "63%", width: "9%", height: "3.2%", background: "radial-gradient(ellipse at center, rgba(216, 236, 248, 0.40), rgba(165, 200, 228, 0.14) 65%, transparent 75%)" }} />
          <span className="star-twinkle absolute text-[9px]" style={{ left: "45%", top: "75%" }}>✨</span>
          <span className="star-twinkle absolute text-[8px]" style={{ left: "31%", top: "67%", animationDelay: "1.1s" }}>✨</span>
        </div>
      )}

      {/* the snowman, once the residents have built one today */}
      {world.snowman && (
        <div className="pointer-events-none absolute z-[6] text-center" style={{ left: "44%", top: "84%" }} aria-hidden>
          <div className="text-[26px] leading-none drop-shadow">⛄</div>
          <div className="mx-auto mt-0.5 h-1.5 w-10 rounded-[50%] bg-black/20 blur-[2px]" />
        </div>
      )}

      {/* a lost item glittering at a random spot: tap to pick it up
          (a resident may find it first) */}
      {world.lostItem && (() => {
        const s = SP[world.lostItem.spot] ?? SP.plaza as { x: number; y: number };
        return (
          <button
            type="button"
            onClick={onPickLostItem}
            aria-label={`落とし物「${world.lostItem.itemName}」が光っている。タップで拾う`}
            className="sparkle-item absolute z-[7] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/70 px-2 py-1 text-[15px] shadow backdrop-blur-[1px]"
            style={{ left: `${s.x}%`, top: `${s.y}%` }}
          >
            ✨
          </button>
        );
      })()}
      {lostNote && (
        <div className="bubble-pop absolute left-1/2 top-10 z-[8] -translate-x-1/2 whitespace-nowrap rounded-full bg-white/95 px-3 py-1 text-[11px] font-bold text-[#2b2620] shadow" role="status">
          ✨ {lostNote}
        </div>
      )}

      {/* a small garden creature visiting (butterfly / bird / pond frog) */}
      {world.creature && (() => {
        const meta = { butterfly: { emoji: "🦋", spot: "flowers", name: "ちょうちょ" }, bird: { emoji: "🐦", spot: "tree", name: "小鳥" }, frog: { emoji: "🐸", spot: "pondside", name: "カエル" } }[world.creature.kind];
        const s = SP[meta.spot] ?? SP.tree as { x: number; y: number };
        return (
          <div
            className="creature-hop pointer-events-none absolute z-[6]"
            style={{ left: `${Math.min(94, s.x + 4)}%`, top: `${Math.max(6, s.y - 6)}%` }}
            role="img"
            aria-label={`${meta.name}が来ている`}
          >
            <span className="text-[16px] drop-shadow">{meta.emoji}</span>
          </div>
        );
      })()}

      {/* the postbox: a chip while a letter is waiting for a reply */}
      {world.letters.some((l) => l.unreplied) && (
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event(OPEN_LETTERS_EVENT))}
          aria-label="ポストに返事待ちの手紙がある。手紙の欄へ移動"
          className="absolute right-2 top-2 z-[8] rounded-full bg-black/40 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm"
        >
          📮 手紙<span className="hidden sm:inline">が届いてるよ</span>
        </button>
      )}

      {/* farm plots: tap to water (grows a stage) or harvest when ripe.
          The plots themselves are the farm project's layer — before it
          is built, there is no farm here at all. Chip positions follow
          the displayed painting's measured beds (farmPlotsE), so they
          sit on the tilled rows of whichever painting is on screen. */}
      {has("farm") && world.farm.map((plot) => {
        const pos = farmPlotsE.find((p) => p.id === plot.id);
        if (!pos) return null;
        const ripe = plot.stage >= 2;
        const dy = chipDy[`plot-${plot.id}`] ?? 0;
        return (
          <button
            key={plot.id}
            type="button"
            aria-label={`畑${plot.id}：${plot.cropName}（${STAGE_LABEL[plot.stage] ?? ""}）${ripe ? "。タップで収穫" : plot.wateredToday ? "。今日は水やり済み" : "。タップで水やり"}`}
            onClick={() => onTendFarm(plot.id)}
            className="absolute z-[7] flex items-center justify-center px-1.5 py-2.5"
            style={{
              left: `clamp(44px, ${pos.x}%, calc(100% - 44px))`,
              top: `${pos.y}%`,
              transform: `translate(-50%, -50%) translateY(${dy}px)`,
            }}
          >
            <span
              ref={setChipRef(`plot-${plot.id}`)}
              className="flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-900/40 bg-amber-800/75 px-1.5 py-[3px] shadow-sm backdrop-blur-[1px]"
            >
              <span className="text-[11px] leading-none" aria-hidden>
                {plot.stage === 0 ? "🟤" : plot.stage === 1 ? "🌱" : (CROP_EMOJI[plot.cropName] ?? "🌿")}
              </span>
              {/* phones: icon plus only what needs acting on, so three
                  plots don't cover the residents; full label from sm up */}
              <span className="hidden text-[9px] font-bold leading-none text-amber-50 sm:inline">
                {plot.cropName}・{STAGE_LABEL[plot.stage]}{ripe ? "・収穫!" : plot.wateredToday ? "・💧済" : ""}
              </span>
              {(ripe || plot.wateredToday) && (
                <span className="text-[9px] font-bold leading-none text-amber-50 sm:hidden">{ripe ? "収穫!" : "💧"}</span>
              )}
            </span>
          </button>
        );
      })}
      {/* a gifted seed growing in a spare corner of the farm */}
      {has("farm") && world.giftFx.planted && (
        <button
          type="button"
          aria-label={`贈り物の種：${world.giftFx.planted.name}が育っている`}
          onClick={() => showFarmNote(`贈り物の種「${world.giftFx.planted?.name}」が育っているよ`)}
          className="absolute z-[7] flex items-center justify-center px-1.5 py-2.5"
          style={{
            left: `clamp(54px, ${plantedE.x}%, calc(100% - 54px))`,
            top: `${plantedE.y}%`,
            transform: `translate(-50%, -50%) translateY(${chipDy.planted ?? 0}px)`,
          }}
        >
          <span
            ref={setChipRef("planted")}
            className="flex items-center gap-1 whitespace-nowrap rounded-full border border-emerald-900/40 bg-emerald-800/75 px-1.5 py-[3px] shadow-sm"
          >
            <span className="text-[11px] leading-none" aria-hidden>
              {world.giftFx.planted.stage <= 0 ? "🟤" : world.giftFx.planted.stage === 1 ? "🌱" : world.giftFx.planted.stage === 2 ? "🌿" : "🌾"}
            </span>
            <span className="text-[9px] font-bold leading-none text-emerald-50">
              {world.giftFx.planted.name}・贈り物の種
            </span>
          </span>
        </button>
      )}
      {farmNote && (
        <div className="bubble-pop absolute left-1/2 top-2 z-[8] -translate-x-1/2 whitespace-nowrap rounded-full bg-white/95 px-3 py-1 text-[11px] font-bold text-[#2b2620] shadow" role="status">
          🌱 {farmNote}
        </div>
      )}

      {/* residents */}
      {world.residents.map((r, rIdx) => {
        const c = CHAR[r.id];
        if (!c) return null;
        if (hiddenIdsEff.includes(r.id)) return null;
        const sleeping = r.state === "asleep";
        const nappingNow = world.napping.includes(r.id);
        const resting = sleeping || nappingNow;
        const downNow = world.collapsed.some((c) => c.id === r.id);
        const cryingNow = world.crying.find((c) => c.id === r.id);
        const pos = posMap[r.id] ?? { x: 50, y: 52 };
        const fxS = fx[r.id];
        const isHeldNow = held?.id === r.id;
        // A fresh touch reaction bubble wins over the event bubble;
        // a crying resident's bubble is their wail, for as long as
        // the fit lasts.
        const touchB = touchBubble?.id === r.id ? touchBubble : null;
        const isBubble = !!touchB || !!cryingNow || bubble?.speaker === r.id;
        const bubbleText = touchB ? touchB.text : cryingNow ? cryingNow.line : bubble?.text;
        const isMoving = !resting && !!moving[r.id];
        const bubbleBelow = pos.y < 50;
        const isRider = !!stacks[r.id];
        const isCarried = !!carryLift[r.id];
        const hidingNow =
          !!hideEvent && hideEvent.participants.includes(r.id) && r.id !== seekerId && !foundIds.includes(r.id);
        const fishingNow = liveEvent?.kind === "fishing" && liveEvent.participants.includes(r.id);
        const buildingNow = liveEvent?.kind === "building" && liveEvent.participants.includes(r.id);
        const umbrellaNow =
          world.weather === "rain" && !sleeping && (positions[r.id]?.key === "house" || positions[r.id]?.key === "kitchen");
        const dState = pixelStateFor(r, {
          sleeping: resting,
          moving: isMoving,
          facing: facing[r.id] ?? 1,
          eventKind: liveEvent && liveEvent.participants.includes(r.id) ? liveEvent.kind : null,
          eventTitle: liveEvent?.title,
          isParticipant: !!liveEvent?.participants.includes(r.id),
          isSpeaker: isBubble,
          idx: rIdx,
          collapsed: downNow,
          crying: !!cryingNow,
          fxPose: fxS?.pose ?? (isRider ? "happy" : undefined),
          // Before the futon deck exists, garden sleepers are 野宿 on a
          // ground blanket; on the finished deck (stage >= 8) they use
          // the painted futons and the futon sleep frame.
          groundSleep: !has("deck"),
          reading: world.giftFx.reading.includes(r.id),
        });
        // The stroll is slow now, so the stride slows with it: frameMs
        // scaled up ~1.6x reads as an unhurried てくてく pace instead of
        // the old scurry.
        const runScale = 1.6;
        // Placement comes from the stepped glide driver (rendered /
        // targetPx): every value is already snapped to a whole device
        // pixel, and there is deliberately no CSS transition — the JS
        // driver owns the motion so no fractional interpolation occurs.
        // Touch FX offsets and the held position are device-pixel
        // snapped too, so touching never reintroduces the shimmer.
        const rp = rendered[r.id] ?? targetPx[r.id];
        const placedStyle: CSSProperties =
          isHeldNow && held
            ? { left: held.x, top: held.y, width: cellW, height: cellH }
            : measured && rp
              ? { left: snapPx(rp.x + (fxS?.dx ?? 0)), top: snapPx(rp.y + (fxS?.dy ?? 0)), width: cellW, height: cellH }
              : { left: `${pos.x}%`, top: `${pos.y}%`, transform: "translate(-50%, -92%)" };
        return (
          <button
            key={r.id}
            type="button"
            aria-label={`${c.full}（${faceOf(r)}）`}
            aria-pressed={selected === r.id}
            onClick={() => onSelect(r.id)}
            onPointerDown={onSpriteDown(r.id)}
            onPointerMove={onSpriteMove(r.id)}
            onPointerUp={(e) => endGesture(r.id)(e)}
            onPointerCancel={(e) => endGesture(r.id)(e, true)}
            className={`absolute z-10 touch-none select-none outline-none ${isHeldNow ? "cursor-grabbing" : "cursor-grab"} ${measured ? "" : "w-[9.5%]"}`}
            style={{ ...placedStyle, zIndex: isHeldNow ? 90 : Math.round(pos.y) + (stackLevel[r.id] ?? 0) * 40 + (isCarried ? 45 : 0) + (isBubble ? 60 : 0) }}
          >
            {bubblesVisible && isBubble && bubbleText && (touchB || !resting) && (
              <span key={touchB ? `t-${touchB.key}` : `${liveEvent?.id}-${bubbleText}`} className={`bubble-pop font-display pointer-events-none absolute left-1/2 z-20 w-36 max-w-[70vw] -translate-x-1/2 rounded-2xl bg-white px-2.5 py-1.5 text-left text-[11px] font-bold leading-snug text-[#2b2620] shadow-md ${bubbleBelow ? "top-full mt-[22px]" : "-top-3 -translate-y-full"}`}>
                {bubbleText}
                {!bubbleBelow && <span className="absolute left-1/2 top-full -translate-x-1/2 border-x-8 border-t-8 border-x-transparent border-t-white" />}
              </span>
            )}
            {fxS?.hearts && (
              <>
                <span className="heart-float pointer-events-none absolute -top-1 left-[12%] z-30 text-[11px]" aria-hidden>💗</span>
                <span className="heart-float pointer-events-none absolute -top-2 left-[52%] z-30 text-[9px]" style={{ animationDelay: "0.55s" }} aria-hidden>💗</span>
                <span className="heart-float pointer-events-none absolute -top-1 left-[78%] z-30 text-[10px]" style={{ animationDelay: "1.05s" }} aria-hidden>💗</span>
              </>
            )}
            {fxS?.dizzyStars && (
              <>
                <span className="dizzy-star pointer-events-none absolute left-[32%] top-[4%] z-30 text-[10px]" aria-hidden>⭐</span>
                <span className="dizzy-star pointer-events-none absolute left-[32%] top-[4%] z-30 text-[8px]" style={{ animationDelay: "0.9s" }} aria-hidden>⭐</span>
              </>
            )}
            {fxS?.splash && (
              <>
                <span className="heart-float pointer-events-none absolute -top-2 left-[8%] z-30 text-[13px]" aria-hidden>💦</span>
                <span className="heart-float pointer-events-none absolute -top-3 left-[45%] z-30 text-[11px]" style={{ animationDelay: "0.3s" }} aria-hidden>💦</span>
                <span className="heart-float pointer-events-none absolute -top-2 left-[76%] z-30 text-[12px]" style={{ animationDelay: "0.6s" }} aria-hidden>💦</span>
              </>
            )}
            {fxS?.dust && (
              <>
                <span className="dust-puff pointer-events-none absolute bottom-0 left-[36%] z-30 text-[13px]" style={{ "--dx": "-17px" } as CSSProperties} aria-hidden>💨</span>
                <span className="dust-puff pointer-events-none absolute bottom-0 left-[58%] z-30 text-[12px]" style={{ "--dx": "16px", animationDelay: "0.05s" } as CSSProperties} aria-hidden>💨</span>
                <span className="dust-puff pointer-events-none absolute bottom-0 left-[47%] z-30 text-[10px]" style={{ "--dx": "2px", animationDelay: "0.1s" } as CSSProperties} aria-hidden>💨</span>
              </>
            )}
            {fxS?.stars && (
              <>
                <span className="crash-star pointer-events-none absolute bottom-[6%] left-1/2 z-30 text-[16px]" style={{ "--bx": "0px", "--by": "-8px" } as CSSProperties} aria-hidden>💥</span>
                <span className="crash-star pointer-events-none absolute bottom-[6%] left-1/2 z-30 text-[10px]" style={{ "--bx": "-25px", "--by": "-17px", animationDelay: "0.03s" } as CSSProperties} aria-hidden>⭐</span>
                <span className="crash-star pointer-events-none absolute bottom-[6%] left-1/2 z-30 text-[11px]" style={{ "--bx": "23px", "--by": "-21px", animationDelay: "0.06s" } as CSSProperties} aria-hidden>⭐</span>
                <span className="crash-star pointer-events-none absolute bottom-[6%] left-1/2 z-30 text-[9px]" style={{ "--bx": "-9px", "--by": "-31px", animationDelay: "0.09s" } as CSSProperties} aria-hidden>⭐</span>
                <span className="crash-star pointer-events-none absolute bottom-[6%] left-1/2 z-30 text-[9px]" style={{ "--bx": "13px", "--by": "-33px", animationDelay: "0.12s" } as CSSProperties} aria-hidden>⭐</span>
              </>
            )}
            {fxS?.crashText && (
              <span className="crash-pop font-display pointer-events-none absolute -top-6 left-1/2 z-40 whitespace-nowrap text-[15px] font-black text-[#fff3c4]" style={{ textShadow: "0 0 5px rgba(96,64,0,0.6), 1.5px 1.5px 0 rgba(96,64,0,0.5)" }} aria-hidden>
                {fxS.crashText}
              </span>
            )}
            {resting && <span className="zzz pointer-events-none absolute -top-2 right-0 z-30 text-sm font-black text-indigo-200" aria-hidden>Zzz</span>}
            {downNow && (
              <span className="font-display pointer-events-none absolute -top-4 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--surface)] px-1.5 py-px text-[9px] font-black text-[var(--text)] shadow" role="img" aria-label="気絶して眠っている">
                きぜつ💤
              </span>
            )}
            {bubblesVisible && sleeping && world.dreaming.includes(r.id) && (
              <span className="dream-bubble pointer-events-none absolute -top-4 left-0 z-30 text-[15px]" role="img" aria-label="夢を見ている">💭</span>
            )}
            {cryingNow && (
              <span className="dream-bubble pointer-events-none absolute -top-4 left-0 z-30 text-[15px]" role="img" aria-label="大泣きしている">💧</span>
            )}
            {/* A cold shows exactly once: the 🤧 suffix on the name
                tag below (the same family as 💤 / 🦉). There is no
                floating marker here and the cold status badge is
                filtered out of the badge row further down — the
                three together read as the mark doubling up. */}
            {fishingNow && <span className="pointer-events-none absolute -right-2 top-0 z-30 text-[13px]" aria-hidden>🎣</span>}
            {buildingNow && <span className="pointer-events-none absolute -right-2 top-0 z-30 text-[13px]" aria-hidden>🔨</span>}
            {umbrellaNow && <span className="pointer-events-none absolute -top-3 left-1/2 z-30 -translate-x-1/2 text-[13px]" aria-hidden>☂️</span>}
            {isRider && <span className="pointer-events-none absolute -top-2 left-0 z-30 text-[10px]" aria-hidden>🙌</span>}
            {/* today's outfit (a judged "wear" gift) + a scarf on
                snowy days / while あったか lasts. The あったか buff's
                own badge is the same 🧣, so when the scarf already
                shows here the badge is skipped — one scarf at the
                neck, never a matching pair on both shoulders. */}
            {(() => {
              const wearing = world.giftFx.wearing[r.id];
              const warmNow = r.statusFx.some((s) => s.key === "warm");
              const wearEmoji = wearing
                ? wearing.includes("帽子") || wearing.includes("ハット")
                  ? "🎩"
                  : wearing.includes("マフラー")
                    ? "🧣"
                    : wearing.includes("マント")
                      ? "🧥"
                      : wearing.includes("リボン")
                        ? "🎀"
                        : wearing.includes("眼鏡") || wearing.includes("メガネ")
                          ? "👓"
                          : wearing.includes("王冠")
                            ? "👑"
                            : "✨"
                : world.weather === "snow" || warmNow
                  ? "🧣"
                  : null;
              const badges = r.statusFx.filter((s) => s.key !== "cold" && !(s.key === "warm" && wearEmoji === "🧣")).slice(0, 3);
              return (
                <>
                  {wearEmoji ? (
                    <span className="pointer-events-none absolute -left-2 top-4 z-30 text-[13px]" aria-label={wearing ? `${wearing}を身につけている` : warmNow ? "あったかでマフラー姿" : "寒い日の装い"}>{wearEmoji}</span>
                  ) : null}
                  {/* active buff / debuff badges */}
                  {badges.map((s, i) => (
                    <span
                      key={s.key}
                      className="pointer-events-none absolute z-30 text-[11px]"
                      style={{ right: -6, top: 16 + i * 15 }}
                      role="img"
                      aria-label={`${s.label}（${s.source}）`}
                    >
                      {s.emoji}
                    </span>
                  ))}
                </>
              );
            })()}
            {/* soft ground shadow so feet feel planted on the grass */}
            <span aria-hidden className="absolute bottom-0 left-1/2 h-[7%] w-[68%] -translate-x-1/2 rounded-[50%] bg-black/25 blur-[3px]" />
            <span className={fxS?.squash ? "crash-squash block" : "block"}>
            {(() => {
              // Size effects change the sprite's display size in
              // whole cellScale steps only (integer pixels, feet
              // planted at the same spot).
              const sf = world.giftFx.sizeFx[r.id];
              const myScale = Math.max(1, cellScale + (sf === "big" ? 1 : sf === "small" ? -1 : 0));
              if (myScale === cellScale) {
                return <PixelSprite charId={r.id} img={c.pixel} fallbackImg={c.img} state={dState} speedScale={dState === "runR" || dState === "runL" ? runScale : 1} cellW={cellW} cellH={cellH} />;
              }
              const myCellW = (myScale * 48) / dpr;
              const myCellH = (myScale * 64) / dpr;
              return (
                <span className="absolute" style={{ left: snapPx((cellW - myCellW) / 2), top: snapPx(cellH - myCellH), width: myCellW, height: myCellH }}>
                  <PixelSprite charId={r.id} img={c.pixel} fallbackImg={c.img} state={dState} speedScale={dState === "runR" || dState === "runL" ? runScale : 1} cellW={myCellW} cellH={myCellH} />
                </span>
              );
            })()}
            </span>
            {hidingNow && (
              <span
                aria-hidden
                className="pointer-events-none absolute bottom-0 left-1/2 z-30 -translate-x-1/2 leading-none"
                style={{ fontSize: Math.max(18, cellW * 0.8) }}
              >
                {hideCoverFor(hiderIndex(r.id))}
              </span>
            )}
            {!hidingNow && (
              <span className="font-display absolute left-1/2 top-full z-10 mt-0.5 -translate-x-1/2 whitespace-nowrap rounded-full px-1.5 py-px text-[10px] font-bold text-white shadow" style={{ background: c.color, ...((tagRowMap[r.id] ?? 0) > 0 ? { marginTop: 2 - (tagRowMap[r.id] ?? 0) * 19 } : {}) }}>
                {c.name}{resting ? " 💤" : r.state === "nightowl" ? " 🦉" : r.state === "startled" ? " 😳" : ""}{r.cold ? " 🤧" : ""}
              </span>
            )}
          </button>
        );
      })}

      {/* the visiting companion, puttering beside its partner's feet */}
      {compVisible && compMeta && compOwner && (
        <div
          className="pointer-events-none absolute"
          style={{ left: compLeft, top: compTop, width: compCell, height: compCell, zIndex: Math.round(posMap[compOwner.id]?.y ?? 50) + 6 }}
          role="img"
          aria-label={`${compMeta.name}が遊びに来ている`}
        >
          <span aria-hidden className="absolute bottom-0 left-1/2 h-[10%] w-[72%] -translate-x-1/2 rounded-[50%] bg-black/25 blur-[2px]" />
          <CompanionSprite spriteId={compMeta.spriteId} img={compMeta.img} state={compState} cell={compCell} />
          <span className="font-display absolute left-1/2 top-full mt-0.5 -translate-x-1/2 whitespace-nowrap rounded-full px-1.5 py-px text-[9px] font-bold text-white shadow" style={{ background: compMeta.color }}>
            {compMeta.name}
          </span>
        </div>
      )}

      {/* rainbow after the rain: a pale arc over the garden plus a few
          puddle sparkles, shown on the day the rainbow appeared */}
      {world.rainbow && !night && (
        <div className="pointer-events-none absolute inset-0 z-[4]" aria-hidden>
          <svg viewBox="0 0 400 170" className="mx-auto w-[72%]" role="presentation">
            <g fill="none" strokeWidth="5" opacity="0.38">
              <path d="M 20 168 A 180 180 0 0 1 380 168" stroke="#f27979" />
              <path d="M 32 168 A 168 168 0 0 1 368 168" stroke="#f5a65b" />
              <path d="M 44 168 A 156 156 0 0 1 356 168" stroke="#f7dc6f" />
              <path d="M 56 168 A 144 144 0 0 1 344 168" stroke="#82c97e" />
              <path d="M 68 168 A 132 132 0 0 1 332 168" stroke="#6fa8d8" />
              <path d="M 80 168 A 120 120 0 0 1 320 168" stroke="#a58fd0" />
            </g>
          </svg>
          <span className="star-twinkle absolute text-[11px]" style={{ left: "30%", top: "84%" }}>✨</span>
          <span className="star-twinkle absolute text-[9px]" style={{ left: "58%", top: "90%", animationDelay: "0.8s" }}>✨</span>
          <span className="star-twinkle absolute text-[10px]" style={{ left: "76%", top: "86%", animationDelay: "1.5s" }}>✨</span>
        </div>
      )}

      {/* phase caption */}
      <div className="absolute bottom-2 left-2 rounded-full bg-black/35 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
        {night ? "🌙 夜の庭" : evening ? "🌇 夕方の庭" : phase === "morning" ? "🌅 朝の庭" : "☀️ 昼の庭"}
        {world.weather === "rain" ? " ・ ☔ 雨" : world.weather === "snow" ? " ・ ❄ 雪" : ""}
        {liveEvent ? ` ・ ${KIND_META[liveEvent.kind]?.label ?? ""}の最中` : ""}
        {" ・ "}明日は{world.forecast === "rain" ? "☔" : world.forecast === "snow" ? "❄" : "☀"}
      </div>
    </section>
  );
}

// ------------------------------------------------------------ debug panel
// Direct control over the world's state, behind the header's 🛠 button.
// Weather / phase overrides are stored server-side and persist until
// returned to 自動； every operation is written to the diary as a
// 「デバッグ操作」 entry (kind "debug"), so a debug-made change can
// never be mistaken for a natural event later. There is deliberately
// no way to delete the diary itself from here.
type ForceKind = "conversation" | "cooking" | "fight" | "reconcile" | "party" | "fishing" | "hideandseek" | "tag" | "snowman" | "farm" | "building" | "companion" | "nap" | "puddle" | "shootingstar" | "pickup" | "peergift" | "traveler" | "shop" | "birthday" | "logging" | "forage" | "cave" | "smithing" | "preserve" | "boar" | "meal" | "hut" | "craft" | "weave" | "spin" | "explore" | "fortune";
const FORCE_EVENTS: { kind: ForceKind; label: string }[] = [
  { kind: "conversation", label: "日常会話" },
  { kind: "cooking", label: "自炊" },
  { kind: "fight", label: "喧嘩" },
  { kind: "reconcile", label: "仲直り" },
  { kind: "party", label: "どんちゃん騒ぎ" },
  { kind: "fishing", label: "釣り（大物確定）" },
  { kind: "hideandseek", label: "かくれんぼ" },
  { kind: "tag", label: "おにごっこ" },
  { kind: "snowman", label: "雪だるま" },
  { kind: "farm", label: "畑のお世話" },
  { kind: "building", label: "建築工事" },
  { kind: "companion", label: "相棒の訪問" },
  { kind: "nap", label: "お昼寝" },
  { kind: "puddle", label: "水たまり遊び" },
  { kind: "shootingstar", label: "流れ星" },
  { kind: "pickup", label: "拾い物" },
  { kind: "peergift", label: "住民同士のプレゼント" },
  { kind: "traveler", label: "旅人の訪問" },
  { kind: "shop", label: "お店屋さん" },
  { kind: "birthday", label: "誕生日（当日分）" },
  // 開拓編 (frontier land only; the server reports honestly when it can't fire)
  { kind: "logging", label: "🪓 伐採" },
  { kind: "forage", label: "🍄 採集" },
  { kind: "cave", label: "⛏️ 洞窟探検（最深部なら遺物確定）" },
  { kind: "smithing", label: "⚒️ 鍛冶（素材があれば道具進化）" },
  { kind: "preserve", label: "🫙 保存食づくり" },
  { kind: "boar", label: "🐗 畑荒らし（畑と柵の工事中）" },
  { kind: "meal", label: "🫐 そのまま食べる（焚き火の前）" },
  { kind: "hut", label: "🛖 枝の簡易小屋（焚き火の前・木材3）" },
  { kind: "craft", label: "🔧 もづくの工作" },
  { kind: "weave", label: "🧵 らかしゃの布づくり（作業台のあと）" },
  { kind: "spin", label: "🧵 らかしゃの糸紡ぎだけ（作業台のあと）" },
  { kind: "explore", label: "🧭 みとらの探検" },
  { kind: "fortune", label: "🔮 ノクスの占い（引き直し）" },
];
const DBG_STATUS_FX: { key: "focus" | "inspiration" | "warm" | "refreshed" | "fragrant" | "sleepy" | "tummy" | "sulky" | "crash" | "chilly"; label: string; emoji: string }[] = [
  { key: "focus", label: "集中", emoji: "🎯" },
  { key: "inspiration", label: "ひらめき", emoji: "💡" },
  { key: "warm", label: "あったか", emoji: "🧣" },
  { key: "refreshed", label: "スッキリ", emoji: "✨" },
  { key: "fragrant", label: "いい香り", emoji: "🌸" },
  { key: "sleepy", label: "眠気", emoji: "🥱" },
  { key: "tummy", label: "お腹の不調", emoji: "😣" },
  { key: "sulky", label: "しょんぼり", emoji: "😞" },
  { key: "crash", label: "カフェイン切れ", emoji: "😩" },
  { key: "chilly", label: "さむい", emoji: "🥶" },
];
const DBG_FISH = ["あゆ", "ふな", "にじます", "こい", "わかさぎ", "やまめ"];
const DBG_CROPS = ["トマト", "にんじん", "かぼちゃ", "キャベツ", "だいこん"];
const PHASE_OPTS: { key: string; label: string }[] = [
  { key: "morning", label: "🌅 朝" },
  { key: "day", label: "☀️ 昼" },
  { key: "evening", label: "🌇 夕方" },
  { key: "night", label: "🌙 夜" },
];
const WEATHER_OPTS: { key: string; label: string }[] = [
  { key: "sunny", label: "☀️ 晴れ" },
  { key: "rain", label: "☔ 雨" },
  { key: "snow", label: "❄ 雪" },
];

// ------------------------------------------------------------ foldable sections
// Open/closed state for a foldable section, remembered per device in
// localStorage ("hakoniwa-fold:<id>") so a section the user folded
// stays folded on the next visit. Falls back to the given default
// when nothing is stored (or storage is unavailable).
function useFold(id: string, defaultOpen: boolean): [boolean, () => void] {
  const storageKey = `hakoniwa-fold:${id}`;
  const [open, setOpen] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved === "open") return true;
      if (saved === "closed") return false;
    } catch { /* storage unavailable: use the default */ }
    return defaultOpen;
  });
  const toggle = useCallback(() => {
    setOpen((prev) => {
      try { window.localStorage.setItem(storageKey, prev ? "closed" : "open"); } catch { /* ignore */ }
      return !prev;
    });
  }, [storageKey]);
  return [open, toggle];
}

function FoldChevron({ open }: { open: boolean }) {
  return (
    <span aria-hidden="true" className="ml-auto shrink-0 pl-2 text-[12px] text-[var(--dim)]">
      {open ? "▾" : "▸"}
    </span>
  );
}

// One debug-panel section: the heading is a toggle and the section
// starts closed, so opening the panel shows just the section list.
function DebugSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const [open, toggle] = useFold(`debug:${id}`, false);
  return (
    <section aria-label={title} className="mt-5">
      <h3 className="font-display text-sm font-black">
        <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-center gap-1.5 text-left">
          <span>{title}</span>
          <FoldChevron open={open} />
        </button>
      </h3>
      {open && children}
    </section>
  );
}

// One main-screen section with a foldable heading, in the same style
// as the debug panel's sections. Sections watched every day default
// to open; reference collections default to closed.
function MainFoldSection({
  id,
  label,
  title,
  defaultOpen,
  className,
  children,
}: {
  id: string;
  label: string;
  title: string;
  defaultOpen: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [open, toggle] = useFold(`main:${id}`, defaultOpen);
  return (
    <section aria-label={label} className={className}>
      <h2 className="font-display px-1 text-lg font-black">
        <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-center gap-1.5 text-left">
          <span>{title}</span>
          <FoldChevron open={open} />
        </button>
      </h2>
      {open && children}
    </section>
  );
}

// A small foldable block inside the resident detail panel: the
// heading is a toggle and the open/closed state is remembered like
// the other folds ("hakoniwa-fold:panel:<id>").
function PanelFold({
  id,
  title,
  defaultOpen,
  children,
}: {
  id: string;
  title: string;
  defaultOpen: boolean;
  children: ReactNode;
}) {
  const [open, toggle] = useFold(`panel:${id}`, defaultOpen);
  return (
    <div className="mt-3 max-w-md">
      <h3 className="text-[11px] font-bold text-[var(--dim)]">
        <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-center gap-1 text-left">
          <span>{title}</span>
          <FoldChevron open={open} />
        </button>
      </h3>
      {open && children}
    </div>
  );
}

function DebugPanel({
  data,
  getArgs,
  onClose,
  ffActive,
  ffLabel,
  onToggleFf,
  onTowerCollapse,
  onPosePreview,
  onTantrum,
}: {
  data: World;
  getArgs: () => { localHour: number; localDate: string };
  onClose: () => void;
  ffActive: boolean;
  ffLabel: string;
  onToggleFf: () => void;
  onTowerCollapse: (memberIds: string[]) => void;
  onPosePreview: (pose: string) => void;
  onTantrum: (res: { speaker: string; line: string; tantrum: "stomp" | "rampage" }) => void;
}) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["world"] });
  const [msg, setMsg] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [owlId, setOwlId] = useState<string>("mitora");
  const [coldId, setColdId] = useState<string>("mozuku");
  const [dreamId, setDreamId] = useState<string>("mekabu");
  const [dreamPartner, setDreamPartner] = useState<string>("mozuku");
  const [letterId, setLetterId] = useState<string>("rakasha");
  const [diaryId, setDiaryId] = useState<string>("rakasha");
  const [promiseA, setPromiseA] = useState<string>("mekabu");
  const [promiseB, setPromiseB] = useState<string>("mitora");
  const [seasonalId, setSeasonalId] = useState<string>("hanami");
  const [outdoorId, setOutdoorId] = useState<string>("mitora");
  const [dbgItemName, setDbgItemName] = useState("");
  const [tantrumId, setTantrumId] = useState<string>("mekabu");
  const [dbgFxChar, setDbgFxChar] = useState<string>("mozuku");
  const [dbgFxKey, setDbgFxKey] = useState<"focus" | "inspiration" | "warm" | "refreshed" | "fragrant" | "sleepy" | "tummy" | "sulky" | "crash">("focus");
  const [drafts, setDrafts] = useState<Record<string, { hunger: number; energy: number; mood: number; bond: number }>>(() =>
    Object.fromEntries(data.residents.map((r) => [r.id, { hunger: r.hunger, energy: r.energy, mood: r.mood, bond: r.bond }])),
  );
  const [affDrafts, setAffDrafts] = useState<Record<string, number>>(() =>
    Object.fromEntries(data.affinities.map((a) => [`${a.a}+${a.b}`, a.value])),
  );

  const run = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => await fn(),
    onError: () => setMsg("うまくいかなかった…もう一度試してみてね。"),
  });
  const call = (fn: () => Promise<unknown>, okMsg: string) => {
    setMsg("");
    run.mutate(fn, {
      onSuccess: () => {
        setMsg(okMsg);
        invalidate();
      },
    });
  };
  const force = useMutation({
    mutationFn: async (kind: ForceKind) => await api.debugForceEvent({ kind, ...getArgs() }),
    onSuccess: (res, kind) => {
      const label = FORCE_EVENTS.find((e) => e.kind === kind)?.label ?? kind;
      setMsg(res.fired ? `イベント「${label}」を発火したよ。` : `イベント「${label}」は条件が合わず発火しなかった（起きている人数・時間帯・天気を確認してね）。`);
      invalidate();
    },
    onError: () => setMsg("イベントを起こせなかった…もう一度試してみてね。"),
  });
  const sleepJump = useMutation({
    mutationFn: async (v: { mode: "jump" | "allIndoor" | "mixOutdoor"; outdoorId?: string }) =>
      await api.debugSleep({ mode: v.mode, outdoorId: v.outdoorId as ResidentId | undefined, ...getArgs() }),
    onSuccess: (_res, v) => {
      const wet = data.weather !== "sunny";
      setMsg(
        wet
          ? `${data.weather === "rain" ? "雨" : "雪"}の夜は外で寝ると風邪をひくので、全員屋根の下で寝かせたよ（外寝指定も含めて）。`
          : v.mode === "allIndoor"
            ? "全員、家の中のベッドで寝かせたよ。室内ビューで見てみて。"
            : v.mode === "mixOutdoor"
              ? `${CHAR[v.outdoorId ?? "mitora"]?.name ?? ""}だけ外で寝かせたよ。庭と室内の両方を見てみて。`
              : "就寝シーンにジャンプしたよ。庭（外で寝ちゃった子）と室内（ベッドの子）の両方を見てみて。",
      );
      invalidate();
    },
    onError: () => setMsg("寝かせられなかった…もう一度試してみてね。"),
  });
  const owl = useMutation({
    mutationFn: async (id: string) => await api.debugNightOwl({ characterId: id as ResidentId, ...getArgs() }),
    onSuccess: (_res, id) => {
      setMsg(`${CHAR[id]?.name ?? ""}の夜更かしを発火したよ。ほかの子はベッドで寝ているはず。`);
      invalidate();
    },
    onError: () => setMsg("夜更かしを起こせなかった…もう一度試してみてね。"),
  });

  const tantrum = useMutation({
    mutationFn: async (v: { id: string; kind: "stomp" | "rampage" }) =>
      await api.debugTantrum({ characterId: v.id as ResidentId, kind: v.kind, ...getArgs() }),
    onSuccess: (res, v) => {
      const nm = CHAR[v.id]?.name ?? "";
      if (res.tantrum) {
        onTantrum({ speaker: res.speaker, line: res.line, tantrum: res.tantrum });
        setMsg(`${nm}が${res.tantrum === "rampage" ? "大暴れ" : "ジタバタ"}したよ。パネルを閉じて、${nm}のいる場面を見てみて。`);
      } else {
        setMsg(`${nm}は今ねむっていて（または気絶中で）暴れられないみたい。起こしてから試してみて。`);
      }
      invalidate();
    },
    onError: () => setMsg("たんとらむを起こせなかった…もう一度試してみてね。"),
  });

  const busy = run.isPending || force.isPending || sleepJump.isPending || owl.isPending || tantrum.isPending;
  const btn = "rounded-full border border-[var(--border)] bg-[var(--surface2)] px-3 py-1.5 text-[13px] font-bold disabled:opacity-50";
  const btnActive = "rounded-full border border-amber-600 bg-amber-400 px-3 py-1.5 text-[13px] font-bold text-amber-950 disabled:opacity-50";
  const phaseLabel = PHASE_OPTS.find((p) => p.key === data.phase)?.label ?? data.phase;
  const weatherLabel = WEATHER_OPTS.find((w) => w.key === data.weather)?.label ?? data.weather;

  const statRow = (r: Resident) => {
    const c = CHAR[r.id];
    const d = drafts[r.id];
    if (!c || !d) return null;
    const dirty = d.hunger !== r.hunger || d.energy !== r.energy || d.mood !== r.mood || d.bond !== r.bond;
    const slider = (key: "hunger" | "energy" | "mood" | "bond", label: string, icon: string) => (
      <label className="flex items-center gap-2 text-[12px]">
        <span className="w-14 shrink-0 font-bold">{icon} {label}</span>
        <input
          {...FIELDS.debugSetStats[key]}
          type="range"
          aria-label={`${c.name}の${label}`}
          value={d[key]}
          onChange={(e) => setDrafts((prev) => ({ ...prev, [r.id]: { ...d, [key]: Number(e.target.value) } }))}
          className="min-w-0 flex-1 accent-amber-600"
        />
        <span className="w-8 shrink-0 text-right font-bold tabular-nums">{d[key]}</span>
      </label>
    );
    return (
      <div key={r.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
        <div className="flex items-center gap-2">
          <img src={c.img} alt="" className="h-8 w-6 object-contain" />
          <span className="font-display text-[13px] font-black" style={{ color: c.ink }}>{c.name}</span>
          <span className="text-[11px] text-[var(--dim)]">現在：お腹{r.hunger}・元気{r.energy}・機嫌{r.mood}・なつき{r.bond}</span>
          <button
            type="button"
            disabled={!dirty || busy}
            onClick={() => call(async () => await api.debugSetStats({ characterId: r.id as ResidentId, ...d }), `${c.name}のバロメータを反映したよ。`)}
            className={`ml-auto ${dirty ? btnActive : btn}`}
          >
            反映
          </button>
        </div>
        <div className="mt-2 grid gap-1.5">
          {slider("hunger", "お腹", "🍙")}
          {slider("energy", "元気", "⚡")}
          {slider("mood", "機嫌", "💗")}
          {slider("bond", "なつき", "🌸")}
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => call(async () => await api.debugCollapse({ characterId: r.id as ResidentId }), `${c.name}が次の表示更新で力尽きて眠り落ちるよ。近くに元気な子がいれば、寝床まで運んでもらえるはず。`)}
          className={`${btn} mt-2`}
        >
          💤 気絶させる（元気0＋猶予短縮）
        </button>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="デバッグパネル">
      <button type="button" aria-label="デバッグパネルを閉じる" onClick={onClose} className="hidden flex-1 bg-black/40 sm:block" />
      <div className="ml-auto h-full w-full max-w-md overflow-y-auto border-l-4 border-dashed border-amber-500 bg-[var(--surface)] p-4 shadow-xl">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-lg font-black">🛠 デバッグモード</h2>
          <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-black text-amber-950">DEBUG</span>
          <button type="button" onClick={onClose} aria-label="閉じる" className="ml-auto rounded-full border border-[var(--border)] bg-[var(--surface2)] px-3 py-1.5 text-[13px] font-bold">
            閉じる
          </button>
        </div>
        <p className="mt-1 text-[12px] leading-relaxed text-[var(--dim)]">
          世界の状態を直接いじるパネル。各セクションは見出しタップで開閉できて、開閉状態はこの端末に保存されるよ。天気と時間帯の上書きは、このパネルを閉じても「自動」に戻すまで維持されるよ。操作は世界の記録に「🛠 デバッグ操作」として残る（記録そのものを消す機能はないよ）。
        </p>
        <p className="mt-2 rounded-xl bg-[var(--surface2)] px-3 py-2 text-[12px] font-bold" role="status">
          現在：{phaseLabel}・{weatherLabel}
          {data.overrides.phase ? `（時間帯は${PHASE_OPTS.find((p) => p.key === data.overrides.phase)?.label ?? ""}で上書き中）` : ""}
          {data.overrides.weather ? `（天気は${WEATHER_OPTS.find((w) => w.key === data.overrides.weather)?.label ?? ""}で上書き中）` : ""}
          {ffActive ? `・⏩ 早送り中（${ffLabel}）` : ""}
        </p>
        {msg && <p className="mt-2 rounded-xl bg-amber-100 px-3 py-2 text-[12px] font-bold text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" role="status">{msg}</p>}

        <DebugSection id="weather" title="🌦 天気">
        <div className="mt-2 flex flex-wrap gap-1.5">
          {WEATHER_OPTS.map((w) => (
            <button key={w.key} type="button" disabled={busy} aria-pressed={data.overrides.weather === w.key}
              onClick={() => call(async () => await api.debugSetWeather({ weather: w.key as "sunny" | "rain" | "snow" }), `天気を${w.label}に上書きしたよ。`)}
              className={data.overrides.weather === w.key ? btnActive : btn}>
              {w.label}
            </button>
          ))}
          <button type="button" disabled={busy} aria-pressed={data.overrides.weather === null} aria-label="天気を自動に戻す"
            onClick={() => call(async () => await api.debugSetWeather({ weather: null }), "天気を自動（カレンダー判定）に戻したよ。")}
            className={data.overrides.weather === null ? btnActive : btn}>
            🔄 自動に戻す
          </button>
        </div>

        </DebugSection>

        <DebugSection id="phase" title="🕰 時間帯と早送り">
        <div className="mt-2 flex flex-wrap gap-1.5">
          {PHASE_OPTS.map((p) => (
            <button key={p.key} type="button" disabled={busy} aria-pressed={data.overrides.phase === p.key}
              onClick={() => call(async () => await api.debugSetPhase({ phase: p.key as "morning" | "day" | "evening" | "night" }), `時間帯を${p.label}に上書きしたよ。`)}
              className={data.overrides.phase === p.key ? btnActive : btn}>
              {p.label}
            </button>
          ))}
          <button type="button" disabled={busy} aria-pressed={data.overrides.phase === null} aria-label="時間帯を自動に戻す"
            onClick={() => call(async () => await api.debugSetPhase({ phase: null }), "時間帯を自動（実際の時計）に戻したよ。")}
            className={data.overrides.phase === null ? btnActive : btn}>
            🔄 自動に戻す
          </button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button type="button" aria-pressed={ffActive} onClick={onToggleFf} className={ffActive ? btnActive : btn}>
            {ffActive ? "⏹ 早送りを止める" : "⏩ 早送り（約1800倍速）"}
          </button>
          {ffActive && <span className="text-[12px] font-bold">仮想時刻 {ffLabel} で進んでいるよ。夕→夜→就寝→朝の遷移を通しで見られる。</span>}
        </div>

        </DebugSection>

        <DebugSection id="sleep" title="🌙 夜・就寝の観察">
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" disabled={busy} onClick={() => sleepJump.mutate({ mode: "jump" })} className={btn}>🌙 就寝シーンへジャンプ</button>
          <button type="button" disabled={busy} onClick={() => sleepJump.mutate({ mode: "allIndoor" })} className={btn}>🛏 全員室内で寝かせる</button>
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugWake({}), "全員を起こしたよ（時間帯は朝で上書き中）。")}
            className={btn}>☀️ 全員起こす</button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] font-bold">外で寝かせる子：</span>
          {IDS.map((id) => (
            <button key={id} type="button" aria-pressed={outdoorId === id} onClick={() => setOutdoorId(id)} className={outdoorId === id ? btnActive : btn}>
              {CHAR[id]?.name}
            </button>
          ))}
          <button type="button" disabled={busy} onClick={() => sleepJump.mutate({ mode: "mixOutdoor", outdoorId })} className={btn}>
            ⭐ この子だけ外で寝かせる
          </button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] font-bold">夜更かしさせる子：</span>
          {IDS.map((id) => (
            <button key={id} type="button" aria-pressed={owlId === id} onClick={() => setOwlId(id)} className={owlId === id ? btnActive : btn}>
              {CHAR[id]?.name}
            </button>
          ))}
          <button type="button" disabled={busy} onClick={() => owl.mutate(owlId)} className={btn}>🦉 夜更かしを発火</button>
        </div>

        </DebugSection>

        <DebugSection id="cold" title="🤧 風邪（検証用）">
        <p className="mt-1 text-[12px] text-[var(--dim)]">
          雨の中で寝た子の翌朝に低確率で起きる風邪を、確率に頼らず1人だけ今すぐ発症させる検証ボタン。くしゃみ記録・🤧表示・元気の回復鈍化までの一連が実際に発火する。世話（撫でる・抱っこ・温かい食べ物）2回で早く治り、放っておいても明日には治る。
        </p>
        <p className="mt-1 text-[12px] font-bold">
          現在：{data.residents.some((r) => r.cold)
            ? `${data.residents.filter((r) => r.cold).map((r) => CHAR[r.id]?.name).join("、")}が風邪気味 🤧`
            : "誰も風邪をひいていない"}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] font-bold">風邪をひかせる子：</span>
          {IDS.map((id) => (
            <button key={id} type="button" aria-pressed={coldId === id} onClick={() => setColdId(id)} className={coldId === id ? btnActive : btn}>
              {CHAR[id]?.name}
            </button>
          ))}
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugGiveCold({ characterId: coldId as ResidentId, localDate: getArgs().localDate }), `${CHAR[coldId]?.name ?? ""}に風邪をひかせたよ。記録のくしゃみと🤧表示、ステータスを見てみて。撫でたり温かい食べ物をあげたりすると早く治るよ。`)}
            className={btn}>🤧 風邪をひかせる（1人）</button>
        </div>

        </DebugSection>

        <DebugSection id="dream" title="💭 夢（検証用）">
        <p className="mt-1 text-[12px] text-[var(--dim)]">
          選んだ子に今すぐ夢を見させる（時間帯は夜に上書き）。💭吹き出しと記録（種類「夢」）を確認して、「全員起こす」で朝にすると、確率で夢の話や、悪夢のときは心配イベントが起きる。
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] font-bold">夢を見る子：</span>
          {IDS.map((id) => (
            <button key={id} type="button" aria-pressed={dreamId === id} onClick={() => setDreamId(id)} className={dreamId === id ? btnActive : btn}>
              {CHAR[id]?.name}
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugDream({ characterId: dreamId as ResidentId, mode: "nice", ...getArgs() }), `${CHAR[dreamId]?.name ?? ""}に夢を見させたよ。夜の庭で💭と記録を見てみて。`)}
            className={btn}>💭 夢を見させる</button>
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugDream({ characterId: dreamId as ResidentId, mode: "nightmare", ...getArgs() }), `${CHAR[dreamId]?.name ?? ""}に悪夢を見させたよ。起こすと機嫌ダウンと心配イベントが起きうる。`)}
            className={btn}>😱 悪夢を見させる</button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] font-bold">共有夢の相手：</span>
          {IDS.filter((id) => id !== dreamId).map((id) => (
            <button key={id} type="button" aria-pressed={dreamPartner === id} onClick={() => setDreamPartner(id)} className={dreamPartner === id ? btnActive : btn}>
              {CHAR[id]?.name}
            </button>
          ))}
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugDream({ characterId: dreamId as ResidentId, mode: "shared", partnerId: dreamPartner as ResidentId, ...getArgs() }), "二人に同じ夢を見させたよ。朝の「同じ夢を見た！」と仲の良さアップが起きうる。")}
            className={btn}>💞 共有夢を見させる</button>
        </div>

        </DebugSection>

        <DebugSection id="letters" title="📮 手紙・交換日記・約束（検証用）">
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] font-bold">手紙を書く子：</span>
          {IDS.map((id) => (
            <button key={id} type="button" aria-pressed={letterId === id} onClick={() => setLetterId(id)} className={letterId === id ? btnActive : btn}>
              {CHAR[id]?.name}
            </button>
          ))}
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugLetter({ characterId: letterId as ResidentId, ...getArgs() }), `${CHAR[letterId]?.name ?? ""}が手紙を書いたよ。「せんせいへの手紙」の欄を見てみて。`)}
            className={btn}>✉️ 手紙を書かせる</button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] font-bold">日記を書く子：</span>
          {IDS.map((id) => (
            <button key={id} type="button" aria-pressed={diaryId === id} onClick={() => setDiaryId(id)} className={diaryId === id ? btnActive : btn}>
              {CHAR[id]?.name}
            </button>
          ))}
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugDiary({ characterId: diaryId as ResidentId, ...getArgs() }), `${CHAR[diaryId]?.name ?? ""}が交換日記を書いたよ。記録の「交換日記」フィルタで読める。`)}
            className={btn}>📔 交換日記を書かせる</button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] font-bold">約束の二人：</span>
          {IDS.map((id) => (
            <button key={`pa-${id}`} type="button" aria-pressed={promiseA === id} onClick={() => setPromiseA(id)} className={promiseA === id ? btnActive : btn}>
              {CHAR[id]?.name}
            </button>
          ))}
          <span className="text-[12px] font-bold">×</span>
          {IDS.filter((id) => id !== promiseA).map((id) => (
            <button key={`pb-${id}`} type="button" aria-pressed={promiseB === id} onClick={() => setPromiseB(id)} className={promiseB === id ? btnActive : btn}>
              {CHAR[id]?.name}
            </button>
          ))}
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugPromise({ a: promiseA as ResidentId, b: promiseB as ResidentId, ...getArgs() }), "二人の約束を今日期限で登録したよ。庭を開き直すと、二人が同じ場所にいれば約束イベントが起きる。")}
            className={btn}>🤞 約束を今日期限で登録</button>
        </div>

        </DebugSection>

        <DebugSection id="seasonal" title="✨ 落とし物・いきもの・行事（検証用）">
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugLostItem({ ...getArgs() }), "庭に落とし物を出現させたよ。光っている場所をタップするか、住民が見つけるのを待ってみて。")}
            className={btn}>✨ 落とし物を出現させる</button>
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugCreature({ kind: "butterfly", ...getArgs() }), "ちょうちょを呼んだよ。花壇のあたりを見てみて。")}
            className={btn}>🦋 ちょうちょを呼ぶ</button>
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugCreature({ kind: "bird", ...getArgs() }), "小鳥を呼んだよ。大きな木のあたりを見てみて。")}
            className={btn}>🐦 小鳥を呼ぶ</button>
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugCreature({ kind: "frog", ...getArgs() }), "カエルを呼んだよ。池のほとりを見てみて（池が完成していないと呼べない）。")}
            className={btn}>🐸 カエルを呼ぶ</button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] font-bold">行事：</span>
          {[
            { id: "hanami", label: "🌸 お花見" },
            { id: "tanabata", label: "🎋 七夕" },
            { id: "suika", label: "🍉 スイカ" },
            { id: "hanabi", label: "🎆 花火" },
            { id: "ochiba", label: "🍂 落ち葉集め" },
            { id: "tsukimi", label: "🌕 お月見" },
            { id: "yakiimo", label: "🍠 焼き芋" },
          ].map((s) => (
            <button key={s.id} type="button" aria-pressed={seasonalId === s.id} onClick={() => setSeasonalId(s.id)} className={seasonalId === s.id ? btnActive : btn}>
              {s.label}
            </button>
          ))}
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugSeasonal({ eventId: seasonalId as "hanami" | "tanabata" | "suika" | "hanabi" | "ochiba" | "tsukimi" | "yakiimo", ...getArgs() }), "季節の行事を発火したよ（屋外に2人以上必要）。記録とアルバムを見てみて。")}
            className={btn}>🎆 行事を発火</button>
        </div>

        </DebugSection>

        <DebugSection id="stats" title="📊 みんなのバロメータ">
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" disabled={busy} onClick={() => call(async () => await api.debugPreset({ preset: "full" }), "全員満腹にしたよ。")} className={btn}>全員満腹</button>
          <button type="button" disabled={busy} onClick={() => call(async () => await api.debugPreset({ preset: "genki" }), "全員元気MAXにしたよ。")} className={btn}>全員元気MAX</button>
          <button type="button" disabled={busy} onClick={() => call(async () => await api.debugPreset({ preset: "sleepy" }), "全員を眠くしたよ。")} className={btn}>全員眠くする</button>
          <button type="button" disabled={busy} onClick={() => call(async () => await api.debugPreset({ preset: "hungry" }), "全員お腹ペコペコにしたよ。自炊が起きやすくなる。")} className={btn}>全員ペコペコ</button>
          <button type="button" disabled={busy} onClick={() => call(async () => await api.debugPreset({ preset: "cheer" }), "全員ごきげんMAXにしたよ。")} className={btn}>全員ごきげんMAX</button>
        </div>
        <div className="mt-2 grid gap-2">{data.residents.map(statRow)}</div>

        </DebugSection>

        <DebugSection id="affinity" title="💗 仲の良さ（二人ごと）">
        <div className="mt-2 grid gap-1.5">
          {data.affinities.map((a) => {
            const key = `${a.a}+${a.b}`;
            const v = affDrafts[key] ?? a.value;
            return (
              <label key={key} className="flex items-center gap-2 text-[12px]">
                <span className="w-28 shrink-0 font-bold">
                  <span style={{ color: CHAR[a.a]?.ink }}>{CHAR[a.a]?.name}</span> × <span style={{ color: CHAR[a.b]?.ink }}>{CHAR[a.b]?.name}</span>
                </span>
                <input
                  type="range" min={0} max={100} step={1}
                  aria-label={`${CHAR[a.a]?.name}と${CHAR[a.b]?.name}の仲の良さ`}
                  value={v}
                  onChange={(e) => setAffDrafts((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
                  onPointerUp={() => { if (v !== a.value) call(async () => await api.debugSetAffinity({ a: a.a as ResidentId, b: a.b as ResidentId, value: v }), `${CHAR[a.a]?.name}と${CHAR[a.b]?.name}の仲の良さを ${v} にしたよ。`); }}
                  onKeyUp={() => { if (v !== a.value) call(async () => await api.debugSetAffinity({ a: a.a as ResidentId, b: a.b as ResidentId, value: v }), `${CHAR[a.a]?.name}と${CHAR[a.b]?.name}の仲の良さを ${v} にしたよ。`); }}
                  className="min-w-0 flex-1 accent-amber-600"
                />
                <span className="w-8 shrink-0 text-right font-bold tabular-nums">{v}</span>
              </label>
            );
          })}
        </div>

        </DebugSection>

        <DebugSection id="companion" title="🐾 相棒の訪問">
        <p className="mt-1 text-[12px] text-[var(--dim)]">
          めかぶの相棒くろねこ（黒猫）と、もづくの相棒つくろボット（修理ロボット）を今すぐ呼べる。来訪中は相棒がその子のそばをうろうろして、約25分で帰っていく。
        </p>
        <p className="mt-1 text-[12px] font-bold">
          現在：{data.visitor
            ? `${COMPANION_META[data.visitor.kind]?.name ?? ""}が来訪中（${CHAR[data.visitor.ownerId]?.name ?? ""}のそば）`
            : "相棒は来ていない"}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugCompanion({ kind: "cat", ...getArgs() }), "くろねこを呼んだよ。めかぶのそばを見てみて。")}
            className={btn}>🐈‍⬛ くろねこを呼ぶ</button>
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugCompanion({ kind: "bot", ...getArgs() }), "つくろボットを呼んだよ。もづくのそばを見てみて。")}
            className={btn}>🤖 つくろボットを呼ぶ</button>
          <button type="button" disabled={busy || !data.visitor}
            onClick={() => call(async () => await api.debugCompanion({ kind: "bye", ...getArgs() }), "相棒は帰っていったよ。")}
            className={btn}>👋 帰ってもらう</button>
        </div>

        </DebugSection>

        <DebugSection id="events" title="🎲 イベント強制発火">
        <div className="mt-2 flex flex-wrap gap-1.5">
          {FORCE_EVENTS.map((e) => (
            <button key={e.kind} type="button" disabled={busy} onClick={() => force.mutate(e.kind)} className={btn}>{e.label}</button>
          ))}
          <button type="button" disabled={busy}
            onClick={() => { onTowerCollapse(["mekabu", "mozuku", "rakasha"]); setMsg("タワー崩壊を起こしたよ（庭の3人で記録される）。"); }}
            className={btn}>タワー崩壊</button>
        </div>
        <p className="mt-1 text-[11px] text-[var(--dim)]">条件（起きている人数など）が合わないイベントは発火しない。その場合は上の時間帯・バロメータで条件を整えてから試してね。</p>

        </DebugSection>

        <DebugSection id="items" title="🧺 持ち物箱と状態効果">
        <div className="mt-2">
          {data.itemBox.length === 0 ? (
            <p className="text-[12px] text-[var(--dim)]">持ち物箱は空っぽ。</p>
          ) : (
            <p className="text-[12px] text-[var(--dim)]">
              持ち物箱：{data.itemBox.map((r) => `${r.itemName}×${r.qty}`).join("、")}
            </p>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <input
              aria-label="持ち物箱に追加するアイテム名"
              {...FIELDS.debugAddItem.itemName}
              value={dbgItemName}
              onChange={(e) => setDbgItemName(e.target.value)}
              placeholder="例：ネジ"
              className="min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-[13px] outline-none"
            />
            <button
              type="button"
              disabled={busy || !dbgItemName.trim()}
              onClick={() => {
                const name = dbgItemName.trim();
                if (!name) return;
                setDbgItemName("");
                call(async () => await api.debugAddItem({ itemName: name }), `持ち物箱に「${name}」を追加したよ。`);
              }}
              className={btn}
            >
              持ち物箱に追加
            </button>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <select
            aria-label="状態効果を付ける住民"
            value={dbgFxChar}
            onChange={(e) => setDbgFxChar(e.target.value)}
            className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-[13px]"
          >
            {IDS.map((id) => (
              <option key={id} value={id}>{CHAR[id]?.name ?? id}</option>
            ))}
          </select>
          <select
            aria-label="状態効果の種類"
            value={dbgFxKey}
            onChange={(e) => setDbgFxKey(e.target.value as typeof dbgFxKey)}
            className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-[13px]"
          >
            {DBG_STATUS_FX.map((s) => (
              <option key={s.key} value={s.key}>{s.emoji} {s.label}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy}
            onClick={() => call(async () => await api.debugStatusFx({ characterId: dbgFxChar as ResidentId, key: dbgFxKey, mode: "add" }), "状態効果を付けたよ（3時間）。")}
            className={btn}
          >
            付ける
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => call(async () => await api.debugStatusFx({ characterId: dbgFxChar as ResidentId, key: dbgFxKey, mode: "remove" }), "状態効果を外したよ。")}
            className={btn}
          >
            外す
          </button>
        </div>

        </DebugSection>

        <DebugSection id="tantrum" title="😤 すね・大暴れ（検証用）">
        <p className="mt-1 text-[12px] text-[var(--dim)]">すねたんとらむを、その場で発火させるよ。本物と同じく記録と記憶に残って、元気も少し使う（ジタバタ1／大暴れ2）。寝ている子・気絶中の子は暴れられないよ。</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <select
            aria-label="たんとらむを起こす住民"
            value={tantrumId}
            onChange={(e) => setTantrumId(e.target.value)}
            className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-[13px]"
          >
            {IDS.map((id) => (
              <option key={id} value={id}>{CHAR[id]?.name ?? id}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy}
            onClick={() => tantrum.mutate({ id: tantrumId, kind: "stomp" })}
            className={btn}
          >
            💢 ジタバタ（段階2）
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => tantrum.mutate({ id: tantrumId, kind: "rampage" })}
            className={btn}
          >
            💢💢 大暴れ（段階3）
          </button>
        </div>
        </DebugSection>

        <DebugSection id="poses" title="🎭 ポーズ確認（新規9行）">
        <p className="mt-1 text-[12px] text-[var(--dim)]">押すと、全員がいま見えている場面でそのポーズを20秒ほどとるよ（表示だけ・記録には残らない）。</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {([
            ["fishing", "🎣 釣り"],
            ["cooking", "🍳 料理"],
            ["build", "🔨 工事"],
            ["farm", "💧 水やり・収穫"],
            ["startled", "😳 びっくり"],
            ["faint", "💤 ぱたっ（気絶）"],
            ["sorry", "🙇 ごめんね"],
            ["frolic", "🎉 はしゃぐ"],
            ["cry", "😭 大泣き"],
          ] as const).map(([pose, label]) => (
            <button
              key={pose}
              type="button"
              onClick={() => {
                onPosePreview(pose);
                setMsg(`ポーズ「${label}」を全員に表示したよ。庭／室内を見てみて。`);
              }}
              className={btn}
            >
              {label}
            </button>
          ))}
        </div>

        </DebugSection>

        <DebugSection id="atlas" title="🎨 アトラス一覧">
          <p className="mt-1 text-[12px] text-[var(--dim)]">みんなのドット絵ポーズ全32行の見本。★は新しいポーズ（釣り・料理・工事・水やり収穫・びっくり・ぱたっ・ごめんね・はしゃぐ・大泣き）。睡眠ポーズは敷物を描かない形に統一したよ。</p>
          <div className="mt-2 grid gap-2">
            <figure className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
              <img src={atlasOverviewAll} alt="全住民のアトラス一覧（全32行・1コマ目）" className="w-full" loading="lazy" />
              <figcaption className="px-3 py-2 text-[12px] font-bold text-[var(--dim)]">全員まとめ（各行1コマ目）</figcaption>
            </figure>
            {([
              ["めかぶ", atlasOverviewMekabu],
              ["もづく", atlasOverviewMozuku],
              ["らかしゃ", atlasOverviewRakasha],
              ["みとら", atlasOverviewMitora],
              ["ノクス", atlasOverviewNox],
            ] as const).map(([name, src]) => (
              <details key={name} className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
                <summary className="cursor-pointer px-3 py-2.5 text-[13px] font-black">{name} の全行（全フレーム）</summary>
                <img src={src} alt={`${name}のアトラス一覧（全32行・全フレーム）`} className="w-full" loading="lazy" />
              </details>
            ))}
          </div>
        </DebugSection>

        <DebugSection id="pantry" title="🍳 在庫と畑">
        <div className="mt-2 grid gap-1.5">
          {data.pantry.length === 0 && <p className="text-[12px] text-[var(--dim)]">在庫は空っぽ。下のボタンで足せるよ。</p>}
          {data.pantry.map((p) => (
            <div key={`${p.kind}-${p.itemName}`} className="flex items-center gap-2 text-[13px]">
              <span className="font-bold">{p.kind === "fish" ? "🐟" : "🥬"} {p.itemName} ×{p.qty}</span>
              <span className="ml-auto flex gap-1.5">
                <button type="button" disabled={busy} aria-label={`${p.itemName}を1つ減らす`}
                  onClick={() => call(async () => await api.debugPantry({ itemName: p.itemName, kind: p.kind as "fish" | "crop", delta: -1 }), `${p.itemName}を1つ減らしたよ。`)} className={btn}>−1</button>
                <button type="button" disabled={busy} aria-label={`${p.itemName}を1つ増やす`}
                  onClick={() => call(async () => await api.debugPantry({ itemName: p.itemName, kind: p.kind as "fish" | "crop", delta: 1 }), `${p.itemName}を1つ増やしたよ。`)} className={btn}>＋1</button>
              </span>
            </div>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {DBG_FISH.map((f) => (
            <button key={f} type="button" disabled={busy} onClick={() => call(async () => await api.debugPantry({ itemName: f, kind: "fish", delta: 1 }), `🐟 ${f}を在庫に足したよ。`)} className={btn}>🐟 {f} ＋</button>
          ))}
          {DBG_CROPS.map((f) => (
            <button key={f} type="button" disabled={busy} onClick={() => call(async () => await api.debugPantry({ itemName: f, kind: "crop", delta: 1 }), `🥬 ${f}を在庫に足したよ。`)} className={btn}>🥬 {f} ＋</button>
          ))}
        </div>
        <div className="mt-2">
          <button type="button" disabled={busy} onClick={() => call(async () => await api.debugFarmRipen({}), "畑を全部、実りの段階にしたよ。庭でタップすると収穫できる。")} className={btn}>
            🌱 畑を全部・即実りにする
          </button>
        </div>

        </DebugSection>

        <DebugSection id="build" title="🏗️ 建築・ステージ">
        <p className="mt-1 text-[12px] text-[var(--dim)]">
          {data.kaitaku.active ? "現在の開拓段階" : "現在のステージ"}：{data.build.stage}/10 完成
          {data.build.current ? `・建築中「${data.build.current.name}」${data.build.progress}%` : "・全部完成！"}
          {data.build.completedNames.length > 0 ? `（完成済み：${data.build.completedNames.join("、")}）` : ""}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" disabled={busy || !data.build.current}
            onClick={() => call(async () => await api.debugBuildProgress({ ...getArgs() }), "建築進捗を+10%したよ。")}
            className={btn}>進捗 +10%</button>
          <button type="button" disabled={busy || !data.build.current}
            onClick={() => call(async () => await api.debugBuildComplete({ ...getArgs() }), "現在のプロジェクトを完成させたよ。庭と記録を見てみて。")}
            className={btn}>現在のプロジェクトを即完成</button>
          {confirm === "buildReset" ? (
            <button type="button" disabled={busy} onClick={() => { setConfirm(null); call(async () => await api.debugBuildReset({}), "ステージを更地にリセットしたよ。住民と記録はそのまま。"); }} className={btnActive}>
              ほんとに更地に戻す？（住民・記録は残る）
            </button>
          ) : (
            <button type="button" onClick={() => setConfirm("buildReset")} className={btn}>ステージを更地に再リセット</button>
          )}
        </div>

        </DebugSection>

        <DebugSection id="kaitaku" title="🏕️ 開拓">
        <p className="mt-1 text-[12px] text-[var(--dim)]">
          {data.kaitaku.active
            ? `開拓${data.kaitaku.day}日目（${data.kaitaku.cycle}つ目の土地）・開拓段階 ${data.build.stage}/10・洞窟は${CAVE_LAYER_UI[data.kaitaku.caveDepth]}まで`
            : "まだ元の庭で暮らしている（開拓前）。"}
          ・解放フラグ：{data.kaitaku.unlockForce === null ? `自動（${data.kaitaku.naturalUnlocked ? "解放済み" : "未解放"}）` : data.kaitaku.unlockForce ? "強制ON" : "強制OFF"}
        </p>
        <p className="mt-1 text-[11px] text-[var(--dim)]">※ 解放フラグをONにしても勝手に旅立つことはない。旅立ちは庭づくりパネルの確認つきボタンからだけ。</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" disabled={busy} onClick={() => call(async () => await api.debugKaitakuUnlock({ force: true }), "開拓解放フラグを強制ONにしたよ。")} className={data.kaitaku.unlockForce === true ? btnActive : btn}>解放 強制ON</button>
          <button type="button" disabled={busy} onClick={() => call(async () => await api.debugKaitakuUnlock({ force: false }), "開拓解放フラグを強制OFFにしたよ。")} className={data.kaitaku.unlockForce === false ? btnActive : btn}>解放 強制OFF</button>
          <button type="button" disabled={busy} onClick={() => call(async () => await api.debugKaitakuUnlock({ force: null }), "開拓解放フラグを自動に戻したよ。")} className={data.kaitaku.unlockForce === null ? btnActive : btn}>自動に戻す</button>
        </div>
        {data.kaitaku.active && (
          <>
            <p className="mt-2 text-[12px] font-bold">素材の増減</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {(["wood", "stone", "clay", "copper", "iron"] as const).map((m) => (
                <span key={m} className="flex items-center gap-1">
                  <button type="button" disabled={busy} onClick={() => call(async () => await api.debugKaitakuMaterial({ material: m, delta: -10 }), `${MATERIAL_UI[m]?.label}を−10したよ。`)} className={btn}>−10</button>
                  <span className="text-[12px] tabular-nums">{MATERIAL_UI[m]?.emoji}{data.kaitaku.materials[m]}</span>
                  <button type="button" disabled={busy} onClick={() => call(async () => await api.debugKaitakuMaterial({ material: m, delta: 10 }), `${MATERIAL_UI[m]?.label}を+10したよ。`)} className={btn}>+10</button>
                </span>
              ))}
            </div>
            <p className="mt-2 text-[12px] font-bold">道具の段階</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {(["axe", "pick", "rod"] as const).map((t) =>
                [0, 1, 2, 3].map((tier) => (
                  <button key={`${t}-${tier}`} type="button" disabled={busy}
                    onClick={() => call(async () => await api.debugKaitakuTool({ tool: t, tier }), `${TOOL_UI[t]?.label}を${TIER_UI[tier]}にしたよ。`)}
                    className={data.kaitaku.tools[t] === tier ? btnActive : btn}>
                    {TOOL_UI[t]?.emoji}{TIER_UI[tier]}
                  </button>
                )),
              )}
            </div>
            <p className="mt-2 text-[12px] font-bold">開拓段階ジャンプ</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {Array.from({ length: 11 }, (_, i) => (
                <button key={i} type="button" disabled={busy}
                  onClick={() => call(async () => await api.debugKaitakuStage({ stage: i }), `開拓段階を${i}/10にしたよ。`)}
                  className={data.build.stage === i ? btnActive : btn}>
                  {i}
                </button>
              ))}
            </div>
          </>
        )}
        </DebugSection>

        <DebugSection id="interior" title="🛋️ 内装の改築">
        <p className="mt-1 text-[12px] text-[var(--dim)]">
          おうちの備品レベル：{data.furnish.house}/3{data.interiors.remodeledToday ? "・今日の改築は済み" : ""}
          {data.interiors.houseDesign ? `・いまの内装は${CHAR[data.interiors.houseDesign.proposer]?.name ?? ""}案『${data.interiors.houseDesign.name}』` : ""}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" disabled={busy || !data.build.unlocked.includes("house")}
            onClick={() => call(async () => await api.debugInteriorRemodel({ which: "house", ...getArgs() }), "改築案を強制生成したよ。おうちの中の「模様替え」パネルで案を選んでね（1日1回の制限も解除済み）。")}
            className={btn}>改築案を強制生成</button>
        </div>

        </DebugSection>

        <DebugSection id="reset" title="⚠️ リセット（確認つき）">
        <div className="mt-2 flex flex-wrap gap-1.5">
          {confirm === "counts" ? (
            <button type="button" disabled={busy} onClick={() => { setConfirm(null); call(async () => await api.debugResetCounts({}), "ふれあい回数をリセットしたよ。"); }} className={btnActive}>
              ほんとにふれあい回数をリセットする？
            </button>
          ) : (
            <button type="button" onClick={() => setConfirm("counts")} className={btn}>ふれあい回数をリセット</button>
          )}
          {confirm === "bonds" ? (
            <button type="button" disabled={busy} onClick={() => { setConfirm(null); call(async () => await api.debugResetBonds({}), "全員のなつき度を50に戻したよ。"); }} className={btnActive}>
              ほんとになつき度を全員50に戻す？
            </button>
          ) : (
            <button type="button" onClick={() => setConfirm("bonds")} className={btn}>なつき度を全員50に戻す</button>
          )}
        </div>
        </DebugSection>
        <p className="mt-4 text-[11px] leading-relaxed text-[var(--dim)]">
          ※ 天気・時間帯の上書きは「自動に戻す」を押すまで残り続けます。早送りはこの端末だけの仮想時計で、止めると実際の時刻に戻ります。
        </p>
      </div>
    </div>
  );
}

// ------------------------------------------------------------ the house interior
// The second scene: inside the cottage (kitchen left, living center,
// desk, and the bed corner on the right of the painting). Only residents
// whose server-side location is "indoor" appear here — the garden never
// shows them at the same time, so the two views can't disagree.
// Movement uses the same anti-shimmer discipline as the garden: a JS
// rAF glide driver with every frame snapped to whole device pixels, and
// destinations are floor spots only (never on the beds, the table, the
// stove or the desk). Touch mirrors the garden's core gestures: tap =
// poke (spam = angry), head rub = pet, long press = hug, and a drag
// past the lift threshold pinches the resident up — carried around
// the room still asleep if they were sleeping, swung dizzy by fast
// travel exactly like the garden (a swung sleeper wakes startled on
// landing). Releasing a held resident beyond the room's edge throws
// them outside into the garden: the server moves their place for
// real and they land by the building's entrance. Only the tower
// stacking stays garden-only. A collapsed resident is never lifted.
const INDOOR_SPOTS: Record<string, { x: number; y: number; label: string }> = {
  kitchenIn: { x: 15, y: 70, label: "台所" },
  windowSide: { x: 36, y: 70, label: "窓辺" },
  living: { x: 45, y: 88, label: "リビング" },
  rug: { x: 58, y: 86, label: "ラグの上" },
  desk: { x: 63, y: 68, label: "机の前" },
  bedsFront: { x: 80, y: 92, label: "ベッドの前" },
};
const INDOOR_SPOT_KEYS = Object.keys(INDOOR_SPOTS);
// Sleeping places are anchored PER PAINTING, like the garden's
// facility layout: each furnishing level shows a different picture,
// and the beds / bags sit in different places in each (levels 0-2 of
// the house share one futon row; level 3 is a different room with
// framed beds along the wall; the tent's bag row jumps ~10% up at
// level 3). A single fixed table put sleepers in mid-air over most
// levels. The tables below are hand-measured from the built-in
// paintings (visual grounding of each futon / bag: anchor = bbox
// center x, bbox bottom − 3.5, the feet-anchor convention). When the
// displayed painting is a world's own adopted generated interior,
// the layout measured at adoption time (world.interiors.anchors for
// this slot) replaces the built-in table — same rule as the garden.
// House futons, back to front (yellow / navy / teal / light / green).
const HOUSE_BED_SPOTS_BY_LEVEL: { x: number; y: number }[][] = [
  // level 0 (bare room, futons on the floor)
  [{ x: 53, y: 66 }, { x: 57, y: 70 }, { x: 63, y: 75 }, { x: 70, y: 82 }, { x: 79, y: 93 }],
  // level 1 (+ rug and lantern; the futon row is unchanged)
  [{ x: 53, y: 66 }, { x: 57, y: 70 }, { x: 63, y: 75 }, { x: 70, y: 82 }, { x: 79, y: 93 }],
  // level 2 (+ table, shelf, kitchen corner; futons unchanged)
  [{ x: 53, y: 66 }, { x: 57, y: 70 }, { x: 63, y: 75 }, { x: 70, y: 82 }, { x: 79, y: 93 }],
  // level 3 (the finished room: framed beds along the right wall)
  [{ x: 67, y: 55 }, { x: 73, y: 62 }, { x: 79, y: 69 }, { x: 84, y: 77 }, { x: 87, y: 85 }],
];
// The tent interior (the shelter before the house exists): floor spots
// on the painted groundsheet in front of the sleeping bags, and the
// five painted sleeping bags (teal / rust / cream / navy / plum, left
// to right) for sleepers. Tent sleepers use the ground-blanket frame,
// so they read as tucked into bags, not futons.
const TENT_INDOOR_SPOTS: Record<string, { x: number; y: number; label: string }> = {
  entrance: { x: 15, y: 88, label: "入口" },
  firewood: { x: 29, y: 84, label: "薪のそば" },
  lantern: { x: 46, y: 88, label: "ランタンの下" },
  rug: { x: 58, y: 92, label: "むしろの上" },
  crate: { x: 74, y: 90, label: "木箱のそば" },
  gear: { x: 22, y: 94, label: "荷物の前" },
};
const TENT_INDOOR_SPOT_KEYS = Object.keys(TENT_INDOOR_SPOTS);
// 開拓編, before the first cloth: the "tent" is a branch-and-leaf
// lean-to, and its interior is this one painting at every furnishing
// level. Bag spots hand-measured from the painting (visual grounding:
// bbox centre x, bbox bottom − 3.5 — the feet-anchor convention),
// left to right: teal / rust / cream / navy / plum.
const LEANTO_BAG_SPOTS: { x: number; y: number }[] = [
  { x: 28, y: 85 }, { x: 41, y: 80 }, { x: 52, y: 76 }, { x: 61, y: 73 }, { x: 69, y: 70 },
];
const TENT_BAG_SPOTS_BY_LEVEL: { x: number; y: number }[][] = [
  // level 0 (bags on the bare ground)
  [{ x: 45, y: 73 }, { x: 53, y: 74 }, { x: 61, y: 75 }, { x: 70, y: 76 }, { x: 79, y: 78 }],
  // level 1 (+ lantern and rug; the bag row is unchanged)
  [{ x: 44, y: 73 }, { x: 53, y: 74 }, { x: 61, y: 75 }, { x: 70, y: 76 }, { x: 79, y: 78 }],
  // level 2 (+ cushions and shelf crate; bags unchanged)
  [{ x: 44, y: 72 }, { x: 52, y: 74 }, { x: 61, y: 75 }, { x: 69, y: 76 }, { x: 78, y: 78 }],
  // level 3 (the finished tent: the bag row sits higher in the frame)
  [{ x: 39, y: 67 }, { x: 48, y: 69 }, { x: 58, y: 70 }, { x: 66, y: 72 }, { x: 76, y: 73 }],
];

function IndoorScene({
  world,
  selected,
  onSelect,
  onTouch,
  onThrownOut,
  touchLine,
  bubblesVisible,
  photoSceneRef,
  giftPoses,
  tantrumFx,
  variant = "house",
}: {
  world: World;
  selected: string;
  onSelect: (id: string) => void;
  onTouch: (id: string, kind: TouchKind, nearId?: string, opts?: { thrownOut?: boolean }) => void;
  // A sulk tantrum reported by the touch action (see the garden's
  // prop): only the scene holding the resident plays it.
  tantrumFx: { id: string; kind: "stomp" | "rampage"; key: number } | null;
  // A held resident was released beyond the room's edge and thrown
  // into the garden: the App switches the view to the garden so the
  // landing is on screen.
  onThrownOut: () => void;
  touchLine: { speaker: string; text: string; key: number } | null;
  bubblesVisible: boolean;
  photoSceneRef: MutableRefObject<SceneSnapshot | null>;
  giftPoses: { list: { id: string; pose: string }[]; key: number; dur?: number } | null;
  // "house" = the cottage interior; "tent" = inside the tent, the
  // shelter scene used before the house exists. Same machinery, a
  // different room: backdrop, floor spots and sleeping places.
  variant?: "house" | "tent";
}) {
  const inTent = variant === "tent";
  // 開拓編: until the first cloth is woven on this land, the shelter
  // is a branch-and-leaf lean-to — its interior is the lean-to
  // painting at every furnishing level (no canvas walls yet), and
  // the scene is labelled 仮小屋. The first cloth turns it into the
  // canvas tent and the usual level paintings take over.
  const leanto = inTent && world.kaitaku.active && world.kaitaku.tentTier === 0;
  const tentSceneLabel = leanto ? "仮小屋の中" : "テントの中";
  // The room's painting follows its furnishing level; an adopted
  // generated interior for this world wins over the built-in one.
  const furnishLevel = inTent ? world.furnish.tent : world.furnish.house;
  const interiorImg = leanto
    ? leantoInterior
    : ((inTent ? world.interiors.tentUrl : world.interiors.houseUrl) ??
      (inTent ? TENT_INTERIORS[furnishLevel] : HOUSE_INTERIORS[furnishLevel]) ??
      (inTent ? tentInterior : houseInterior));
  const loc = inTent ? "tent" : "indoor";
  const SPOTS_FOR = inTent ? TENT_INDOOR_SPOTS : INDOOR_SPOTS;
  const SPOT_KEYS_FOR = inTent ? TENT_INDOOR_SPOT_KEYS : INDOOR_SPOT_KEYS;
  // Sleeping places follow the painting on screen: an adopted
  // generated interior brings its own measured anchors (keyed by
  // this slot); otherwise the built-in table for this furnishing
  // level applies. Either way the spots describe the picture the
  // viewer is actually looking at.
  const slotKey = `${inTent ? "tent" : "house"}-${furnishLevel}`;
  const adoptedSleep = !leanto && (inTent ? world.interiors.tentUrl : world.interiors.houseUrl)
    ? world.interiors.anchors[slotKey]?.sleepSpots
    : undefined;
  const SLEEP_SPOTS_FOR = leanto
    ? LEANTO_BAG_SPOTS
    : adoptedSleep && adoptedSleep.length > 0
      ? adoptedSleep
      : ((inTent ? TENT_BAG_SPOTS_BY_LEVEL : HOUSE_BED_SPOTS_BY_LEVEL)[furnishLevel] ??
        (inTent ? TENT_BAG_SPOTS_BY_LEVEL : HOUSE_BED_SPOTS_BY_LEVEL)[0] ??
        []);
  const phase = world.phase;
  const night = phase === "night";
  const indoor = world.residents.filter((r) => r.location === loc);
  const indoorIdsRef = useRef<string[]>([]);
  indoorIdsRef.current = indoor.map((r) => r.id);
  const nappingRef = useRef<string[]>([]);
  nappingRef.current = world.napping;
  // Collapsed （気絶） residents lie where they fell: no strolling.
  const collapsedRef = useRef<string[]>([]);
  collapsedRef.current = world.collapsed.map((c) => c.id);
  // Crying （大泣き） residents sit where they are: no strolling either.
  const cryingRef = useRef<string[]>([]);
  cryingRef.current = world.crying.map((c) => c.id);

  const sceneRef = useRef<HTMLElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0, dpr: 1 });
  useEffect(() => {
    const el = sceneRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setSize({ w: rect.width, h: rect.height, dpr: window.devicePixelRatio || 1 });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const measured = size.w > 0;
  const dpr = size.dpr;
  const snapPx = (v: number) => Math.round(v * dpr) / dpr;
  const cellScale = Math.max(1, Math.round(((size.w * 0.095) * dpr) / 48));
  const cellW = (cellScale * 48) / dpr;
  const cellH = (cellScale * 64) / dpr;

  const latest = world.log.find((e) => e.lines.some((l) => l.speaker !== "sensei"));
  const latestAge = latest ? Date.now() - new Date(latest.created_at).getTime() : Infinity;
  const liveEvent = latest && latestAge < 4 * 60_000 ? latest : undefined;

  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((v) => v + 1), 4200);
    return () => clearInterval(t);
  }, []);
  const bubble = useMemo(() => {
    if (!liveEvent) return null;
    const lines = liveEvent.lines.filter((l) => l.speaker !== "sensei" && indoorIdsRef.current.includes(l.speaker));
    if (lines.length === 0) return null;
    return lines[tick % lines.length] ?? null;
  }, [liveEvent, tick]);

  const [touchBubble, setTouchBubble] = useState<{ id: string; text: string; key: number } | null>(null);
  const touchBubbleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchLineKeyRef = useRef(0);
  useEffect(() => {
    if (touchLine && touchLine.key !== touchLineKeyRef.current) {
      touchLineKeyRef.current = touchLine.key;
      if (touchBubbleTimer.current) clearTimeout(touchBubbleTimer.current);
      setTouchBubble({ id: touchLine.speaker, text: touchLine.text, key: touchLine.key });
      touchBubbleTimer.current = setTimeout(() => setTouchBubble(null), 4200);
    }
  }, [touchLine]);

  // ---- wander + glide (single-segment, device-pixel snapped) ----
  const [spots, setSpots] = useState<Record<string, string>>(() =>
    Object.fromEntries(IDS.map((id, i) => [id, SPOT_KEYS_FOR[i % SPOT_KEYS_FOR.length] as string])),
  );
  const spotsRef = useRef(spots);
  spotsRef.current = spots;
  const movingRef = useRef<Record<string, boolean>>({});
  // Sulk tantrums （大暴れ） indoors: while a rampage runs, the glide
  // driver dashes its resident at several times the stroll pace and
  // a timer keeps throwing fresh floor spots at them.
  const rampageInRef = useRef<Record<string, number>>({});
  const rampageInTimersRef = useRef<Record<string, ReturnType<typeof setInterval>>>({});
  const rampageInStopRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  useEffect(
    () => () => {
      Object.values(rampageInTimersRef.current).forEach(clearInterval);
      Object.values(rampageInStopRef.current).forEach(clearTimeout);
    },
    [],
  );
  useEffect(() => {
    let alive = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const schedule = (id: string, delay: number) => {
      const t = setTimeout(() => {
        if (!alive) return;
        if (!indoorIdsRef.current.includes(id) || nappingRef.current.includes(id) || collapsedRef.current.includes(id) || cryingRef.current.includes(id) || (rampageInRef.current[id] ?? 0) > Date.now()) {
          schedule(id, 8000);
          return;
        }
        const movers = Object.values(movingRef.current).filter(Boolean).length;
        if (movers >= 2) {
          schedule(id, 9000 + Math.random() * 9000);
          return;
        }
        const cur = spotsRef.current[id];
        const options = SPOT_KEYS_FOR.filter((k) => k !== cur);
        const key = options[Math.floor(Math.random() * options.length)] as string;
        setSpots((prev) => ({ ...prev, [id]: key }));
        schedule(id, 25000 + Math.random() * 35000);
      }, delay);
      timers.push(t);
    };
    IDS.forEach((id, i) => schedule(id, 6000 + i * 9000 + Math.random() * 8000));
    return () => {
      alive = false;
      timers.forEach(clearTimeout);
    };
  }, []);

  const posMap: Record<string, { x: number; y: number }> = {};
  // Beds are dealt in affinity-chain order too: good friends sleep in
  // neighbouring beds (see sleepChainOrder).
  const bedIndex: Record<string, number> = Object.fromEntries(
    sleepChainOrder(
      indoor.filter((r) => r.state === "asleep").map((r) => r.id),
      world.affinities,
    ).map((id, i) => [id, i]),
  );
  world.residents.forEach((r, idx) => {
    if (r.location !== loc) return;
    const downEntry = world.collapsed.find((c) => c.id === r.id);
    if (downEntry && !downEntry.carriedBy) {
      // Collapsed where they stood in the room: they lie at the spot
      // they were standing in, not in a bed. (A carried resident
      // falls through to the asleep branch and rests in the bed /
      // sleeping bag they were taken to.)
      const s = (SPOTS_FOR[spots[r.id] ?? ""] ?? SPOTS_FOR[inTent ? "lantern" : "living"]) as { x: number; y: number };
      posMap[r.id] = { x: s.x + ((idx * 7) % 5) - 2, y: s.y + ((idx * 3) % 4) };
      return;
    }
    if (r.state === "asleep") {
      posMap[r.id] = SLEEP_SPOTS_FOR[(bedIndex[r.id] ?? idx) % SLEEP_SPOTS_FOR.length] as { x: number; y: number };
      return;
    }
    if (world.napping.includes(r.id)) {
      // Afternoon nap under the roof (wet days, or just a cosy room):
      // on the rug in the house; in the tent, tucked into one of the
      // displayed painting's own sleeping bags (every other bag, so
      // two nappers never share one).
      const napIdx = world.napping.indexOf(r.id);
      posMap[r.id] = (inTent
        ? SLEEP_SPOTS_FOR[(napIdx * 2) % Math.max(1, SLEEP_SPOTS_FOR.length)]
        : [{ x: 52, y: 90 }, { x: 62, y: 93 }][napIdx % 2]) as { x: number; y: number };
      return;
    }
    // Big crying: the friend comforting a crier in this room
    // stands right beside the crier's own spot, not at the
    // gathering spot or their wander spot.
    const comfortsCry = world.crying.find((c) => c.comforterId === r.id);
    if (comfortsCry) {
      const crierRow = world.residents.find((x) => x.id === comfortsCry.id);
      if (crierRow && crierRow.location === loc) {
        const cs = (SPOTS_FOR[spots[comfortsCry.id] ?? ""] ?? SPOTS_FOR[inTent ? "lantern" : "living"]) as { x: number; y: number };
        const cIdx = world.residents.indexOf(crierRow);
        posMap[r.id] = {
          x: Math.max(4, Math.min(96, cs.x + ((cIdx * 7) % 5) - 2 + 6.5)),
          y: cs.y + ((cIdx * 3) % 4) + 1,
        };
        return;
      }
    }
    if (liveEvent && liveEvent.participants.includes(r.id)) {
      const spot = SPOTS_FOR[inTent ? "lantern" : "living"] as { x: number; y: number };
      // Same huddle as the garden: participant order centered on
      // the spot (no roster gaps), alternating depth so the group
      // reads as gathered rather than spread in a line.
      const parts = liveEvent.participants;
      const pi = parts.indexOf(r.id);
      const n = parts.length;
      posMap[r.id] = {
        x: spot.x + (pi - (n - 1) / 2) * 4.5,
        y: n > 1 ? spot.y - 4 + (pi % 2 === 0 ? 0 : 2.6) : spot.y - 4,
      };
      return;
    }
    const s = (SPOTS_FOR[spots[r.id] ?? ""] ?? SPOTS_FOR[inTent ? "lantern" : "living"]) as { x: number; y: number };
    posMap[r.id] = { x: s.x + ((idx * 7) % 5) - 2, y: s.y + ((idx * 3) % 4) };
  });
  // Name-tag separation (shared helper, same as the garden): living-
  // room gatherings spread only 4.5% apart, which used to stack tags.
  const tagRowMap: Record<string, number> = {};
  {
    const tagItems: TagItem[] = [];
    for (const r of indoor) {
      const p = posMap[r.id];
      if (!p) continue;
      const suffixes = (r.state === "asleep" || r.state === "nightowl" ? 1 : 0) + (r.cold ? 1 : 0);
      tagItems.push({
        id: r.id,
        x: p.x,
        y: p.y,
        fixed: r.state === "asleep" || world.napping.includes(r.id) || world.collapsed.some((c) => c.id === r.id) || world.crying.some((c) => c.id === r.id),
        w: size.w > 0 ? (tagWidthPx(CHAR[r.id]?.name ?? r.id, suffixes) / size.w) * 100 : 16,
        row: 0,
      });
    }
    separateTagPositions(tagItems, size.h > 0 ? (24 / size.h) * 100 : 9);
    for (const it of tagItems) {
      if (it.row > 0) tagRowMap[it.id] = it.row;
      if (it.fixed) continue;
      const p = posMap[it.id];
      if (p && p.x !== it.x) posMap[it.id] = { x: it.x, y: p.y };
    }
  }

  const anchorH = cellH + 17;
  const targetPx: Record<string, { x: number; y: number }> = {};
  if (measured) {
    for (const r of indoor) {
      const p = posMap[r.id];
      if (!p) continue;
      targetPx[r.id] = {
        x: snapPx((p.x / 100) * size.w - cellW / 2),
        y: snapPx((p.y / 100) * size.h - anchorH * 0.92),
      };
    }
  }
  // Photo mode: report the indoor frame currently on screen.
  {
    const figures: SceneFigure[] = [];
    for (const r of indoor) {
      const p = posMap[r.id];
      if (!p) continue;
      figures.push({
        id: r.id,
        x: p.x,
        y: p.y,
        state: pixelStateFor(r, {
          sleeping: r.state === "asleep" || world.napping.includes(r.id),
          collapsed: world.collapsed.some((c) => c.id === r.id),
          crying: world.crying.some((c) => c.id === r.id),
          moving: false,
          facing: 1,
          eventKind: liveEvent && liveEvent.participants.includes(r.id) ? liveEvent.kind : null,
          eventTitle: liveEvent?.title,
          isParticipant: !!liveEvent?.participants.includes(r.id),
          isSpeaker: false,
          idx: world.residents.indexOf(r),
          groundSleep: inTent,
        }),
      });
    }
    const visitorFig = world.visitor;
    if (visitorFig) {
      const meta = COMPANION_META[visitorFig.kind];
      const op = posMap[visitorFig.ownerId];
      if (meta && op && indoor.some((r) => r.id === visitorFig.ownerId)) {
        figures.push({ id: meta.spriteId, x: Math.min(97, op.x + 7), y: Math.min(96, op.y + 3), state: "idle" });
      }
    }
    photoSceneRef.current = { view: inTent ? "tent" : "indoor", figures };
  }
  const [rendered, setRendered] = useState<Record<string, { x: number; y: number }>>({});
  const renderedRef = useRef(rendered);
  renderedRef.current = rendered;
  const animRef = useRef<Record<string, { fromX: number; fromY: number; toX: number; toY: number; start: number; dur: number; fall?: { onLand: () => void } }>>({});
  // Landing callbacks waiting for the glide driver to build the
  // next animation as a free-fall (same contract as the garden's).
  const fallNextRef = useRef<Record<string, () => void>>({});
  const armFall = (id: string, onLand: () => void) => {
    fallNextRef.current[id] = onLand;
    window.setTimeout(() => {
      if (fallNextRef.current[id] === onLand) delete fallNextRef.current[id];
    }, 600);
  };
  const fallDurMs = (dropPx: number) =>
    Math.round(Math.max(170, Math.min(600, 105 + Math.sqrt(Math.max(0, dropPx)) * 30)));
  const rafRef = useRef(0);
  const [moving, setMoving] = useState<Record<string, boolean>>({});
  const [facing, setFacing] = useState<Record<string, number>>({});
  useEffect(() => {
    movingRef.current = moving;
  }, [moving]);
  useEffect(() => {
    if (!measured) return;
    const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const step = () => {
      rafRef.current = 0;
      const now = performance.now();
      const next: Record<string, { x: number; y: number }> = { ...renderedRef.current };
      const stillMoving: Record<string, boolean> = {};
      let active = false;
      for (const id of Object.keys(targetPx)) {
        const tgt = targetPx[id] as { x: number; y: number };
        const cur = next[id];
        if (!cur) {
          next[id] = tgt;
          continue;
        }
        const dx = tgt.x - cur.x;
        const dy = tgt.y - cur.y;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) {
          if (cur.x !== tgt.x || cur.y !== tgt.y) next[id] = tgt;
          const landed = animRef.current[id]?.fall?.onLand;
          delete animRef.current[id];
          if (landed) landed();
          continue;
        }
        let anim = animRef.current[id];
        if (!anim || anim.toX !== tgt.x || anim.toY !== tgt.y) {
          const dist = Math.hypot(dx, dy);
          // An armed fall replaces the stroll: gravity timing, and
          // the landing callback rides along to the touchdown.
          const fallLand = fallNextRef.current[id];
          if (fallLand) delete fallNextRef.current[id];
          anim = {
            fromX: cur.x, fromY: cur.y, toX: tgt.x, toY: tgt.y, start: now,
            dur: fallLand
              ? fallDurMs(dy)
              : (rampageInRef.current[id] ?? 0) > Date.now()
                ? Math.max(320, Math.min(5000, (dist / Math.max(size.w, 1)) * 16000 * 0.25))
                : Math.max(900, Math.min(16000, (dist / Math.max(size.w, 1)) * 16000)),
            ...(fallLand ? { fall: { onLand: fallLand } } : {}),
          };
          animRef.current[id] = anim;
          setFacing((prev) => (prev[id] === Math.sign(dx) || dx === 0 ? prev : { ...prev, [id]: Math.sign(dx) }));
        }
        const t = Math.min(1, (now - anim.start) / anim.dur);
        const e = anim.fall ? t * t : easeInOut(t);
        next[id] = {
          x: snapPx(anim.fromX + (anim.toX - anim.fromX) * e),
          y: snapPx(anim.fromY + (anim.toY - anim.fromY) * e),
        };
        if (t < 1) {
          if (!anim.fall) stillMoving[id] = true; // no walk cycle mid-fall
          active = true;
        } else {
          const landed = anim.fall?.onLand;
          delete animRef.current[id];
          if (landed) landed();
        }
      }
      renderedRef.current = next;
      setRendered(next);
      setMoving((prev) => {
        const pk = Object.keys(prev).filter((k) => prev[k]).sort().join(",");
        const nk = Object.keys(stillMoving).sort().join(",");
        return pk === nk ? prev : stillMoving;
      });
      if (active) rafRef.current = requestAnimationFrame(step);
    };
    if (!rafRef.current) rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measured, JSON.stringify(targetPx), size.w]);

  // ---- touch: poke / angry / pet / hug + lift, swing & throw-out ----
  // The garden's gesture rules, carried indoors: a drag past 46% of
  // the sprite height pinches the resident up (never a collapsed
  // one); fast travel while held charges the swing meter, and a
  // full meter makes an awake resident dizzy on the spot, while a
  // sleeping one stays asleep in the hand and wakes startled into
  // the dizziness at the landing. Releasing the held resident
  // beyond the room's edge (or flicking them out through it) throws
  // them into the garden — the server moves their place for real.
  const [fx, setFx] = useState<Record<string, { pose?: string; hearts?: boolean; dizzyStars?: boolean; dust?: boolean; stars?: boolean; crashText?: string; squash?: boolean }>>({});
  const fxTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const pokeLogRef = useRef<Record<string, number[]>>({});
  const [held, setHeld] = useState<{ id: string; x: number; y: number } | null>(null);
  const heldRef = useRef<{ id: string; x: number; y: number } | null>(null);
  heldRef.current = held;
  const dizzyUntilRef = useRef<Record<string, number>>({});
  const worldRefI = useRef(world);
  worldRefI.current = world;
  // Residents thrown outside a moment ago: hidden here at once,
  // while the server's answer (their place is now the garden) is
  // still on its way back.
  const [ejectedIds, setEjectedIds] = useState<string[]>([]);
  useEffect(() => {
    setEjectedIds((prev) =>
      prev.filter((id) => world.residents.find((r) => r.id === id)?.location === loc),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world]);
  interface IndoorGesture {
    id: string;
    pointerId: number;
    startAt: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    lastMoveT: number;
    reversals: number;
    lastDir: number;
    petAccum: number;
    lastPetAt: number;
    hugTimer: ReturnType<typeof setTimeout> | null;
    hugged: boolean;
    mode: "undecided" | "pet" | "hug" | "lift";
    moved: boolean;
    swing: number;
    liftSleeping: boolean;
    swingWoke: boolean;
    liftCalled: boolean;
    grabDX: number;
    grabDY: number;
    samples: { t: number; x: number; y: number }[];
  }
  const gesture = useRef<IndoorGesture | null>(null);

  const flashFx = (id: string, pose: string, hearts: boolean, ms: number, dizzyStars = false) => {
    setFx((prev) => ({ ...prev, [id]: { pose, hearts, dizzyStars } }));
    if (fxTimers.current[id]) clearTimeout(fxTimers.current[id]);
    fxTimers.current[id] = setTimeout(() => {
      setFx((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }, ms);
  };
  const startDizzyI = (id: string, ms: number) => {
    dizzyUntilRef.current[id] = Date.now() + ms;
    flashFx(id, "dizzy", false, ms, true);
  };
  // The indoor crash landing, same tiers as the garden's: dust, a
  // squash and a ストンッ for a real drop; the full ガシャーン！
  // (stars too) from high up. The caller starts the impact stagger
  // once the crash has played out.
  const crashFx = (id: string, tier: 2 | 3) => {
    setFx((prev) => ({
      ...prev,
      [id]: tier === 3
        ? { pose: "surprised", dust: true, stars: true, squash: true, crashText: "ガシャーン！" }
        : { pose: "happy", dust: true, squash: true, crashText: "ストンッ" },
    }));
    if (fxTimers.current[id]) clearTimeout(fxTimers.current[id]);
    fxTimers.current[id] = setTimeout(() => {
      setFx((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }, tier === 3 ? 850 : 700);
  };
  // Dust only: a sleeping resident thumps down and sleeps on.
  const dustFx = (id: string) => {
    setFx((prev) => ({ ...prev, [id]: { dust: true } }));
    if (fxTimers.current[id]) clearTimeout(fxTimers.current[id]);
    fxTimers.current[id] = setTimeout(() => {
      setFx((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }, 520);
  };
  const dizzyNowI = (id: string) => (dizzyUntilRef.current[id] ?? 0) > Date.now();

  // Gift acting poses from the App, same contract as the garden.
  const giftPoseKeyRef = useRef(0);
  useEffect(() => {
    if (!giftPoses || giftPoses.key === giftPoseKeyRef.current) return;
    giftPoseKeyRef.current = giftPoses.key;
    for (const p of giftPoses.list) flashFx(p.id, p.pose, false, giftPoses.dur ?? 3600);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [giftPoses]);

  // Sulk tantrums from the App, same contract as the garden: a stomp
  // flails angrily on the spot; a rampage dashes the resident from
  // floor spot to floor spot at several times the stroll pace, dust
  // puffing at their feet, until the fit burns out. A resident who
  // is out in the garden right now is the garden's show.
  const tantrumKeyRefI = useRef(0);
  useEffect(() => {
    if (!tantrumFx || tantrumFx.key === tantrumKeyRefI.current) return;
    tantrumKeyRefI.current = tantrumFx.key;
    const id = tantrumFx.id;
    if (!indoorIdsRef.current.includes(id)) return;
    if (tantrumFx.kind === "stomp") {
      flashFx(id, "angry", false, 2400);
      return;
    }
    // Rampage: the fury snaps them out of any dizziness first.
    dizzyUntilRef.current[id] = 0;
    rampageInRef.current[id] = Date.now() + 6000;
    setFx((prev) => ({ ...prev, [id]: { pose: "angry", crashText: "💢" } }));
    if (fxTimers.current[id]) clearTimeout(fxTimers.current[id]);
    fxTimers.current[id] = setTimeout(() => {
      setFx((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }, 850);
    const dash = () => {
      if ((rampageInRef.current[id] ?? 0) <= Date.now()) return;
      if (heldRef.current?.id === id || collapsedRef.current.includes(id) || nappingRef.current.includes(id)) return;
      const options = SPOT_KEYS_FOR.filter((k) => k !== spotsRef.current[id]);
      const key = options[Math.floor(Math.random() * options.length)];
      if (key) setSpots((prev) => ({ ...prev, [id]: key }));
    };
    dash();
    if (rampageInTimersRef.current[id]) clearInterval(rampageInTimersRef.current[id]);
    rampageInTimersRef.current[id] = setInterval(() => {
      dash();
      setFx((prev) => ({ ...prev, [id]: { dust: true } }));
      if (fxTimers.current[id]) clearTimeout(fxTimers.current[id]);
      fxTimers.current[id] = setTimeout(() => {
        setFx((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }, 620);
    }, 950);
    if (rampageInStopRef.current[id]) clearTimeout(rampageInStopRef.current[id]);
    rampageInStopRef.current[id] = setTimeout(() => {
      if (rampageInTimersRef.current[id]) clearInterval(rampageInTimersRef.current[id]);
      delete rampageInTimersRef.current[id];
      delete rampageInRef.current[id];
    }, 6100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tantrumFx]);

  const scenePoint = (e: ReactPointerEvent) => {
    const rect = sceneRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  const isCollapsedI = (id: string) => worldRefI.current.collapsed.some((c) => c.id === id);

  const onDown = (id: string, sleeping: boolean) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (gesture.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    onSelect(id);
    const p = scenePoint(e);
    const rect = e.currentTarget.getBoundingClientRect();
    const srect = sceneRef.current?.getBoundingClientRect();
    const g: IndoorGesture = {
      id, pointerId: e.pointerId, startAt: Date.now(), startX: p.x, startY: p.y,
      lastX: p.x, lastY: p.y, lastMoveT: performance.now(),
      reversals: 0, lastDir: 0, petAccum: 0, lastPetAt: 0,
      hugTimer: null, hugged: false,
      mode: "undecided", moved: false, swing: 0, liftSleeping: false, swingWoke: false, liftCalled: false,
      grabDX: p.x - (rect.left - (srect?.left ?? 0)),
      grabDY: p.y - (rect.top - (srect?.top ?? 0)),
      samples: [{ t: performance.now(), x: p.x, y: p.y }],
    };
    gesture.current = g;
    if (!sleeping) {
      g.hugTimer = setTimeout(() => {
        if (gesture.current?.id === id && gesture.current.mode === "undecided" && !gesture.current.moved) {
          gesture.current.hugged = true;
          gesture.current.mode = "hug";
          flashFx(id, "happy", true, 1200);
          onTouch(id, "hug");
        }
      }, 600);
    }
  };
  const onMove = (id: string) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    const g = gesture.current;
    if (!g || g.id !== id || e.pointerId !== g.pointerId) return;
    const p = scenePoint(e);
    const now = performance.now();
    const dx = p.x - g.lastX;
    const dy = p.y - g.lastY;
    const stepDist = Math.hypot(dx, dy);
    const dtMs = Math.max(1, now - g.lastMoveT);
    const distFromStart = Math.hypot(p.x - g.startX, p.y - g.startY);
    if (distFromStart > 8) g.moved = true;
    g.samples.push({ t: now, x: p.x, y: p.y });
    if (g.samples.length > 24) g.samples.shift();

    if (g.mode === "lift") {
      // Swing meter, the garden's own numbers: only fast travel
      // charges it, so a slow careful carry never makes anyone dizzy.
      const speed = stepDist / dtMs;
      if (speed > 0.55) g.swing += (speed - 0.55) * dtMs * 0.06;
      else g.swing = Math.max(0, g.swing - dtMs * 0.01);
      setHeld({ id, x: snapPx(p.x - g.grabDX), y: snapPx(p.y - g.grabDY) });
      if (Math.abs(dx) > 1) setFacing((f) => ({ ...f, [id]: dx < 0 ? -1 : 1 }));
      if (g.swing > 100 && !dizzyNowI(id)) {
        if (g.liftSleeping) {
          // No mid-air wake: the startled wake + dizzy lands with
          // the landing (or with the throw outside, below).
          g.swingWoke = true;
        } else {
          startDizzyI(id, 7000);
          onTouch(id, "dizzy");
        }
      }
      g.lastX = p.x;
      g.lastY = p.y;
      g.lastMoveT = now;
      return;
    }
    if (g.hugged) return;

    // Lift threshold: the same 46% of sprite height as the garden.
    // A normally sleeping resident can be picked up too (they stay
    // asleep in the air); only a collapsed resident is never lifted.
    if ((g.mode === "undecided" || g.mode === "hug") && !isCollapsedI(id) && distFromStart >= cellH * 0.46) {
      if (g.hugTimer) clearTimeout(g.hugTimer);
      g.mode = "lift";
      const rNow = worldRefI.current.residents.find((r) => r.id === id);
      g.liftSleeping =
        rNow?.state === "asleep" || worldRefI.current.napping.includes(id);
      setHeld({ id, x: snapPx(p.x - g.grabDX), y: snapPx(p.y - g.grabDY) });
      if (!g.liftCalled) {
        g.liftCalled = true;
        onTouch(id, "lift");
      }
      g.lastX = p.x;
      g.lastY = p.y;
      g.lastMoveT = now;
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const headZone = e.clientY - rect.top < rect.height * 0.42;
    if (Math.abs(dx) >= 3) {
      const dir = Math.sign(dx);
      if (g.lastDir !== 0 && dir !== g.lastDir && headZone) {
        g.reversals += 1;
        const nowMs = Date.now();
        g.petAccum += nowMs - (g.lastPetAt || nowMs);
        g.lastPetAt = nowMs;
        if (g.reversals >= 2) {
          g.reversals = 0;
          g.mode = "pet";
          if (dizzyNowI(id)) {
            dizzyUntilRef.current[id] = Math.max(Date.now() + 400, (dizzyUntilRef.current[id] ?? 0) - 2600);
            flashFx(id, "dizzy", true, Math.max(400, dizzyUntilRef.current[id] - Date.now()), true);
            onTouch(id, "dizzyPet");
          } else {
            flashFx(id, "happy", true, 1100);
            onTouch(id, "pet");
          }
        }
      }
      g.lastDir = dir;
      g.lastX = p.x;
    }
    g.lastY = p.y;
    g.lastMoveT = now;
  };
  const onUp = (id: string, sleeping: boolean) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g || g.id !== id) return;
    if (g.hugTimer) clearTimeout(g.hugTimer);

    if (g.mode === "lift") {
      const heldPos = heldRef.current;
      setHeld(null);
      const p = scenePoint(e);
      const now = performance.now();
      const feetPct = heldPos && size.w > 0
        ? {
            x: ((heldPos.x + cellW / 2) / Math.max(size.w, 1)) * 100,
            y: ((heldPos.y + anchorH * 0.92) / Math.max(size.h, 1)) * 100,
          }
        : { x: 50, y: 80 };
      // Release velocity from the recent samples (scene px per ms).
      const s0 = g.samples.find((s) => now - s.t <= 130) ?? g.samples[0];
      const sN = g.samples[g.samples.length - 1];
      let vx = 0;
      let vy = 0;
      if (s0 && sN && sN.t > s0.t) {
        vx = (sN.x - s0.x) / (sN.t - s0.t);
        vy = (sN.y - s0.y) / (sN.t - s0.t);
      }
      const speed = Math.hypot(vx, vy);
      // ---- thrown outside: the release point is past the room's
      // edge, or a fast flick carries the held resident out through
      // the edge they are already pressed against. The landing is
      // the garden's entrance apron — never the water.
      const relPct = size.w > 0
        ? { x: (p.x / Math.max(size.w, 1)) * 100, y: (p.y / Math.max(size.h, 1)) * 100 }
        : feetPct;
      const pastEdge =
        relPct.x < -3 || relPct.x > 103 || relPct.y < -3 || relPct.y > 103;
      const nearEdge =
        feetPct.x < 12 || feetPct.x > 88 || feetPct.y < 12 || feetPct.y > 88;
      const outward =
        (feetPct.x < 12 && vx < -0.3) || (feetPct.x > 88 && vx > 0.3) ||
        (feetPct.y < 12 && vy < -0.3) || (feetPct.y > 88 && vy > 0.3);
      if (pastEdge || (speed > 0.85 && nearEdge && outward)) {
        const hard = speed > 0.9;
        setEjectedIds((prev) => [...prev.filter((x) => x !== id), id]);
        setTimeout(() => {
          setEjectedIds((prev) => prev.filter((x) => x !== id));
        }, 9000);
        if (g.swingWoke) {
          onTouch(id, "dizzy", undefined, { thrownOut: true });
        } else if (g.liftSleeping) {
          // Carried out still asleep, never swung: the gentle call
          // carries the relocation (the server keeps them asleep —
          // a sleeping touch wakes nobody — and tonight's bed
          // becomes the garden, judged by the outdoor-sleep rules).
          onTouch(id, "landGentle", undefined, { thrownOut: true });
        } else {
          onTouch(id, hard ? "landHard" : "landGentle", undefined, { thrownOut: true });
        }
        onThrownOut();
        return;
      }
      // ---- indoor landing: glide to the nearest floor spot.
      let bestKey = SPOT_KEYS_FOR[0] as string;
      let bd = Infinity;
      for (const k of SPOT_KEYS_FOR) {
        const s = SPOTS_FOR[k] as { x: number; y: number };
        const d = (s.x - feetPct.x) ** 2 + ((s.y - feetPct.y) * 1.4) ** 2;
        if (d < bd) { bd = d; bestKey = k; }
      }
      const spot = SPOTS_FOR[bestKey] as { x: number; y: number };
      if (heldPos) {
        setRendered((prev) => ({ ...prev, [id]: { x: heldPos.x, y: heldPos.y } }));
      }
      setSpots((prev) => ({ ...prev, [id]: bestKey }));
      if (g.swingWoke) {
        startDizzyI(id, 7000);
        onTouch(id, "dizzy");
        return;
      }
      // ---- the fall (same as the garden): released well above the
      // floor, they drop with gravity and crash on landing — a
      // ストンッ for a real drop, a ガシャーン！ from high up —
      // instead of strolling down through the air.
      const dropPxI = ((spot.y - feetPct.y) / 100) * size.h;
      if (dropPxI > cellH * 0.45) {
        if (!sleeping && !dizzyNowI(id)) {
          flashFx(id, "surprised", false, fallDurMs(dropPxI));
        }
        armFall(id, () => {
          if (sleeping) {
            dustFx(id);
            return;
          }
          if (dizzyNowI(id)) {
            flashFx(id, "dizzy", false, Math.max(400, (dizzyUntilRef.current[id] ?? 0) - Date.now()), true);
            return;
          }
          if (dropPxI > cellH * 0.9) {
            crashFx(id, 3);
            onTouch(id, "landHard");
            dizzyUntilRef.current[id] = Date.now() + 2600;
            setTimeout(() => {
              const left = (dizzyUntilRef.current[id] ?? 0) - Date.now();
              if (left > 0) flashFx(id, "dizzy", false, left, true);
            }, 800);
          } else {
            crashFx(id, 2);
            onTouch(id, "landGentle");
          }
        });
        return;
      }
      if (dizzyNowI(id)) {
        flashFx(id, "dizzy", false, Math.max(400, (dizzyUntilRef.current[id] ?? 0) - Date.now()), true);
        return;
      }
      if (!sleeping) {
        const dropPx = ((spot.y - feetPct.y) / 100) * size.h;
        if (dropPx > cellH * 0.9) {
          flashFx(id, "surprised", false, 480);
          onTouch(id, "landHard");
          startDizzyI(id, 2600);
        } else {
          flashFx(id, "happy", false, 480);
          onTouch(id, "landGentle");
        }
      }
      return;
    }

    if (g.hugged) return;
    const quick = Date.now() - g.startAt < 350;
    const pUp = scenePoint(e);
    const travelPx = Math.hypot(pUp.x - g.startX, pUp.y - g.startY);
    if (quick && travelPx < 14) {
      if (sleeping) {
        onTouch(id, "sleepyTouch"); // a murmur, never a wake-up (also covers afternoon naps)
        return;
      }
      const now = Date.now();
      const log = (pokeLogRef.current[id] = (pokeLogRef.current[id] ?? []).filter((t) => now - t < 12_000));
      log.push(now);
      if (log.length >= 4) {
        pokeLogRef.current[id] = [];
        flashFx(id, "angry", false, 1600);
        onTouch(id, "angry");
      } else {
        flashFx(id, "surprised", false, 700);
        onTouch(id, "poke");
      }
    }
  };

  return (
    <section ref={sceneRef} aria-label={inTent ? tentSceneLabel : "おうちの中"} className="relative isolate overflow-hidden rounded-3xl border border-[var(--border)] shadow-sm" style={{ aspectRatio: "3 / 2", background: inTent ? "#8a7a52" : "#b98d5f" }}>
      <img src={interiorImg} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
      {/* phase light: the same room, relit by the time of day */}
      {phase === "morning" && <div className="pointer-events-none absolute inset-0 bg-amber-100/15" aria-hidden />}
      {phase === "evening" && <div className="pointer-events-none absolute inset-0 bg-orange-400/10" aria-hidden />}
      {night && (
        <>
          <div className="pointer-events-none absolute inset-0 bg-indigo-950/40" aria-hidden />
          <div className="pointer-events-none absolute inset-0" style={{ background: inTent ? "radial-gradient(circle at 53% 26%, rgba(255, 190, 90, 0.4), transparent 30%)" : "radial-gradient(circle at 70% 34%, rgba(255, 190, 90, 0.35), transparent 26%)" }} aria-hidden />
        </>
      )}
      {world.weather === "snow" && <div className="pointer-events-none absolute inset-0 bg-white/10" aria-hidden />}

      {indoor.length === 0 && (
        <div className="absolute inset-0 z-[8] flex items-center justify-center">
          <p className="rounded-full bg-black/40 px-4 py-2 text-[13px] font-bold text-white backdrop-blur-sm">
            いまは誰もいないみたい（みんな庭にいるよ）
          </p>
        </div>
      )}

      {indoor.filter((r) => !ejectedIds.includes(r.id)).map((r) => {
        const c = CHAR[r.id];
        if (!c) return null;
        const sleeping = r.state === "asleep";
        const nappingNow = world.napping.includes(r.id);
        const resting = sleeping || nappingNow;
        const downNow = world.collapsed.some((cc) => cc.id === r.id);
        const cryingNow = world.crying.find((c) => c.id === r.id);
        const pos = posMap[r.id] ?? { x: 50, y: 80 };
        const fxS = fx[r.id];
        const isHeldNow = held?.id === r.id;
        const touchB = touchBubble?.id === r.id ? touchBubble : null;
        const isBubble = !!touchB || !!cryingNow || bubble?.speaker === r.id;
        const bubbleText = touchB ? touchB.text : cryingNow ? cryingNow.line : bubble?.text;
        const isMoving = !resting && !!moving[r.id];
        const dState = pixelStateFor(r, {
          sleeping: resting,
          moving: isMoving,
          facing: facing[r.id] ?? 1,
          eventKind: liveEvent && liveEvent.participants.includes(r.id) ? liveEvent.kind : null,
          eventTitle: liveEvent?.title,
          isParticipant: !!liveEvent?.participants.includes(r.id),
          isSpeaker: isBubble,
          idx: world.residents.indexOf(r),
          collapsed: downNow,
          crying: !!cryingNow,
          fxPose: isHeldNow && !resting ? "surprised" : fxS?.pose,
          groundSleep: inTent,
          reading: world.giftFx.reading.includes(r.id),
        });
        const rp = rendered[r.id] ?? targetPx[r.id];
        const placedStyle: CSSProperties =
          isHeldNow && held
            ? { left: held.x, top: held.y, width: cellW, height: cellH }
            : measured && rp
              ? { left: rp.x, top: rp.y, width: cellW, height: cellH }
              : { left: `${pos.x}%`, top: `${pos.y}%`, transform: "translate(-50%, -92%)" };
        return (
          <button
            key={r.id}
            type="button"
            aria-label={`${c.full}（${faceOf(r)}・${inTent ? tentSceneLabel : "おうちの中"}）`}
            aria-pressed={selected === r.id}
            onClick={() => onSelect(r.id)}
            onPointerDown={onDown(r.id, resting)}
            onPointerMove={onMove(r.id)}
            onPointerUp={onUp(r.id, resting)}
            onPointerCancel={onUp(r.id, resting)}
            className={`absolute z-10 touch-none select-none outline-none ${isHeldNow ? "cursor-grabbing" : ""} ${measured ? "" : "w-[9.5%]"}`}
            style={{ ...placedStyle, zIndex: isHeldNow ? 90 : Math.round(pos.y) + (isBubble ? 60 : 0) }}
          >
            {bubblesVisible && isBubble && bubbleText && (touchB || !resting) && (
              <span key={touchB ? `t-${touchB.key}` : `${liveEvent?.id}-${bubbleText}`} className="bubble-pop font-display pointer-events-none absolute -top-3 left-1/2 z-20 w-36 max-w-[70vw] -translate-x-1/2 -translate-y-full rounded-2xl bg-white px-2.5 py-1.5 text-left text-[11px] font-bold leading-snug text-[#2b2620] shadow-md">
                {bubbleText}
                <span className="absolute left-1/2 top-full -translate-x-1/2 border-x-8 border-t-8 border-x-transparent border-t-white" />
              </span>
            )}
            {fxS?.hearts && (
              <>
                <span className="heart-float pointer-events-none absolute -top-1 left-[12%] z-30 text-[11px]" aria-hidden>💗</span>
                <span className="heart-float pointer-events-none absolute -top-2 left-[52%] z-30 text-[9px]" style={{ animationDelay: "0.55s" }} aria-hidden>💗</span>
                <span className="heart-float pointer-events-none absolute -top-1 left-[78%] z-30 text-[10px]" style={{ animationDelay: "1.05s" }} aria-hidden>💗</span>
              </>
            )}
            {fxS?.dizzyStars && (
              <>
                <span className="dizzy-star pointer-events-none absolute left-[32%] top-[4%] z-30 text-[10px]" aria-hidden>⭐</span>
                <span className="dizzy-star pointer-events-none absolute left-[32%] top-[4%] z-30 text-[8px]" style={{ animationDelay: "0.9s" }} aria-hidden>⭐</span>
              </>
            )}
            {fxS?.dust && (
              <>
                <span className="dust-puff pointer-events-none absolute bottom-0 left-[36%] z-30 text-[13px]" style={{ "--dx": "-17px" } as CSSProperties} aria-hidden>💨</span>
                <span className="dust-puff pointer-events-none absolute bottom-0 left-[58%] z-30 text-[12px]" style={{ "--dx": "16px", animationDelay: "0.05s" } as CSSProperties} aria-hidden>💨</span>
                <span className="dust-puff pointer-events-none absolute bottom-0 left-[47%] z-30 text-[10px]" style={{ "--dx": "2px", animationDelay: "0.1s" } as CSSProperties} aria-hidden>💨</span>
              </>
            )}
            {fxS?.stars && (
              <>
                <span className="crash-star pointer-events-none absolute bottom-[6%] left-1/2 z-30 text-[16px]" style={{ "--bx": "0px", "--by": "-8px" } as CSSProperties} aria-hidden>💥</span>
                <span className="crash-star pointer-events-none absolute bottom-[6%] left-1/2 z-30 text-[10px]" style={{ "--bx": "-25px", "--by": "-17px", animationDelay: "0.03s" } as CSSProperties} aria-hidden>⭐</span>
                <span className="crash-star pointer-events-none absolute bottom-[6%] left-1/2 z-30 text-[11px]" style={{ "--bx": "23px", "--by": "-21px", animationDelay: "0.06s" } as CSSProperties} aria-hidden>⭐</span>
                <span className="crash-star pointer-events-none absolute bottom-[6%] left-1/2 z-30 text-[9px]" style={{ "--bx": "-9px", "--by": "-31px", animationDelay: "0.09s" } as CSSProperties} aria-hidden>⭐</span>
                <span className="crash-star pointer-events-none absolute bottom-[6%] left-1/2 z-30 text-[9px]" style={{ "--bx": "13px", "--by": "-33px", animationDelay: "0.12s" } as CSSProperties} aria-hidden>⭐</span>
              </>
            )}
            {fxS?.crashText && (
              <span className="crash-pop font-display pointer-events-none absolute -top-6 left-1/2 z-40 whitespace-nowrap text-[15px] font-black text-[#fff3c4]" style={{ textShadow: "0 0 5px rgba(96,64,0,0.6), 1.5px 1.5px 0 rgba(96,64,0,0.5)" }} aria-hidden>
                {fxS.crashText}
              </span>
            )}
            {resting && <span className="zzz pointer-events-none absolute -top-2 right-0 z-30 text-sm font-black text-indigo-200" aria-hidden>Zzz</span>}
            {downNow && (
              <span className="font-display pointer-events-none absolute -top-4 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--surface)] px-1.5 py-px text-[9px] font-black text-[var(--text)] shadow" role="img" aria-label="気絶して眠っている">
                きぜつ💤
              </span>
            )}
            {bubblesVisible && sleeping && world.dreaming.includes(r.id) && (
              <span className="dream-bubble pointer-events-none absolute -top-4 left-0 z-30 text-[15px]" role="img" aria-label="夢を見ている">💭</span>
            )}
            {cryingNow && (
              <span className="dream-bubble pointer-events-none absolute -top-4 left-0 z-30 text-[15px]" role="img" aria-label="大泣きしている">💧</span>
            )}
            {/* No floating 🤧 and no cold badge indoors either:
                the name tag's 🤧 suffix is the one cold mark. */}
            {r.statusFx.filter((s) => s.key !== "cold").slice(0, 3).map((s, i) => (
              <span
                key={s.key}
                className="pointer-events-none absolute z-30 text-[11px]"
                style={{ right: -6, top: 16 + i * 15 }}
                role="img"
                aria-label={`${s.label}（${s.source}）`}
              >
                {s.emoji}
              </span>
            ))}
            <span aria-hidden className="absolute bottom-0 left-1/2 h-[7%] w-[68%] -translate-x-1/2 rounded-[50%] bg-black/25 blur-[3px]" />
            <span className={fxS?.squash ? "crash-squash block" : "block"}>
            {(() => {
              const sf = world.giftFx.sizeFx[r.id];
              const myScale = Math.max(1, cellScale + (sf === "big" ? 1 : sf === "small" ? -1 : 0));
              if (myScale === cellScale) {
                return <PixelSprite charId={r.id} img={c.pixel} fallbackImg={c.img} state={dState} speedScale={dState === "runR" || dState === "runL" ? 1.6 : 1} cellW={cellW} cellH={cellH} />;
              }
              const myCellW = (myScale * 48) / dpr;
              const myCellH = (myScale * 64) / dpr;
              return (
                <span className="absolute" style={{ left: snapPx((cellW - myCellW) / 2), top: snapPx(cellH - myCellH), width: myCellW, height: myCellH }}>
                  <PixelSprite charId={r.id} img={c.pixel} fallbackImg={c.img} state={dState} speedScale={dState === "runR" || dState === "runL" ? 1.6 : 1} cellW={myCellW} cellH={myCellH} />
                </span>
              );
            })()}
            </span>
            <span className="font-display absolute left-1/2 top-full z-10 mt-0.5 -translate-x-1/2 whitespace-nowrap rounded-full px-1.5 py-px text-[10px] font-bold text-white shadow" style={{ background: c.color, ...((tagRowMap[r.id] ?? 0) > 0 ? { marginTop: 2 - (tagRowMap[r.id] ?? 0) * 19 } : {}) }}>
              {c.name}{resting ? " 💤" : r.state === "nightowl" ? " 🦉" : r.state === "startled" ? " 😳" : ""}{r.cold ? " 🤧" : ""}
            </span>
          </button>
        );
      })}

      {/* the visiting companion, keeping close to its partner indoors */}
      {world.visitor && COMPANION_META[world.visitor.kind] && indoor.some((r) => r.id === world.visitor?.ownerId) && (() => {
        const vKind = (world.visitor as { kind: string }).kind;
        const vOwner = (world.visitor as { ownerId: string }).ownerId;
        const meta = COMPANION_META[vKind] as { name: string; spriteId: string; img: string; color: string };
        const owner = indoor.find((r) => r.id === vOwner);
        const rp = owner ? (rendered[owner.id] ?? targetPx[owner.id]) : undefined;
        if (!owner || !rp || !measured) return null;
        const compScale = Math.max(1, Math.round(((cellW * 0.62) * dpr) / 32));
        const compCell = (compScale * 32) / dpr;
        const compState = owner.state === "asleep" || world.napping.includes(owner.id)
          ? "sleep"
          : moving[owner.id]
            ? ((facing[owner.id] ?? 1) < 0 ? "runL" : "runR")
            : "idle";
        return (
          <div
            className="pointer-events-none absolute"
            style={{
              left: snapPx(rp.x + cellW * 0.62),
              top: snapPx(rp.y + anchorH * 0.92 - compCell),
              width: compCell,
              height: compCell,
              zIndex: Math.round(posMap[owner.id]?.y ?? 80) + 6,
            }}
            role="img"
            aria-label={`${meta.name}が遊びに来ている`}
          >
            <span aria-hidden className="absolute bottom-0 left-1/2 h-[10%] w-[72%] -translate-x-1/2 rounded-[50%] bg-black/25 blur-[2px]" />
            <CompanionSprite spriteId={meta.spriteId} img={meta.img} state={compState} cell={compCell} />
            <span className="font-display absolute left-1/2 top-full mt-0.5 -translate-x-1/2 whitespace-nowrap rounded-full px-1.5 py-px text-[9px] font-bold text-white shadow" style={{ background: meta.color }}>
              {meta.name}
            </span>
          </div>
        );
      })()}

      <div className="absolute bottom-2 left-2 rounded-full bg-black/35 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
        {inTent ? (leanto ? "🌿 仮小屋の中" : "⛺ テントの中") : "🏠 おうちの中"}
        {night ? " ・ 🌙 夜" : phase === "evening" ? " ・ 🌇 夕方" : phase === "morning" ? " ・ 🌅 朝" : " ・ ☀️ 昼"}
        {world.weather === "rain" ? (inTent ? " ・ 外は☔雨" : " ・ 窓の外は☔雨") : world.weather === "snow" ? (inTent ? " ・ 外は❄雪" : " ・ 窓の外は❄雪") : ""}
        {` ・ ${indoor.length}人いる`}
      </div>
    </section>
  );
}

// The scenes animate themselves (own timers / rAF); they only need to
// re-render from the App when one of their props actually changes.
const MemoGarden = memo(Garden);
const MemoIndoorScene = memo(IndoorScene);

// ------------------------------------------------------------ diary entry

const DiaryEntry = memo(function DiaryEntry({ e }: { e: LogEntry }) {
  const meta = KIND_META[e.kind] ?? { label: e.kind, chip: "・" };
  const time = new Date(e.created_at).toLocaleString("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <article className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
      <header className="flex items-baseline justify-between gap-2">
        <h3 className="font-display text-sm font-bold">
          {!e.title.startsWith(meta.chip.trim()) && <span aria-hidden>{meta.chip} </span>}
          {e.title}
        </h3>
        <time className="shrink-0 text-[11px] text-[var(--dim)]">{time}</time>
      </header>
      {e.narration && <p className="mt-1 text-[13px] leading-relaxed text-[var(--dim)]">{e.narration}</p>}
      {e.lines.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {e.lines.map((l, i) => {
            const isSensei = l.speaker === "sensei";
            const c = CHAR[l.speaker];
            return (
              <li key={i} className="flex items-start gap-2">
                {isSensei ? (
                  <span className="font-display mt-px shrink-0 rounded-full bg-[#8a6642] px-2 py-px text-[10px] font-bold text-white">せんせい</span>
                ) : c ? (
                  <span className="flex shrink-0 items-center gap-1">
                    <img src={c.img} alt="" className="h-6 w-5 object-contain" />
                    <span className="font-display text-[11px] font-bold" style={{ color: c.ink }}>{c.name}</span>
                  </span>
                ) : null}
                <span className="text-[13px] leading-relaxed">{l.text}</span>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
});

// ------------------------------------------------------------ memory album

type Memory = World["memories"][number];

const MemoryCard = memo(function MemoryCard({ m, onDelete }: { m: Memory; onDelete?: (id: number) => void }) {
  const [confirming, setConfirming] = useState(false);
  // Sprites animate only while the card is on screen: an album of up to
  // 60 cards would otherwise tick every sprite's timer while scrolled
  // away. Off-screen sprites simply hold their current frame.
  const cardRef = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver((entries) => {
      const last = entries[entries.length - 1];
      if (last) setVisible(last.isIntersecting);
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const when = new Date(m.created_at).toLocaleString("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  // The backdrop is the scene as it was when this moment happened:
  // the snapshot remembers the build stage (garden) or the furnishing
  // slot (tent / house), and the server resolves the adopted
  // generated painting for it into bgUrl — that painting wins over
  // every built-in one. Memories with no adopted painting keep the
  // built-in backdrop they have always shown.
  const snap = m.snapshot;
  // 開拓編: snapshot stages are global ids (land * 100 + stage). A
  // frontier moment without an adopted painting gets the frontier
  // sketch, never one of the original garden's built-in paintings.
  const frontierSnap = snap.stage != null && snap.stage >= 100 && snap.location !== "indoor" && snap.location !== "tent";
  const bg: string | undefined =
    snap.bgUrl ??
    (snap.location === "indoor"
      ? houseInterior
      : snap.location === "tent"
        ? tentInterior
        : snap.stage != null && !frontierSnap
          ? STAGE_BACKDROPS[snap.stage]
          : undefined) ??
    (frontierSnap ? undefined : gardenBare);
  return (
    <article ref={cardRef} className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
      <div className="relative" style={{ aspectRatio: "3 / 2" }}>
        {bg ? (
          <img src={bg} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <FrontierBackdrop variant={Math.max(0, Math.floor((snap.stage ?? 100) / 100) - 1) % 4} cleared={0} unlocked={[]} pending={false} tentTier={1} />
        )}
        {m.kind === "prevgarden" && (
          <span className="absolute right-1.5 top-1.5 rounded-full bg-emerald-700/80 px-2 py-px text-[10px] font-bold text-white">🌳 前の庭</span>
        )}
        {(snap.location === "indoor" || snap.location === "tent") && (
          <span className="absolute left-1.5 top-1.5 rounded-full bg-black/35 px-2 py-px text-[10px] font-bold text-white">
            {snap.location === "indoor" ? "🏠 おうちの中" : "⛺ テントの中"}
          </span>
        )}
        {m.snapshot.phase === "morning" && <div className="absolute inset-0 bg-amber-200/20" aria-hidden />}
        {m.snapshot.phase === "evening" && <div className="absolute inset-0 bg-orange-400/15" aria-hidden />}
        {m.snapshot.phase === "night" && <div className="absolute inset-0 bg-indigo-950/45" aria-hidden />}
        {m.snapshot.weather === "snow" && <div className="absolute inset-0 bg-white/20" aria-hidden />}
        {m.snapshot.weather === "rain" && <div className="absolute inset-0 bg-slate-500/15" aria-hidden />}
        {m.snapshot.scene.map((f, i) =>
          f.id === "snowman" ? (
            <span key={i} className="absolute text-[22px] leading-none" style={{ left: `${f.x}%`, top: `${f.y}%`, transform: "translate(-50%, -90%)" }} aria-hidden>
              ⛄
            </span>
          ) : CHAR[f.id] ? (
            <span key={i} className="absolute" style={{ left: `${f.x}%`, top: `${f.y}%`, transform: "translate(-50%, -92%)" }} aria-hidden>
              <PixelSprite charId={f.id} img={(CHAR[f.id] as { pixel: string }).pixel} fallbackImg={(CHAR[f.id] as { img: string }).img} state={f.state} speedScale={1} cellW={24} cellH={32} paused={!visible} />
            </span>
          ) : COMPANION_META[f.id === "kuroneko" ? "cat" : f.id === "tsukurobot" ? "bot" : ""] ? (
            <span key={i} className="absolute" style={{ left: `${f.x}%`, top: `${f.y}%`, transform: "translate(-50%, -92%)" }} aria-hidden>
              <CompanionSprite
                spriteId={f.id}
                img={(COMPANION_META[f.id === "kuroneko" ? "cat" : "bot"] as { img: string }).img}
                state={f.state}
                cell={18}
                paused={!visible}
              />
            </span>
          ) : null,
        )}
        <span className="absolute right-1.5 top-1.5 rounded-full bg-black/35 px-2 py-px text-[10px] font-bold text-white">
          {m.snapshot.weather === "snow" ? "❄ 雪" : m.snapshot.weather === "rain" ? "☔ 雨" : "☀ 晴れ"}
        </span>
      </div>
      <div className="p-3">
        <header className="flex items-baseline justify-between gap-2">
          <h3 className="font-display text-sm font-bold">
            <span aria-hidden>{KIND_META[m.kind]?.chip ?? "✦"} </span>
            {m.title}
          </h3>
          <time className="shrink-0 text-[11px] text-[var(--dim)]">{when}</time>
        </header>
        {m.caption && <p className="mt-1 text-[13px] leading-relaxed text-[var(--dim)]">「{m.caption}」</p>}
        {onDelete && (
          <div className="mt-2 flex items-center justify-end gap-2">
            {confirming ? (
              <>
                <span className="text-[11px] text-[var(--dim)]">この思い出を消しますか？</span>
                <button
                  type="button"
                  aria-label={`思い出「${m.title}」を削除する（確認）`}
                  onClick={() => onDelete(m.id)}
                  className="rounded-full bg-red-700 px-3 py-1 text-[11px] font-bold text-white"
                >
                  消す
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="rounded-full border border-[var(--border)] px-3 py-1 text-[11px] font-bold"
                >
                  やめる
                </button>
              </>
            ) : (
              <button
                type="button"
                aria-label={`思い出「${m.title}」を削除する`}
                onClick={() => setConfirming(true)}
                className="rounded-full px-2 py-1 text-[11px] text-[var(--dim)] underline decoration-dotted underline-offset-2"
              >
                🗑 削除
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
});

const COUNT_LABELS: { kind: string; label: string; icon: string }[] = [
  { kind: "poke", label: "つついた", icon: "👆" },
  { kind: "pet", label: "撫でた", icon: "🫳" },
  { kind: "lift", label: "持ち上げた", icon: "🙌" },
  { kind: "tickle", label: "くすぐった", icon: "🤭" },
  { kind: "hug", label: "抱っこ", icon: "🤗" },
  { kind: "jump", label: "ジャンプ", icon: "🦘" },
  { kind: "talk", label: "話しかけた", icon: "🗨️" },
  { kind: "gift", label: "あげた", icon: "🎁" },
  { kind: "found", label: "見つけた", icon: "🙈" },
];

// ------------------------------------------------------------ main app

export function App() {
  const queryClient = useQueryClient();
  // Speech-bubble visibility: a display-only preference, kept on this
  // device so the garden reopens the way it was left. Events, dialogue
  // generation and the diary are unaffected — only the bubbles over the
  // residents' heads are hidden.
  const [bubblesVisible, setBubblesVisible] = useState<boolean>(() => {
    try {
      return localStorage.getItem("hakoniwa-bubbles") !== "off";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("hakoniwa-bubbles", bubblesVisible ? "on" : "off");
    } catch {
      /* storage unavailable: the toggle still works for this session */
    }
  }, [bubblesVisible]);
  const [selected, setSelected] = useState<ResidentId>("mozuku");
  const [filter, setFilter] = useState("all");
  // The diary and the album grow without bound; show the newest few and
  // let the reader ask for more, so the sections below stay reachable.
  const [logShown, setLogShown] = useState(LOG_PAGE);
  // Everything under the scene is split into four tabs so only one
  // group of panels is on screen at a time (the page used to stack all
  // of them). The panels stay mounted (hidden), so drafts and fold
  // states survive a tab switch.
  const [tab, setTab] = useState<MainTab>(() => {
    try {
      const saved = localStorage.getItem("hakoniwa-tab");
      return MAIN_TABS.includes(saved as MainTab) ? (saved as MainTab) : "people";
    } catch {
      return "people";
    }
  });
  useEffect(() => {
    try { localStorage.setItem("hakoniwa-tab", tab); } catch { /* ignore */ }
  }, [tab]);
  // The garden's postbox chip asks for the letters: switch to the
  // records tab first, then scroll once the panel is laid out.
  useEffect(() => {
    const open = () => {
      setTab("log");
      requestAnimationFrame(() => document.getElementById("letters-section")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    };
    window.addEventListener(OPEN_LETTERS_EVENT, open);
    return () => window.removeEventListener(OPEN_LETTERS_EVENT, open);
  }, []);
  const [albumShown, setAlbumShown] = useState(ALBUM_PAGE);
  const [talkText, setTalkText] = useState("");
  const [talkError, setTalkError] = useState("");
  const [giftName, setGiftName] = useState("");
  const [giftError, setGiftError] = useState("");
  const [worldText, setWorldText] = useState("");
  const [worldError, setWorldError] = useState("");
  // Which scene is on screen: the garden, inside the tent, or inside
  // the house. A resident is only ever in one of them (server-side
  // location), so the scenes never disagree.
  const [view, setView] = useState<"garden" | "indoor" | "tent">("garden");
  // Photo mode: the on-screen scene (reported by Garden / IndoorScene)
  // and the little confirmation line after a shot is filed.
  const photoSceneRef = useRef<SceneSnapshot | null>(null);
  const [photoMsg, setPhotoMsg] = useState("");
  useEffect(() => {
    if (!photoMsg) return;
    const t = setTimeout(() => setPhotoMsg(""), 7000);
    return () => clearTimeout(t);
  }, [photoMsg]);
  const [debugOpen, setDebugOpen] = useState(false);
  // Debug entry visibility （デバッグ入口の表示）: presentation only — every
  // debug action is refused server-side for anyone but the owner
  // (requireOwner). The entry is hidden only when the viewer context
  // has loaded AND says this viewer is not the owner; while the context
  // is still loading, or never arrives (null), it stays visible, so the
  // owner's own garden can never lose the panel to a context failure.
  // useSpaceViewer is the React form of subscribeSpaceViewer.
  const spaceViewer = useSpaceViewer();
  const showDebugEntry = !(spaceViewer !== null && spaceViewer.you.owner === false);
  // Fast-forward: a virtual clock owned by this device. While it runs,
  // the world is read at the virtual time (about 30 game-minutes per
  // real second), so dusk → night → sleep → morning can be watched end
  // to end. Stopping it returns to the real clock; nothing is stored.
  const [virtual, setVirtual] = useState<Date | null>(null);
  const ffOn = virtual !== null;
  useEffect(() => {
    if (!ffOn) return;
    const t = setInterval(() => {
      setVirtual((v) => (v ? new Date(v.getTime() + 30 * 60_000) : v));
    }, 900);
    return () => clearInterval(t);
  }, [ffOn]);
  const effArgs = virtual
    ? { localHour: virtual.getHours(), localDate: fmtDate(virtual) }
    : nowArgs();
  const argsRef = useRef(effArgs);
  argsRef.current = effArgs;

  const world = useQuery({
    queryKey: ["world", effArgs.localHour, effArgs.localDate],
    queryFn: () => api.getWorld(effArgs),
    refetchInterval: 60_000,
    // The key carries the local hour: keep showing the previous hour's
    // world while the new one loads, so the garden never unmounts.
    placeholderData: keepPreviousData,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["world"] });

  const photo = useMutation({
    mutationFn: async () => {
      const snap = photoSceneRef.current;
      return await api.takePhoto({
        localHour: effArgs.localHour,
        localDate: effArgs.localDate,
        localMinute: virtual ? virtual.getMinutes() : new Date().getMinutes(),
        view: snap?.view ?? "garden",
        scene: snap?.figures ?? [],
      });
    },
    onSuccess: (res) => {
      setPhotoMsg(`📷 思い出アルバムに保存したよ：「${res.memory.title}」`);
      invalidate();
    },
    onError: () => setPhotoMsg("写真を保存できなかった…もう一度試してみてね。"),
  });

  const deleteMemory = useMutation({
    mutationFn: async (id: number) => await api.deleteMemory({ id }),
    onSuccess: () => invalidate(),
    onError: () => setPhotoMsg("思い出を消せなかった…もう一度試してみてね。"),
  });
  const deleteMemoryMutate = deleteMemory.mutate;
  const onDeleteMemory = useCallback((id: number) => deleteMemoryMutate(id), [deleteMemoryMutate]);

  // 開拓編: setting out for new land — only ever through this
  // explicitly confirmed button (the server also requires confirm).
  const [departConfirm, setDepartConfirm] = useState(false);
  const [departMsg, setDepartMsg] = useState("");
  const depart = useMutation({
    mutationFn: async () => await api.startKaitaku({ confirm: true, ...argsRef.current }),
    onSuccess: (res) => {
      setDepartConfirm(false);
      setDepartMsg(
        res.started
          ? "新しい土地に着いたよ！開拓1日目のはじまり。前の庭はアルバムの「前の庭」から見返せるよ。"
          : "まだ旅立てないみたい（工事が全部終わってからだよ）。",
      );
      invalidate();
    },
    onError: () => setDepartMsg("旅立ちの準備がうまくいかなかった…もう一度試してみてね。"),
  });

  const chooseDesign = useMutation({
    mutationFn: async (index: number) => await api.chooseBuildDesign({ index, ...argsRef.current }),
    onSuccess: () => invalidate(),
    onError: () => setPhotoMsg("設計案を選べなかった…もう一度試してみてね。"),
  });

  // Interior remodel （模様替え）: open the residents' design meeting
  // for the house, and adopt one proposal. Adoption queues the
  // painting regeneration; the driver above runs the vision check.
  const [remodelMsg, setRemodelMsg] = useState("");
  const startRemodel = useMutation({
    mutationFn: async () => await api.startInteriorRemodel({ which: "house", ...argsRef.current }),
    onSuccess: (res) => {
      setRemodelMsg(
        res.status === "doneToday"
          ? "今日の改築はもう済んでいるよ（1日1回まで）。また明日、案を出してもらおう。"
          : res.status === "notBuilt"
            ? "おうちがまだ完成していないよ。"
            : "",
      );
      invalidate();
    },
    onError: () => setRemodelMsg("会議を開けなかった…もう一度試してみてね。"),
  });
  const adoptRemodel = useMutation({
    mutationFn: async (index: number) => await api.adoptInteriorRemodel({ which: "house", index, ...argsRef.current }),
    onSuccess: (res) => {
      setRemodelMsg(
        res.status === "adopted"
          ? "採用したよ！その案で内装の絵を描き直しているよ（検品を通ったら切り替わるよ）。"
          : res.status === "busy"
            ? "いま別の絵を描き直している最中だから、終わってから改築してね。"
            : res.status === "doneToday"
              ? "今日の改築はもう済んでいるよ（1日1回まで）。"
              : "うまくいかなかった…もう一度試してみてね。",
      );
      invalidate();
    },
    onError: () => setRemodelMsg("案を選べなかった…もう一度試してみてね。"),
  });

  const talk = useMutation({
    mutationFn: async () =>
      await api.talkToCharacter({ characterId: selected, message: talkText.trim(), ...argsRef.current }),
    onSuccess: () => {
      setTalkText("");
      invalidate();
    },
    onError: (e) => setTalkError(e instanceof Error ? "送信できませんでした。もう一度試してみてね。" : String(e)),
  });

  // The last gift's applied stat changes, shown as chips under the
  // gift form (the same numbers are also kept in the diary entry).
  const [giftFx, setGiftFx] = useState<{
    charId: string;
    kindLabel: string;
    kindEmoji: string;
    favorite: boolean;
    curedCold: boolean;
    effects: { stat: string; delta: number }[];
    strengthLabel: string;
    disliked: boolean;
    specials: string[];
    reason: string;
    spreadTo: string[];
  } | null>(null);
  // One-shot acting poses from the latest gift (drink / read / sulk…),
  // handed to the scenes so the recipient visibly reacts.
  const [giftPoses, setGiftPoses] = useState<{ list: { id: string; pose: string }[]; key: number; dur?: number } | null>(null);
  const gift = useMutation({
    mutationFn: async (g: { name: string; food: boolean; source: "box" | "pantry" | "delivery" }) =>
      await api.giveItem({ characterId: selected, itemName: g.name, isFood: g.food, source: g.source, ...argsRef.current }),
    onMutate: () => setGiftFx(null),
    onSuccess: (res) => {
      setGiftName("");
      setGiftFx({
        charId: selected,
        kindLabel: res.kindLabel,
        kindEmoji: res.kindEmoji,
        favorite: res.favorite,
        curedCold: res.curedCold,
        effects: res.effects,
        strengthLabel: res.strengthLabel,
        disliked: res.disliked,
        specials: res.specials,
        reason: res.reason,
        spreadTo: res.spreadTo,
      });
      if (res.actorPoses.length > 0) {
        setGiftPoses({ list: res.actorPoses, key: Date.now() });
      }
      invalidate();
    },
    onError: (e) =>
      setGiftError(e instanceof Error && e.message ? e.message : "渡せませんでした。もう一度試してみてね。"),
  });

  const worldPost = useMutation({
    mutationFn: async () => await api.postWorldPrompt({ prompt: worldText.trim(), ...argsRef.current }),
    onSuccess: () => {
      setWorldText("");
      invalidate();
    },
    onError: () => setWorldError("届きませんでした。もう一度試してみてね。"),
  });

  // 材料集めの定型文: a chip posts its canned phrase through the same
  // world-prompt action as free text. The note names the phrase that
  // was just sent, so the tap has visible feedback on tabs where the
  // diary entry itself is not on screen.
  const [presetNote, setPresetNote] = useState("");
  const [presetError, setPresetError] = useState("");
  const presetPost = useMutation({
    mutationFn: async (phrase: string) => await api.postWorldPrompt({ prompt: phrase, ...argsRef.current }),
    onSuccess: (_res, phrase) => {
      setPresetError("");
      setPresetNote(`「${phrase}」と声をかけたよ`);
      invalidate();
    },
    onError: () => {
      setPresetNote("");
      setPresetError("届きませんでした。もう一度試してみてね。");
    },
  });
  const postPreset = (phrase: string) => {
    setPresetNote("");
    setPresetError("");
    presetPost.mutate(phrase);
  };

  // Direct touch (poke / lift / pet / …): the reaction line comes back
  // generated per gesture; the Garden shows it as a bubble on the speaker.
  const [touchLine, setTouchLine] = useState<{ speaker: string; text: string; key: number } | null>(null);
  // The latest sulk tantrum （大暴れ） the touch action reported: the
  // scene holding that resident plays the outburst — a stomp flails
  // on the spot, a rampage tears around the place.
  const [tantrumFx, setTantrumFx] = useState<{ id: string; kind: "stomp" | "rampage"; key: number } | null>(null);
  const touch = useMutation({
    mutationFn: async (v: { id: string; kind: TouchKind; nearId?: string; thrownOut?: boolean }) =>
      await api.touchCharacter({
        characterId: v.id as ResidentId,
        kind: v.kind,
        nearCharacterId: v.nearId as ResidentId | undefined,
        thrownOut: v.thrownOut || undefined,
        ...argsRef.current,
      }),
    onSuccess: (res) => {
      if (!res.conversation && res.line) {
        setTouchLine({ speaker: res.speaker, text: res.line, key: Date.now() });
      }
      if (res.tantrum) {
        setTantrumFx({ id: res.speaker, kind: res.tantrum, key: Date.now() });
      }
      invalidate();
    },
    onError: () => {
      /* the gesture already played visually; a lost line is not fatal */
    },
  });
  // Scene callbacks are kept referentially stable (mutate is stable) so
  // the memoized Garden / IndoorScene skip re-rendering when only App
  // state they don't read changes — e.g. every keystroke in a text box.
  const touchMutate = touch.mutate;
  const handleTouch = useCallback(
    (id: string, kind: TouchKind, nearId?: string, opts?: { thrownOut?: boolean }) =>
      touchMutate({ id, kind, nearId, thrownOut: opts?.thrownOut }),
    [touchMutate],
  );
  // A resident thrown out of the tent / house lands in the garden:
  // follow them there so the landing is what the viewer sees.
  const handleThrownOut = useCallback(() => setView("garden"), []);

  // Farm tending: watering / harvesting returns a resident's line, shown
  // as a caption chip over the garden.
  const [farmLine, setFarmLine] = useState<{ text: string; key: number } | null>(null);
  const tendFarm = useMutation({
    mutationFn: async (plotId: number) => await api.tendFarm({ plotId, ...argsRef.current }),
    onSuccess: (res) => {
      setFarmLine({
        text:
          res.action === "harvested"
            ? `${res.cropName}を収穫した！`
            : res.action === "watered"
              ? `${res.cropName}に水やりした`
              : `${res.cropName}は今日は水やり済み`,
        key: Date.now(),
      });
      if (res.line) setTouchLine({ speaker: res.speaker, text: res.line, key: Date.now() + 1 });
      invalidate();
    },
    onError: () => setFarmLine({ text: "畑に届かなかったみたい…", key: Date.now() }),
  });
  const tendFarmMutate = tendFarm.mutate;
  const handleTendFarm = useCallback((plotId: number) => tendFarmMutate(plotId), [tendFarmMutate]);

  // Picking up the garden's lost item (the resident find-event races it).
  const [lostLine, setLostLine] = useState<{ text: string; key: number } | null>(null);
  const pickLost = useMutation({
    mutationFn: async () => await api.pickLostItem({ ...argsRef.current }),
    onSuccess: (res) => {
      setLostLine({ text: `「${res.itemName}」を拾った`, key: Date.now() });
      if (res.line) setTouchLine({ speaker: res.speaker, text: res.line, key: Date.now() + 1 });
      invalidate();
    },
    onError: () => setLostLine({ text: "もう誰かが拾ったみたい…", key: Date.now() }),
  });
  const pickLostMutate = pickLost.mutate;
  const handlePickLostItem = useCallback(() => pickLostMutate(), [pickLostMutate]);

  // Letters: replying raises the writer's bond; their thank-you event
  // can fire the next day.
  const [replyTexts, setReplyTexts] = useState<Record<number, string>>({});
  const [replyError, setReplyError] = useState("");
  const replyLetter = useMutation({
    mutationFn: async (v: { letterId: number; text: string }) =>
      await api.replyLetter({ letterId: v.letterId, text: v.text, ...argsRef.current }),
    onSuccess: (_res, v) => {
      setReplyTexts((prev) => ({ ...prev, [v.letterId]: "" }));
      setReplyError("");
      invalidate();
    },
    onError: () => setReplyError("返事を届けられなかった…もう一度試してみてね。"),
  });

  // Towers: forming just logs; collapsing returns a generated reaction.
  const tower = useMutation({
    mutationFn: async (v: { kind: "form" | "collapse"; memberIds: string[] }) =>
      await api.towerEvent({
        kind: v.kind,
        memberIds: v.memberIds as ResidentId[],
        ...argsRef.current,
      }),
    onSuccess: (res) => {
      if (res.line) setTouchLine({ speaker: res.speaker, text: res.line, key: Date.now() });
      invalidate();
    },
    onError: () => {
      /* the tumble already played visually */
    },
  });
  const towerMutate = tower.mutate;
  const handleTowerForm = useCallback((memberIds: string[]) => towerMutate({ kind: "form", memberIds }), [towerMutate]);
  const handleTowerCollapse = useCallback(
    (memberIds: string[]) => towerMutate({ kind: "collapse", memberIds }),
    [towerMutate],
  );

  // Cheering at the construction site: +5% progress and a worker's
  // generated line as a bubble; a completion celebrates server-side.
  const cheer = useMutation({
    mutationFn: async () => await api.buildCheer({ ...argsRef.current }),
    onSuccess: (res) => {
      if (res.line) setTouchLine({ speaker: res.speaker, text: res.line, key: Date.now() });
      invalidate();
    },
    onError: () => {
      /* the tap still landed visually; progress just didn't move */
    },
  });
  const cheerMutate = cheer.mutate;
  const handleBuildCheer = useCallback(() => cheerMutate(), [cheerMutate]);
  const handleSelectResident = useCallback((id: string) => setSelected(id as ResidentId), []);
  const handleEnterTent = useCallback(() => setView("tent"), []);

  const data = world.data;
  const sel = data?.residents.find((r) => r.id === selected);
  const selChar = CHAR[selected];

  // Completion paintings: when a stage's painting is pending, drive
  // the generate → vision-verify cycle (at most two rounds). The
  // candidate is adopted server-side only when every landmark that
  // already stood in the garden survives the check; until then the
  // built-in painting stays on screen.
  // A cycle that ends without the server adopting or giving up on
  // the painting (an interrupted image load, a transient action
  // error, the page being navigated mid-flight…) used to latch its
  // ref and never run again until a manual reload, leaving the slot
  // pending forever. Now it unlatches and retries with a growing
  // delay (a handful of times per page session), so a pending
  // painting completes on its own while the page is open.
  const [paintRetry, setPaintRetry] = useState(0);
  const paintingStageRef = useRef<number | null>(null);
  const paintingStageRetriesRef = useRef<{ stage: number; count: number }>({ stage: -1, count: 0 });
  useEffect(() => {
    const pending = data?.build.bgPending ?? null;
    if (pending == null || paintingStageRef.current === pending) return;
    paintingStageRef.current = pending;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      const verifyCandidate = async (url: string, stage: number): Promise<string> => {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const im = new Image();
          im.onload = () => resolve(im);
          im.onerror = () => reject(new Error("painting load failed"));
          im.src = url;
        });
        const scale = Math.min(1, 768 / Math.max(1, img.naturalWidth));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const cx = canvas.getContext("2d");
        if (!cx) return "none";
        cx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataBase64 = (canvas.toDataURL("image/jpeg", 0.85).split(",")[1]) ?? "";
        if (!dataBase64) return "none";
        const ver = await api.verifyStagePainting({ stage, image: { dataBase64, mimeType: "image/jpeg" } });
        return ver.status;
      };
      let resolved = false;
      try {
        for (let round = 0; round < 2; round++) {
          const gen = await api.generateStagePainting({});
          if (cancelled) return;
          if (gen.status !== "candidate" || !gen.url || gen.stage == null) break;
          const status = await verifyCandidate(gen.url, gen.stage);
          if (cancelled) return;
          if (status === "adopted" || status === "failed") {
            resolved = true;
            break;
          }
          if (status !== "rejected") break;
        }
      } catch {
        // Best effort: the built-in painting stays; the retry
        // scheduled below re-runs the cycle while the stage is
        // still pending.
      } finally {
        if (!cancelled) {
          invalidate();
          if (!resolved) {
            const retries = paintingStageRetriesRef.current.stage === pending ? paintingStageRetriesRef.current.count : 0;
            if (retries < 5) {
              paintingStageRetriesRef.current = { stage: pending, count: retries + 1 };
              retryTimer = setTimeout(() => {
                if (paintingStageRef.current === pending) paintingStageRef.current = null;
                setPaintRetry((n) => n + 1);
              }, 20000 + retries * 20000);
            }
          } else {
            paintingStageRetriesRef.current = { stage: pending, count: 0 };
          }
        }
      }
    })();
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.build.bgPending, paintRetry]);

  // Interior paintings: the same generate → vision-verify cycle for
  // a furnishing slot whose level just rose (or whose remodel design
  // was adopted). Until a candidate passes, the current interior
  // stays on screen. Like the garden driver above, a cycle that ends
  // unresolved unlatches and retries with a growing delay instead of
  // waiting for a manual reload.
  const paintingSlotRef = useRef<string | null>(null);
  const paintingSlotRetriesRef = useRef<{ slot: string; count: number }>({ slot: "", count: 0 });
  useEffect(() => {
    const pending = data?.interiors.pendingSlot ?? null;
    if (pending == null || paintingSlotRef.current === pending) return;
    paintingSlotRef.current = pending;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      const verifyCandidate = async (url: string, slot: string): Promise<string> => {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const im = new Image();
          im.onload = () => resolve(im);
          im.onerror = () => reject(new Error("painting load failed"));
          im.src = url;
        });
        const scale = Math.min(1, 768 / Math.max(1, img.naturalWidth));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const cx = canvas.getContext("2d");
        if (!cx) return "none";
        cx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataBase64 = (canvas.toDataURL("image/jpeg", 0.85).split(",")[1]) ?? "";
        if (!dataBase64) return "none";
        const ver = await api.verifyInteriorPainting({ slot, image: { dataBase64, mimeType: "image/jpeg" }, ...argsRef.current });
        return ver.status;
      };
      let resolved = false;
      try {
        for (let round = 0; round < 2; round++) {
          const gen = await api.generateInteriorPainting({});
          if (cancelled) return;
          if (gen.status !== "candidate" || !gen.url || gen.slot == null) break;
          const status = await verifyCandidate(gen.url, gen.slot);
          if (cancelled) return;
          if (status === "adopted" || status === "failed") {
            resolved = true;
            break;
          }
          if (status !== "rejected") break;
        }
      } catch {
        // Best effort: the current interior stays; the retry
        // scheduled below re-runs the cycle while the slot is
        // still pending.
      } finally {
        if (!cancelled) {
          invalidate();
          if (!resolved) {
            const retries = paintingSlotRetriesRef.current.slot === pending ? paintingSlotRetriesRef.current.count : 0;
            if (retries < 5) {
              paintingSlotRetriesRef.current = { slot: pending, count: retries + 1 };
              retryTimer = setTimeout(() => {
                if (paintingSlotRef.current === pending) paintingSlotRef.current = null;
                setPaintRetry((n) => n + 1);
              }, 20000 + retries * 20000);
            }
          } else {
            paintingSlotRetriesRef.current = { slot: pending, count: 0 };
          }
        }
      }
    })();
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.interiors.pendingSlot, paintRetry]);
  // Stable across renders while the residents list is unchanged, so it
  // doesn't defeat the Garden's memo.
  const residentsForHidden = data?.residents;
  const gardenHiddenIds = useMemo(
    () => (residentsForHidden ?? []).filter((r) => r.location !== "outdoor").map((r) => r.id),
    [residentsForHidden],
  );
  const selGifts = data?.gifts.filter((g) => g.characterId === selected) ?? [];
  const selAff = (data?.affinities ?? []).filter((a) => a.a === selected || a.b === selected);

  const filteredLog = useMemo(() => {
    if (!data) return [];
    const f = FILTERS.find((x) => x.key === filter);
    if (!f || !f.kinds) return data.log;
    return data.log.filter((e) => f.kinds?.includes(e.kind));
  }, [data, filter]);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto max-w-3xl px-3 pb-10 pt-3 sm:px-4">
        <header className="mb-3 flex flex-wrap items-end justify-between gap-2 px-1">
          <div className="shrink-0">
            <h1 className="font-display whitespace-nowrap text-2xl font-black leading-tight">なれはての箱庭</h1>
            <p className="text-[13px] text-[var(--dim)]">5人のちびたちの、小さな暮らしをのぞく場所。</p>
          </div>
          <div className="flex min-w-0 flex-wrap justify-end gap-2">
            <button
              type="button"
              aria-label="吹き出しの表示を切り替える"
              aria-pressed={bubblesVisible}
              onClick={() => setBubblesVisible((v) => !v)}
              className={`font-display rounded-full border px-3 py-1.5 text-[13px] font-bold shadow-sm ${bubblesVisible ? "border-[var(--border)] bg-[var(--surface)]" : "border-[var(--border)] bg-[var(--surface2)] text-[var(--dim)]"}`}
            >
              {bubblesVisible ? "💬 吹き出し ON" : "💬 吹き出し OFF"}
            </button>
            <button
              type="button"
              aria-label="庭の様子を更新する"
              onClick={() => world.refetch()}
              className="font-display rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[13px] font-bold shadow-sm"
            >
              {world.isFetching ? "見に行ってる…" : "様子を見に行く"}
            </button>
            {showDebugEntry && (
              <button
                type="button"
                aria-label="デバッグパネルを開く"
                aria-pressed={debugOpen}
                onClick={() => setDebugOpen((v) => !v)}
                className={`font-display rounded-full border px-3 py-1.5 text-[13px] font-bold shadow-sm ${debugOpen || data?.overrides.weather || data?.overrides.phase || virtual ? "border-amber-600 bg-amber-400 text-amber-950" : "border-[var(--border)] bg-[var(--surface)]"}`}
              >
                🛠 デバッグ
              </button>
            )}
          </div>
        </header>

        {(debugOpen || data?.overrides.weather || data?.overrides.phase || virtual) && (
          <div role="status" className="mb-3 rounded-xl border-2 border-dashed border-amber-500 bg-amber-100 px-3 py-1.5 text-[12px] font-bold text-amber-900 dark:bg-amber-900/30 dark:text-amber-100">
            🛠 デバッグ中
            {data?.overrides.weather ? `：天気は${data.overrides.weather === "rain" ? "雨" : data.overrides.weather === "snow" ? "雪" : "晴れ"}で上書き中` : ""}
            {data?.overrides.phase ? `：時間帯は${data.overrides.phase === "night" ? "夜" : data.overrides.phase === "evening" ? "夕方" : data.overrides.phase === "morning" ? "朝" : "昼"}で上書き中` : ""}
            {virtual ? `：⏩ 早送り中（仮想時刻 ${String(virtual.getHours()).padStart(2, "0")}:${String(virtual.getMinutes()).padStart(2, "0")}）` : ""}
            <span className="font-normal"> ― 上書きはデバッグパネルの「自動に戻す」まで維持されます</span>
          </div>
        )}

        {world.isPending && <p className="px-1 py-10 text-center text-sm text-[var(--dim)]">庭の扉を開けています…</p>}
        {world.isError && (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-center">
            <p className="text-sm">庭につながりませんでした。</p>
            <button type="button" onClick={() => world.refetch()} className="font-display mt-2 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[var(--on-accent)]">
              もう一度開く
            </button>
          </div>
        )}

        {data && sel && selChar && (
          <>
            {/* scene switch: garden / inside the house */}
            <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 px-1" role="group" aria-label="見る場所">
              <button
                type="button"
                aria-pressed={view === "garden"}
                onClick={() => setView("garden")}
                className={`font-display shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-bold shadow-sm ${view === "garden" ? "bg-[var(--accent)] text-[var(--on-accent)]" : "border border-[var(--border)] bg-[var(--surface)]"}`}
              >
                🌳 庭
              </button>
              <button
                type="button"
                aria-pressed={view === "tent" && data.build.unlocked.includes("bonfire")}
                disabled={!data.build.unlocked.includes("bonfire")}
                onClick={() => setView("tent")}
                aria-label={data.build.unlocked.includes("bonfire") ? (data.kaitaku.active && data.kaitaku.tentTier === 0 ? "仮小屋の中を見る" : "テントの中を見る") : "テントはまだありません（建築プロジェクト「焚き火とテント」の完成で解放）"}
                className={`font-display shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-bold shadow-sm ${view === "tent" && data.build.unlocked.includes("bonfire") ? "bg-[var(--accent)] text-[var(--on-accent)]" : "border border-[var(--border)] bg-[var(--surface)]"} ${!data.build.unlocked.includes("bonfire") ? "cursor-not-allowed opacity-50" : ""}`}
              >
                {data.build.unlocked.includes("bonfire") ? (data.kaitaku.active && data.kaitaku.tentTier === 0 ? "🌿 仮小屋の中" : "⛺ テントの中") : "⛺ テント"}
              </button>
              <button
                type="button"
                aria-pressed={view === "indoor" && data.build.unlocked.includes("house")}
                disabled={!data.build.unlocked.includes("house")}
                onClick={() => setView("indoor")}
                aria-label={data.build.unlocked.includes("house") ? "おうちの中を見る" : "おうちはまだありません（建築プロジェクト「おうち」の完成で解放）"}
                className={`font-display shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-bold shadow-sm ${view === "indoor" && data.build.unlocked.includes("house") ? "bg-[var(--accent)] text-[var(--on-accent)]" : "border border-[var(--border)] bg-[var(--surface)]"} ${!data.build.unlocked.includes("house") ? "cursor-not-allowed opacity-50" : ""}`}
              >
                {data.build.unlocked.includes("house") ? "🏠 おうちの中" : "🏠 おうち"}
              </button>
              <span className="min-w-0 flex-1 basis-40 text-[12px] leading-snug text-[var(--dim)]">
                {data.build.unlocked.includes("house")
                  ? `室内に${data.residents.filter((r) => r.location === "indoor").length}人・庭に${data.residents.filter((r) => r.location === "outdoor").length}人`
                  : data.build.unlocked.includes("bonfire")
                    ? `${data.kaitaku.active && data.kaitaku.tentTier === 0 ? "仮小屋" : "テント"}に${data.residents.filter((r) => r.location === "tent").length}人・庭に${data.residents.filter((r) => r.location === "outdoor").length}人`
                    : "家はまだないよ（みんな野外で暮らしている）"}
              </span>
              <button
                type="button"
                onClick={() => photo.mutate()}
                disabled={photo.isPending}
                aria-label="今の場面を写真に撮って思い出アルバムに保存する"
                className="font-display shrink-0 whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[13px] font-bold shadow-sm disabled:opacity-50"
              >
                {photo.isPending ? "📷 現像中…" : "📷 写真を撮る"}
              </button>
            </div>

            {view === "indoor" && data.build.unlocked.includes("house") ? (
              <MemoIndoorScene key="house" world={data} selected={selected} onSelect={handleSelectResident} onTouch={handleTouch} onThrownOut={handleThrownOut} touchLine={touchLine} bubblesVisible={bubblesVisible} photoSceneRef={photoSceneRef} giftPoses={giftPoses} tantrumFx={tantrumFx} />
            ) : view === "tent" && data.build.unlocked.includes("bonfire") ? (
              <MemoIndoorScene key="tent" variant="tent" world={data} selected={selected} onSelect={handleSelectResident} onTouch={handleTouch} onThrownOut={handleThrownOut} touchLine={touchLine} bubblesVisible={bubblesVisible} photoSceneRef={photoSceneRef} giftPoses={giftPoses} tantrumFx={tantrumFx} />
            ) : (
              <MemoGarden world={data} selected={selected} onSelect={handleSelectResident} onTouch={handleTouch} touchLine={touchLine} onTendFarm={handleTendFarm} farmLine={farmLine} onPickLostItem={handlePickLostItem} lostLine={lostLine} onTowerForm={handleTowerForm} onTowerCollapse={handleTowerCollapse} onBuildCheer={handleBuildCheer} onEnterTent={handleEnterTent} bubblesVisible={bubblesVisible} hiddenIds={gardenHiddenIds} photoSceneRef={photoSceneRef} giftPoses={giftPoses} tantrumFx={tantrumFx} />
            )}
            {photoMsg && (
              <p role="status" className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12px] font-bold shadow-sm">
                {photoMsg}
              </p>
            )}

            {/* main tabs: one group of panels at a time */}
            <div role="tablist" aria-label="表示する内容" className="mt-3 grid grid-cols-4 gap-1 rounded-full border border-[var(--border)] bg-[var(--surface2)] p-1">
              {([
                { key: "people", icon: "👥", label: "みんな", badge: 0 },
                { key: "build", icon: data.kaitaku.active ? "⛏️" : "🏗️", label: data.kaitaku.active ? "開拓" : "庭づくり", badge: 0 },
                { key: "log", icon: "📖", label: "記録", badge: data.letters.filter((l) => l.unreplied).length },
                { key: "book", icon: "🖼️", label: "図鑑", badge: 0 },
              ] as { key: MainTab; icon: string; label: string; badge: number }[]).map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  id={`main-tab-${t.key}`}
                  aria-selected={tab === t.key}
                  aria-controls={`main-panel-${t.key}`}
                  onClick={() => setTab(t.key)}
                  className={`font-display relative flex items-center justify-center gap-1 whitespace-nowrap rounded-full px-1 py-1.5 text-[13px] font-bold transition ${tab === t.key ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--dim)]"}`}
                >
                  <span aria-hidden>{t.icon}</span>
                  {t.label}
                  {t.badge > 0 && (
                    <span className="rounded-full bg-rose-500 px-1.5 text-[10px] font-black leading-[1.6] text-white" aria-label={`返事待ちの手紙 ${t.badge}通`}>{t.badge}</span>
                  )}
                </button>
              ))}
            </div>

            <div role="tabpanel" id="main-panel-build" aria-labelledby="main-tab-build" hidden={tab !== "build"}>
            {/* interior remodel panel (house only) */}
            {view === "indoor" && data.build.unlocked.includes("house") && (
              <section aria-label="おうちの模様替え" className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 shadow-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-display text-[13px] font-black">🛋️ おうちの模様替え</span>
                  <span className="text-[12px] text-[var(--dim)]">
                    備品レベル {data.furnish.house} のまま、色や雰囲気を変える改築だよ（1日1回まで）。
                  </span>
                </div>
                {data.interiors.houseDesign && (
                  <p className="mt-1 text-[12px]">
                    いまの内装：
                    <span className="font-bold" style={{ color: CHAR[data.interiors.houseDesign.proposer]?.ink }}>
                      {CHAR[data.interiors.houseDesign.proposer]?.name ?? data.interiors.houseDesign.proposer}案
                    </span>
                    『{data.interiors.houseDesign.name}』
                    {data.interiors.houseDesign.inherited && (
                      <span className="text-[var(--dim)]">（前のレベルで採用したデザインの方向を引き継いでいるよ）</span>
                    )}
                  </p>
                )}
                {data.interiors.remodel ? (
                  <div className="mt-2 rounded-xl bg-[var(--surface2)] px-2.5 py-2">
                    <p className="font-display text-[12px] font-black">📐 おうちの模様替え会議</p>
                    <div className="mt-1.5 grid gap-1.5 sm:grid-cols-3">
                      {data.interiors.remodel.proposals.map((p, i) => {
                        const pc = CHAR[p.proposer];
                        const adoptedHere = data.interiors.remodel?.adopted === i;
                        return (
                          <div key={i} className={`rounded-lg border px-2 py-1.5 ${adoptedHere ? "border-amber-500 bg-amber-50 dark:bg-amber-900/30" : "border-[var(--border)] bg-[var(--surface)]"}`}>
                            <p className="text-[12px] font-bold">
                              <span style={{ color: pc?.ink }}>{pc?.name ?? p.proposer}案</span>『{p.name}』
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-[var(--dim)]">{p.desc}</p>
                            {adoptedHere ? (
                              <p className="mt-1 text-[11px] font-black text-amber-700 dark:text-amber-300">✅ 採用案</p>
                            ) : (
                              <button
                                type="button"
                                disabled={adoptRemodel.isPending || data.interiors.remodel?.adopted != null}
                                onClick={() => adoptRemodel.mutate(i)}
                                aria-label={`${pc?.name ?? p.proposer}案『${p.name}』で模様替えする`}
                                className="font-display mt-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-bold shadow-sm disabled:opacity-50"
                              >
                                この案で改築する
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--dim)]">
                      採用すると、その案で内装の絵を描き直すよ。備品や寝場所が壊れていないか検品して、合格した絵だけが採用されるよ。
                    </p>
                  </div>
                ) : data.interiors.remodeledToday ? (
                  <p className="mt-1.5 text-[12px] text-[var(--dim)]">今日の改築は済みだよ。また明日、新しい案を出してもらおう。</p>
                ) : (
                  <button
                    type="button"
                    onClick={() => startRemodel.mutate()}
                    disabled={startRemodel.isPending}
                    aria-label="おうちの模様替えをはじめる（住民に内装案を出してもらう）"
                    className="font-display mt-2 rounded-full bg-[var(--accent)] px-3 py-1.5 text-[12px] font-black text-[var(--on-accent)] shadow-sm disabled:opacity-50"
                  >
                    {startRemodel.isPending ? "会議を開いている…" : "🛋️ 模様替えをはじめる"}
                  </button>
                )}
                {data.interiors.pendingSlot === `house-${data.furnish.house}` && (
                  <p role="status" className="mt-1.5 text-[11px] font-bold text-[var(--dim)]">
                    🎨 新しい内装の絵を描き直しています…（少し時間がかかります）
                  </p>
                )}
                {data.interiors.remodelFailed && data.interiors.pendingSlot !== `house-${data.furnish.house}` && (
                  <p className="mt-1.5 text-[11px] font-bold text-[var(--dim)]">
                    ⚠ 前回の描き直しは検品で見送りになったので、今の内装のままになっているよ。採用したデザインは、次の備品レベルの絵に引き継がれるよ。
                  </p>
                )}
                {remodelMsg && (
                  <p role="status" className="mt-1.5 text-[12px] font-bold">
                    {remodelMsg}
                  </p>
                )}
              </section>
            )}

            {/* build progress panel */}
            <section aria-label={data.kaitaku.active ? "開拓の進捗" : "庭づくりの進捗"} className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 shadow-sm">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <span className="font-display text-[13px] font-black">
                  {data.kaitaku.active ? `🏕️ 開拓 ${data.kaitaku.day}日目${data.kaitaku.cycle > 1 ? `（${data.kaitaku.cycle}つ目の土地）` : ""}` : "🏗️ 庭づくり"}
                </span>
                {data.build.current ? (
                  <>
                    <span className="text-[13px] font-bold">
                      {data.build.current.emoji} {data.build.current.name}
                      <span className="ml-1 text-[11px] font-normal text-[var(--dim)]">{data.build.current.desc}</span>
                    </span>
                    <span className="flex min-w-28 flex-1 items-center gap-2">
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/15" role="progressbar" aria-valuenow={data.build.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${data.build.current.name}の進捗`}>
                        <span className="block h-full rounded-full bg-amber-500 transition-all duration-700" style={{ width: `${data.build.progress}%` }} />
                      </span>
                      <span className="text-[12px] font-bold tabular-nums">{data.build.progress}%</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleBuildCheer}
                      disabled={cheer.isPending}
                      className="font-display rounded-full bg-amber-500 px-3 py-1.5 text-[12px] font-black text-white shadow-sm disabled:opacity-50"
                    >
                      📣 工事を応援する
                    </button>
                  </>
                ) : (
                  <span className="text-[13px] font-bold">
                    {data.kaitaku.active
                      ? `🏕️ 開拓完了！荒野だった土地が、みんなの暮らす場所になったよ（${data.kaitaku.completedDay || "完成"}）。`
                      : "🌳 全部完成！この庭は、みんなの手で作られた庭だよ。"}
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {(data.kaitaku.active ? KAITAKU_LIST : BUILD_LIST).map((p, i) => (
                  <span
                    key={p.key}
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${i < data.build.stage ? "bg-[var(--accent-soft)] text-[var(--accent)]" : i === data.build.stage ? "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" : "bg-[var(--surface2)] text-[var(--dim)]"}`}
                  >
                    {i < data.build.stage ? "✓ " : i === data.build.stage ? "🏗️ " : ""}{p.emoji} {p.name}
                  </span>
                ))}
              </div>
              {Object.keys(data.build.designs).length > 0 && (
                <p className="mt-1.5 text-[11px] text-[var(--dim)]">
                  完成した設計：
                  {(data.kaitaku.active ? KAITAKU_LIST : BUILD_LIST).map((p, i) => {
                    const d = data.build.designs[String(i)];
                    if (!d || i >= data.build.stage) return null;
                    const pc = CHAR[d.proposer];
                    return (
                      <span key={p.key} className="mr-2">
                        {p.emoji}
                        {pc?.name ?? d.proposer}案『{d.name}』
                      </span>
                    );
                  })}
                </p>
              )}
              {data.build.design && data.build.current && (
                <div className="mt-2 rounded-xl bg-[var(--surface2)] px-2.5 py-2">
                  <p className="font-display text-[12px] font-black">📐 {data.build.current.name}の設計会議</p>
                  <div className="mt-1.5 grid gap-1.5 sm:grid-cols-3">
                    {data.build.design.proposals.map((p, i) => {
                      const pc = CHAR[p.proposer];
                      const adoptedHere = data.build.design?.adopted === i;
                      return (
                        <div key={i} className={`rounded-lg border px-2 py-1.5 ${adoptedHere ? "border-amber-500 bg-amber-50 dark:bg-amber-900/30" : "border-[var(--border)] bg-[var(--surface)]"}`}>
                          <p className="text-[12px] font-bold">
                            <span style={{ color: pc?.ink }}>{pc?.name ?? p.proposer}案</span>『{p.name}』
                          </p>
                          <p className="mt-0.5 text-[11px] leading-snug text-[var(--dim)]">{p.desc}</p>
                          {adoptedHere ? (
                            <p className="mt-1 text-[11px] font-black text-amber-700 dark:text-amber-300">✅ 採用案</p>
                          ) : (
                            <button
                              type="button"
                              disabled={chooseDesign.isPending}
                              onClick={() => chooseDesign.mutate(i)}
                              aria-label={`${pc?.name ?? p.proposer}案『${p.name}』を採用する`}
                              className="font-display mt-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-bold shadow-sm disabled:opacity-50"
                            >
                              この案にする
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--dim)]">
                    {data.build.design.adopted != null
                      ? "採用案はこの案。完成すると、この姿で絵に描かれるよ。"
                      : "選ばなければ、完成のときに住民たちの多数決で決まるよ。"}
                  </p>
                </div>
              )}
              {data.build.bgPending != null && (
                <p role="status" className="mt-1.5 text-[11px] font-bold text-[var(--dim)]">
                  🎨 {data.kaitaku.active && data.build.stage === 0 ? "新しい土地の絵を描いています…" : "完成した姿の絵を描き直しています…"}（少し時間がかかります）
                </p>
              )}
              {data.kaitaku.active && (
                <div className="mt-2 grid gap-1.5 rounded-xl bg-[var(--surface2)] px-2.5 py-2 text-[12px]">
                  <p className="flex flex-wrap gap-x-2.5 gap-y-1">
                    <span className="font-display font-black">素材</span>
                    {(["wood", "stone", "clay", "copper", "iron"] as const).map((m) => {
                      const need = data.kaitaku.needs.find((n) => n.key === m);
                      const short = !!need && data.kaitaku.materials[m] < Math.ceil(need.need * 0.1);
                      return (
                        <span key={m} className={`tabular-nums ${short ? "font-black text-rose-700 dark:text-rose-300" : "font-bold"}`}>
                          {MATERIAL_UI[m]?.emoji}{MATERIAL_UI[m]?.label} {data.kaitaku.materials[m]}
                          {need ? <span className="font-normal text-[var(--dim)]">（工事に{need.need}）</span> : null}
                        </span>
                      );
                    })}
                    {/* 布づくりの在庫（繊維→糸→布）も素材と同じ枠に並べる */}
                    <span className="font-bold tabular-nums">🌾繊維 {data.kaitaku.cloth.fiber}</span>
                    <span className="font-bold tabular-nums">🧵糸 {data.kaitaku.cloth.thread}</span>
                    <span className="font-bold tabular-nums">布 {data.kaitaku.cloth.cloth}枚</span>
                  </p>
                  {data.kaitaku.workJob && (
                    <p role="status" className="flex flex-wrap items-center gap-x-2 font-bold">
                      <span>
                        {WORK_JOB_UI[data.kaitaku.workJob.kind] ?? "🛠️"}{" "}
                        {data.kaitaku.workJob.crew.map((id) => CHAR[id]?.name ?? id).join("と")}が「{data.kaitaku.workJob.label}」の作業中
                      </span>
                      <span className="text-[11px] font-normal text-[var(--dim)]">
                        成果が届くのは作業が終わってから（あと約{Math.max(1, Math.ceil((data.kaitaku.workJob.dueAt - Date.now()) / 60000))}分）
                      </span>
                    </p>
                  )}
                  <GatherPresetRow
                    job={data.kaitaku.workJob}
                    pendingPhrase={presetPost.isPending ? (presetPost.variables ?? null) : null}
                    note={presetNote}
                    error={presetError}
                    onPost={postPreset}
                    showJobNote={false}
                  />
                  <p className="flex flex-wrap gap-x-2.5 gap-y-1">
                    <span className="font-display font-black">道具</span>
                    {(["axe", "pick", "rod"] as const).map((t) => (
                      <span key={t} className="font-bold">
                        {data.kaitaku.tools[t] === 0
                          ? <>✋素手<span className="font-normal text-[var(--dim)]">（{TOOL_UI[t]?.label}はまだ）</span></>
                          : <>{TOOL_UI[t]?.emoji}{TIER_UI[data.kaitaku.tools[t]] ?? ""}の{TOOL_UI[t]?.label}</>}
                        <span className="ml-0.5 text-[10px] text-[var(--dim)]">{"★".repeat(data.kaitaku.tools[t])}{"☆".repeat(3 - data.kaitaku.tools[t])}</span>
                      </span>
                    ))}
                    <span className="text-[11px] text-[var(--dim)]">
                      {(["axe", "pick", "rod"] as const).some((t) => data.kaitaku.tools[t] === 0)
                        ? "最初は手で小枝や石を集めて、手づかみで魚をとるよ。もづくが石の道具を作ってくれる。"
                        : data.build.unlocked.includes("smithy") ? "鍛冶場で鉱石を使って進化するよ。" : "鍛冶場（工事⑥）ができると鉱石で銅・鉄に進化できるよ。"}
                    </span>
                  </p>
                  <p className="flex flex-wrap gap-x-2.5 gap-y-1">
                    <span className="font-display font-black">洞窟</span>
                    <span className="font-bold">いま行けるのは{CAVE_LAYER_UI[data.kaitaku.caveDepth]}まで</span>
                    <span className="text-[11px] text-[var(--dim)]">
                      {data.kaitaku.caveDepth < 2
                        ? "（焚き火ができたら松明で鉱脈層へ）"
                        : data.kaitaku.caveDepth < 3
                          ? "（鉄のツルハシ＋坑道整備で最深部へ）"
                          : "（地底湖と遺物スポットのある最深部まで行けるよ）"}
                    </span>
                    {data.kaitaku.relics.length > 0 && <span className="font-bold">🗝️ 遺物 {data.kaitaku.relics.length}点</span>}
                  </p>
                  <p className="flex flex-wrap gap-x-2.5 gap-y-1 text-[11px]">
                    {data.kaitaku.flood && (
                      <span className="font-bold">🌊 川が増水中{data.build.unlocked.includes("bridge") ? "（丸太橋で対岸にも行ける）" : "（釣りは豊漁、対岸には渡れない）"}</span>
                    )}
                    {data.kaitaku.fireKeeper && (
                      <span className="font-bold">🔥 火守り当番：{CHAR[data.kaitaku.fireKeeper.id]?.name ?? data.kaitaku.fireKeeper.id}{data.kaitaku.fireKeeper.rain ? "（雨の夜、がんばった）" : ""}</span>
                    )}
                    <span className="text-[var(--dim)]">
                      寝床：{data.build.unlocked.includes("deck") ? "布団＋布団デッキ" : data.build.unlocked.includes("house") ? "布団" : data.build.unlocked.includes("bonfire") ? (data.kaitaku.tentTier === 0 ? "寝袋と枝葉の仮小屋（布が織れたら布テントになる）" : "寝袋とテント") : data.kaitaku.hut ? "野宿＋🛖枝の小屋（雨の夜は屋根の下）" : "野宿（回復ひかえめ・雨の夜は濡れちゃう）"}
                      {data.kaitaku.cloth.blankets.length > 0 ? `・🧣毛布 ${data.kaitaku.cloth.blankets.length}/5人` : ""}
                    </span>
                    {!data.build.unlocked.includes("bonfire") && (
                      <span className="text-[var(--dim)]">🔥 焚き火ができるまで、ごはんは採ったものをそのまま食べるよ</span>
                    )}
                  </p>
                  {(data.kaitaku.fortune || data.kaitaku.gadgets.length > 0 || data.kaitaku.explored.length > 0) && (
                    <p className="flex flex-wrap gap-x-2.5 gap-y-1 text-[11px]">
                      {data.kaitaku.fortune && <span className="font-bold">🔮 今日の占い：{data.kaitaku.fortune.label}が吉</span>}
                      {data.kaitaku.gadgets.length > 0 && <span>🔧 工作：{data.kaitaku.gadgets.join("・")}</span>}
                      {data.kaitaku.explored.length > 0 && (
                        <span>🧭 探検済み：{data.kaitaku.explored.map((k) => EXPLORE_UI[k] ?? k).join("・")}</span>
                      )}
                    </p>
                  )}
                </div>
              )}
              {data.build.current && (
                <p className="mt-1.5 text-[11px] text-[var(--dim)]">
                  {data.kaitaku.active
                    ? "開拓の工事は素材を使って進むよ。素材が足りないと、住民は伐採や洞窟探検に出かけて集めてくる。工事現場の応援で進捗アップ、材料っぽいアイテム（木材・石・鉄など）を誰かにあげると素材にもなって大きく進むよ。"
                    : "住民たちは自分たちでも工事を進めるよ。庭の工事現場やこのボタンで応援すると進捗アップ、材料っぽいアイテム（木材セット・石と釘のセット等）を誰かにあげると大きく進むよ。"}
                </p>
              )}
              {/* 開拓に出る / 次の土地へ: offered once every project here is
                  finished, and only ever taken through this confirmation. */}
              {data.kaitaku.unlocked && (
                <div className="mt-2 rounded-xl border-2 border-emerald-500/50 bg-emerald-50 px-2.5 py-2 dark:bg-emerald-950/30">
                  {!departConfirm ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => { setDepartMsg(""); setDepartConfirm(true); }}
                        className="font-display rounded-full bg-emerald-600 px-3 py-1.5 text-[12px] font-black text-white shadow-sm"
                      >
                        🧭 {data.kaitaku.active ? "次の土地へ旅立つ" : "開拓に出る"}
                      </button>
                      <span className="text-[11px] text-[var(--dim)]">
                        {data.kaitaku.active
                          ? "開拓が終わったよ。また新しい土地へ行くこともできる（行かなくても、ここで暮らし続けられるよ）。"
                          : "庭が全部完成したよ。川と洞窟のある荒野へ、開拓に出ることもできる（行かなくても、この庭で暮らし続けられるよ）。"}
                      </span>
                    </div>
                  ) : (
                    <div role="alertdialog" aria-label="旅立ちの確認" className="text-[12px]">
                      <p className="font-display font-black">🧭 ほんとうに{data.kaitaku.active ? "次の土地へ旅立つ" : "開拓に出る"}？</p>
                      <ul className="mt-1 list-disc pl-5 leading-relaxed">
                        <li>引き継ぐもの：住民5人・ステータス・仲の良さ・なつき度・ふれあい図鑑・思い出アルバム・世界の記録・持ち物箱・庭の図鑑・特技レベル{data.kaitaku.active ? "・遺物" : ""}</li>
                        <li>ゼロから：工事の進み具合・施設・台所の在庫（食料）・素材（木材・石・鉱石）・道具（石の段階から）</li>
                        <li>{data.kaitaku.active ? "今の土地" : "今の庭"}の最後の姿は、アルバムの「前の庭」から見返せるよ。</li>
                      </ul>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={depart.isPending}
                          onClick={() => depart.mutate()}
                          className="font-display rounded-full bg-emerald-600 px-3 py-1.5 text-[12px] font-black text-white shadow-sm disabled:opacity-50"
                        >
                          {depart.isPending ? "旅支度中…" : "旅立つ"}
                        </button>
                        <button
                          type="button"
                          disabled={depart.isPending}
                          onClick={() => setDepartConfirm(false)}
                          className="font-display rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[12px] font-bold shadow-sm"
                        >
                          やめておく
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {departMsg && (
                <p role="status" className="mt-1.5 text-[12px] font-bold">
                  {departMsg}
                </p>
              )}
            </section>

            {/* pantry + farm strip */}
            <section aria-label="台所の在庫と畑" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12px] shadow-sm">
              <span className="font-display font-black">🍳 台所の在庫</span>
              {data.pantry.length === 0 ? (
                <span className="text-[var(--dim)]">
                  {data.kaitaku.active ? "まだ何もない（開拓地の食料はゼロから）。採集と川釣りで少しずつ貯まるよ。" : "まだ何もない。釣りや畑の収穫が入るよ。"}
                </span>
              ) : (
                data.pantry.map((p) => (
                  <span key={`${p.kind}-${p.itemName}`} className="rounded-full bg-[var(--surface2)] px-2 py-0.5 font-bold">
                    {p.kind === "fish" ? "🐟" : p.kind === "forage" ? "🍄" : p.kind === "preserved" ? "🫙" : "🥬"} {p.itemName} ×{p.qty}
                  </span>
                ))
              )}
              <span className="text-[var(--dim)]">
                {data.kaitaku.active
                  ? `川の魚・採集の木の実やキノコが入るよ。${data.build.unlocked.includes("kitchen") ? "干し棚で保存食（🫙）にもなって、雨続きや冬の安心枠になるよ。" : "貯蔵庫と干し棚ができると保存食も作れるよ。"}`
                  : data.build.unlocked.includes("pond")
                    ? "在庫があると、自炊のメニューに魚料理や畑の野菜料理が出るよ。"
                    : "池ができると釣った魚が、畑ができると収穫した野菜がここに入るよ。"}
                {data.build.unlocked.includes("farm") ? "畑は庭のマスをタップで水やり・収穫。" : ""}
              </span>
            </section>

            </div>

            <div role="tabpanel" id="main-panel-people" aria-labelledby="main-tab-people" hidden={tab !== "people"}>
            {/* status strip */}
            <section aria-label="みんなのステータス" className="mt-3 grid grid-cols-5 gap-1.5 sm:grid-cols-3 sm:gap-2 lg:grid-cols-5">
              {data.residents.map((r) => {
                const c = CHAR[r.id];
                if (!c) return null;
                const active = r.id === selected;
                return (
                  <button
                    key={r.id}
                    type="button"
                    aria-label={`${c.full}のステータス（${faceOf(r)}）`}
                    aria-pressed={active}
                    onClick={() => setSelected(r.id as ResidentId)}
                    className={`rounded-2xl border px-1 py-2 text-left shadow-sm transition sm:p-2.5 ${active ? "border-transparent ring-2" : "border-[var(--border)] bg-[var(--surface)]"}`}
                    style={active ? { background: "var(--surface)", ["--tw-ring-color" as string]: c.ink } : undefined}
                  >
                    {/* phones: portrait with bare barometers under it, no
                        text at all (name / mood word live in the aria-label
                        and in the detail panel below); the full card from
                        sm up */}
                    <span className="flex flex-col items-center gap-1 sm:flex-row sm:gap-2">
                      <img src={c.img} alt="" className="h-10 w-8 object-contain" />
                      <span className="hidden min-w-0 text-center sm:block sm:text-left">
                        <span className="font-display block text-[12px] font-black leading-tight sm:text-[13px]" style={{ color: c.ink }}>{c.name}</span>
                        <span className="hidden text-[10px] text-[var(--dim)] sm:block">{c.role} ・ <span className="whitespace-nowrap">{r.location === "indoor" ? "🏠 おうちの中" : r.location === "tent" ? (data.kaitaku.active && data.kaitaku.tentTier === 0 ? "🌿 仮小屋の中" : "⛺ テントの中") : "🌳 庭"}</span>{r.cold ? <> ・ <span className="whitespace-nowrap">🤧 風邪気味</span></> : null}</span>
                        <span className="font-display block text-[10px] font-bold leading-tight text-[var(--dim)] sm:text-[11px] sm:leading-normal sm:text-[var(--text)]">{faceOf(r)}</span>
                      </span>
                    </span>
                    <span className="mt-1.5 flex w-full flex-col gap-1 sm:hidden" aria-hidden>
                      <MiniBar value={r.hunger} color="#e08a3c" />
                      <MiniBar value={r.energy} color="#5b9bd5" />
                      <MiniBar value={r.mood} color="#e06a8a" />
                    </span>
                    <span className="mt-2 hidden space-y-1 sm:block">
                      <Meter label="お腹" value={r.hunger} color="#e08a3c" icon="🍙" />
                      <Meter label="元気" value={r.energy} color="#5b9bd5" icon="⚡" />
                      <Meter label="機嫌" value={r.mood} color="#e06a8a" icon="💗" />
                    </span>
                  </button>
                );
              })}
            </section>

            {/* selected character detail */}
            <section aria-label={`${selChar.full}の様子`} className="mt-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
              <div className="flex items-start gap-3">
                <img src={selChar.img} alt={selChar.full} className="h-24 w-[4.5rem] shrink-0 object-contain" />
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-lg font-black" style={{ color: selChar.ink }}>
                    {selChar.full}
                    <span className="ml-2 align-middle text-xs font-bold text-[var(--dim)]">{selChar.role} ・ {faceOf(sel)}</span>
                  </h2>
                  <div className="mt-2 grid gap-1.5 sm:grid-cols-3 sm:gap-3">
                    <Meter label="お腹" value={sel.hunger} color="#e08a3c" icon="🍙" />
                    <Meter label="元気" value={sel.energy} color="#5b9bd5" icon="⚡" />
                    <Meter label="機嫌" value={sel.mood} color="#e06a8a" icon="💗" />
                  </div>
                  <details className="mt-1.5 text-[11px] text-[var(--dim)]">
                    <summary className="flex cursor-pointer list-none items-center font-bold underline decoration-dotted underline-offset-2 [&::-webkit-details-marker]:hidden">💡 ステータスのヒント</summary>
                    <p className="mt-1 leading-relaxed">
                      ⚡ 元気は夜に寝ると回復するよ（お昼寝でも少し）。コーヒーや栄養ドリンクでも少しだけ（+5まで・満タンにはならない）回復するけど、基本は睡眠。夜はしっかり寝かせてあげてね。贈り物は品物によって効くステータスが変わるよ：ごはんはお腹、甘いものは機嫌、工具や本みたいな物はなつき、好物だとなお嬉しいみたい。
                    </p>
                  </details>
                  <div className="mt-2 max-w-xs">
                    <Meter label="なつき" value={sel.bond} color="#b565d8" icon="🌸" />
                    <p className="mt-0.5 text-[11px] text-[var(--dim)]">
                      {sel.bond >= 75 ? "すっかり懐いている。庭を開くと近くに寄ってくる。" : sel.bond >= 55 ? "だいぶ懐いてきた。" : "撫でたり抱っこしたりすると、少しずつ上がる。"}
                    </p>
                  </div>
                  {sel.cold && (
                    <p className="mt-2 max-w-xs rounded-xl bg-sky-100 px-2.5 py-1.5 text-[11px] font-bold text-sky-900 dark:bg-sky-950 dark:text-sky-200">
                      🤧 風邪気味。昨夜、雨の中で寝てしまったせい。今日は元気の回復がゆっくり。撫でたり、温かい食べ物をあげたりすると少し早く治るよ（明日には自然に治る）。
                    </p>
                  )}
                  {/* active buffs / debuffs, skills, birthday */}
                  <div className="mt-2 flex max-w-md flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-[var(--border)] bg-[var(--surface2)] px-2.5 py-1 text-[11px] font-bold">
                      🎂 誕生日：{sel.birthday.replace("-", "月")}日{sel.isBirthdayToday ? "（今日！）" : ""}
                    </span>
                    {sel.statusFx.map((s) => (
                      <span
                        key={s.key}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${s.tone === "debuff" ? "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200" : "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"}`}
                      >
                        {s.emoji} {s.label}
                        <span className="ml-1 font-medium opacity-75">（{s.source}）</span>
                      </span>
                    ))}
                  </div>
                  <p className="mt-1.5 max-w-md text-[11px] text-[var(--dim)]">
                    特技：🎣釣り Lv{sel.skills.fishing} ・ 🍳料理 Lv{sel.skills.cooking} ・ 🔨工事 Lv{sel.skills.building} ・ 🔭観察 Lv{sel.skills.observing}（やった分だけ少しずつ上がる）
                  </p>
                  {data.giftFx.wearing[selected] && (
                    <p className="mt-1 max-w-md text-[11px] font-bold text-[var(--dim)]">👕 今日の装い：{data.giftFx.wearing[selected]}を身につけている</p>
                  )}
                  {data.giftFx.sizeFx[selected] && (
                    <p className="mt-1 max-w-md text-[11px] font-bold text-[var(--dim)]">
                      🔍 今日は体が{data.giftFx.sizeFx[selected] === "big" ? "大きくなっている" : "小さくなっている"}（今日だけ）
                    </p>
                  )}
                  {data.giftFx.luck[selected] != null && data.giftFx.luck[selected] !== 0 && (
                    <p className="mt-1 max-w-md text-[11px] font-bold text-[var(--dim)]">
                      🔮 今日の運勢：{data.giftFx.luck[selected] === 2 ? "大吉" : data.giftFx.luck[selected] === 1 ? "吉" : data.giftFx.luck[selected] === -1 ? "小凶" : "凶"}（確率ものに少し効く）
                    </p>
                  )}
                  {(() => {
                    const dream = data.dreams.find((d) => d.ids.includes(selected));
                    if (!dream) return null;
                    return (
                      <div className="mt-2 max-w-md rounded-xl bg-indigo-100 px-3 py-2 text-[12px] leading-relaxed text-indigo-950 dark:bg-indigo-950 dark:text-indigo-100">
                        <p className="font-display font-black">{dream.title}</p>
                        <p className="mt-0.5">{dream.narration}</p>
                        {dream.shared && <p className="mt-0.5 font-bold">💞 同じ夜に、もう一人も同じ夢を見たみたい。</p>}
                        {dream.nightmare && <p className="mt-0.5 font-bold">😱 少し怖い夢だったみたい。朝の機嫌が少し下がっているかも。</p>}
                      </div>
                    );
                  })()}
                  <div className="mt-3">
                    <h3 className="text-[11px] font-bold text-[var(--dim)]">みんなとの仲の良さ</h3>
                    <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                      {selAff.map((a) => {
                        const other = CHAR[a.a === selected ? a.b : a.a];
                        if (!other) return null;
                        return (
                          <li key={`${a.a}-${a.b}`} className="text-[12px]">
                            <span className="font-display font-bold" style={{ color: other.ink }}>{other.name}</span>
                            <span className="ml-1" aria-label={`仲の良さ ${a.value}`}>{"💗".repeat(Math.max(1, Math.round(a.value / 25)))}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  {selGifts.length > 0 && (
                    <p className="mt-2 text-[12px] text-[var(--dim)]">
                      もらったもの：{selGifts.slice(0, 5).map((g) => g.itemName).join("、")}
                      {selGifts.length > 5 ? ` ほか${selGifts.length - 5}件` : ""}
                    </p>
                  )}
                  {/* 覚えていること: the resident's own episodic
                      memories — they tilt future reactions and fade
                      with time (strong events stay longest). */}
                  <PanelFold id="memories" title="🧠 覚えていること" defaultOpen>
                    {sel.memories.length === 0 ? (
                      <p className="mt-1 text-[12px] text-[var(--dim)]">まだ心に残る出来事はないみたい。印象に残るふれあいや出来事があると、ここに残っていくよ。</p>
                    ) : (
                      <>
                        <ul className="mt-1 space-y-1">
                          {sel.memories.map((m, i) => (
                            <li key={`${m.when}-${m.text}-${i}`} className="flex items-baseline gap-1.5 text-[12px] leading-snug">
                              <span className="shrink-0 rounded-full bg-[var(--surface2)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--dim)]">{m.when}</span>
                              <span className="min-w-0">{m.text}</span>
                              {m.feeling && <span className="shrink-0 text-[11px] font-bold text-[var(--dim)]">（{m.feeling}）</span>}
                            </li>
                          ))}
                        </ul>
                        <p className="mt-1 text-[11px] text-[var(--dim)]">時間がたつと少しずつ忘れていくよ。強い出来事ほど長く残って、次の反応にそっと効く。</p>
                      </>
                    )}
                  </PanelFold>
                  <PanelFold id="touch-guide" title="🖐️ 庭でもテント・おうちの中でも直接さわれるよ" defaultOpen={false}>
                    <p className="mt-1 text-[12px] text-[var(--dim)]">
                      タップでつつく、ドラッグでつまんで持ち上げ、頭を左右になでなで、体をこすってくすぐり、長押しで抱っこ、上にフリックでジャンプ。振り回すと目が回っちゃうから、ほどほどに。寝てる子も寝たまま振り回せるよ（置いた拍子にびっくりして起きちゃう）。誰かの頭の真上に下ろすと肩車タワーになるよ（崩れると全員目が回る）。テントやおうちの中で持ち上げた子を、画面の外へ放り投げると庭に放り出されるよ（寝てる子をそっと運び出せば、寝たまま外で寝ちゃう）。庭で池や川の水の上に置くと、水に落ちてバシャバシャ…びしょ濡れになっちゃう（寒い日は🥶さむい付き）。
                    </p>
                  </PanelFold>
                </div>
              </div>

              {/* talk */}
              <form
                className="mt-4"
                onSubmit={(ev) => {
                  ev.preventDefault();
                  if (!talkText.trim()) { setTalkError("ひとこと書いてから話しかけてね。"); return; }
                  setTalkError("");
                  talk.mutate();
                }}
              >
                <label htmlFor="talk-input" className="font-display text-sm font-bold">
                  {selChar.name}に話しかける
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="talk-input"
                    {...FIELDS.talkToCharacter.message}
                    value={talkText}
                    onChange={(e) => setTalkText(e.target.value)}
                    placeholder={sel.state === "asleep" ? "寝てるけど、そっと声をかけてみる…" : "おはよう！今日は何してるの？"}
                    className="min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-4 py-2 text-sm outline-none focus:ring-2"
                  />
                  <button type="submit" disabled={talk.isPending} className="font-display shrink-0 rounded-full px-4 py-2 text-sm font-bold text-white shadow-sm disabled:opacity-50" style={{ background: selChar.color }}>
                    {talk.isPending ? "返事待ち…" : "話しかける"}
                  </button>
                </div>
                {talkError && <p role="alert" className="mt-1 text-[12px] text-red-600">{talkError}</p>}
              </form>

              {/* gift: drawn from what the world actually holds —
                  the item box (found things, with provenance), the
                  pantry, or せんせい's once-a-day delivery. */}
              <div className="mt-4">
                <h3 className="font-display text-sm font-bold">{selChar.name}にアイテムをあげる</h3>
                <p className="mt-1 text-[12px] font-bold text-[var(--dim)]">🧺 持ち物箱から</p>
                {data.itemBox.length === 0 ? (
                  <p className="mt-1 text-[12px] text-[var(--dim)]">持ち物箱は空っぽ。みんなが拾ってくるのを待ってね。</p>
                ) : (
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {data.itemBox.map((row) => (
                      <button
                        key={row.id}
                        type="button"
                        aria-label={`${row.itemName}を${selChar.name}にあげる`}
                        disabled={gift.isPending}
                        onClick={() => { setGiftError(""); gift.mutate({ name: row.itemName, food: row.isFood, source: "box" }); }}
                        className="rounded-full border border-[var(--border)] bg-[var(--surface2)] px-3 py-1.5 text-left text-[13px] font-bold disabled:opacity-50"
                      >
                        {row.isFood ? "🍽 " : "🎁 "}{row.itemName} ×{row.qty}
                        <span className="block text-[10px] font-bold text-[var(--dim)]">
                          {row.foundBy && CHAR[row.foundBy] ? `${CHAR[row.foundBy]?.name}が拾ってきた` : row.foundWhere || "持ち物箱"}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {data.pantry.length > 0 && (
                  <>
                    <p className="mt-2.5 text-[12px] font-bold text-[var(--dim)]">🍳 台所の在庫から</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {data.pantry.map((p) => (
                        <button
                          key={p.itemName}
                          type="button"
                          aria-label={`${p.itemName}を${selChar.name}にあげる`}
                          disabled={gift.isPending}
                          onClick={() => { setGiftError(""); gift.mutate({ name: p.itemName, food: true, source: "pantry" }); }}
                          className="rounded-full border border-[var(--border)] bg-[var(--surface2)] px-3 py-1.5 text-[13px] font-bold disabled:opacity-50"
                        >
                          🍽 {p.itemName} ×{p.qty}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <p className="mt-2.5 text-[12px] font-bold text-[var(--dim)]">📦 せんせいのお届け物（1日1回まで）</p>
                <form
                  className="mt-1 flex gap-2"
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    if (!giftName.trim()) { setGiftError("あげたいものの名前を書いてね。"); return; }
                    setGiftError("");
                    gift.mutate({ name: giftName.trim(), food: false, source: "delivery" });
                  }}
                >
                  <input
                    aria-label="お届け物のアイテム名"
                    {...FIELDS.giveItem.itemName}
                    value={giftName}
                    onChange={(e) => setGiftName(e.target.value)}
                    disabled={data.deliveryUsedToday}
                    placeholder={data.deliveryUsedToday ? "今日のお届け物はもう届けたよ" : "自由に書く（例：100倍濃縮コーヒー）"}
                    className="min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-4 py-2 text-sm outline-none focus:ring-2 disabled:opacity-50"
                  />
                  <button type="submit" disabled={gift.isPending || data.deliveryUsedToday} className="font-display shrink-0 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[var(--on-accent)] disabled:opacity-50">
                    届ける
                  </button>
                </form>
                {giftError && <p role="alert" className="mt-1 text-[12px] text-red-600">{giftError}</p>}
                {giftFx && giftFx.charId === selected && (
                  <div role="status" aria-label="プレゼントの効果" className="mt-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[12px] font-bold">
                        {giftFx.kindEmoji} {giftFx.kindLabel}
                      </span>
                      {giftFx.strengthLabel && giftFx.strengthLabel !== "普通" && (
                        <span className="rounded-full bg-purple-100 px-2.5 py-1 text-[12px] font-bold text-purple-900 dark:bg-purple-950 dark:text-purple-200">
                          強さ：{giftFx.strengthLabel}
                        </span>
                      )}
                      {giftFx.effects.map((e) => {
                        const chip = GIFT_STAT_CHIP[e.stat];
                        if (!chip) return null;
                        return (
                          <span key={e.stat} className={`rounded-full border px-2.5 py-1 text-[12px] font-bold ${e.delta < 0 ? "border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200" : "border-[var(--border)] bg-[var(--surface2)]"}`}>
                            {chip.icon} {chip.label} {e.delta > 0 ? `+${e.delta}` : e.delta}
                          </span>
                        );
                      })}
                      {giftFx.favorite && (
                        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[12px] font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                          ⭐ 好物だったみたい！
                        </span>
                      )}
                      {giftFx.disliked && (
                        <span className="rounded-full bg-slate-200 px-2.5 py-1 text-[12px] font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                          😞 しょんぼり…
                        </span>
                      )}
                      {giftFx.curedCold && (
                        <span className="rounded-full bg-sky-100 px-2.5 py-1 text-[12px] font-bold text-sky-900 dark:bg-sky-950 dark:text-sky-200">
                          🤧 風邪が治った！
                        </span>
                      )}
                      {giftFx.specials.map((s) => (
                        <span key={s} className="rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[12px] font-bold">
                          {s}
                        </span>
                      ))}
                      {giftFx.spreadTo.length > 0 && (
                        <span className="rounded-full border border-[var(--border)] bg-[var(--surface2)] px-2.5 py-1 text-[12px] font-bold">
                          🤲 {giftFx.spreadTo.map((id) => CHAR[id]?.name ?? id).join("・")}にも波及
                        </span>
                      )}
                    </div>
                    {giftFx.reason && (
                      <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--dim)]">審査：{giftFx.reason}</p>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* world prompt */}
            <section aria-label="世界にひとこと" className="mt-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
              <h2 className="font-display text-base font-black">🌍 世界にひとこと</h2>
              <p className="mt-0.5 text-[13px] text-[var(--dim)]">天気を変えたり、願いごとをしたり。庭のみんなが反応してくれる。</p>
              <form
                className="mt-2 flex gap-2"
                onSubmit={(ev) => {
                  ev.preventDefault();
                  if (!worldText.trim()) { setWorldError("世界へのひとことを書いてね。"); return; }
                  setWorldError("");
                  worldPost.mutate();
                }}
              >
                <input
                  aria-label="世界へのひとこと"
                  {...FIELDS.postWorldPrompt.prompt}
                  value={worldText}
                  onChange={(e) => setWorldText(e.target.value)}
                  placeholder="例：夕方に虹が出た！／みんなで星を見よう"
                  className="min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-4 py-2 text-sm outline-none focus:ring-2"
                />
                <button type="submit" disabled={worldPost.isPending} className="font-display shrink-0 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[var(--on-accent)] disabled:opacity-50">
                  {worldPost.isPending ? "届けてる…" : "投げる"}
                </button>
              </form>
              {worldError && <p role="alert" className="mt-1 text-[12px] text-red-600">{worldError}</p>}
              <div className="mt-3 border-t border-[var(--border)] pt-3">
                <GatherPresetRow
                  job={data.kaitaku.workJob}
                  pendingPhrase={presetPost.isPending ? (presetPost.variables ?? null) : null}
                  note={presetNote}
                  error={presetError}
                  onPost={postPreset}
                />
              </div>
            </section>

            </div>

            <div role="tabpanel" id="main-panel-log" aria-labelledby="main-tab-log" hidden={tab !== "log"}>
            {/* letters from the residents — folded by default: the
                section runs tall, and the postbox chip up top already
                announces a letter waiting for a reply. The wrapper
                keeps id="letters-section" as that chip's scroll target. */}
            <div id="letters-section" className="scroll-mt-4">
            <MainFoldSection id="letters" label="せんせいへの手紙" title={`📮 せんせいへの手紙${data.letters.some((l) => l.unreplied) ? `（返事待ち ${data.letters.filter((l) => l.unreplied).length}）` : ""}`} defaultOpen={false} className="mt-5">
              <p className="mt-0.5 px-1 text-[12px] text-[var(--dim)]">住民が時々、ポストに手紙を入れてくれる。返事を書くと、その子のなつき度が上がって、翌日お礼の出来事が起きるかも。</p>
              {data.letters.length === 0 ? (
                <p className="mt-2 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--dim)]">
                  まだ手紙は届いていないみたい。庭で日々が積み重なると、誰かが書いてくれるよ。
                </p>
              ) : (
                <div className="mt-2 grid gap-2">
                  {data.letters.slice(0, 6).map((l) => {
                    const c = CHAR[l.from];
                    if (!c) return null;
                    return (
                      <article key={l.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
                        <header className="flex items-baseline justify-between gap-2">
                          <h3 className="font-display text-sm font-bold">
                            ✉️ {l.title}
                            <span className="ml-2 text-[11px] font-bold" style={{ color: c.ink }}>{c.name}から</span>
                          </h3>
                          <span className="shrink-0 text-[11px] text-[var(--dim)]">{l.day}</span>
                        </header>
                        <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed">{l.body}</p>
                        {l.reply ? (
                          <div className="mt-2 rounded-xl bg-[var(--surface2)] px-3 py-2">
                            <p className="text-[11px] font-bold text-[var(--dim)]">せんせいの返事</p>
                            <p className="mt-0.5 whitespace-pre-wrap text-[13px] leading-relaxed">{l.reply}</p>
                          </div>
                        ) : (
                          <form
                            className="mt-2"
                            onSubmit={(ev) => {
                              ev.preventDefault();
                              const text = (replyTexts[l.id] ?? "").trim();
                              if (!text) { setReplyError("返事を書いてから送ってね。"); return; }
                              setReplyError("");
                              replyLetter.mutate({ letterId: l.id, text });
                            }}
                          >
                            <label htmlFor={`reply-${l.id}`} className="text-[12px] font-bold text-[var(--dim)]">{c.name}に返事を書く</label>
                            <div className="mt-1 flex gap-2">
                              <input
                                id={`reply-${l.id}`}
                                {...FIELDS.replyLetter.text}
                                value={replyTexts[l.id] ?? ""}
                                onChange={(e) => setReplyTexts((prev) => ({ ...prev, [l.id]: e.target.value }))}
                                placeholder="ありがとう、楽しみにしてるね"
                                className="min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-4 py-2 text-sm outline-none focus:ring-2"
                              />
                              <button type="submit" disabled={replyLetter.isPending} className="font-display shrink-0 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[var(--on-accent)] disabled:opacity-50">
                                返事を出す
                              </button>
                            </div>
                          </form>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
              {replyError && <p className="mt-1 px-1 text-[12px] font-bold text-red-600 dark:text-red-300" role="alert">{replyError}</p>}
              {data.promises.length > 0 && (
                <div className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
                  <h3 className="font-display text-sm font-black">🤞 みんなの約束</h3>
                  <ul className="mt-1 grid gap-1">
                    {[...data.promises].slice(-6).reverse().map((p, i) => (
                      <li key={`${p.a}-${p.b}-${p.dueDay}-${i}`} className="text-[12px]">
                        <span className="font-display font-bold" style={{ color: CHAR[p.a]?.ink }}>{CHAR[p.a]?.name}</span>
                        {" × "}
                        <span className="font-display font-bold" style={{ color: CHAR[p.b]?.ink }}>{CHAR[p.b]?.name}</span>
                        {"："}{p.dueDay}に{p.activityLabel}
                        <span className="ml-2 rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold">
                          {p.status === "pending" ? "約束中" : p.status === "kept" ? "果たした ✓" : "忘れちゃった"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </MainFoldSection>
            </div>

            {/* 昨日の庭ダイジェスト + おねだりクエスト */}
            {(data.digests.length > 0 || data.quest || data.kaitaku.fortune) && (
              <section aria-label="昨日の庭とおねだり" className="mt-5 space-y-2">
                {data.quest && (
                  <div className="rounded-3xl border border-amber-300 bg-amber-50 p-4 shadow-sm dark:border-amber-800 dark:bg-amber-950/40">
                    <h2 className="font-display text-base font-black">🙏 おねだりクエスト</h2>
                    <p className="mt-1 text-[13px] leading-relaxed">
                      {CHAR[data.quest.id]?.name ?? data.quest.id}が「{data.quest.itemName}」をほしがっているよ。
                      持ち物箱や台所にあれば、あげると特別に喜ぶみたい。（期限：{data.quest.dueDay}）
                    </p>
                  </div>
                )}
                {data.kaitaku.fortune && (
                  <p className="px-1 text-[12px] font-bold text-[var(--dim)]">🔮 今日の占い：{data.kaitaku.fortune.label}が吉（ノクス）</p>
                )}
                {data.digests.length > 0 && (() => {
                  const d = data.digests[data.digests.length - 1] as { day: string; title: string; body: string };
                  return (
                    <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
                      <h2 className="font-display text-base font-black">📰 昨日の庭（{d.day}）</h2>
                      <p className="font-display mt-1 text-[13px] font-bold">{d.title}</p>
                      <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--dim)]">{d.body}</p>
                      {data.digests.length > 1 && (
                        <details className="mt-2">
                          <summary className="cursor-pointer text-[12px] font-bold text-[var(--dim)]">もっと前のダイジェスト</summary>
                          <div className="mt-1 space-y-1.5">
                            {[...data.digests].slice(0, -1).reverse().map((old) => (
                              <p key={old.day} className="text-[12px] leading-relaxed text-[var(--dim)]">
                                <span className="font-bold">{old.day}：{old.title}</span> — {old.body}
                              </p>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  );
                })()}
              </section>
            )}

            {/* diary */}
            <MainFoldSection id="diary" label="世界の記録" title="📖 世界の記録" defaultOpen className="mt-5">
              <div className="chip-scroll -mx-3 mt-2 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-1 sm:pb-0" role="group" aria-label="記録の絞り込み">
                {FILTERS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    aria-pressed={filter === f.key}
                    onClick={() => { setFilter(f.key); setLogShown(LOG_PAGE); }}
                    className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-bold ${filter === f.key ? "bg-[var(--accent)] text-[var(--on-accent)]" : "border border-[var(--border)] bg-[var(--surface)]"}`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="mt-3 space-y-2">
                {filteredLog.length === 0 && (
                  <p className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-center text-sm text-[var(--dim)]">
                    この種類の記録はまだないみたい。庭で何か起きるのを待ってみてね。
                  </p>
                )}
                {filteredLog.slice(0, logShown).map((e) => (
                  <DiaryEntry key={e.id} e={e} />
                ))}
                {filteredLog.length > logShown && (
                  <button
                    type="button"
                    onClick={() => setLogShown((n) => n + LOG_PAGE * 2)}
                    className="font-display w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[13px] font-bold shadow-sm"
                  >
                    もっと前の記録を見る（残り{filteredLog.length - logShown}件）
                  </button>
                )}
              </div>
            </MainFoldSection>

            </div>

            <div role="tabpanel" id="main-panel-book" aria-labelledby="main-tab-book" hidden={tab !== "book"}>
            {/* ふれあい図鑑 */}
            <MainFoldSection id="fureai" label="ふれあい図鑑" title="📚 ふれあい図鑑" defaultOpen className="mt-6">
              <p className="mt-0.5 px-1 text-[12px] text-[var(--dim)]">誰に何回さわったかと、なつき度の記録。なつき度が高い子は、庭を開くと近くに寄ってくる。</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {data.residents.map((r) => {
                  const c = CHAR[r.id];
                  if (!c) return null;
                  const counts = data.counts.filter((x) => x.characterId === r.id);
                  const total = counts.reduce((s, x) => s + x.count, 0);
                  return (
                    <article key={r.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
                      <header className="flex items-center gap-2">
                        <img src={c.img} alt="" className="h-9 w-7 object-contain" />
                        <span className="font-display text-sm font-black" style={{ color: c.ink }}>{c.name}</span>
                        <span className="ml-auto text-[11px] text-[var(--dim)]">ふれあい合計 {total} 回</span>
                      </header>
                      <div className="mt-2">
                        <Meter label="なつき" value={r.bond} color="#b565d8" icon="🌸" />
                      </div>
                      <ul className="mt-2 flex flex-wrap gap-1.5">
                        {COUNT_LABELS.map((cl) => {
                          const n = counts.find((x) => x.kind === cl.kind)?.count ?? 0;
                          if (n === 0) return null;
                          return (
                            <li key={cl.kind} className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold">
                              {cl.icon} {cl.label} {n}
                            </li>
                          );
                        })}
                        {total === 0 && <li className="text-[11px] text-[var(--dim)]">まだ記録がない。庭でさわってみてね。</li>}
                      </ul>
                    </article>
                  );
                })}
              </div>
            </MainFoldSection>

            </div>

            {/* fast-forward badge: visible from anywhere while the
                virtual clock runs, with the way back to real time. */}
            {virtual && (
              <div className="fixed bottom-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border-2 border-dashed border-amber-500 bg-amber-100 py-1.5 pl-4 pr-1.5 text-[13px] font-bold text-amber-900 shadow-lg dark:bg-amber-900 dark:text-amber-100" role="status">
                ⏩ 早送り中 {String(virtual.getHours()).padStart(2, "0")}:{String(virtual.getMinutes()).padStart(2, "0")}
                <button type="button" onClick={() => setVirtual(null)} className="font-display rounded-full bg-amber-500 px-3 py-1 text-[12px] font-black text-white">
                  通常速度に戻す
                </button>
              </div>
            )}

            {debugOpen && showDebugEntry && (
              <DebugPanel
                data={data}
                getArgs={() => argsRef.current}
                onClose={() => setDebugOpen(false)}
                ffActive={ffOn}
                ffLabel={virtual ? `${fmtDate(virtual)} ${String(virtual.getHours()).padStart(2, "0")}:${String(virtual.getMinutes()).padStart(2, "0")}` : ""}
                onToggleFf={() => setVirtual((v) => (v ? null : new Date()))}
                onTowerCollapse={handleTowerCollapse}
                onPosePreview={(pose) => setGiftPoses({ list: data.residents.map((r) => ({ id: r.id, pose })), key: Date.now(), dur: 20000 })}
                onTantrum={(res) => {
                  if (res.line) setTouchLine({ speaker: res.speaker, text: res.line, key: Date.now() });
                  setTantrumFx({ id: res.speaker, kind: res.tantrum, key: Date.now() });
                }}
              />
            )}

            <div role="group" aria-labelledby="main-tab-book" hidden={tab !== "book"}>
            {/* 図鑑：いきもの・拾い物・星座 */}
            {(data.creatureBook.length > 0 || data.pickupBook.length > 0 || data.constellations.length > 0 || data.kaitaku.relics.length > 0 || data.kaitaku.finds.length > 0) && (
              <MainFoldSection id="garden-book" label="庭の図鑑" title="🔖 庭の図鑑" defaultOpen={false} className="mt-6">
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-sm">
                    <h3 className="font-display text-sm font-black">🦋 いきもの図鑑</h3>
                    {data.creatureBook.length === 0 ? (
                      <p className="mt-1 text-[12px] text-[var(--dim)]">まだ来訪はないみたい。</p>
                    ) : (
                      <ul className="mt-1 space-y-1 text-[12px] leading-relaxed">
                        {data.creatureBook.map((c) => (
                          <li key={c.kind}>
                            <span className="font-bold">{c.kind === "butterfly" ? "🦋 ちょうちょ" : c.kind === "bird" ? "🐦 小鳥" : c.kind === "frog" ? "🐸 カエル" : c.kind}</span>
                            ：{c.count}回（初：{c.firstDay}／最近：{c.lastDay}）
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-sm">
                    <h3 className="font-display text-sm font-black">🔍 拾い物図鑑</h3>
                    {data.pickupBook.length === 0 ? (
                      <p className="mt-1 text-[12px] text-[var(--dim)]">まだ拾い物はないみたい。</p>
                    ) : (
                      <ul className="mt-1 space-y-1 text-[12px] leading-relaxed">
                        {data.pickupBook.map((p) => (
                          <li key={p.itemName}>
                            <span className="font-bold">{p.itemName}</span>
                            ：{p.count}回（{p.finders.map((f) => CHAR[f]?.name ?? f).join("・")}が拾った）
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-sm">
                    <h3 className="font-display text-sm font-black">🌌 星座ノート</h3>
                    {data.constellations.length === 0 ? (
                      <p className="mt-1 text-[12px] text-[var(--dim)]">晴れた夜の星見で、新しい星座が見つかるかも。</p>
                    ) : (
                      <ul className="mt-1 space-y-1 text-[12px] leading-relaxed">
                        {data.constellations.map((c) => (
                          <li key={c.name}>
                            <span className="font-bold">{c.name}</span>
                            ：{CHAR[c.by]?.name ?? c.by}が発見（{c.day}）
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
                {/* 開拓編: the special page — relics of the old divided world
                    dug out of the cave's deepest layer, plus gems / fossils. */}
                {(data.kaitaku.relics.length > 0 || data.kaitaku.finds.length > 0) && (
                  <div className="mt-2 rounded-3xl border-2 border-amber-400/60 bg-gradient-to-br from-amber-50 to-[var(--surface)] p-3.5 shadow-sm dark:from-amber-950/30">
                    <h3 className="font-display text-sm font-black">🗝️ 特別ページ：分割界の遺物</h3>
                    {data.kaitaku.relics.length === 0 ? (
                      <p className="mt-1 text-[12px] text-[var(--dim)]">まだ遺物は見つかっていない。洞窟の最深部（鉄のツルハシ＋坑道整備）に眠っているらしい。</p>
                    ) : (
                      <ul className="mt-1 space-y-1.5 text-[12px] leading-relaxed">
                        {data.kaitaku.relics.map((r) => (
                          <li key={r.name}>
                            <span className="font-bold">{r.name}</span>
                            <span className="text-[var(--dim)]">：{r.desc}（{CHAR[r.by]?.name ?? r.by}が発見・{r.day}）</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {data.kaitaku.finds.length > 0 && (
                      <p className="mt-1.5 text-[12px]">
                        <span className="font-bold">💎 宝石・化石：</span>
                        {data.kaitaku.finds.map((f, i) => (
                          <span key={`${f.name}-${i}`} className="mr-2">
                            {f.kind === "gem" ? "💎" : "🦴"}{f.name}
                          </span>
                        ))}
                      </p>
                    )}
                  </div>
                )}
              </MainFoldSection>
            )}

            {/* 思い出アルバム */}
            <MainFoldSection id="album" label="思い出アルバム" title="🖼️ 思い出アルバム" defaultOpen className="mt-6">
              <p className="mt-0.5 px-1 text-[12px] text-[var(--dim)]">どんちゃん騒ぎ、仲直り、大物の釣果、雪だるま、タワー崩壊…名場面の記録。場面の思い出は7日で消えるよ（写真・開拓の節目・「前の庭」は残る）。</p>
              {data.memories.length === 0 ? (
                <p className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-center text-sm text-[var(--dim)]">
                  まだ思い出がないみたい。名場面が生まれるのを待ってみてね。
                </p>
              ) : (
                <>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {data.memories.slice(0, albumShown).map((m) => (
                      <MemoryCard key={m.id} m={m} onDelete={onDeleteMemory} />
                    ))}
                  </div>
                  {data.memories.length > albumShown && (
                    <button
                      type="button"
                      onClick={() => setAlbumShown((n) => n + ALBUM_PAGE * 2)}
                      className="font-display mt-2 w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[13px] font-bold shadow-sm"
                    >
                      もっと前の思い出を見る（残り{data.memories.length - albumShown}件）
                    </button>
                  )}
                </>
              )}
            </MainFoldSection>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
