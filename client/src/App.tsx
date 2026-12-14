import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MutableRefObject, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, setFailureNoticeText, useSpaceViewer } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { expeditionAway, expeditionLabel, NOBODY_AWAY } from "./away";
import { actorPose, arriveActor, EXP_BOUNDS, expireActor, expeditionObjects, spawnActors, walkSpeedPct, type ExpActor, type ExpObject } from "./expedition-stage";
import {
  fallDurMs,
  staleEventKey,
  useResidentTouch,
  useSceneMeasure,
  useSteppedGlide,
  type FxState,
  type TouchKind,
} from "./scene-system";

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
import cardMekabuNormal from "./assets/card-mekabu-normal.webp";
import cardMekabuSleep from "./assets/card-mekabu-sleep.webp";
import cardMekabuFaint from "./assets/card-mekabu-faint.webp";
import cardMekabuDrunk from "./assets/card-mekabu-drunk.webp";
import cardMekabuCold from "./assets/card-mekabu-cold.webp";
import cardMekabuChilled from "./assets/card-mekabu-chilled-144.webp";
import cardMekabuOverheated from "./assets/card-mekabu-overheated-144.webp";
import cardMekabuSulk from "./assets/card-mekabu-sulk.webp";
import cardMekabuCry from "./assets/card-mekabu-cry.webp";
import cardMekabuHappy from "./assets/card-mekabu-happy.webp";
import cardMozukuNormal from "./assets/card-mozuku-normal.webp";
import cardMozukuSleep from "./assets/card-mozuku-sleep.webp";
import cardMozukuFaint from "./assets/card-mozuku-faint.webp";
import cardMozukuDrunk from "./assets/card-mozuku-drunk.webp";
import cardMozukuCold from "./assets/card-mozuku-cold.webp";
import cardMozukuChilled from "./assets/card-mozuku-chilled-144.webp";
import cardMozukuOverheated from "./assets/card-mozuku-overheated-144.webp";
import cardMozukuSulk from "./assets/card-mozuku-sulk.webp";
import cardMozukuCry from "./assets/card-mozuku-cry.webp";
import cardMozukuHappy from "./assets/card-mozuku-happy.webp";
import cardRakashaNormal from "./assets/card-rakasha-normal.webp";
import cardRakashaSleep from "./assets/card-rakasha-sleep.webp";
import cardRakashaFaint from "./assets/card-rakasha-faint.webp";
import cardRakashaDrunk from "./assets/card-rakasha-drunk.webp";
import cardRakashaCold from "./assets/card-rakasha-cold.webp";
import cardRakashaChilled from "./assets/card-rakasha-chilled-144.webp";
import cardRakashaOverheated from "./assets/card-rakasha-overheated-144.webp";
import cardRakashaSulk from "./assets/card-rakasha-sulk.webp";
import cardRakashaCry from "./assets/card-rakasha-cry.webp";
import cardRakashaHappy from "./assets/card-rakasha-happy.webp";
import cardMitoraNormal from "./assets/card-mitora-normal.webp";
import cardMitoraSleep from "./assets/card-mitora-sleep.webp";
import cardMitoraFaint from "./assets/card-mitora-faint.webp";
import cardMitoraDrunk from "./assets/card-mitora-drunk.webp";
import cardMitoraCold from "./assets/card-mitora-cold.webp";
import cardMitoraChilled from "./assets/card-mitora-chilled-144.webp";
import cardMitoraOverheated from "./assets/card-mitora-overheated-144.webp";
import cardMitoraSulk from "./assets/card-mitora-sulk.webp";
import cardMitoraCry from "./assets/card-mitora-cry.webp";
import cardMitoraHappy from "./assets/card-mitora-happy.webp";
import cardNoxNormal from "./assets/card-nox-normal.webp";
import cardNoxSleep from "./assets/card-nox-sleep.webp";
import cardNoxFaint from "./assets/card-nox-faint.webp";
import cardNoxDrunk from "./assets/card-nox-drunk.webp";
import cardNoxCold from "./assets/card-nox-cold.webp";
import cardNoxChilled from "./assets/card-nox-chilled-144.webp";
import cardNoxOverheated from "./assets/card-nox-overheated-144.webp";
import cardNoxSulk from "./assets/card-nox-sulk.webp";
import cardNoxCry from "./assets/card-nox-cry.webp";
import cardNoxHappy from "./assets/card-nox-happy.webp";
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
import leantoInteriorSnow from "./assets/leanto-interior-snow.webp";
import tentInterior0 from "./assets/tent-interior-0.webp";
import tentInterior1 from "./assets/tent-interior-1.webp";
import tentInterior2 from "./assets/tent-interior-2.webp";
import houseInterior0 from "./assets/house-interior-0.webp";
import houseInterior1 from "./assets/house-interior-1.webp";
import houseInterior2 from "./assets/house-interior-2.webp";
import tentInteriorSnow0 from "./assets/tent-interior-snow-0.webp";
import tentInteriorSnow1 from "./assets/tent-interior-snow-1.webp";
import tentInteriorSnow2 from "./assets/tent-interior-snow-2.webp";
import tentInteriorSnow3 from "./assets/tent-interior-snow-3.webp";
import houseInteriorSnow0 from "./assets/house-interior-snow-0.webp";
import houseInteriorSnow1 from "./assets/house-interior-snow-1.webp";
import houseInteriorSnow2 from "./assets/house-interior-snow-2.webp";
import houseInteriorSnow3 from "./assets/house-interior-snow-3.webp";
import caveIceBg from "./assets/cave-ice-bg.webp";
import { PIXEL_ATLASES, COMPANION_ATLASES, type PixelAtlasDef } from "./pixel-data";

// Interior paintings per furnishing level: the tent / house start
// bare (level 0: sleeping bags / futons only) and gain furnishings
// level by level; the original paintings are the finished level 3.
// A world's own verified generated painting (world.interiors) sits
// on top of these when one has been adopted for the current level.
const TENT_INTERIORS = [tentInterior0, tentInterior1, tentInterior2, tentInterior];
const HOUSE_INTERIORS = [houseInterior0, houseInterior1, houseInterior2, houseInterior];
// Snow-country versions of the same eight paintings (せんせい
// 2026-12-14: 「テントもおうちも雪国仕様に直して」): identical
// composition, furnishings and sleeping-bag / futon positions, but
// packed snow underfoot in the tent and a snow-mountain / onsen-steam
// view through the house window, so the shared sleep-spot tables
// still land. On the snow land these replace the green paintings.
const TENT_INTERIORS_SNOW = [tentInteriorSnow0, tentInteriorSnow1, tentInteriorSnow2, tentInteriorSnow3];
const HOUSE_INTERIORS_SNOW = [houseInteriorSnow0, houseInteriorSnow1, houseInteriorSnow2, houseInteriorSnow3];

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
  mekabu: { name: "めかぶ", full: "めかぶ", role: "始まりの子", color: "#1f6f4a", ink: "var(--ink-mekabu)", img: mekabuImg, pixel: mekabuPixel },
  mozuku: { name: "もづく", full: "もづく", role: "創造の子", color: "#0e9bb5", ink: "var(--ink-mozuku)", img: mozukuImg, pixel: mozukuPixel },
  rakasha: { name: "らかしゃ", full: "らかしゃ", role: "記録の子", color: "#2a9d8f", ink: "var(--ink-rakasha)", img: rakashaImg, pixel: rakashaPixel },
  mitora: { name: "みとら", full: "みとら", role: "探求の子", color: "#43538c", ink: "var(--ink-mitora)", img: mitoraImg, pixel: mitoraPixel },
  nox: { name: "ノクス", full: "ノクス", role: "均衡の子", color: "#6b5b2e", ink: "var(--ink-nox)", img: noxImg, pixel: noxPixel },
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
  { key: "cabin", name: "おうち", emoji: "🛖", desc: "掘っ立て小屋→しっかりした小屋→豪華なおうち", sx: 17, sy: 56, spot: "house" },
  { key: "futondeck", name: "布団デッキ", emoji: "🛏️", desc: "外寝スポットの格上げ", sx: 13, sy: 88, spot: "deck" },
  { key: "mineshaft", name: "洞窟の坑道整備", emoji: "🕳️", desc: "最深部への道", sx: 27, sy: 44, spot: "cave" },
  { key: "stargazer", name: "星見のツリーハウス", emoji: "🌌", desc: "開拓地いちばんの星見スポット", sx: 61, sy: 53, spot: "treehouse" },
];
// 海辺の入江: the same layout geometry as the forest frontier (the
// cove sits where the river ran, the sea cave where the cave was),
// with the shore's own spot labels.
const SEASIDE_SPOTS: Record<string, { x: number; y: number; label: string }> = {
  house: { x: 24, y: 60, label: "海の見えるおうち" },
  kitchen: { x: 40, y: 63, label: "塩蔵" },
  tree: { x: 60, y: 57, label: "大きな松" },
  pondside: { x: 69, y: 76, label: "浜辺" },
  plaza: { x: 47, y: 76, label: "浜の野営地" },
  flowers: { x: 53, y: 67, label: "浜の草原" },
  bench: { x: 55, y: 88, label: "流木の作業台" },
  gate: { x: 40, y: 92, label: "浜の小道" },
  meadow: { x: 48, y: 60, label: "浜の草原" },
  bonfire: { x: 32, y: 71, label: "焚き火" },
  farm: { x: 22, y: 84, label: "畑" },
  deck: { x: 14, y: 90, label: "布団デッキ" },
  bridge: { x: 83, y: 66, label: "桟橋" },
  treehouse: { x: 61, y: 51, label: "灯台" },
  cave: { x: 23, y: 42, label: "海食洞窟の入口" },
  forest: { x: 9, y: 62, label: "岬の松林" },
  smithy: { x: 37, y: 52, label: "鍛冶場" },
  farshore: { x: 95, y: 72, label: "向こう岸" },
};
// 砂漠とオアシスの土地: the same layout geometry as the other
// frontier lands (the spring sits where the river / cove ran, the
// ruins' excavation where the cave was), with the oasis's own spot
// labels.
const DESERT_SPOTS: Record<string, { x: number; y: number; label: string }> = {
  house: { x: 24, y: 60, label: "砂丘の見えるおうち" },
  kitchen: { x: 40, y: 63, label: "石蔵" },
  tree: { x: 60, y: 57, label: "大きなヤシ" },
  pondside: { x: 69, y: 76, label: "泉のほとり" },
  plaza: { x: 47, y: 76, label: "オアシスの広場" },
  flowers: { x: 53, y: 67, label: "オアシスの草原" },
  bench: { x: 55, y: 88, label: "ヤシ木陰の作業台" },
  gate: { x: 40, y: 92, label: "オアシスの小道" },
  meadow: { x: 48, y: 60, label: "オアシスの草原" },
  bonfire: { x: 32, y: 71, label: "焚き火" },
  farm: { x: 22, y: 84, label: "灌漑畑" },
  deck: { x: 14, y: 90, label: "星見デッキ" },
  bridge: { x: 83, y: 66, label: "井戸と水路" },
  treehouse: { x: 61, y: 51, label: "星の塔" },
  cave: { x: 23, y: 42, label: "遺跡の発掘坑入口" },
  forest: { x: 9, y: 62, label: "ヤシの林" },
  smithy: { x: 37, y: 52, label: "鍛冶場" },
  farshore: { x: 95, y: 72, label: "砂丘の向こう" },
};
// 砂漠とオアシスの土地の十件 (mirrors DESERT_PROJECTS on the server).
const DESERT_LIST: { key: string; name: string; emoji: string; desc: string; sx: number; sy: number; spot: string }[] = [
  { key: "camp", name: "オアシスの野営地", emoji: "🔥", desc: "泉のほとりのテントと焚き火・松明", sx: 30, sy: 68, spot: "bonfire" },
  { key: "kbench", name: "ヤシ木陰の作業台", emoji: "🔨", desc: "以後の工事が少し速くなる", sx: 58, sy: 84, spot: "bench" },
  { key: "storehouse", name: "石蔵とデーツ干し棚", emoji: "🧺", desc: "保存食づくり・調理場", sx: 42, sy: 58, spot: "kitchen" },
  { key: "logbridge", name: "井戸と水路", emoji: "🌉", desc: "砂嵐の日も畑地へ行ける", sx: 74, sy: 62, spot: "pondside" },
  { key: "field", name: "灌漑畑とデーツ干し場", emoji: "🌱", desc: "畑と水やり・収穫・デーツ干し", sx: 26, sy: 80, spot: "farm" },
  { key: "smithy", name: "鍛冶場（遺跡石の小屋）", emoji: "⚒️", desc: "遺跡石の小屋・道具を銅・鉄に進化", sx: 37, sy: 49, spot: "smithy" },
  { key: "cabin", name: "砂丘の見えるおうち", emoji: "🛖", desc: "掘っ立て小屋→しっかりした小屋→豪華なおうち", sx: 17, sy: 56, spot: "house" },
  { key: "futondeck", name: "星見デッキの寝台", emoji: "🛏️", desc: "外寝スポットの格上げ", sx: 13, sy: 88, spot: "deck" },
  { key: "mineshaft", name: "遺跡の整備", emoji: "🕳️", desc: "星図の間への道", sx: 27, sy: 44, spot: "cave" },
  { key: "stargazer", name: "星の塔", emoji: "🌟", desc: "オアシスを見渡す、開拓完了の印", sx: 61, sy: 53, spot: "treehouse" },
];
// 雪山と温泉の土地: the same layout geometry as the other frontier
// lands (the steaming onsen pool sits where the river / cove /
// spring ran, the ice cave where the cave was), with the snow
// country's own spot labels.
const SNOW_SPOTS: Record<string, { x: number; y: number; label: string }> = {
  house: { x: 24, y: 60, label: "雪山の見えるおうち" },
  kitchen: { x: 40, y: 63, label: "雪室" },
  tree: { x: 60, y: 57, label: "大きな針葉樹" },
  pondside: { x: 69, y: 76, label: "湯だまりのほとり" },
  plaza: { x: 47, y: 76, label: "温泉のほとりの野営地" },
  flowers: { x: 53, y: 67, label: "雪原" },
  bench: { x: 55, y: 88, label: "針葉樹の作業台" },
  gate: { x: 40, y: 92, label: "雪原の小道" },
  meadow: { x: 48, y: 60, label: "雪原" },
  bonfire: { x: 32, y: 71, label: "焚き火" },
  farm: { x: 22, y: 84, label: "温泉熱の畑" },
  deck: { x: 14, y: 90, label: "雪見デッキ" },
  bridge: { x: 83, y: 66, label: "湯の水路と丸太橋" },
  treehouse: { x: 61, y: 51, label: "オーロラの塔" },
  cave: { x: 23, y: 42, label: "氷の洞窟の入口" },
  forest: { x: 9, y: 62, label: "針葉樹の林" },
  smithy: { x: 37, y: 52, label: "鍛冶場" },
  farshore: { x: 95, y: 72, label: "雪原の向こう" },
};
// 雪山と温泉の土地の十件 (mirrors SNOW_PROJECTS on the server).
const SNOW_LIST: { key: string; name: string; emoji: string; desc: string; sx: number; sy: number; spot: string }[] = [
  { key: "camp", name: "温泉のほとりの野営地", emoji: "🔥", desc: "湯だまりのほとりのテントと焚き火・温泉に浸かれる", sx: 30, sy: 68, spot: "bonfire" },
  { key: "kbench", name: "針葉樹の作業台", emoji: "🔨", desc: "以後の工事が少し速くなる", sx: 58, sy: 84, spot: "bench" },
  { key: "storehouse", name: "雪室と干し棚", emoji: "🧺", desc: "保存食づくり・調理場", sx: 42, sy: 58, spot: "kitchen" },
  { key: "logbridge", name: "湯の水路と丸太橋", emoji: "🌉", desc: "吹雪の日も雪原の向こうへ行ける", sx: 74, sy: 62, spot: "pondside" },
  { key: "field", name: "温泉熱の畑と干し場", emoji: "🌱", desc: "畑と水やり・収穫・干し場", sx: 26, sy: 80, spot: "farm" },
  { key: "smithy", name: "鍛冶場（石造りの小屋）", emoji: "⚒️", desc: "石造りの小屋・道具を銅・鉄に進化", sx: 37, sy: 49, spot: "smithy" },
  { key: "cabin", name: "雪山の見えるおうち", emoji: "🛖", desc: "イグルー→丸太小屋→温泉宿みたいな豪華なおうち", sx: 17, sy: 56, spot: "house" },
  { key: "futondeck", name: "雪見デッキの寝台", emoji: "🛏️", desc: "外寝スポットの格上げ", sx: 13, sy: 88, spot: "deck" },
  { key: "mineshaft", name: "氷の洞窟の整備", emoji: "🕳️", desc: "地底温泉の間への道", sx: 27, sy: 44, spot: "cave" },
  { key: "stargazer", name: "オーロラの塔", emoji: "🌠", desc: "雪原を見渡す、開拓完了の印", sx: 61, sy: 53, spot: "treehouse" },
];
// 海辺の入江の十件 (mirrors SEASIDE_PROJECTS on the server).
const SEASIDE_LIST: { key: string; name: string; emoji: string; desc: string; sx: number; sy: number; spot: string }[] = [
  { key: "camp", name: "浜の野営地", emoji: "🔥", desc: "流木の焚き火とテントの輪・松明", sx: 30, sy: 68, spot: "bonfire" },
  { key: "kbench", name: "流木の作業台", emoji: "🔨", desc: "以後の工事が少し速くなる", sx: 58, sy: 84, spot: "bench" },
  { key: "storehouse", name: "塩蔵と干物棚", emoji: "🧺", desc: "海の幸の保存食づくり・調理場", sx: 42, sy: 58, spot: "kitchen" },
  { key: "logbridge", name: "桟橋", emoji: "🌉", desc: "満潮の日も向こう岸へ渡れる", sx: 74, sy: 62, spot: "pondside" },
  { key: "field", name: "潮風の畑と海藻干し場", emoji: "🌱", desc: "畑と水やり・収穫・海藻干し", sx: 26, sy: 80, spot: "farm" },
  { key: "smithy", name: "鍛冶場", emoji: "⚒️", desc: "貝殻と流木の小屋・道具を銅・鉄に進化", sx: 37, sy: 49, spot: "smithy" },
  { key: "cabin", name: "海の見えるおうち", emoji: "🛖", desc: "掘っ立て小屋→しっかりした小屋→豪華なおうち", sx: 17, sy: 56, spot: "house" },
  { key: "futondeck", name: "浜辺の布団デッキ", emoji: "🛏️", desc: "外寝スポットの格上げ", sx: 13, sy: 88, spot: "deck" },
  { key: "mineshaft", name: "海食洞窟の整備", emoji: "🕳️", desc: "沖の沈船への道", sx: 27, sy: 44, spot: "cave" },
  { key: "stargazer", name: "灯台", emoji: "🗼", desc: "入江の岬に立つ、開拓完了の印", sx: 61, sy: 53, spot: "treehouse" },
];
// Land themes, for the panels that name the current land and list
// its projects.
type LandThemeKey = "forest" | "seaside" | "desert" | "snow";
const PROJECT_LIST_BY_THEME: Record<LandThemeKey, typeof KAITAKU_LIST> = {
  forest: KAITAKU_LIST,
  seaside: SEASIDE_LIST,
  desert: DESERT_LIST,
  snow: SNOW_LIST,
};
const THEME_UI: Record<LandThemeKey, { emoji: string; name: string }> = {
  forest: { emoji: "🏕️", name: "森の土地" },
  seaside: { emoji: "🌊", name: "海辺の入江" },
  desert: { emoji: "🏜️", name: "砂漠とオアシスの土地" },
  snow: { emoji: "🏔️", name: "雪山と温泉の土地" },
};
const themeUi = (theme: string): { emoji: string; name: string } => THEME_UI[theme as LandThemeKey] ?? THEME_UI.forest;
const CAVE_LAYER_UI_DESERT = ["—", "入口の広間", "祭壇の間", "星図の間"];
const EXPLORE_UI_DESERT: Record<string, string> = { forest: "ヤシの林", upstream: "水源の岩場", farshore: "砂丘の向こう", hill: "遺跡の高台" };
const CAVE_LAYER_UI_SNOW = ["—", "氷柱の間", "氷晶の間", "地底温泉の間"];
const EXPLORE_UI_SNOW: Record<string, string> = { forest: "針葉樹の林", upstream: "湯気の岩場", farshore: "雪原の向こう", hill: "雪山の高台" };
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
const EXPLORE_UI_SEA: Record<string, string> = { forest: "岬の松林", upstream: "沖", farshore: "入江の向こう岸", hill: "岬の高台" };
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
const frontierLayoutCache = new Map<string, LandLayout>();
function frontierLayout(variant: number, theme: LandThemeKey = "forest"): LandLayout {
  const cacheKey = `${theme}:${variant}`;
  const cached = frontierLayoutCache.get(cacheKey);
  if (cached) return cached;
  const sea = theme === "seaside";
  const desert = theme === "desert";
  const snow = theme === "snow";
  const base: LandLayout = {
    spots: sea ? SEASIDE_SPOTS : desert ? DESERT_SPOTS : snow ? SNOW_SPOTS : FRONTIER_SPOTS,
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
    projects: sea ? SEASIDE_LIST : desert ? DESERT_LIST : snow ? SNOW_LIST : KAITAKU_LIST,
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
  frontierLayoutCache.set(cacheKey, out);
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
  houseStage = 0,
  theme = "forest",
}: {
  variant: number;
  cleared: number;
  unlocked: readonly string[];
  pending: boolean;
  // The camp shelter's tier: 0 = branch-and-leaf lean-to (no cloth
  // woven yet), 1 = the canvas tent.
  tentTier: number;
  // おうちの段階開発: the house's stage of growth on a staged land
  // (0 = nothing yet, 1 = 掘っ立て小屋, 2 = しっかりした小屋,
  // 3 = 豪華なおうち), shown at the house site.
  houseStage?: number;
  theme?: LandThemeKey;
}) {
  const sea = theme === "seaside";
  const desert = theme === "desert";
  const snow = theme === "snow";
  const L = frontierLayout(variant, theme);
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
    { k: "treehouse", e: sea ? "🗼" : desert ? "🌟" : snow ? "🌠" : "🌌", need: "stargazer" },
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
            <stop offset="0" stopColor={sea ? "#b5ac72" : desert ? "#e0c07c" : snow ? "#eef3f8" : variant === 3 ? "#a9b86a" : "#8fae5f"} />
            <stop offset="1" stopColor={sea ? "#8f8a52" : desert ? "#bd9250" : snow ? "#cfdde8" : variant === 3 ? "#8c9c4e" : "#6f9447"} />
          </linearGradient>
          <linearGradient id="fr-water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={sea ? "#6fb3d9" : desert ? "#5fc4b5" : snow ? "#8fd8d2" : "#7fb4cf"} />
            <stop offset="1" stopColor={sea ? "#2f6f9f" : desert ? "#2f7f78" : snow ? "#3d9a94" : "#4f8fb3"} />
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
          const e =
            m.k === "house" && houseStage >= 1
              ? houseStage === 1
                ? "🛖"
                : houseStage === 2
                  ? "🏠"
                  : "🏡"
              : m.e;
          return (
            <span key={m.k} className="absolute -translate-x-1/2 -translate-y-full text-[18px] leading-none drop-shadow" style={{ left: `${p.x}%`, top: `${p.y - 2}%` }}>
              {e}
            </span>
          );
        })}
      {unlocked.includes("camp") && (
        <span className="absolute -translate-x-1/2 -translate-y-full text-[22px] leading-none drop-shadow" style={{ left: `${L.tentTap.left + L.tentTap.width / 2}%`, top: `${L.tentTap.top + L.tentTap.height}%` }}>
          {tentTier === 0 ? "🛖" : "⛺"}
        </span>
      )}
      {houseStage >= 1 && !unlocked.includes("cabin") && (
        <span className="absolute -translate-x-1/2 -translate-y-full text-[20px] leading-none drop-shadow" style={{ left: `${sp("house").x}%`, top: `${sp("house").y - 2}%` }}>
          {houseStage === 1 ? "🛖" : houseStage === 2 ? "🏠" : "🏡"}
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

const KIND_META: Record<string, { label: string; chip: string }> = {
  genesis: { label: "はじまり", chip: "✦" },
  conversation: { label: "おしゃべり", chip: "💬" },
  cooking: { label: "ごはん", chip: "🍳" },
  fight: { label: "けんか", chip: "💢" },
  reconcile: { label: "なかなおり", chip: "🤝" },
  party: { label: "どんちゃん騒ぎ", chip: "🎉" },
  sleep: { label: "おやすみ", chip: "🌙" },
  sleepover: { label: "お泊まり会", chip: "⛺" },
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
  waterplay: { label: "水遊び", chip: "💦" },
  photo: { label: "せんせいの写真", chip: "📷" },
  illustration: { label: "せんせいのイラスト", chip: "🎨" },
  illustrate: { label: "イラスト依頼", chip: "🎨" },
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
  brew: { label: "醸造", chip: "🍺" },
  explore: { label: "探検", chip: "🧭" },
  fortune: { label: "占い", chip: "🔮" },
  lifework: { label: "暮らしの工事", chip: "🏡" },
  bath: { label: "露天風呂", chip: "♨️" },
  sheep: { label: "羊毛", chip: "🐑" },
  merchant: { label: "行商人", chip: "🧳" },
  hunt: { label: "狩り", chip: "🏹" },
  equipment: { label: "装備", chip: "🧰" },
  frozen: { label: "氷漬け", chip: "🧊" },
};

const FILTERS: { key: string; label: string; kinds: string[] | null }[] = [
  { key: "all", label: "全部", kinds: null },
  { key: "talk", label: "おしゃべり", kinds: ["conversation", "genesis"] },
  { key: "food", label: "ごはん", kinds: ["cooking", "meal"] },
  { key: "drama", label: "けんか・仲直り", kinds: ["fight", "reconcile"] },
  { key: "party", label: "パーティー", kinds: ["party"] },
  { key: "play", label: "あそび・畑", kinds: ["fishing", "hideandseek", "tag", "farm", "snowman", "tower", "companion", "nap", "puddle", "waterplay", "lostitem", "creature", "promise"] },
  { key: "build", label: "庭づくり", kinds: ["building", "genesis", "design", "remodel"] },
  { key: "kaitaku", label: "開拓", kinds: ["kaitaku", "logging", "forage", "cave", "smithing", "preserve", "river", "boar", "firekeeper", "relic", "meal", "hut", "craft", "weave", "fiber", "brew", "explore", "fortune", "lifework", "bath", "sheep", "merchant", "hunt", "equipment", "frozen"] },
  { key: "night", label: "夜", kinds: ["sleep", "sleepover", "nightowl", "shelter", "cold", "wake", "shootingstar", "collapse"] },
  { key: "dream", label: "夢", kinds: ["dream"] },
  { key: "letter", label: "お手紙", kinds: ["letter"] },
  { key: "diary", label: "交換日記", kinds: ["diary"] },
  { key: "seasonal", label: "行事", kinds: ["seasonal"] },
  { key: "you", label: "あなたとの記録", kinds: ["talk", "gift", "world", "touch", "letter", "illustrate"] },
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
// Re-poll delay while getWorld reports a tick still generating (pending).
const WORLD_PENDING_REPOLL_MS = 4_000;
const ALBUM_PAGE = 6;

function fmtDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function nowArgs() {
  const d = new Date();
  return { localHour: d.getHours(), localMinute: d.getMinutes(), localDate: fmtDate(d) };
}

// 状態ラベル: generated on the server (conditionOf in actions.ts)
// from the resident's live combination of state / stats / body
// temperature / status effects — すやすや, ぷんぷんすやすや,
// あちあちぷんぷん, ぽかぽかるんるん… — and spelled into
// illustration requests in the same words, so the panel and the
// drawing describe the same child. faceOf is just its label; the
// detail card also shows the emoji and the reason (condition.detail).
function faceOf(r: Resident): string {
  return r.condition.label;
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

// 体温バロメータ: a thermometer-style gauge over the body's whole
// range (34.0–38.5℃). The band is painted in the three zones —
// blue さむい (…35.4), green ちょうどいい (35.5–37.2), red あつい
// (37.3…) — with a marker at the current value; the zone boundaries
// sit at their true positions on the scale, not at round fractions.
const TEMP_MIN_C = 34;
const TEMP_MAX_C = 38.5;
const TEMP_COLD_C = 35.4;
const TEMP_HOT_C = 37.3;
// 危険域: at or below 34.5℃ / at or above 38.0℃ the temperature is
// draining energy at double pace — the band's ends deepen in colour
// and a 危険 label appears so the danger reads at a glance.
const TEMP_DANGER_COLD_C = 34.5;
const TEMP_DANGER_HOT_C = 38.0;
function TempGauge({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, ((value - TEMP_MIN_C) / (TEMP_MAX_C - TEMP_MIN_C)) * 100));
  const coldEnd = ((TEMP_COLD_C - TEMP_MIN_C) / (TEMP_MAX_C - TEMP_MIN_C)) * 100;
  const hotStart = ((TEMP_HOT_C - TEMP_MIN_C) / (TEMP_MAX_C - TEMP_MIN_C)) * 100;
  const dangerColdEnd = ((TEMP_DANGER_COLD_C - TEMP_MIN_C) / (TEMP_MAX_C - TEMP_MIN_C)) * 100;
  const dangerHotStart = ((TEMP_DANGER_HOT_C - TEMP_MIN_C) / (TEMP_MAX_C - TEMP_MIN_C)) * 100;
  const danger = value <= TEMP_DANGER_COLD_C ? "cold" : value >= TEMP_DANGER_HOT_C ? "hot" : null;
  const zone = value <= TEMP_COLD_C ? "さむい" : value >= TEMP_HOT_C ? "あつい" : "ちょうどいい";
  const zoneEmoji = value <= TEMP_COLD_C ? "🥶" : value >= TEMP_HOT_C ? "🥵" : "😊";
  return (
    <div>
      <div className="flex items-center gap-1.5">
        <span aria-hidden className="w-4 text-center text-[13px]">🌡️</span>
        <span className="min-w-8 shrink-0 whitespace-nowrap text-[11px] text-[var(--dim)]">体温</span>
        <span className="text-[13px] font-bold tabular-nums">{value.toFixed(1)}℃</span>
        <span className="text-[11px] font-bold text-[var(--dim)]">{zoneEmoji} {zone}</span>
        {danger && (
          <span
            className={`rounded-full px-1.5 py-px text-[10px] font-black text-white ${danger === "cold" ? "bg-sky-700" : "bg-red-600"}`}
          >
            ⚠️ 危険
          </span>
        )}
      </div>
      <div
        role="img"
        aria-label={`体温 ${value.toFixed(1)}℃（${zone}${danger ? "・危険域" : ""}）`}
        className={`relative mt-1 h-2.5 rounded-full ${danger ? "ring-2 ring-offset-1 ring-red-500/70 dark:ring-offset-transparent" : ""}`}
        style={{
          background: `linear-gradient(to right, #0369a1 0%, #0369a1 ${dangerColdEnd}%, #38bdf8 ${dangerColdEnd}%, #38bdf8 ${coldEnd}%, #4ade80 ${coldEnd}%, #4ade80 ${hotStart}%, #f87171 ${hotStart}%, #f87171 ${dangerHotStart}%, #b91c1c ${dangerHotStart}%, #b91c1c 100%)`,
        }}
      >
        <span
          aria-hidden
          className="absolute top-1/2 h-4 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow ring-1 ring-black/40 transition-all duration-700"
          style={{ left: `${pct}%` }}
        />
      </div>
      <p className="mt-0.5 text-[10px] text-[var(--dim)]">〜35.4 さむい ・ 35.5〜37.2 ちょうどいい ・ 37.3〜 あつい（〜34.5 / 38.0〜 は危険域）</p>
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

// Row-strip cache (perf, 2026-12-08). The v8 resident sheets are
// 1920x4480 (about 34MB each once decoded, five of them), and blitting
// every animation frame straight out of the full sheet keeps all of
// that decoded data hot — and on memory-tight devices, where the
// browser discards a decoded image that large, can force it to be
// decoded again for a single 96x128 cell. So the first time a state row
// is shown, that one row is cut out with createImageBitmap (1920x128,
// about 1MB) and every later frame of that row blits from the strip;
// the full sheet is then only touched when a row is seen for the first
// time, and the browser is free to drop its decoded copy in between.
//
// The strip holds the very same pixels as the sheet row, and the blit
// keeps the same source cell -> whole-canvas mapping with smoothing
// off, so the integer device-pixel snap is unchanged.
//
// While a strip is being cut (or wherever createImageBitmap is missing
// or fails, or the sheet does not divide into whole-pixel rows), the
// cell is drawn straight from the sheet exactly as before — nothing
// ever waits on the cache, so there is no blank frame.
//
// Strips are kept least-recently-drawn-last and capped: past the cap
// the stalest strip is closed and simply re-cut if its row comes back.
const ATLAS_ROW_CACHE_MAX = 48; // strips, about 1MB each for resident sheets
const atlasRowCache = new Map<string, ImageBitmap>(); // `${src}#${row}`, oldest first
const atlasRowPending = new Set<string>();
const atlasRowFailed = new Set<string>();

function atlasRowStrip(src: string, img: HTMLImageElement, row: number, cellNatH: number): ImageBitmap | null {
  const key = `${src}#${row}`;
  const hit = atlasRowCache.get(key);
  if (hit) {
    // Refresh recency (Map keeps insertion order).
    atlasRowCache.delete(key);
    atlasRowCache.set(key, hit);
    return hit;
  }
  if (atlasRowPending.has(key) || atlasRowFailed.has(key)) return null;
  if (typeof createImageBitmap !== "function" || !Number.isInteger(cellNatH) || cellNatH <= 0) {
    atlasRowFailed.add(key);
    return null;
  }
  atlasRowPending.add(key);
  let cut: Promise<ImageBitmap>;
  try {
    cut = createImageBitmap(img, 0, row * cellNatH, img.naturalWidth, cellNatH);
  } catch {
    atlasRowPending.delete(key);
    atlasRowFailed.add(key);
    return null;
  }
  cut.then(
    (bmp) => {
      atlasRowPending.delete(key);
      atlasRowCache.set(key, bmp);
      while (atlasRowCache.size > ATLAS_ROW_CACHE_MAX) {
        const oldest = atlasRowCache.entries().next().value;
        if (!oldest) break;
        atlasRowCache.delete(oldest[0]);
        oldest[1].close();
      }
    },
    () => {
      atlasRowPending.delete(key);
      atlasRowFailed.add(key);
    },
  );
  return null;
}

// Blit one atlas cell onto a canvas the size of that cell (dw x dh
// device pixels), from the cached row strip when there is one.
function drawAtlasCell(
  ctx: CanvasRenderingContext2D,
  src: string,
  img: HTMLImageElement,
  def: PixelAtlasDef,
  row: number,
  frame: number,
  dw: number,
  dh: number,
) {
  const cellNatW = img.naturalWidth / def.cols;
  const cellNatH = img.naturalHeight / def.rows;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, dw, dh);
  const strip = atlasRowStrip(src, img, row, cellNatH);
  if (strip) {
    ctx.drawImage(strip, frame * cellNatW, 0, cellNatW, cellNatH, 0, 0, dw, dh);
  } else {
    ctx.drawImage(img, frame * cellNatW, row * cellNatH, cellNatW, cellNatH, 0, 0, dw, dh);
  }
}

// Floors for the display cell: a sprite never shrinks below a visible
// size, whatever a bad measurement hands down.
const MIN_CELL_W = 12;
const MIN_CELL_H = 16;

// Frame stepping shared by both sprite players: reset on state change,
// then advance one frame every frameMs * speedScale (min 40ms), held
// still while paused or when the viewer prefers reduced motion. A
// state with loopFrom wraps back to that frame instead of 0 after its
// first pass, so a one-time intro (the faint row's fall) plays once
// and only the steady tail keeps looping.
function useSpriteFrame(
  state: string,
  ownerKey: string,
  st: { frames: number; frameMs: number; loopFrom?: number } | undefined,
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
    const wrap = Math.min(st.loopFrom ?? 0, st.frames - 1);
    const t = setInterval(() => setFrame((f) => (f + 1 >= st.frames ? wrap : f + 1)), ms);
    return () => clearInterval(t);
  }, [st, speedScale, paused]);
  return frame;
}

const PixelSprite = memo(function PixelSprite({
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
    drawAtlasCell(ctx, img, atlas.img, def, st.row, frame, bw, bh);
  }, [atlas.status, atlas.img, img, def, st, frame, bw, bh]);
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
});

// The companions' sprite player: same single-cell canvas blitting as
// PixelSprite, on their own smaller square atlases (32x32 cells).
// Both players are memoized: their props are all primitives, and the
// Garden / IndoorScene re-render on every glide frame, so a sprite whose
// state, size and atlas are unchanged no longer re-renders with them
// (its own frame timer still drives its animation).
const CompanionSprite = memo(function CompanionSprite({
  spriteId,
  img,
  state,
  cell,
  paused,
  speedScale = 1,
}: {
  spriteId: string;
  img: string;
  state: string;
  cell: number; // square cell size in CSS px, already device-snapped
  paused?: boolean; // hold the current frame (album cards scrolled off-screen)
  speedScale?: number; // frame-interval multiplier (atlas list speed control)
}) {
  const def = COMPANION_ATLASES[spriteId];
  const st = def?.states[state] ?? def?.states.idle;
  const frame = useSpriteFrame(state, spriteId, st, speedScale, paused);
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
    drawAtlasCell(ctx, img, atlas.img, def, st.row, frame, b, b);
  }, [atlas.status, atlas.img, img, def, st, frame, b]);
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
});

// ------------------------------------------------- animated atlas list
// The debug panel's atlas list plays every pose row live from the real
// pixel atlases (the same PixelSprite / CompanionSprite players the
// garden uses), instead of only showing the static overview sheets.
// Rows come straight from pixel-data.ts, so a newly added row appears
// here automatically. Cards pause while scrolled off-screen, so the
// full list never runs 175 frame timers at once; tapping a card
// replays that pose from its first frame (the faint row's fall intro
// included, which otherwise plays only once per mount).
const ATLAS_STATE_LABELS: Record<string, string> = {
  idle: "立ちポーズ",
  runR: "走る（右）",
  runL: "走る（左）",
  wave: "手を振る",
  speak: "話す",
  listen: "聞く",
  happy: "うれしい",
  celebrate: "お祝い",
  angry: "怒る",
  sleepy: "眠い",
  sulk: "しょんぼり",
  surprised: "驚く",
  sleep: "眠る（ベッド）",
  eatRamen: "ラーメンを食べる",
  eatCake: "ケーキを食べる",
  dizzy: "目が回る",
  sleepGround: "地面で眠る",
  drink: "飲む",
  read: "読書",
  music: "演奏",
  sneeze: "くしゃみ",
  owl: "夜更かし顔",
  sow: "種まき・水やり",
  fishing: "釣り",
  cooking: "料理",
  build: "工事",
  farm: "水やり・収穫",
  startled: "びっくり",
  faint: "ぱたっ（気絶）",
  sorry: "ごめんね",
  frolic: "はしゃぐ",
  cry: "大泣き",
  held: "つままれた（足バタバタ）",
  chilled: "冷え",
  overheated: "暑さばて",
  swimwear: "海辺の軽装",
  frozen: "氷漬け",
};

type AtlasPose = { state: string; label: string; row: number; frames: number; frameMs: number; loopFrom?: number };

function atlasPoses(def: PixelAtlasDef | undefined): AtlasPose[] {
  return Object.entries(def?.states ?? {})
    .map(([state, st]) => ({
      state,
      label: ATLAS_STATE_LABELS[state] ?? state,
      row: st.row,
      frames: st.frames,
      frameMs: st.frameMs,
      loopFrom: st.loopFrom,
    }))
    .sort((a, b) => a.row - b.row);
}

const RESIDENT_POSES = atlasPoses(PIXEL_ATLASES["mekabu"]);
const COMPANION_POSES = atlasPoses(COMPANION_ATLASES["kuroneko"]).map((p) =>
  p.state === "idle" ? { ...p, label: "待機" } : p.state === "sleep" ? { ...p, label: "眠る" } : p,
);

// Speed choices for the list. speedScale multiplies the frame
// interval, so 0.5x speed is scale 2 and 2x speed is scale 0.5.
const ATLAS_SPEEDS = [
  { label: "0.5倍", scale: 2 },
  { label: "1倍", scale: 1 },
  { label: "2倍", scale: 0.5 },
] as const;

// Transparency checkerboard stage, so pale pixels and the sprite's
// silhouette stay readable in both colour schemes.
const ATLAS_STAGE_STYLE: CSSProperties = {
  backgroundImage: "repeating-conic-gradient(var(--surface2) 0% 25%, var(--surface) 0% 50%)",
  backgroundSize: "16px 16px",
};

// Whether an element is on (or near) screen; atlas cards hold their
// frame while off-screen instead of burning timers down the list.
function useInView<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) setInView(e.isIntersecting);
      },
      { rootMargin: "240px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return { ref, inView };
}

function AtlasPoseCard({
  pose,
  charIds,
  playing,
  speedScale,
  replayEpoch,
  onTap,
}: {
  pose: AtlasPose;
  charIds: string[]; // all five residents, or just the selected one
  playing: boolean;
  speedScale: number;
  replayEpoch: number;
  onTap: () => void;
}) {
  const { ref, inView } = useInView<HTMLButtonElement>();
  const [localReplay, setLocalReplay] = useState(0);
  const single = charIds.length === 1;
  return (
    <button
      ref={ref}
      type="button"
      aria-label={`${pose.label}のアニメーションを最初から再生`}
      onClick={() => {
        setLocalReplay((n) => n + 1);
        onTap();
      }}
      className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 text-left"
    >
      <span className="flex items-baseline gap-1.5 px-0.5">
        <span className="shrink-0 rounded-full bg-[var(--surface2)] px-1.5 py-px text-[10px] font-black text-[var(--dim)] tabular-nums">
          #{pose.row}
        </span>
        <span className="truncate text-[12px] font-black">{pose.label}</span>
      </span>
      <span className="mt-0.5 block px-0.5 text-[10px] text-[var(--dim)] tabular-nums">
        {pose.state}・{pose.frames}コマ・{pose.frameMs}ms
      </span>
      <span
        className="mt-1.5 flex items-end justify-around rounded-xl px-1 py-1.5"
        style={ATLAS_STAGE_STYLE}
      >
        {charIds.map((id) => {
          const c = CHAR[id];
          if (!c) return null;
          return (
            <span key={id} className="flex flex-col items-center gap-0.5">
              <PixelSprite
                key={`${replayEpoch}-${localReplay}-${id}`}
                charId={id}
                img={c.pixel}
                fallbackImg={c.img}
                state={pose.state}
                speedScale={speedScale}
                cellW={single ? 72 : 48}
                cellH={single ? 96 : 64}
                paused={!playing || !inView}
              />
              {!single && (
                <span className="text-[10px] font-bold" style={{ color: c.ink }}>
                  {c.name}
                </span>
              )}
            </span>
          );
        })}
      </span>
      {pose.loopFrom != null && (
        <span className="mt-1 block px-0.5 text-[10px] text-[var(--dim)]">
          倒れる導入つき（タップで最初から）
        </span>
      )}
    </button>
  );
}

function AtlasCompanionCard({
  meta,
  pose,
  playing,
  speedScale,
  replayEpoch,
  onTap,
}: {
  meta: { name: string; spriteId: string; img: string };
  pose: AtlasPose;
  playing: boolean;
  speedScale: number;
  replayEpoch: number;
  onTap: () => void;
}) {
  const { ref, inView } = useInView<HTMLButtonElement>();
  const [localReplay, setLocalReplay] = useState(0);
  return (
    <button
      ref={ref}
      type="button"
      aria-label={`${meta.name}の${pose.label}アニメーションを最初から再生`}
      onClick={() => {
        setLocalReplay((n) => n + 1);
        onTap();
      }}
      className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 text-left"
    >
      <span className="block truncate px-0.5 text-[11px] font-black">{pose.label}</span>
      <span className="mt-1 flex justify-center rounded-xl px-1 py-1.5" style={ATLAS_STAGE_STYLE}>
        <CompanionSprite
          key={`${replayEpoch}-${localReplay}`}
          spriteId={meta.spriteId}
          img={meta.img}
          state={pose.state}
          cell={48}
          paused={!playing || !inView}
          speedScale={speedScale}
        />
      </span>
      <span className="mt-1 block px-0.5 text-[10px] text-[var(--dim)] tabular-nums">
        {pose.frames}コマ・{pose.frameMs}ms
      </span>
    </button>
  );
}

function AtlasAnimList() {
  const [who, setWho] = useState<string>("all");
  const [playing, setPlaying] = useState(true);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [replayEpoch, setReplayEpoch] = useState(0);
  const [reducedMotion] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const speedScale = ATLAS_SPEEDS[speedIdx]?.scale ?? 1;
  const charIds = who === "all" ? [...IDS] : [who];
  const btn = "rounded-full border border-[var(--border)] bg-[var(--surface2)] px-3 py-1.5 text-[13px] font-bold";
  const btnActive = "rounded-full border border-amber-600 bg-amber-400 px-3 py-1.5 text-[13px] font-bold text-amber-950";
  const replayAll = () => {
    setReplayEpoch((n) => n + 1);
    setPlaying(true);
  };
  return (
    <div>
      <p className="mt-1 text-[12px] leading-relaxed text-[var(--dim)]">
        みんなのドット絵ポーズ全{RESIDENT_POSES.length}行を、実際のアトラスで動かして見られるよ。カードをタップするとそのポーズを最初から再生するよ。
        {reducedMotion && "（端末の「動きを減らす」設定が有効なため、アニメは止まったまま表示されるよ）"}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="表示する住民">
        <button type="button" aria-pressed={who === "all"} onClick={() => setWho("all")} className={who === "all" ? btnActive : btn}>
          全員
        </button>
        {IDS.map((id) => {
          const c = CHAR[id];
          if (!c) return null;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={who === id}
              onClick={() => setWho(id)}
              className={who === id ? btnActive : btn}
            >
              {c.name}
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          aria-pressed={playing}
          onClick={() => setPlaying((p) => !p)}
          className={playing ? btnActive : btn}
        >
          {playing ? "⏸ 一時停止" : "▶ 再生"}
        </button>
        <button type="button" onClick={replayAll} className={btn}>
          ↺ 最初から
        </button>
        <span className="ml-1 text-[12px] font-bold text-[var(--dim)]">速度</span>
        <span className="flex gap-1.5" role="group" aria-label="再生速度">
          {ATLAS_SPEEDS.map((s, i) => (
            <button
              key={s.label}
              type="button"
              aria-pressed={speedIdx === i}
              aria-label={`速度${s.label}`}
              onClick={() => setSpeedIdx(i)}
              className={speedIdx === i ? btnActive : btn}
            >
              {s.label}
            </button>
          ))}
        </span>
      </div>
      <div className={who === "all" ? "mt-2 grid gap-2" : "mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4"}>
        {RESIDENT_POSES.map((pose) => (
          <AtlasPoseCard
            key={`${who}-${pose.state}`}
            pose={pose}
            charIds={charIds}
            playing={playing}
            speedScale={speedScale}
            replayEpoch={replayEpoch}
            onTap={() => setPlaying(true)}
          />
        ))}
      </div>
      <h4 className="font-display mt-4 text-[13px] font-black">🐾 相棒たちのアトラス</h4>
      {Object.values(COMPANION_META).map((meta) => (
        <div key={meta.spriteId} className="mt-2">
          <p className="text-[12px] font-black" style={{ color: meta.color }}>
            {meta.name}
          </p>
          <div className="mt-1 grid grid-cols-4 gap-2">
            {COMPANION_POSES.map((pose) => (
              <AtlasCompanionCard
                key={pose.state}
                meta={meta}
                pose={pose}
                playing={playing}
                speedScale={speedScale}
                replayEpoch={replayEpoch}
                onTap={() => setPlaying(true)}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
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
  // 氷漬けのスプライトは v11 アトラスの frozen 行（行36）そのまま
  // (せんせいの訂正 2026-12-14)。寒い絵と一緒なのはキャラカードの
  // 顔写真だけ（cardPortraitState）。動けない・喋れないことは
  // 場面側の凍結ガードが守る。
  if (r.frozen) return "frozen";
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
      case "waterplay":
        return "frolic"; // splashing around in the shallows to cool off
      case "building":
        // A completion entry is a cheer, not work: はしゃぐ.
        return opts.eventTitle?.includes("完成") ? "frolic" : "build";
      case "bath":
        return "swimwear"; // 温泉・露天風呂の軽装
      case "hunt":
        return "build"; // 狩りの構え
      case "sheep":
      case "merchant":
        return "farm";
      case "equipment":
        return "build";
      case "frozen":
        // A frozen EVENT's participants are the frozen resident AND
        // their rescuer (or the carrier who thawed them) — only the
        // actually-frozen body wears the ice (r.frozen above). The
        // rescuer speaking 「すぐ溶けるからね」 inside an ice sprite
        // at 36.5℃ was this case forcing frozen on everyone.
        return opts.isSpeaker ? "speak" : "listen";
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
  // Body temperature gets its own rows (atlas v8): the cold band
  // shivers （冷え), the hot band wilts （暑さばて). They sit at the
  // same tier the cold check always held — below the faint / sleep /
  // held / movement / event poses above, above the plain resting
  // faces below — and a plain 風邪 without a cold body still sneezes.
  if (r.temperature <= TEMP_COLD_C) return "chilled";
  if (r.temperature >= TEMP_HOT_C) return "overheated";
  if (r.cold) return "sneeze";
  if (r.energy < 30) return "sleepy";
  if (r.mood < 35) return "sulk";
  if (r.mood >= 80) return "happy";
  return "idle";
}

// Which pixel-atlas state the STATUS CARDS' portrait shows (the phone
// status strip and the selected resident's detail card). The field
// scenes have their own transient layers — movement, touch poses,
// bubbles — that a card portrait has no business copying, so this
// reads only the resident's durable state, in this priority:
//   気絶 (faint) > 大泣き (cry) > 就寝 (sleep / sleepGround outdoors
//   before the futon deck) > べろべろ・ほろ酔い (dizzy) > 体温の
//   冷え (chilled) / 暑さばて (overheated) > 風邪・さむい (sneeze)
//   > すねた (sulk) / 喧嘩中 (angry) > 眠い (sleepy)
//   > 行動中 (the live event's own pose) > 通常 (idle / happy …).
// The tail — action poses, startled, night-owl, reading, happy, idle —
// is exactly the field's resting logic, so it delegates to
// pixelStateFor instead of duplicating the event-pose table. Buffs
// with no face of their own （あったか・集中・いい香り・幸運…) never
// change the portrait by themselves.
function cardPortraitState(r: Resident, world: World): string {
  const fxHas = (key: string) => r.statusFx.some((s) => s.key === key);
  // 氷漬けのカード顔写真は「寒い」(chilled) と同じ絵。庭・屋内の
  // スプライトは frozen 行のまま（pixelStateFor）— せんせいの訂正
  // 2026-12-14。
  if (r.frozen) return "chilled";
  if (world.collapsed.some((c) => c.id === r.id)) return "faint";
  if (world.crying.some((c) => c.id === r.id)) return "cry";
  const sleeping = r.state === "asleep" || world.napping.includes(r.id) || world.resting.includes(r.id);
  if (sleeping) {
    // Sleeping outdoors before the futon deck exists is 野宿 on the
    // ground; anywhere roofed (house / tent) and the finished deck
    // use the bed row — the same split the garden itself draws.
    const ground = r.location === "outdoor" && !world.build.unlocked.includes("deck");
    return ground ? "sleepGround" : "sleep";
  }
  if (fxHas("drunk") || fxHas("tipsy")) return "dizzy";
  // A body temperature in the cold band shows the dedicated 冷え
  // portrait and the hot band the 暑さばて portrait, ahead of the
  // generic さむい mapping below — the portrait never contradicts
  // the barometer. A plain 風邪・さむい (no cold body) still sneezes.
  if (r.temperature <= TEMP_COLD_C) return "chilled";
  if (r.temperature >= TEMP_HOT_C) return "overheated";
  if (r.cold || fxHas("cold") || fxHas("chilly")) return "sneeze";
  // The live event (the same newest-speech 4-minute window the
  // scenes use) — needed up here only because a fight's angry pose
  // outranks sleepiness in the card's priority.
  const latest = world.latestSpeech ?? undefined;
  const liveEvent = latest && Date.now() - new Date(latest.created_at).getTime() < 4 * 60_000 ? latest : undefined;
  const inEvent = !!liveEvent?.participants.includes(r.id);
  if (fxHas("sulky") || r.mood < 35) return "sulk";
  if (inEvent && liveEvent?.kind === "fight") return "angry";
  if (fxHas("sleepy") || fxHas("crash") || r.energy < 30) return "sleepy";
  // Fishing reaches the tail as its own pose like every other action;
  // the card-side illustration resolution below maps it to the normal
  // portrait (the field scene keeps its fishing pose — only the cards
  // show 通常 instead).
  return pixelStateFor(r, {
    sleeping: false,
    moving: false,
    facing: 1,
    eventKind: inEvent ? (liveEvent?.kind ?? null) : null,
    eventTitle: liveEvent?.title,
    isParticipant: inEvent,
    isSpeaker: false,
    idx: 0,
    groundSleep: false,
    reading: world.giftFx.reading.includes(r.id),
    collapsed: false,
    crying: false,
  });
}

// Watercolor card portraits: 5 residents × 10 states, drawn with the
// canon reference sheets attached and vision-checked before import
// (144×192, the same 3:4 box the card portraits already use). The
// cards show an illustration whenever they possibly can: a category
// with its own illustration uses it, and a category without one
// （眠い・喧嘩中の怒り・料理/工事などの行動ポーズ・驚き・読書…)
// borrows the nearest illustration instead of dropping to the pixel
// atlas — play and excitement read as ごきげん, work-like actions as
// 通常， sleepiness as 就寝， a fight's anger as すねた, surprise as
// 通常. The final fallback is the normal illustration, which exists
// for every resident, so the atlas only ever appears on a card when
// the illustration itself cannot load. The priority order in
// cardPortraitState is unchanged — only this final category →
// picture resolution differs.
const CARD_PORTRAITS: Record<string, Record<string, string>> = {
  mekabu: { normal: cardMekabuNormal, sleep: cardMekabuSleep, faint: cardMekabuFaint, drunk: cardMekabuDrunk, cold: cardMekabuCold, chilled: cardMekabuChilled, overheated: cardMekabuOverheated, sulk: cardMekabuSulk, cry: cardMekabuCry, happy: cardMekabuHappy },
  mozuku: { normal: cardMozukuNormal, sleep: cardMozukuSleep, faint: cardMozukuFaint, drunk: cardMozukuDrunk, cold: cardMozukuCold, chilled: cardMozukuChilled, overheated: cardMozukuOverheated, sulk: cardMozukuSulk, cry: cardMozukuCry, happy: cardMozukuHappy },
  rakasha: { normal: cardRakashaNormal, sleep: cardRakashaSleep, faint: cardRakashaFaint, drunk: cardRakashaDrunk, cold: cardRakashaCold, chilled: cardRakashaChilled, overheated: cardRakashaOverheated, sulk: cardRakashaSulk, cry: cardRakashaCry, happy: cardRakashaHappy },
  mitora: { normal: cardMitoraNormal, sleep: cardMitoraSleep, faint: cardMitoraFaint, drunk: cardMitoraDrunk, cold: cardMitoraCold, chilled: cardMitoraChilled, overheated: cardMitoraOverheated, sulk: cardMitoraSulk, cry: cardMitoraCry, happy: cardMitoraHappy },
  nox: { normal: cardNoxNormal, sleep: cardNoxSleep, faint: cardNoxFaint, drunk: cardNoxDrunk, cold: cardNoxCold, chilled: cardNoxChilled, overheated: cardNoxOverheated, sulk: cardNoxSulk, cry: cardNoxCry, happy: cardNoxHappy },
};

// Atlas-state (as returned by cardPortraitState) → illustration key.
// Every state cardPortraitState can resolve has an entry: exact
// matches first, then the nearest illustration for the rest.
const CARD_PORTRAIT_BY_STATE: Record<string, string> = {
  // Exact matches.
  faint: "faint",
  cry: "cry",
  sleep: "sleep",
  sleepGround: "sleep", // 野宿も就寝イラストで
  dizzy: "drunk", // ほろ酔い・べろべろ（めまいも含む）
  sneeze: "cold", // 風邪・さむい
  chilled: "chilled", // 体温の冷え帯（専用ポートレート）
  overheated: "overheated", // 体温の暑さ帯（専用ポートレート）
  sulk: "sulk",
  happy: "happy", // ごきげん（上機嫌）
  idle: "normal",
  // Nearest illustration for categories with no portrait of their own.
  frolic: "happy", // 遊び・はしゃぎ（鬼ごっこ・パーティー・完成のお祝い）
  celebrate: "happy", // 雪だるま・タワーの完成
  sleepy: "sleep", // 眠い
  angry: "sulk", // 喧嘩中の怒り
  cooking: "normal", // 作業系の行動（料理・工事・農作業・伐採・採集・探検…)
  build: "normal",
  farm: "normal",
  fishing: "normal", // 釣りはカードでは通常の絵（既存ルール）
  read: "normal", // 読書
  startled: "normal", // 驚き
  owl: "normal", // 夜更かし（元気に起きている顔）
  sorry: "normal", // 仲直りの謝罪
  speak: "normal", // 会話中
  listen: "normal",
  runL: "normal",
  runR: "normal",
};

function cardPortraitIllustration(charId: string, atlasState: string): string | null {
  // 軽装は専用アトラス行そのものを見せる（イラストなし）。氷漬けの
  // カード顔写真は cardPortraitState で chilled に解決済みなので、
  // 寒いのイラストがそのまま出る（スプライトは frozen 行）。
  if (atlasState === "swimwear") return null;
  const portraits = CARD_PORTRAITS[charId];
  if (!portraits) return null;
  // Unknown categories still land on the normal illustration: the
  // atlas is only for when the illustration itself is unavailable.
  const key = CARD_PORTRAIT_BY_STATE[atlasState] ?? "normal";
  return portraits[key] ?? portraits.normal ?? null;
}

// The card portrait itself: the resolved illustration (exact or
// nearest match), the pixel-atlas pose only when no illustration is
// available at all. Same box either way.
function CardPortrait({
  charId,
  pixel,
  fallbackImg,
  state,
  cellW,
  cellH,
}: {
  charId: string;
  pixel: string;
  fallbackImg: string;
  state: string;
  cellW: number;
  cellH: number;
}) {
  const ill = cardPortraitIllustration(charId, state);
  if (ill) {
    return <img src={ill} alt="" className="block shrink-0 object-cover" style={{ width: cellW, height: cellH }} />;
  }
  return <PixelSprite charId={charId} img={pixel} fallbackImg={fallbackImg} state={state} speedScale={1} cellW={cellW} cellH={cellH} />;
}

// ------------------------------------------------------------ the garden

// One marker of the debug map-judgement overlay: a dot on a
// percent-space point of the painting with a tiny label pill above
// it. Debug-only — the overlay layer is pointer-events-none, so the
// garden underneath stays fully touchable, and none of this renders
// in the normal view.
function JudgeMark({
  x,
  y,
  dot,
  label,
  dim = false,
}: {
  x: number;
  y: number;
  dot: string;
  label: string;
  dim?: boolean;
}) {
  return (
    <span className="absolute" style={{ left: `${x}%`, top: `${y}%`, opacity: dim ? 0.45 : 1 }}>
      <span
        className="absolute left-0 top-0 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-black/70 shadow"
        style={{ background: dot }}
      />
      <span className="font-display absolute bottom-[7px] left-0 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/70 px-1.5 py-px text-[9px] font-bold leading-tight text-white">
        {label}
      </span>
    </span>
  );
}

// A debug prop gag （風船／磁石／バケツ） reported by the debug
// action: the scene holding that resident plays the scene — the
// balloon floats them up and drifts them on the wind, the magnet
// pins them in place, the bucket blinds them into a bumble around.
type PropFxKind = "balloon" | "magnet" | "bucket";
type PropFxEvent = { id: string; kind: PropFxKind; key: number } | null;

// The おうち button's homecoming, reported by the goHome action:
// who walks home awake, who is carried home asleep (by a friend's
// id, or "sensei" when nobody was up to carry them), where home is
// tonight (the house, or the tent before it stands), and where each
// participant was when the button was pressed — so someone coming
// out of the tent / house to fetch a sleeper emerges from the door
// instead of popping in at a stale wander spot.
type HomeFxEvent = {
  key: number;
  dest: "indoor" | "tent";
  walked: string[];
  carried: { id: string; by: string }[];
  fromLoc: Record<string, string>;
} | null;

// Canned weight grumbles for the bottom of a long-lived tower: the
// client mutters these locally while the stack stands (the server
// writes the fresh complaint when the tower grows — see towerEvent).
// Drawn from a shuffle bag (pickGrumble) so every grumble is heard
// once before any repeats — plain random cycled the same complaint
// back to back (固定文レパートリー第2弾, 2026-12-11).
const TOWER_GRUMBLES: Record<string, string[]> = {
  mekabu: ["お、おもい…！", "ぼくの上に乗りすぎ…！", "下、つぶれそう…！", "ぼくの足、ぷるぷるしてきた…！", "うー、重いよー…誰か下りてー…", "ぼくの肩、限界かも…！", "うー…ぼく、ぺしゃんこになっちゃう…！", "誰かー…少しだけ下りてー…！", "ぼくの足、もう持たないよー…！"],
  mozuku: ["おもいよー…", "もづく、ぺったんこになっちゃう…", "うえのみんな、重いよー…", "もづくの肩、限界かもー…", "うー、重いー…ぺしゃんこだよー…", "もづくの足、ぷるぷるしてきたー…！", "うー…もづく、潰れちゃうよー…！", "誰かー…少しだけ下りてー…！", "もづくの足、もう持たないよー…！"],
  rakasha: ["お、重いです…", "わ、わたしが一番下です…ふらふら…", "か、肩が…もう少しだけ…", "あ、足がぷるぷるしてきました…", "うー、重いです…もう少しだけ、がんばります…", "肩が、限界かもしれません…！", "うー…私、ぺしゃんこになってしまいます…！", "あの…少しだけ下りてください…！", "足が、もう持ちません…！"],
  mitora: ["おもーい！", "みとらが一番下だよー！", "つぶれちゃうよー…", "みとらの足、ぷるぷるしてる…！", "うー、重いよー…星まで届く重さだよ…", "みとらの肩、限界かも…！", "うー…みとら、ぺしゃんこになっちゃう…！", "誰かー…少しだけ下りてー…！", "みとらの足、もう持たないよー…！"],
  nox: ["…重い。", "…この重さ、均衡に反する…", "…下の者の負担を、考えたことがあるか…", "…足が、震えてきた…", "…均衡が、下に偏りすぎている…", "…肩が、限界かもしれない…。", "…うー。…ぺしゃんこになってしまう…。", "…少しだけ、下りてほしい…。", "…足が、もう持たない…。"],
};
// Milder grumbles for the second from the bottom of a tall tower:
// they carry real weight too, just not the whole stack — the
// complaint is softer and half of it is sympathy for the base.
const TOWER_GRUMBLES_MILD: Record<string, string[]> = {
  mekabu: ["ぼくだって下のほうだよ…ちょっと重い…", "うー、上も下も重い…下の子、がんばれ…", "ぼくの肩も、なかなか重いよ…", "下の子、大丈夫…？ぼくもがんばる…", "ぼくも、ぷるぷるしてきた…下の子はもっと大変だけど…", "うー…ぼくの足も、限界かも…下の子、がんばれ…", "上も下も重いよー…もう少しだけ、耐えよう…"],
  mozuku: ["もづくも下のほう…ちょい重い…", "うえの子、重いよー…一番下の子はもっと大変だけど…", "もづくの肩も、ちょい重いよー…", "一番下の子、がんばれー…もづくもがんばる…", "もづくも、ぷるぷるしてきたー…下の子はもっと大変だけどー…", "うー…もづくの足も、限界かもー…下の子、がんばれー…", "上も下も重いよー…もう少しだけ、耐えようー…"],
  rakasha: ["わ、わたしも少し重いです…下の子、ごめんなさい…", "ふら…上も下も、なかなか重いですね…", "わたしの肩も、少し重いです…", "下の子、大丈夫ですか…？もう少しだけ…", "私も、ぷるぷるしてきました…下の子はもっと大変ですね…", "うー…私の足も、限界かもしれません…下の子、がんばってください…", "上も下も重いです…もう少しだけ、耐えましょう…"],
  mitora: ["みとらも下のほうだよー…ちょっと重い…", "うー、一番下の子はもっと重いんだろうなー…", "みとらの肩も、ちょい重いよー…", "一番下の子、がんばれー…みとらもがんばる…", "みとらも、ぷるぷるしてきた…下の子はもっと大変だけど…", "うー…みとらの足も、限界かも…下の子、がんばれ…", "上も下も重いよー…もう少しだけ、耐えよう…"],
  nox: ["…私もまた、下から二番目か。…少し、重い。", "…均衡は、下ほど崩れるものだな…", "…私の肩も、少し重い…", "…下の者よ、もう少しだけ耐えてくれ…", "…私も、ぷるぷるしてきた。…下の者はもっと大変だね…。", "…うー。私の足も、限界かもしれない。…下の者、がんばれ。", "…上も下も重い。…もう少しだけ、耐えよう。"],
};
// Shuffle-bag draw for grumbles, keyed by the pool array itself
// (module-level, so the bag survives re-renders and view switches).
const grumbleBags = new WeakMap<string[], string[]>();
const grumbleLast = new WeakMap<string[], string>();
function pickGrumble(pool: string[]): string | undefined {
  if (pool.length === 0) return undefined;
  let bag = grumbleBags.get(pool);
  if (!bag || bag.length === 0) {
    bag = [...pool];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j] as string, bag[i] as string];
    }
    const last = grumbleLast.get(pool);
    if (last !== undefined && bag.length > 1 && bag[bag.length - 1] === last) {
      [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1] as string, bag[0] as string];
    }
    grumbleBags.set(pool, bag);
  }
  const line = bag.pop() as string;
  grumbleLast.set(pool, line);
  return line;
}

// ------------------------------------------------- shared resident display
// How a resident LOOKS is decided here, once (ResidentFigure /
// CompanionFigure), and how they move and answer the hand is the
// shared scene system in scene-system.ts (useSceneMeasure +
// useSteppedGlide + useResidentTouch) — the garden and the
// expedition map (cave / explore / hunt / onsen) run the same
// system, so the cave can never drift into its own dialect or its
// own heavy timer （せんせい 2026-12-14).
const ResidentFigure = memo(function ResidentFigure({
  r,
  world,
  state,
  speedScale,
  cellW,
  cellH,
  cellScale,
  dpr,
  bubbleText = null,
  bubbleKey,
  bubbleBelow = false,
  bubblesVisible = true,
  resting = false,
  sleeping = false,
  downNow = false,
  cryingNow = false,
  fxS,
  propV,
  stackSquash = 1,
  showEquipment = true,
  showWearing = true,
  fishingNow = false,
  buildingNow = false,
  umbrellaNow = false,
  isRider = false,
  hidingCover = null,
  tagRow = 0,
  overlay,
}: {
  r: Resident;
  world: World;
  state: string; // pixel-atlas state (the scene decides the pose)
  speedScale: number;
  cellW: number;
  cellH: number;
  cellScale: number;
  dpr: number;
  // The speech bubble's line, already gated by the scene (touch
  // reaction wins, crying wail, frozen 「…。」 only, resting silence).
  bubbleText?: string | null;
  bubbleKey?: string;
  bubbleBelow?: boolean; // near the stage top the bubble hangs below
  bubblesVisible?: boolean; // the 💬 toggle (also gates dream marks)
  resting?: boolean; // asleep / napping: Zzz + the 💤 tag suffix
  sleeping?: boolean; // truly asleep: dream / pillow-gift marks
  downNow?: boolean; // 気絶: the きぜつ💤 pill
  cryingNow?: boolean;
  // Touch-effect overlays (garden / interiors; the interiors' fx
  // state carries no dx/dy offsets, so only the overlay flags).
  fxS?: Pick<FxState, "hearts" | "dizzyStars" | "splash" | "dust" | "stars" | "crashText" | "squash">;
  propV?: PropFxKind; // debug prop gag (balloon / magnet / bucket)
  stackSquash?: number; // tower load squash (garden)
  // The interiors have never shown equipment / outfit badges (the
  // room is small and the badges crowd the futons); every other
  // scene — garden and cave alike — shows them.
  showEquipment?: boolean;
  showWearing?: boolean;
  fishingNow?: boolean;
  buildingNow?: boolean;
  umbrellaNow?: boolean;
  isRider?: boolean;
  hidingCover?: string | null; // hide-and-seek cover replaces the tag
  tagRow?: number; // name-tag stagger row (separateTagPositions)
  overlay?: ReactNode; // scene extras behind the sprite (lantern glow…)
}) {
  const c = CHAR[r.id];
  if (!c) return null;
  const frozenNow = !!r.frozen;
  const snapPx = (v: number) => Math.round(v * dpr) / dpr;
  // Today's outfit (a judged "wear" gift) + a scarf on snowy days /
  // while あったか lasts. The あったか buff's own badge is the same
  // 🧣, so when the scarf already shows here the badge is skipped —
  // one scarf at the neck, never a matching pair on both shoulders.
  const wearing = showWearing ? world.giftFx.wearing[r.id] : undefined;
  const warmNow = r.statusFx.some((s) => s.key === "warm");
  const wearEmoji = !showWearing || frozenNow
    ? null
    : wearing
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
  // A cold shows exactly once: the 🤧 suffix on the name tag. There
  // is no floating marker and the cold status badge is filtered out
  // here — the three together read as the mark doubling up.
  const badges = r.statusFx.filter((s) => s.key !== "cold" && !(s.key === "warm" && wearEmoji === "🧣")).slice(0, 3);
  return (
    <>
      {bubbleText && (
        <span key={bubbleKey} className={`bubble-pop font-display pointer-events-none absolute left-1/2 z-20 w-36 max-w-[70vw] -translate-x-1/2 rounded-2xl bg-white px-2.5 py-1.5 text-left text-[11px] font-bold leading-snug text-[#2b2620] shadow-md ${bubbleBelow ? "top-full mt-[22px]" : "-top-3 -translate-y-full"}`}>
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
          {/* Snow land: the splash is the onsen — steam, not cold spray. */}
          <span className="heart-float pointer-events-none absolute -top-2 left-[8%] z-30 text-[13px]" aria-hidden>{world.kaitaku.active && world.kaitaku.theme === "snow" ? "♨️" : "💦"}</span>
          <span className="heart-float pointer-events-none absolute -top-3 left-[45%] z-30 text-[11px]" style={{ animationDelay: "0.3s" }} aria-hidden>{world.kaitaku.active && world.kaitaku.theme === "snow" ? "♨️" : "💦"}</span>
          <span className="heart-float pointer-events-none absolute -top-2 left-[76%] z-30 text-[12px]" style={{ animationDelay: "0.6s" }} aria-hidden>{world.kaitaku.active && world.kaitaku.theme === "snow" ? "♨️" : "💦"}</span>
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
      {bubblesVisible && sleeping && (world.pillowGifts[r.id]?.length ?? 0) > 0 && (
        <span className="dream-bubble pointer-events-none absolute -top-4 left-6 z-30 text-[14px]" role="img" aria-label="枕元に贈り物が置いてある（起きたら気づく）">🎁</span>
      )}
      {cryingNow && (
        <span className="dream-bubble pointer-events-none absolute -top-4 left-0 z-30 text-[15px]" role="img" aria-label="大泣きしている">💧</span>
      )}
      {fishingNow && <span className="pointer-events-none absolute -right-2 top-0 z-30 text-[13px]" aria-hidden>🎣</span>}
      {/* 装備3枠のバッジ（帽子は頭の横に置き、めかぶの芽を隠さない） */}
      {showEquipment && (r.equipment.arm || r.equipment.clothes || r.equipment.hat) && (
        <span className="pointer-events-none absolute -left-2 top-0 z-30 flex flex-col text-[11px] leading-tight drop-shadow" aria-hidden>
          {r.equipment.hat && <span>{r.equipment.hat.emoji}</span>}
          {r.equipment.clothes && <span>{r.equipment.clothes.emoji}</span>}
          {r.equipment.arm && <span>{r.equipment.arm.emoji}</span>}
        </span>
      )}
      {buildingNow && <span className="pointer-events-none absolute -right-2 top-0 z-30 text-[13px]" aria-hidden>🔨</span>}
      {/* debug prop gags: the magnet pins them where they stand; the
          bucket sits on the head, wobbling as they blunder. The
          balloons ride inside the floating sprite wrapper below, so
          they lift with their passenger. */}
      {propV === "magnet" && <span className="pointer-events-none absolute -right-3 top-1 z-30 text-[16px]" role="img" aria-label="磁石にくっついている">🧲</span>}
      {propV === "bucket" && (
        <span className="pointer-events-none absolute left-1/2 top-[1%] z-30 -translate-x-1/2" role="img" aria-label="バケツをかぶっている">
          <span className="prop-bucket block" style={{ fontSize: Math.max(16, cellW * 0.52) }} aria-hidden>🪣</span>
        </span>
      )}
      {umbrellaNow && <span className="pointer-events-none absolute -top-3 left-1/2 z-30 -translate-x-1/2 text-[13px]" aria-hidden>☂️</span>}
      {isRider && <span className="pointer-events-none absolute -top-2 left-0 z-30 text-[10px]" aria-hidden>🙌</span>}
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
      {overlay}
      {/* soft ground shadow so feet feel planted */}
      <span aria-hidden className="absolute bottom-0 left-1/2 h-[7%] w-[68%] -translate-x-1/2 rounded-[50%] bg-black/25 blur-[3px]" />
      <span
        className={propV === "balloon" ? "prop-float relative block" : propV === "magnet" ? "prop-shake block" : fxS?.squash ? "crash-squash block" : !frozenNow && r.statusFx.some((s) => s.key === "drunk") ? "drunk-sway block" : !frozenNow && r.statusFx.some((s) => s.key === "tipsy") ? "tipsy-sway block" : "block"}
        style={stackSquash < 1 ? { transform: `scaleY(${stackSquash})`, transformOrigin: "50% 100%" } : undefined}
      >
        {propV === "balloon" && (
          <span className="pointer-events-none absolute -top-10 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap" aria-hidden>
            <span className="text-[15px]">🎈</span><span className="text-[18px]">🎈</span><span className="text-[14px]">🎈</span>
          </span>
        )}
        {(() => {
          // Size effects change the sprite's display size in whole
          // cellScale steps only (integer pixels, feet planted at
          // the same spot).
          const sf = frozenNow ? undefined : world.giftFx.sizeFx[r.id];
          const myScale = Math.max(1, cellScale + (sf === "big" ? 1 : sf === "small" ? -1 : 0));
          if (myScale === cellScale) {
            return <PixelSprite charId={r.id} img={c.pixel} fallbackImg={c.img} state={state} speedScale={speedScale} cellW={cellW} cellH={cellH} />;
          }
          const myCellW = (myScale * 48) / dpr;
          const myCellH = (myScale * 64) / dpr;
          return (
            <span className="absolute" style={{ left: snapPx((cellW - myCellW) / 2), top: snapPx(cellH - myCellH), width: myCellW, height: myCellH }}>
              <PixelSprite charId={r.id} img={c.pixel} fallbackImg={c.img} state={state} speedScale={speedScale} cellW={myCellW} cellH={myCellH} />
            </span>
          );
        })()}
      </span>
      {hidingCover && (
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-0 left-1/2 z-30 -translate-x-1/2 leading-none"
          style={{ fontSize: Math.max(18, cellW * 0.8) }}
        >
          {hidingCover}
        </span>
      )}
      {!hidingCover && (
        <span className="font-display absolute left-1/2 top-full z-10 mt-0.5 -translate-x-1/2 whitespace-nowrap rounded-full px-1.5 py-px text-[10px] font-bold text-white shadow" style={{ background: c.color, ...(tagRow > 0 ? { marginTop: 2 - tagRow * 19 } : {}) }}>
          {c.name}{frozenNow ? " 🧊" : resting ? " 💤" : r.state === "nightowl" ? " 🦉" : r.state === "startled" ? " 😳" : ""}{!frozenNow && r.cold ? " 🤧" : ""}
        </span>
      )}
    </>
  );
});

// The visiting companion's figure, shared the same way: ground
// shadow, sprite and coloured name tag beside its owner's feet.
function CompanionFigure({ meta, state, cell }: { meta: { name: string; spriteId: string; img: string; color: string }; state: string; cell: number }) {
  return (
    <>
      <span aria-hidden className="absolute bottom-0 left-1/2 h-[10%] w-[72%] -translate-x-1/2 rounded-[50%] bg-black/25 blur-[2px]" />
      <CompanionSprite spriteId={meta.spriteId} img={meta.img} state={state} cell={cell} />
      <span className="font-display absolute left-1/2 top-full mt-0.5 -translate-x-1/2 whitespace-nowrap rounded-full px-1.5 py-px text-[9px] font-bold text-white shadow" style={{ background: meta.color }}>
        {meta.name}
      </span>
    </>
  );
}

// 🌨️ 吹雪: on the snow land the flood flag IS the blizzard (see
// runTickInner) — a separate roll from the sky's weather, so it can
// blow under a sunny sky. Every outdoor scene reads it through this
// one predicate and draws BlizzardLayer, or the storm exists in the
// simulation (cut-off snowfield, fast chilling) with nothing on
// screen to show for it （せんせい「吹雪かないね」, 2026-12-14: the
// debug override was on, the weather was sunny, and the garden
// showed a rainbow instead).
const isBlizzard = (world: World): boolean =>
  world.kaitaku.active && world.kaitaku.theme === "snow" && world.kaitaku.flood;

// The storm itself: a whiteout veil, gust bands sweeping through,
// and dozens of wind-driven streaks racing diagonally (theme.css
// .blizzard-streak / .blizzard-gust). Drawn in FRONT of the
// residents — the snow blows past them, not behind them — but
// pointer-events-none and translucent enough that faces, name tags
// and speech bubbles stay readable through it.
const BlizzardLayer = memo(function BlizzardLayer({ className = "" }: { className?: string }) {
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden>
      <div className="absolute inset-0 bg-white/15" />
      <div className="absolute inset-0" style={{ background: "linear-gradient(105deg, rgba(255,255,255,0.22), transparent 45%, rgba(230,242,255,0.18) 75%, transparent)" }} />
      {Array.from({ length: 3 }, (_, i) => (
        <span
          key={`gust-${i}`}
          className="blizzard-gust"
          style={{ left: "-20%", top: `${6 + i * 32}%`, animationDelay: `${i * 1.15}s` }}
        />
      ))}
      {Array.from({ length: 44 }, (_, i) => (
        <span
          key={i}
          className="blizzard-streak"
          style={{
            left: `${((i * 37) % 115) - 18}%`,
            top: `${(i * 23) % 96}%`,
            width: 26 + (i % 5) * 14,
            animationDelay: `${-((i * 0.37) % 1.6)}s`,
            animationDuration: `${0.75 + (i % 4) * 0.18}s`,
          }}
        />
      ))}
      {/* snow piling and drifting along the ground */}
      <div className="absolute inset-x-0 bottom-0 h-[14%] bg-white/30" style={{ maskImage: "linear-gradient(to top, black, transparent)" }} />
    </div>
  );
});

function Garden({
  world,
  selected,
  onSelect,
  onTouch,
  onFireHold,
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
  showMapDebug,
  hiddenIds,
  photoSceneRef,
  giftPoses,
  tantrumFx,
  propFx,
  homeFx,
}: {
  world: World;
  giftPoses: { list: { id: string; pose: string }[]; key: number; dur?: number } | null;
  // A sulk tantrum reported by the touch action: this resident is
  // about to blow off steam (stomp = flail on the spot, rampage =
  // tear around the garden). Only the scene holding them plays it.
  tantrumFx: { id: string; kind: "stomp" | "rampage"; key: number } | null;
  // A debug prop gag to play on one resident (see PropFxEvent).
  propFx: PropFxEvent;
  // The おうち button's homecoming to stage (see HomeFxEvent).
  homeFx: HomeFxEvent;
  selected: string;
  onSelect: (id: string) => void;
  onTouch: (id: string, kind: TouchKind, nearId?: string) => void;
  // Held-over-the-fire span reports: the Garden owns the held
  // position, so it tells the server when a carried resident moves
  // over the bonfire (true) and when they leave it (false).
  onFireHold: (id: string, over: boolean) => void;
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
  // Debug map-judgement overlay: draw the layout's anchors, the water
  // keep-out and the placement spots over the painting (display only).
  showMapDebug: boolean;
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
  const blizzard = isBlizzard(world);
  const LAND = frontier ? frontierLayout(world.kaitaku.variant, world.kaitaku.theme) : GARDEN_LAYOUT;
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
  // When the painting's anchors place the farm (spots.farm, the
  // ground in front of the beds) but measured no individual beds,
  // the chips gather just behind that measured point rather than on
  // the built-in painting's beds, which may be anywhere else in this
  // picture.
  const farmPlotsE =
    anchors && anchors.farmPlots.length > 0
      ? anchors.farmPlots
      : anchors?.spots.farm
        ? [
            { id: 1, x: anchors.spots.farm.x - 7, y: anchors.spots.farm.y - 6 },
            { id: 2, x: anchors.spots.farm.x, y: anchors.spots.farm.y - 9 },
            { id: 3, x: anchors.spots.farm.x + 7, y: anchors.spots.farm.y - 6 },
          ].map((p) => ({ ...p, x: Math.max(4, Math.min(96, p.x)), y: Math.max(4, Math.min(96, p.y)) }))
        : LAND.farmPlots;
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
  // Live body temperatures for the wander timers: a resident who is
  // chilled through (冷え帯） and standing at the bonfire stays put
  // and keeps warming instead of strolling off (see the scheduler).
  const tempRef = useRef<Record<string, number>>({});
  tempRef.current = Object.fromEntries(world.residents.map((r) => [r.id, r.temperature]));
  // Geometry snapshot for the held-over-the-fire watcher (its
  // interval outlives any single render): the same feet-% formula
  // the drop handler uses.
  const geomRef = useRef({ cellW: 0, cellH: 0, anchorH: 0, w: 0, h: 0 });
  // The fire-hold report currently open (resident id), if any.
  const fireHoldRef = useRef<string | null>(null);
  const onFireHoldRef = useRef(onFireHold);
  onFireHoldRef.current = onFireHold;
  const nappingRef = useRef<string[]>([]);
  nappingRef.current = world.napping;
  // Collapsed （気絶） residents lie where they fell: no strolling.
  const collapsedRef = useRef<string[]>([]);
  collapsedRef.current = world.collapsed.map((c) => c.id);
  // 氷漬け residents are frozen solid where they stand: no strolling,
  // no gathering, no reactions — they only move when somebody carries
  // them (a companion's rescue, or せんせい's hand to the fire).
  const frozenRef = useRef<string[]>([]);
  frozenRef.current = world.residents.filter((r) => r.frozen).map((r) => r.id);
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
  // 暮らしの工事: once a land's projects are all done, an adopted
  // life work takes the construction site's place (sign + progress
  // chip). Its progress lives in the kaitaku state, not
  // build.progress.
  const lifeCurrent = world.kaitaku.life.current;
  const siteProject =
    currentProject ??
    (lifeCurrent
      ? { key: lifeCurrent.key, name: lifeCurrent.name, emoji: lifeCurrent.emoji, desc: lifeCurrent.desc, sx: 50, sy: 62, spot: "plaza" }
      : undefined);
  const siteProgress = currentProject ? world.build.progress : (lifeCurrent?.progress ?? 0);

  // Measured garden size + devicePixelRatio, for device-pixel snapping of
  // sprite sizes and positions (see useSceneMeasure — the one display
  // system every scene shares). Until the first measure lands, sprites
  // fall back to the old percentage layout for one frame.
  const { ref: gardenRef, size: gardenSize, measured, dpr, snapPx, cellScale, cellW, cellH } =
    useSceneMeasure<HTMLElement>();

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
  // The measurement forces a synchronous layout, and the Garden
  // re-renders on every animation frame while residents glide, so it
  // is skipped when nothing that can move a pill has changed since the
  // last pass: the same pills with the same inline position and label
  // (read without forcing layout), the same garden size and viewport
  // width (the sm: label swap), and no web font finished loading in
  // between. The pass itself is unchanged, so the nudges it produces
  // are the same as measuring every render (a second pass over the
  // same inputs always settles on the result of the first).
  const chipSigRef = useRef("");
  const [chipFontGen, setChipFontGen] = useState(0);
  useEffect(() => {
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    if (!fonts) return;
    const bump = () => setChipFontGen((g) => g + 1);
    fonts.addEventListener("loadingdone", bump);
    return () => fonts.removeEventListener("loadingdone", bump);
  }, []);
  useLayoutEffect(() => {
    const garden = gardenRef.current;
    if (!garden) return;
    let sig = `${gardenSize.w}x${gardenSize.h}@${gardenSize.dpr}|${window.innerWidth}|f${chipFontGen}`;
    chipElRefs.current.forEach((el, key) => {
      const host = el.parentElement;
      sig += `|${key}:${host?.style.left ?? ""};${host?.style.top ?? ""};${el.className};${el.textContent ?? ""}`;
    });
    if (sig === chipSigRef.current) return;
    // No pills on screen (no farm yet): nothing to nudge, nothing to measure.
    if (chipElRefs.current.size === 0) {
      chipSigRef.current = sig;
      return;
    }
    // Remembered only once a pass really measured something, so an
    // early bail-out (garden or pills not laid out yet) retries next render.
    chipSigRef.current = "";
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
    chipSigRef.current = sig;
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
  // Latest speakable event drives bubbles + gathering spots (the server
  // picks it from the same newest-40 window the diary used to hold).
  const latest = world.latestSpeech ?? undefined;
  const latestAge = latest ? Date.now() - new Date(latest.created_at).getTime() : Infinity;
  const liveEvent = latest && latestAge < 4 * 60_000 ? latest : undefined;

  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((v) => v + 1), 4200);
    return () => clearInterval(t);
  }, []);

  // ---- the shared scene system (scene-system.ts) ----
  // Movement (stepped glide) and direct touch (gestures + FX) are
  // the same machinery the cave runs; the garden supplies only its
  // own policy through callbacks: stroll pace, the shoulder-carry
  // pin, grab interruptions (rescue carry / prop gag / tower), the
  // pond-dunking and tower-formation landings, and where a dropped
  // resident lands. Callback closures read garden state declared
  // further down — they only run from pointer events and timers,
  // never during this render.
  const worldRef = useRef(world);
  worldRef.current = world;
  const residentOf = (id: string) => worldRef.current.residents.find((r) => r.id === id);
  const isSleepingId = (id: string) =>
    residentOf(id)?.state === "asleep" || (worldRef.current.napping ?? []).includes(id);
  // Collapsed （気絶） is unconscious, not sleep: never liftable,
  // never swingable — the line the server touch handler also draws.
  const isCollapsedId = (id: string) =>
    (worldRef.current.collapsed ?? []).some((c) => c.id === id);
  const {
    rendered, setRendered, renderedRef, moving, setMoving, facing, setFacing,
    animRef, fallNextRef, startGlides, armFall,
  } = useSteppedGlide({
    snapPx,
    dpr,
    segMs: (distPx, id) => glideSegMs(distPx, id),
    // Shoulder-carry pin （肩車）: a carried resident runs no glide
    // of its own — every frame it is re-pinned to its carrier's
    // freshly computed position, one tower level up, exactly like
    // a tower rider locked to its base. The pair therefore moves
    // as one body; the fallen one can never drift or slide along
    // on an independent easing curve of its own.
    pin: (next) => {
      for (const sc of carryRef.current) {
        if (sc.phase !== "carry") continue;
        const c = next[sc.carrierId] ?? renderedRef.current[sc.carrierId];
        if (!c) continue;
        next[sc.downId] = { x: c.x, y: snapPx(c.y - cellH * 0.82) };
      }
    },
  });
  const {
    touchBubble, showTouchBubble, fx, setFx, held, heldRef,
    dizzyUntilRef, dizzyNow, startFx, stopFx, startDizzy, restartSway,
    landImpact, onSpriteDown, onSpriteMove, endGesture,
  } = useResidentTouch({
    stageRef: gardenRef,
    size: gardenSize,
    cellW,
    cellH,
    anchorH: cellH + 17,
    dpr,
    snapPx,
    touchLine,
    isSleeping: isSleepingId,
    isCollapsed: isCollapsedId,
    isFrozen: (id) => frozenRef.current.includes(id),
    onSelect,
    onTouch: (id, kind, nearId) => onTouch(id, kind, nearId),
    onGrab: (id) => {
      // Grabbing a frozen resident — or the friend carrying them —
      // dissolves the rescue carry: the hand takes over, and after
      // the drop the staging effect re-plans the rescue (unless
      // せんせい set them down at a thaw spot already).
      setCarryScenes((prev) => {
        const hit = prev.filter((sc) => sc.kind === "frozen" && (sc.downId === id || sc.carrierId === id));
        if (hit.length === 0) return prev;
        for (const sc of hit) {
          for (const k of [...seenCarryRef.current]) {
            if (k.startsWith(`frozen:${sc.downId}>`)) seenCarryRef.current.delete(k);
          }
        }
        return prev.filter((sc) => !hit.includes(sc));
      });
      // Grabbing a resident mid-gag ends the gag: the balloons slip
      // away, the magnet lets go, the bucket comes off in the hand.
      if ((propBusyRef.current[id] ?? 0) > Date.now()) endPropFx(id);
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
    },
    onHeldDrag: (id, dx) => {
      const dir = dx < 0 ? -1 : 1;
      setFacing((f) => (f[id] ?? 1) === dir ? f : { ...f, [id]: dir });
    },
    onLiftRelease: (id, { frozen }) => {
      // Letting go ends any held-over-the-fire span right now (the
      // watcher interval would catch it within a beat, but the
      // release is the moment the hold settles).
      if (fireHoldRef.current === id) {
        fireHoldRef.current = null;
        onFireHoldRef.current(id, false);
      }
      if (frozen) {
        // Set down somewhere: re-plan the rescue carry shortly
        // after (the staging effect skips it if this spot already
        // thaws them).
        window.setTimeout(() => setCarryRestage((v) => v + 1), 60);
      }
    },
    trySpecialLanding: (id, { feetPct, heldPos, sleeping, cancelled, frozen }) => {
      // ---- water landing （水落下）: released with their feet over
      // the pond / river water itself, the carry ends in a dunking,
      // not a landing: a splash of panic, a scramble up the nearest
      // shore (the pondside spot), soaked through. A sleeper wakes
      // with the cold shock — its own record, not the dizziness —
      // even if they were also swung on the way. Nobody is ever
      // hurt; the server joins cold conditions to the さむい path.
      // On the snow land that water is the onsen （湯だまり）: the
      // same landing, but warm — the server warms instead of
      // chilling and the burst below steams ♨️ instead of 💦.
      if (!cancelled && waterRef.current && !frozen) {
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
          onTouch(id, sleeping ? "splashWake" : "splash");
          return true;
        }
      }
      // ---- tower formation: released right above another resident's
      // head -> ride on them instead of landing. Max 5 high (base + 4).
      if (!sleeping && !cancelled && !dizzyNow(id) && !frozen) {
        const base = worldRef.current.residents.find((o) => {
          if (o.id === id || o.state === "asleep" || dizzyNow(o.id) || frozenRef.current.includes(o.id)) return false;
          if (stacksRef.current[o.id]) return false; // a rider can't be a base
          if (stackMembers(o.id).length >= 5) return false;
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
          return true;
        }
      }
      return false;
    },
    landingSpot: (_id, feetPct) => nearestLandSpot(feetPct, unlockedRef.current, layoutRef.current.SP),
    fallbackFeet: (id) => positionsRef.current[id] ?? { x: 50, y: 52 },
    placeAt: (id, spot) =>
      setPositions((prev) => ({ ...prev, [id]: { x: spot.x, y: spot.y, key: spot.key ?? "meadow" } })),
    // The garden's fall is built by the target-change effect from
    // the new position; arming is all the gesture needs to do.
    beginFall: (id, _spotPx, _dropPx, onLand) => armFall(id, onLand),
    setRenderedPos: (id, pt) => setRendered((prev) => ({ ...prev, [id]: pt })),
    nearResident: (id, spot) => {
      const near = worldRef.current.residents.find((o) => {
        if (o.id === id || o.state === "asleep" || dizzyNow(o.id) || frozenRef.current.includes(o.id)) return false;
        const op = posMapRef.current[o.id];
        if (!op) return false;
        return Math.hypot(op.x - spot.x, (op.y - spot.y) * 1.4) <= 15;
      });
      return near?.id;
    },
    onTapSpecial: (id) => {
      // During hide-and-seek, tapping a still-hidden resident FINDS
      // them instead of poking.
      const ev = worldRef.current.latestSpeech ?? undefined;
      const hidingNow =
        ev?.kind === "hideandseek" &&
        ev.participants[0] !== id &&
        ev.participants.includes(id) &&
        !foundIdsRef.current.includes(id) &&
        Date.now() - new Date(ev.created_at).getTime() < 4 * 60_000 &&
        !isSleepingId(id);
      if (!hidingNow) return false;
      setFoundIds((prev) => [...prev, id]);
      startFx(id, { kind: "jump", dur: 620, pose: "surprised", amp: Math.round(4 * dpr) });
      onTouch(id, "found");
      return true;
    },
    shakeStage: () => {
      // A hard landing rattles the whole garden for a beat (WAAPI, so no
      // re-render and no remount — the sprites keep their state).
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
    },
  });
  // 🔥 Held over the fire: while a carried resident's feet hang over
  // the bonfire anchor itself (the fire's glow centre, a snug ellipse
  // around it), the server is told the span has opened; leaving the
  // ellipse — or letting go — closes it. The server heats the body
  // and carries the 🥵あちあち status for exactly that span, and the
  // sulk settlement starts at the opening instant (one rough touch),
  // then adds one per full 15 s. Checked on a short interval because
  // the held position moves with the pointer, not with renders.
  useEffect(() => {
    const closeFireHold = () => {
      if (fireHoldRef.current) {
        onFireHoldRef.current(fireHoldRef.current, false);
        fireHoldRef.current = null;
      }
    };
    const iv = setInterval(() => {
      const h = heldRef.current;
      const fire = layoutRef.current.SP.bonfire as { x: number; y: number } | undefined;
      if (!h || !fire || !unlockedRef.current.includes("bonfire")) {
        closeFireHold();
        return;
      }
      const g = geomRef.current;
      if (g.w <= 0 || g.h <= 0) {
        closeFireHold();
        return;
      }
      const feet = {
        x: ((h.x + g.cellW / 2) / g.w) * 100,
        y: ((h.y + g.anchorH * 0.92) / g.h) * 100,
      };
      const over =
        ((feet.x - fire.x) / 7) ** 2 + ((feet.y - (fire.y - 3)) / 9) ** 2 < 1;
      if (over && fireHoldRef.current !== h.id) {
        closeFireHold();
        fireHoldRef.current = h.id;
        onFireHoldRef.current(h.id, true);
      } else if (!over && fireHoldRef.current === h.id) {
        closeFireHold();
      }
    }, 400);
    return () => {
      clearInterval(iv);
      closeFireHold();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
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

  // ---- debug prop gags （風船／磁石／バケツ）: which gag is live on
  // which resident (drives the overlays and the balloon's float), and
  // until when the resident is busy with it (no autonomous strolling).
  const [propView, setPropView] = useState<Record<string, PropFxKind>>({});
  const propBusyRef = useRef<Record<string, number>>({});
  const propTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>[]>>({});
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
    // 氷漬けの反応は「…。」だけ: no other line of theirs bubbles.
    const lines = liveEvent.lines.filter(
      (l) => l.speaker !== "sensei" && (!frozenRef.current.includes(l.speaker) || l.text === "…。"),
    );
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
    homeKey?: number; // staged by the おうち button (a brisker pace)
    // 氷漬け rescue: a companion carries the frozen resident to the
    // thaw spot (destKey: bonfire / pondside / house / tent). The
    // frozen one rides pinned to the carrier exactly like a collapse
    // carry — they never glide under their own power. "shelter" is
    // the cave carry of a sleeping / napping resident (spot "cave"):
    // same choreography, ending at the cave mouth, after which the
    // sleeper is away in the cave scene.
    kind?: "frozen" | "shelter";
    destKey?: string;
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
  //
  // ---- homecoming choreography （おうちボタン）: the goHome action
  // has already claimed the named resident under the roof; the garden
  // stages how they got there. Awake residents walk to the door
  // themselves (a purposeful trot, a little faster than a stroll),
  // sleepers a friend carries ride the carry scenes above, and
  // sleepers せんせい carries float home in invisible arms, lifted
  // half a sprite off the ground. Participants stay visible until
  // they arrive, then step inside (the server already counts them
  // indoors, so leaving the scene is what makes them vanish).
  type HomeScene = {
    key: number;
    dest: "indoor" | "tent";
    walked: string[]; // still on their way to the door
    floats: string[]; // sleepers せんせい is carrying home
    startedAt: number;
  };
  const [homeScene, setHomeScene] = useState<HomeScene | null>(null);
  const homeSceneRef = useRef<HomeScene | null>(null);
  homeSceneRef.current = homeScene;
  // When each homecoming participant first reached the door, so they
  // linger a breath on the threshold before stepping inside.
  const homeArrivedRef = useRef<Record<string, number>>({});
  const homeBusyRef = useRef<Set<string>>(new Set());
  homeBusyRef.current = new Set([
    ...(homeScene?.walked ?? []),
    ...(homeScene?.floats ?? []),
  ]);
  // 探検に出ている子は庭にいない: an expedition crew / live
  // expedition party is shown in the expedition scene only, never
  // also standing in the garden. Computed here (not just in the
  // App's hiddenIds) so the party walks back into the garden the
  // moment the live window lapses, on the garden's own re-render
  // tick, without waiting for the next world refetch.
  const awayIds = expeditionAway(world).ids;
  const hiddenIdsEff = [...new Set([...hiddenIds, ...awayIds])].filter(
    (id) => !carryBusyRef.current.has(id) && !homeBusyRef.current.has(id),
  );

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
          (propBusyRef.current[id] ?? 0) > Date.now() ||
          stacksRef.current[id] ||
          nappingRef.current.includes(id) ||
          collapsedRef.current.includes(id) ||
          frozenRef.current.includes(id) ||
          cryingRef.current.includes(id) ||
          carryBusyRef.current.has(id) ||
          homeBusyRef.current.has(id)
        ) {
          schedule(id, 6000 + Math.random() * 6000);
          return;
        }
        // 🔥 Warming at the fire: a resident standing at the bonfire
        // whose body is still in the cold band （冷え帯） stays put
        // and keeps thawing — taking the warmth is their activity
        // now — until their temperature is back in the comfort band.
        // Being set down at the fire by せんせい counts exactly the
        // same (a drop lands them on the bonfire spot).
        if (
          positionsRef.current[id]?.key === "bonfire" &&
          unlockedRef.current.includes("bonfire") &&
          (tempRef.current[id] ?? 36.5) <= 35.4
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
  // The spot is part of the signature: a resident first laid under
  // the big tree (spot "outdoor") and later carried into the cave
  // (spot "cave") stages that second carry too.
  const collapsedSig = world.collapsed.map((c) => `${c.id}>${c.carriedBy}>${c.spot}`).join("|");
  useEffect(() => {
    const entries = collapsedListRef.current;
    if (!carryInitRef.current) {
      // First sight of the world: everything already down is old
      // news — seed it as seen so the garden never replays a carry
      // that happened before it was opened.
      for (const c of entries) seenCarryRef.current.add(`${c.id}>${c.carriedBy}>${c.spot}`);
      carryInitRef.current = true;
      return;
    }
    setCarryScenes((prev) => {
      // Scenes whose collapse span has ended dissolve quietly.
      let next = prev.filter(
        (s) => s.kind === "frozen" || s.kind === "shelter" || entries.some((c) => c.id === s.downId && c.carriedBy === s.carrierId),
      );
      for (const c of entries) {
        // carriedBy "sensei" （おうちボタン, nobody up to carry) is
        // staged by the homecoming scene, not by a friend's carry.
        if (!c.carriedBy || !(IDS as readonly string[]).includes(c.carriedBy)) continue;
        const key = `${c.id}>${c.carriedBy}>${c.spot}`;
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

  // Cave-carry staging for sleepers: when a companion newly
  // carries a sleeping / napping resident into the cave (the
  // server records shelter spot "cave" with carriedBy), stage the
  // same carry choreography ending at the cave mouth — otherwise
  // the sleeper would simply vanish from the garden. Collapsed
  // residents are staged by the collapse effect above; entries
  // already in the cave when the garden opened are seeded as seen.
  const shelterCarrySig = world.residents
    .filter((r) => r.shelter?.spot === "cave" && r.shelter.carriedBy)
    .map((r) => `${r.id}>${r.shelter?.carriedBy}`)
    .join("|");
  const shelterCarryInitRef = useRef(false);
  useEffect(() => {
    const entries = world.residents
      .filter(
        (r) =>
          r.shelter?.spot === "cave" &&
          r.shelter.carriedBy &&
          (IDS as readonly string[]).includes(r.shelter.carriedBy) &&
          !r.frozen &&
          !collapsedRef.current.includes(r.id) &&
          (r.state === "asleep" || world.napping.includes(r.id)),
      )
      .map((r) => ({ id: r.id, carrierId: r.shelter?.carriedBy as string }));
    if (!shelterCarryInitRef.current) {
      shelterCarryInitRef.current = true;
      for (const e of entries) seenCarryRef.current.add(`shelter:${e.id}>${e.carrierId}`);
      return;
    }
    setCarryScenes((prev) => {
      let next = prev;
      for (const e of entries) {
        const key = `shelter:${e.id}>${e.carrierId}`;
        if (seenCarryRef.current.has(key)) continue;
        seenCarryRef.current.add(key);
        if (next.some((s) => s.downId === e.id)) continue;
        const p = positionsRef.current[e.id];
        next = [
          ...next,
          {
            downId: e.id,
            carrierId: e.carrierId,
            spot: "cave",
            fall: p ? { x: p.x, y: p.y } : { x: 50, y: 52 },
            phase: "wait" as const,
            phaseAt: Date.now(),
            kind: "shelter" as const,
          },
        ];
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shelterCarrySig]);

  // 氷漬け rescue staging: when a companion newly carries a frozen
  // resident to warmth (the server flips spot outdoor -> fire /
  // onsen / house / tent and names the carrier), stage the same
  // carry choreography as a collapse — the carrier walks over, lifts
  // the frozen resident onto their shoulders, and sets them down at
  // the thaw spot. Entries already thawing when the garden opened
  // are seeded as seen and placed straight at their thaw spot (no
  // replay, no self-propelled glide across the garden).
  const frozenSig = world.residents
    .filter((r) => r.frozen)
    .map((r) => `${r.id}:${r.frozen?.spot}:${r.frozen?.carriedBy}`)
    .join("|");
  const frozenCarryInitRef = useRef(false);
  const [carryRestage, setCarryRestage] = useState(0);
  useEffect(() => {
    const thawKeyOf = (spot: string) =>
      spot === "fire" ? "bonfire" : spot === "onsen" ? "pondside" : spot === "house" ? "house" : spot === "tent" ? "tent" : null;
    const entries = world.residents
      .filter((r) => r.frozen && r.frozen.carriedBy && thawKeyOf(r.frozen.spot))
      .map((r) => ({
        id: r.id,
        carrierId: (r.frozen as { carriedBy: string }).carriedBy,
        spot: (r.frozen as { spot: string }).spot,
        destKey: thawKeyOf((r.frozen as { spot: string }).spot) as string,
      }))
      .filter((e) => (IDS as readonly string[]).includes(e.carrierId));
    if (!frozenCarryInitRef.current) {
      frozenCarryInitRef.current = true;
      for (const e of entries) {
        seenCarryRef.current.add(`frozen:${e.id}>${e.carrierId}:${e.spot}`);
        const dest =
          e.destKey === "tent" ? tentSpotsE[0] : layoutRef.current.SP[e.destKey];
        if (dest && positionsRef.current[e.id]?.key !== e.destKey) {
          setPositions((prev) => ({ ...prev, [e.id]: { x: dest.x, y: dest.y, key: e.destKey } }));
        }
      }
      return;
    }
    setCarryScenes((prev) => {
      let next = prev.filter(
        (sc) =>
          sc.kind !== "frozen" ||
          (entries.some((e) => e.id === sc.downId && e.carrierId === sc.carrierId && e.destKey === sc.destKey) &&
            !frozenRef.current.includes(sc.carrierId)),
      );
      for (const e of entries) {
        const key = `frozen:${e.id}>${e.carrierId}:${e.spot}`;
        if (seenCarryRef.current.has(key)) continue;
        if (next.some((sc) => sc.downId === e.id)) continue;
        // せんせい is holding one of the pair: wait for the drop
        // (endGesture bumps carryRestage) instead of staging around
        // the hand.
        if (heldRef.current?.id === e.id || heldRef.current?.id === e.carrierId) continue;
        seenCarryRef.current.add(key);
        // Already at the thaw spot (せんせい carried them there, or
        // they froze beside the fire): no carry to stage.
        if (positionsRef.current[e.id]?.key === e.destKey) continue;
        const p = positionsRef.current[e.id];
        next = [
          ...next,
          {
            downId: e.id,
            carrierId: e.carrierId,
            spot: e.spot,
            fall: p ? { x: p.x, y: p.y } : { x: 50, y: 52 },
            phase: "wait" as const,
            phaseAt: Date.now(),
            kind: "frozen" as const,
            destKey: e.destKey,
          },
        ];
      }
      return next.length === prev.length && next.every((sc, i) => sc === prev[i]) ? prev : next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frozenSig, carryRestage]);

  // なつき度が高い子は、庭を開いたときに近くへ寄ってくる (once per mount).
  const greetedRef = useRef(false);
  useEffect(() => {
    if (greetedRef.current) return;
    greetedRef.current = true;
    const near = ["plaza", "house", "kitchen"];
    let n = 0;
    for (const r of world.residents) {
      if (r.bond >= 75 && r.state !== "asleep" && !r.frozen) {
        const key = near[n++ % near.length] as string;
        const s = SP[key];
        if (s) setPositions((prev) => ({ ...prev, [r.id]: { x: s.x, y: s.y, key } }));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Moving / facing state, derived from actual rendered-position changes so
  // event gatherings (kitchen / plaza) animate the same way as wandering.
  useEffect(() => {
    movingRef.current = moving;
  }, [moving]);

  // Stroll speed: crossing the whole garden width takes ~16 s. During a
  // game of tag the same driver runs ~2.5x faster (see tagFastRef).
  const tagFastRef = useRef(false);
  const glideSegMs = (distPx: number, id?: string) => {
    // A rampaging resident dashes: several times the stroll pace,
    // whatever the tag state says.
    if (id && (rampageUntilRef.current[id] ?? 0) > Date.now()) {
      return Math.max(380, Math.min(6000, (distPx / Math.max(gardenSize.w, 1)) * 16000 * 0.22));
    }
    // Heading home （おうちボタン） is a purposeful trot, not a
    // stroll — and a sleeper floating home in せんせい's arms, or a
    // friend carrying one, keeps the same pace.
    const homePace =
      id &&
      (homeBusyRef.current.has(id) ||
        carryRef.current.some((s) => s.homeKey && (s.carrierId === id || s.downId === id)))
        ? 0.55
        : 1;
    return Math.max(tagFastRef.current ? 320 : 900, Math.min(22000, (distPx / Math.max(gardenSize.w, 1)) * 16000 * (tagFastRef.current ? 0.4 : homePace)));
  };
  // おにごっこ: while a tag event is live and fresh, its participants keep
  // darting spot to spot; everyone else keeps the calm wander rules.
  const tagEventId = liveEvent?.kind === "tag" ? liveEvent.id : 0;
  useEffect(() => {
    if (!tagEventId || !liveEvent) return;
    tagFastRef.current = true;
    const parts = liveEvent.participants;
    const iv = setInterval(() => {
      const id = parts[Math.floor(Math.random() * parts.length)] as string;
      if (!id || heldRef.current?.id === id || stacksRef.current[id] || frozenRef.current.includes(id)) return;
      // A chilled resident warming at the bonfire is not darted off
      // either — the fire is where they stay until they thaw.
      if (
        positionsRef.current[id]?.key === "bonfire" &&
        unlockedRef.current.includes("bonfire") &&
        (tempRef.current[id] ?? 36.5) <= 35.4
      )
        return;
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
  // foraging (the far bank once the bridge stands), the smithy, the
  // drying racks, the field. Cave / explore / hunt parties are not
  // gathered here at all — they are away on the expedition and the
  // garden does not show them (see expeditionAway); their spots
  // below only keep posMap defined while they are gone.
  const gatherSpot =
    liveEvent?.kind === "building" && siteProject
      ? siteProject.spot
      : liveEvent?.kind === "bath"
        ? "pondside"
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
          : liveEvent?.kind === "waterplay"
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
                    ? liveEvent.title.includes("対岸") || liveEvent.title.includes("砂丘")
                      ? "farshore"
                      : liveEvent.title.includes("上流") || liveEvent.title.includes("水源")
                        ? "pondside"
                        : liveEvent.title.includes("丘") || liveEvent.title.includes("高台")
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
    if (r.frozen) {
      // 氷漬け: frozen solid at their own spot. Sleep spots, hide
      // spots, naps, gatherings and comforter duty never claim them;
      // the only overrides are a rescue carry scene (below) and
      // せんせい's hand. Their wander position is the anchor the
      // rescue settle and a user drop both write, so thawing at the
      // fire / onsen / house door reads from the same place.
      const p = positions[r.id];
      posMap[r.id] = p ? { x: p.x, y: p.y } : { x: 50, y: 52 };
      return;
    }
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
    // 寒さからの自発的避難: a resident sheltering at the bonfire or
    // in the onsen stays there until warm (the cave's shelterers are
    // away in the cave scene; the house / tent ones are indoors).
    const shelterKey =
      r.shelter?.spot === "fire" && has("bonfire") ? "bonfire" : r.shelter?.spot === "onsen" ? "pondside" : null;
    if (shelterKey && SP[shelterKey] && !(gatherSpot && liveEvent?.participants.includes(r.id))) {
      const spot = SP[shelterKey] as { x: number; y: number };
      const mates = world.residents.filter((o) => o.shelter?.spot === r.shelter?.spot).map((o) => o.id);
      const mi = mates.indexOf(r.id);
      const mn = mates.length;
      posMap[r.id] = {
        x: spot.x + (mi - (mn - 1) / 2) * 4.6,
        y: mn > 1 ? spot.y + (mi % 2 === 0 ? 2 : -5) : spot.y,
      };
      return;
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
    if (frozenRef.current.includes(rider) || frozenRef.current.includes(base)) continue;
    if (posMap[base]) posMap[rider] = posMap[base];
  }

  // Homecoming overrides: the resident walking home heads for the
  // door, and a sleeper せんせい is carrying floats to the same
  // door. Carry scenes below still get the last word over both
  // participants: a friend carrier fetches the sleeper, delivers
  // them to the door, and — their own place untouched in state —
  // walks back to it once the carry scene dissolves (or steps back
  // inside, if they were already home).
  const homeFloatSet = new Set(homeScene?.floats ?? []);
  if (homeScene) {
    const door =
      homeScene.dest === "indoor"
        ? ((SP.house ?? SP.plaza) as { x: number; y: number })
        : ((tentSpotsE[0] ?? SP.bonfire ?? SP.plaza) as { x: number; y: number });
    const queue = [...homeScene.walked, ...homeScene.floats];
    queue.forEach((id, i) => {
      posMap[id] = {
        x: Math.max(4, Math.min(96, door.x + (i - (queue.length - 1) / 2) * 4.6)),
        y: door.y + (i % 2 === 0 ? 2 : -2),
      };
    });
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
      s.kind === "frozen" && s.destKey
        ? s.destKey === "tent"
          ? ((tentSpotsE[0] ?? SP.bonfire ?? SP.plaza) as { x: number; y: number })
          : ((SP[s.destKey] ?? SP.plaza) as { x: number; y: number })
        : s.spot === "indoor"
          ? ((SP.house ?? SP.plaza) as { x: number; y: number })
          : s.spot === "cave"
            ? // Carried into the cave: the pair heads for the cave
              // mouth, and once the scene dissolves the sleeper is
              // away inside (the expedition scene shows them).
              ((SP.cave ?? SP.plaza) as { x: number; y: number })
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
  geomRef.current = { cellW, cellH, anchorH, w: gardenSize.w, h: gardenSize.h };
  // Tower level per rider (1 = directly on the base's head, 2 = third row).
  const stackLevel: Record<string, number> = {};
  // How many residents ride ABOVE each tower member (the base counts
  // everyone): the weight each one carries, which drives both the
  // visual squash below and nothing else — the top rider has 0 and
  // stays springy.
  const stackAbove: Record<string, number> = {};
  {
    const byBase = new Map<string, string[]>();
    for (const [rider, base] of Object.entries(stacks)) {
      const arr = byBase.get(base) ?? [];
      arr.push(rider);
      byBase.set(base, arr);
    }
    for (const [base, arr] of byBase) {
      stackAbove[base] = arr.length;
      arr.forEach((rider, i) => {
        stackLevel[rider] = i + 1;
        stackAbove[rider] = arr.length - 1 - i;
      });
    }
  }
  // Vertical squash （潰れ） from the load above: ~7% flatter per
  // rider carried, capped at 0.72 — the bottom of a 5-tower is
  // visibly pressed flat, the middle sags a little, the top rider
  // (0 above) keeps their full height and their carefree pose.
  const stackSquashY = (id: string): number => {
    const above = stackAbove[id] ?? 0;
    return above > 0 ? Math.max(0.72, 1 - above * 0.07) : 1;
  };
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
      const suffixes = (r.frozen || r.state === "asleep" || r.state === "nightowl" ? 1 : 0) + (!r.frozen && r.cold ? 1 : 0);
      tagItems.push({
        id: r.id,
        x: p.x,
        // A carried resident's tag hangs at their lifted height too
        // (a sleeper floating home in せんせい's arms likewise).
        y: p.y - liftPct * lvl - (carryLift[r.id] ? liftPct * 0.82 : homeFloatSet.has(r.id) ? liftPct * 0.55 : 0),
        fixed: r.state === "asleep" || lvl > 0 || !!r.frozen || world.napping.includes(r.id) || world.collapsed.some((c) => c.id === r.id) || world.crying.some((c) => c.id === r.id),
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
        // snapped like everything else. A sleeper せんせい is carrying
        // home floats half a sprite up, in invisible arms.
        y: snapPx((p.y / 100) * gardenSize.h - anchorH * 0.92 - lvl * cellH * 0.82 - (carrierId ? cellH * 0.82 : homeFloatSet.has(r.id) ? cellH * 0.55 : 0)),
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
          sleeping: r.state === "asleep" || world.napping.includes(r.id) || world.resting.includes(r.id),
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
            if (s.phase === "carry" && s.kind === "frozen" && s.destKey) {
              // Set down at the thaw spot: their own anchor moves
              // there, so they stay put thawing once the scene ends.
              const dest =
                s.destKey === "tent" ? tentSpotsE[0] : layoutRef.current.SP[s.destKey];
              if (dest) {
                const destKey = s.destKey;
                setPositions((prev) => ({ ...prev, [s.downId]: { x: dest.x, y: dest.y, key: destKey } }));
              }
            }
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

  // Stage a homecoming （おうちボタン）: the server has already
  // claimed the named resident under the roof, so this only choreographs the
  // getting there. A participant who was inside the house / tent
  // when the button was pressed (a carrier coming out to fetch a
  // sleeper, a walker leaving the tent) starts at that door instead
  // of a stale wander spot; friend-carried sleepers ride the carry
  // scenes above (seeded as seen, so the collapsed entry the refetch
  // brings never stages the same carry twice).
  const homeFxKey = homeFx?.key ?? 0;
  useEffect(() => {
    if (!homeFx) return;
    const houseSpot = layoutRef.current.SP.house ?? layoutRef.current.SP.plaza;
    const tentSpot = tentSpotsE[0] ?? layoutRef.current.SP.bonfire ?? layoutRef.current.SP.plaza;
    const entranceOf = (loc: string | undefined) =>
      loc === "indoor" ? houseSpot : loc === "tent" ? tentSpot : null;
    const participants = [
      ...new Set([
        ...homeFx.walked,
        ...homeFx.carried.map((c) => c.id),
        ...homeFx.carried.map((c) => c.by).filter((by) => by !== "sensei"),
      ]),
    ];
    if (gardenSize.w > 0) {
      const jumps: Record<string, { x: number; y: number }> = {};
      for (const id of participants) {
        const ent = entranceOf(homeFx.fromLoc[id]);
        if (!ent) continue;
        delete animRef.current[id];
        jumps[id] = {
          x: snapPx((ent.x / 100) * gardenSize.w - cellW / 2),
          y: snapPx((ent.y / 100) * gardenSize.h - anchorH * 0.92),
        };
      }
      if (Object.keys(jumps).length > 0) {
        renderedRef.current = { ...renderedRef.current, ...jumps };
        setRendered((prev) => ({ ...prev, ...jumps }));
      }
    }
    const friendCarried = homeFx.carried.filter(
      (c) => c.by !== "sensei" && !frozenRef.current.includes(c.id),
    );
    for (const c of friendCarried) seenCarryRef.current.add(`${c.id}>${c.by}`);
    if (friendCarried.length > 0) {
      setCarryScenes((prev) => [
        ...prev.filter((s) => !friendCarried.some((c) => c.id === s.downId)),
        ...friendCarried.map((c) => ({
          downId: c.id,
          carrierId: c.by,
          spot: homeFx.dest,
          fall:
            homeFx.fromLoc[c.id] === "tent" && tentSpot
              ? { x: tentSpot.x, y: tentSpot.y }
              : (posMapRef.current[c.id] ?? positionsRef.current[c.id] ?? { x: 50, y: 52 }),
          phase: "wait" as const,
          phaseAt: Date.now(),
          homeKey: homeFx.key,
        })),
      ]);
    }
    homeArrivedRef.current = {};
    setHomeScene({
      key: homeFx.key,
      dest: homeFx.dest,
      walked: homeFx.walked,
      floats: homeFx.carried.filter((c) => c.by === "sensei").map((c) => c.id),
      startedAt: Date.now(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeFxKey]);

  // Homecoming arrivals: a walker / floater who reaches the door
  // lingers a breath on the threshold, then steps inside (leaving
  // the scene is what hides them — the server already counts them
  // indoors). A carrier still fetching their sleeper has not
  // arrived, wherever they are standing; a generous timeout
  // dissolves a wedged scene, like the carry scenes above.
  useEffect(() => {
    const iv = setInterval(() => {
      const scene = homeSceneRef.current;
      if (!scene) return;
      const now = Date.now();
      const arrived = homeArrivedRef.current;
      const keep = (id: string): boolean => {
        if (now - scene.startedAt > 60_000) return false;
        if (
          carryRef.current.some(
            (s) => s.homeKey === scene.key && (s.carrierId === id || s.downId === id),
          )
        ) {
          delete arrived[id];
          return true;
        }
        const rp = renderedRef.current[id];
        const tp = targetPxRef.current[id];
        if (rp && tp && Math.hypot(rp.x - tp.x, rp.y - tp.y) <= 3 * (window.devicePixelRatio || 1)) {
          if (!arrived[id]) arrived[id] = now;
          return now - (arrived[id] as number) <= 1400;
        }
        return true;
      };
      const walked = scene.walked.filter(keep);
      const floats = scene.floats.filter(keep);
      if (walked.length === 0 && floats.length === 0) {
        setHomeScene(null);
      } else if (walked.length !== scene.walked.length || floats.length !== scene.floats.length) {
        setHomeScene({ ...scene, walked, floats });
      }
    }, 500);
    return () => clearInterval(iv);
  }, []);

  // Gift acting poses from the App (drink / read / sulk / music…):
  // hold the pose still for a few seconds when a gift lands.
  const giftPoseKeyRef = useRef(staleEventKey(giftPoses));
  useEffect(() => {
    if (!giftPoses || giftPoses.key === giftPoseKeyRef.current) return;
    giftPoseKeyRef.current = giftPoses.key;
    for (const p of giftPoses.list) {
      if (frozenRef.current.includes(p.id)) continue;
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
  const tantrumKeyRef = useRef(staleEventKey(tantrumFx));
  useEffect(() => {
    if (!tantrumFx || tantrumFx.key === tantrumKeyRef.current) return;
    tantrumKeyRef.current = tantrumFx.key;
    const id = tantrumFx.id;
    if (frozenRef.current.includes(id)) return;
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
      if (heldRef.current?.id === id || collapsedRef.current.includes(id) || frozenRef.current.includes(id)) return;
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

  // ---- debug prop gags （風船／磁石／バケツ）: the App reports a
  // gag and this scene plays it. Grabbing the resident ends it early.
  const clearPropTimers = (id: string) => {
    for (const t of propTimersRef.current[id] ?? []) {
      clearTimeout(t);
      clearInterval(t as ReturnType<typeof setInterval>);
    }
    delete propTimersRef.current[id];
  };
  const endPropFx = (id: string) => {
    clearPropTimers(id);
    delete propBusyRef.current[id];
    setPropView((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };
  const propKeyRef = useRef(staleEventKey(propFx));
  useEffect(() => {
    if (!propFx || propFx.key === propKeyRef.current) return;
    propKeyRef.current = propFx.key;
    const { id, kind } = propFx;
    if (frozenRef.current.includes(id)) return;
    if (residentOf(id)?.location !== "outdoor") return;
    // A gag on a tower member breaks the stack up first: a rider is
    // simply lifted out; a base brings everyone down in the usual
    // tumble before the prop lands on them.
    if (stacksRef.current[id]) {
      setStacks((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } else if (stackMembers(id).length > 1) {
      collapseStack(id);
    }
    endPropFx(id);
    const timers: ReturnType<typeof setTimeout>[] = [];
    propTimersRef.current[id] = timers;
    const later = (fn: () => void, ms: number) => {
      timers.push(setTimeout(fn, ms));
    };
    if (kind === "balloon") {
      // Up they go: the .prop-float class rides the sprite a full
      // height into the air over 11 s while the wind takes them —
      // one slow glide to a nearby spot mid-flight — and the
      // touchdown ends in a small ストンッ.
      propBusyRef.current[id] = Date.now() + 11000;
      setPropView((prev) => ({ ...prev, [id]: "balloon" as PropFxKind }));
      startFx(id, { kind: "petstill", dur: 1600, pose: "surprised", amp: 0 });
      later(() => {
        if (frozenRef.current.includes(id)) return;
        const cur = positionsRef.current[id];
        if (!cur) return;
        const spot = nearestLandSpot(
          { x: cur.x + (Math.random() * 26 - 13), y: cur.y + (Math.random() * 8 - 5) },
          unlockedRef.current, layoutRef.current.SP,
        );
        setPositions((prev) => ({ ...prev, [id]: { x: spot.x, y: spot.y, key: spot.key } }));
      }, 1200);
      later(() => {
        endPropFx(id);
        landImpact(id, 2, "happy");
      }, 11000);
    } else if (kind === "magnet") {
      // Stuck fast for ~9 s: no strolling, and a struggle wiggle
      // against the pull every second or so, until it lets go with
      // a happy hop.
      propBusyRef.current[id] = Date.now() + 9000;
      setPropView((prev) => ({ ...prev, [id]: "magnet" as PropFxKind }));
      startFx(id, { kind: "petstill", dur: 900, pose: "surprised", amp: 0, crashText: "ペタッ！" });
      const struggle = setInterval(() => {
        if (heldRef.current?.id === id || frozenRef.current.includes(id)) return;
        startFx(id, { kind: "wiggle", dur: 520, pose: "surprised", amp: Math.max(1, Math.round(1.8 * dpr)) });
      }, 1350);
      timers.push(struggle as unknown as ReturnType<typeof setTimeout>);
      later(() => {
        endPropFx(id);
        startFx(id, { kind: "hop", dur: 620, pose: "happy", amp: Math.round(4 * dpr) });
      }, 9000);
    } else {
      // A bucket on the head for ~12 s: blind bumbles to nearby
      // spots every second and a half, now and then a ゴツン into
      // something nobody can see, until it finally comes off.
      propBusyRef.current[id] = Date.now() + 12000;
      setPropView((prev) => ({ ...prev, [id]: "bucket" as PropFxKind }));
      startFx(id, { kind: "petstill", dur: 900, pose: "surprised", amp: 0, crashText: "スポッ！" });
      const bumble = setInterval(() => {
        const cur = positionsRef.current[id];
        if (!cur || heldRef.current?.id === id || frozenRef.current.includes(id)) return;
        if (Math.random() < 0.35) {
          startFx(id, { kind: "landbounce", dur: 520, pose: "surprised", amp: Math.round(2 * dpr), dust: true, crashText: "ゴツン" });
          return;
        }
        const spot = nearestLandSpot(
          { x: cur.x + (Math.random() * 22 - 11), y: cur.y + (Math.random() * 12 - 5) },
          unlockedRef.current, layoutRef.current.SP,
        );
        setPositions((prev) => ({ ...prev, [id]: { x: spot.x, y: spot.y, key: spot.key } }));
      }, 1500);
      timers.push(bumble as unknown as ReturnType<typeof setTimeout>);
      later(() => {
        endPropFx(id);
        startFx(id, { kind: "petstill", dur: 620, pose: "surprised", amp: 0, dust: true });
      }, 12000);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propFx]);
  useEffect(
    () => () => {
      Object.keys(propTimersRef.current).forEach((id) => clearPropTimers(id));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  // 氷漬け transition: the moment a resident freezes, everything
  // that was moving them stops dead — a stroll glide freezes
  // mid-step exactly where they stand (their anchor is pinned to
  // the rendered spot, not the stroll's destination), touch FX,
  // prop gags, rampages and dizziness all end, and a tower they
  // were part of dissolves (riders tumble off a frozen base; a
  // frozen rider is simply set down). From here they move only
  // when carried.
  const prevFrozenRef = useRef<string[]>([]);
  useEffect(() => {
    const nowFrozen = frozenRef.current;
    const newly = nowFrozen.filter((id) => !prevFrozenRef.current.includes(id));
    prevFrozenRef.current = [...nowFrozen];
    for (const id of newly) {
      delete animRef.current[id];
      delete fallNextRef.current[id];
      if (movingRef.current[id]) setMoving((m) => ({ ...m, [id]: false }));
      stopFx(id);
      setFx((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      endPropFx(id);
      dizzyUntilRef.current[id] = 0;
      if ((rampageUntilRef.current[id] ?? 0) > Date.now()) {
        delete rampageUntilRef.current[id];
        if (rampageTimersRef.current[id]) clearInterval(rampageTimersRef.current[id]);
        if (rampageStopRef.current[id]) clearTimeout(rampageStopRef.current[id]);
        delete rampageTimersRef.current[id];
        delete rampageStopRef.current[id];
      }
      if (stacksRef.current[id]) {
        const base = stacksRef.current[id] as string;
        setStacks((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        if (stackMembers(base).length < 2) clearStackTimers(base);
      } else if (stackMembers(id).length > 1) {
        collapseStack(id, true);
      }
      // Pin the anchor to where they actually froze — unless a hand
      // or a rescue carry already owns their position.
      const rp = renderedRef.current[id];
      const frozeOutdoors = residentOf(id)?.frozen?.spot === "outdoor";
      if (rp && frozeOutdoors && gardenSize.w > 0 && heldRef.current?.id !== id && !carryBusyRef.current.has(id)) {
        const feet = {
          x: ((rp.x + cellW / 2) / gardenSize.w) * 100,
          y: ((rp.y + anchorH * 0.92) / Math.max(gardenSize.h, 1)) * 100,
        };
        setPositions((prev) => ({
          ...prev,
          [id]: { x: feet.x, y: feet.y, key: prev[id]?.key ?? "meadow" },
        }));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frozenSig]);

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
  const collapseStack = (baseId: string, silent = false) => {
    const members = stackMembers(baseId);
    if (members.length < 2) return;
    clearStackTimers(baseId);
    delete stackBornRef.current[baseId];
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
      if (!frozenRef.current.includes(m)) dizzyUntilRef.current[m] = Date.now() + 5200;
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
    if (!silent) {
      startDizzy(baseId, 5200);
      onTowerCollapseRef.current(members);
    }
  };
  // When each live tower was first raised: a tower's collapse odds
  // grow with its age, so the birthday is kept alongside the timer.
  const stackBornRef = useRef<Record<string, number>>({});
  const armStackTimer = (baseId: string) => {
    clearStackTimers(baseId);
    if (!stackBornRef.current[baseId]) stackBornRef.current[baseId] = Date.now();
    // No fixed schedule any more: every few seconds the tower
    // wobbles, and each wobble rolls the dice — the taller the
    // stack and the longer it has stood, the likelier it gives
    // way (and past ~110 s it always does). The base feels it
    // coming: a visible sway each check, and once the ride has
    // gone on a bit, muttered complaints about the weight.
    stackTimersRef.current[baseId] = setInterval(() => {
      const members = stackMembers(baseId);
      if (members.length < 2) {
        clearStackTimers(baseId);
        delete stackBornRef.current[baseId];
        return;
      }
      const age = Date.now() - (stackBornRef.current[baseId] ?? Date.now());
      const p = Math.min(0.55, 0.035 + 0.05 * (members.length - 2) + Math.max(0, age - 20000) * 0.00012);
      if (age > 110000 || Math.random() < p) {
        collapseStack(baseId);
        return;
      }
      startFx(baseId, { kind: "sway", dur: 1100, amp: Math.max(1, Math.round(1.6 * dpr)) });
      if (age > 10000 && Math.random() < 0.5) {
        const line = pickGrumble(TOWER_GRUMBLES[baseId] ?? []);
        if (line) showTouchBubble(baseId, line);
      }
      // In a tall tower the second from the bottom carries almost
      // as much: a softer grumble, less often — the burden (and the
      // complaining) fades as the stack rises, and the top rider
      // never says a word about weight.
      const second = members[1];
      if (second && members.length >= 4 && age > 16000 && Math.random() < 0.3) {
        const line = pickGrumble(TOWER_GRUMBLES_MILD[second] ?? []);
        if (line) showTouchBubble(second, line);
      }
    }, 4200);
  };
  const onTowerCollapseRef = useRef(onTowerCollapse);
  onTowerCollapseRef.current = onTowerCollapse;
  const onTowerFormRef = useRef(onTowerForm);
  onTowerFormRef.current = onTowerForm;

  // Release garden timers on unmount (the touch FX loop and its
  // timers belong to useResidentTouch now).
  useEffect(() => {
    return () => {
      // A tower's collapse timer must not outlive the garden: it
      // reported a 大騒ぎ (diary + memory) for a tumble nobody saw
      // after the view had switched to the tent / house.
      for (const t of Object.values(stackTimersRef.current)) clearTimeout(t);
      stackTimersRef.current = {};
      if (farmNoteTimer.current) clearTimeout(farmNoteTimer.current);
      if (lostNoteTimer.current) clearTimeout(lostNoteTimer.current);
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
  // The season, from the GARDEN calendar (庭の暦 — the garden's year
  // turns in 24 real days, served by the server as world.garden):
  // expressed as light and small grounded details over the painting
  // (canopy colour, fallen leaves, blossom flecks, a pale ground) —
  // never as flat shapes.
  const season = world.garden.season;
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
        <FrontierBackdrop variant={world.kaitaku.variant} cleared={world.kaitaku.cleared} unlocked={unlocked} pending={world.build.bgPending != null} tentTier={world.kaitaku.tentTier} houseStage={world.kaitaku.house?.stage ?? 0} theme={world.kaitaku.theme} />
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
      {season === "spring" && !blizzard && (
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
      {season === "autumn" && !blizzard && (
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
      {siteProject && (
        <button
          type="button"
          onClick={onBuildCheer}
          aria-label={`工事現場を応援する（${siteProject.name}、進捗${siteProgress}%）`}
          className="absolute z-[6] -translate-x-1/2 -translate-y-full"
          style={{
            left: `${anchors?.buildSite?.x ?? siteProject.sx}%`,
            top: `${anchors?.buildSite?.y ?? siteProject.sy}%`,
          }}
        >
          <span className="flex flex-col items-center">
            <span className="rounded-md border border-amber-950/50 bg-amber-800/90 px-1.5 py-1 text-center shadow-md">
              <span className="block text-[15px] leading-none" aria-hidden>🚧{siteProject.emoji}</span>
              <span className="mt-0.5 block whitespace-nowrap text-[9px] font-bold leading-none text-amber-50">
                工事中 {siteProgress}%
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
      {siteProject ? (
        <button
          type="button"
          onClick={onBuildCheer}
          aria-label={`建築中：${siteProject.name}（${siteProgress}%）。タップで応援`}
          className="absolute left-2 top-2 z-[8] max-w-[calc(100%-6.5rem)] rounded-full sm:max-w-[62%] bg-black/40 py-1 pl-2.5 pr-2 text-left text-[11px] font-bold text-white backdrop-blur-sm"
        >
          <span className="flex items-center gap-1.5">
            <span aria-hidden>🏗️</span>
            <span className="truncate">{siteProject.emoji} {siteProject.name} {siteProgress}%</span>
            <span className="h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-white/30">
              <span className="block h-full rounded-full bg-amber-300 transition-all duration-700" style={{ width: `${siteProgress}%` }} />
            </span>
          </span>
        </button>
      ) : (
        <div className="absolute left-2 top-2 z-[8] rounded-full bg-black/40 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
          {frontier ? `${themeUi(world.kaitaku.theme).emoji} 開拓完了！（開拓${world.kaitaku.day}日目・${themeUi(world.kaitaku.theme).name}）` : "🌳 庭づくり完成！"}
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
          ripples on the pond while it rains. A blizzard replaces both
          (its own layer blows in front of the residents, below) — the
          storm is what the eye should read, whatever the sky roll says. */}
      {world.weather === "rain" && !blizzard && (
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
      {world.weather === "snow" && !blizzard && (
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
      {world.puddle && !night && !blizzard && (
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

      {/* a small garden creature visiting (butterfly / bird / pond frog;
          on a seaside land: gull / hermit crab / crab) */}
      {world.creature && (() => {
        const meta = { butterfly: { emoji: "🦋", spot: "flowers", name: "ちょうちょ" }, bird: { emoji: "🐦", spot: "tree", name: "小鳥" }, frog: { emoji: "🐸", spot: "pondside", name: "カエル" }, gull: { emoji: "🕊️", spot: "tree", name: "カモメ" }, hermit: { emoji: "🐚", spot: "pondside", name: "ヤドカリ" }, crab: { emoji: "🦀", spot: "pondside", name: "カニ" }, fennec: { emoji: "🦊", spot: "tree", name: "フェネック" }, lizard: { emoji: "🦎", spot: "pondside", name: "砂トカゲ" }, sandbird: { emoji: "🐦", spot: "tree", name: "砂漠の小鳥" }, snowrabbit: { emoji: "🐇", spot: "tree", name: "雪うさぎ" }, shimaenaga: { emoji: "🐦", spot: "tree", name: "シマエナガ" }, snowfox: { emoji: "🦊", spot: "pondside", name: "雪キツネ" } }[world.creature.kind];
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
      {world.lettersUnreplied > 0 && (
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
        const frozenNow = !!r.frozen;
        const sleeping = r.state === "asleep" && !frozenNow;
        const nappingNow = world.napping.includes(r.id) && !frozenNow;
        const resting = sleeping || nappingNow;
        const downNow = world.collapsed.some((c) => c.id === r.id);
        const cryingNow = frozenNow ? undefined : world.crying.find((c) => c.id === r.id);
        const pos = posMap[r.id] ?? { x: 50, y: 52 };
        const fxS = frozenNow ? undefined : fx[r.id];
        const propV = frozenNow ? undefined : propView[r.id];
        const isHeldNow = held?.id === r.id;
        // A fresh touch reaction bubble wins over the event bubble;
        // a crying resident's bubble is their wail, for as long as
        // the fit lasts. A frozen resident never speaks.
        const touchB = touchBubble?.id === r.id && (!frozenNow || touchBubble.text === "…。") ? touchBubble : null;
        const isBubble = !!touchB || (bubble?.speaker === r.id && (!frozenNow || bubble.text === "…。")) || (!frozenNow && !!cryingNow);
        const bubbleText = touchB ? touchB.text : cryingNow ? cryingNow.line : bubble?.text;
        const isMoving = !resting && !frozenNow && !!moving[r.id];
        const bubbleBelow = pos.y < 50;
        const isRider = !!stacks[r.id] && !frozenNow;
        const isCarried = !!carryLift[r.id];
        const hidingNow =
          !frozenNow && !!hideEvent && hideEvent.participants.includes(r.id) && r.id !== seekerId && !foundIds.includes(r.id);
        const fishingNow = !frozenNow && liveEvent?.kind === "fishing" && liveEvent.participants.includes(r.id);
        const buildingNow = !frozenNow && liveEvent?.kind === "building" && liveEvent.participants.includes(r.id);
        const umbrellaNow =
          !frozenNow && world.weather === "rain" && !sleeping && (positions[r.id]?.key === "house" || positions[r.id]?.key === "kitchen");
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
            style={{ ...placedStyle, zIndex: isHeldNow ? 90 : Math.round(pos.y) + (stackLevel[r.id] ?? 0) * 40 + (isCarried ? 45 : 0) + (propV === "balloon" ? 35 : 0) + (isBubble ? 60 : 0) }}
          >
            <ResidentFigure
              r={r}
              world={world}
              state={dState}
              speedScale={dState === "runR" || dState === "runL" ? runScale : 1}
              cellW={cellW}
              cellH={cellH}
              cellScale={cellScale}
              dpr={dpr}
              bubbleText={bubblesVisible && isBubble && bubbleText && (touchB || !resting) ? bubbleText : null}
              bubbleKey={touchB ? `t-${touchB.key}` : `${liveEvent?.id}-${bubbleText}`}
              bubbleBelow={bubbleBelow}
              bubblesVisible={bubblesVisible}
              resting={resting}
              sleeping={sleeping}
              downNow={downNow}
              cryingNow={!!cryingNow}
              fxS={fxS}
              propV={propV}
              stackSquash={stackSquashY(r.id)}
              fishingNow={fishingNow}
              buildingNow={buildingNow}
              umbrellaNow={umbrellaNow}
              isRider={isRider}
              hidingCover={hidingNow ? hideCoverFor(hiderIndex(r.id)) : null}
              tagRow={tagRowMap[r.id] ?? 0}
            />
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
          <CompanionFigure meta={compMeta} state={compState} cell={compCell} />
        </div>
      )}

      {/* 🌨️ the blizzard, blowing in front of everyone */}
      {blizzard && <BlizzardLayer className="z-[96]" />}

      {/* rainbow after the rain: a pale arc over the garden plus a few
          puddle sparkles, shown on the day the rainbow appeared */}
      {world.rainbow && !night && !blizzard && (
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

      {/* ---- debug: map judgement overlay （判定表示） --------------
          The very numbers the layout logic runs on, drawn in the
          painting's percent space: the displayed painting's measured
          anchors where it has them (amber), the built-in layout
          otherwise (green), the water keep-out the wander / glide
          routing obeys, and every placement spot family. Display
          only — nothing here feeds back into the simulation. */}
      {showMapDebug && (
        <div className="pointer-events-none absolute inset-0 z-[200]" aria-hidden>
          {/* water: the surface ellipse (landing / fishing judgement)
              and, around it, the inflated ellipse glide paths detour
              around while no bridge crosses. At flood tide on a
              frontier land the far shore is cut off without a bridge,
              so the water turns warning-red. */}
          {has("pond") && (
            <>
              <div
                className="absolute rounded-[50%] border-2 border-dashed border-red-400/80 bg-red-400/5"
                style={{
                  left: `${pondE.cx - (pondE.rx + 5)}%`,
                  top: `${pondE.cy - (pondE.ry + 4)}%`,
                  width: `${(pondE.rx + 5) * 2}%`,
                  height: `${(pondE.ry + 4) * 2}%`,
                }}
              />
              <div
                className={`absolute rounded-[50%] border-2 ${frontier && world.kaitaku.flood ? "border-red-400 bg-blue-500/40" : "border-sky-300 bg-sky-400/30"}`}
                style={{
                  left: `${pondE.cx - pondE.rx}%`,
                  top: `${pondE.cy - pondE.ry}%`,
                  width: `${pondE.rx * 2}%`,
                  height: `${pondE.ry * 2}%`,
                }}
              >
                <span className="font-display absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-black/70 px-2 py-0.5 text-[9px] font-bold text-white">
                  {frontier
                    ? world.kaitaku.theme === "seaside"
                      ? world.kaitaku.flood
                        ? "🌊 海（満潮：橋がないと対岸へ渡れない）"
                        : "🌊 海（水域の判定）"
                      : world.kaitaku.theme === "desert"
                        ? world.kaitaku.flood
                          ? "💧 泉（砂嵐：水路がないと砂丘の向こうへ行けない）"
                          : "💧 泉（水域の判定）"
                        : world.kaitaku.theme === "snow"
                          ? world.kaitaku.flood
                            ? "♨️ 湯だまり（吹雪：橋がないと雪原の向こうへ行けない）"
                            : "♨️ 湯だまり（水域の判定）"
                        : world.kaitaku.flood
                          ? "🌊 川（増水中：橋がないと対岸へ渡れない）"
                          : "🌊 川（水域の判定）"
                    : "💧 池（水域の判定）"}
                </span>
              </div>
            </>
          )}

          {/* the tent doorway's tap target */}
          {has("bonfire") && (
            <div
              className="absolute border-2 border-dashed border-fuchsia-400 bg-fuchsia-400/10"
              style={{
                left: `${tentTapE.left}%`,
                top: `${tentTapE.top}%`,
                width: `${tentTapE.width}%`,
                height: `${tentTapE.height}%`,
              }}
            >
              <span className="font-display absolute left-1/2 top-0 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-full bg-black/70 px-1.5 py-px text-[9px] font-bold text-white">
                テント入口（タップ判定）
              </span>
            </div>
          )}

          {/* farm plots: the tilled beds the farm chips sit on */}
          {has("farm") &&
            farmPlotsE.map((p) => (
              <span
                key={`farm-${p.id}`}
                className="absolute border-2 border-emerald-300 bg-emerald-400/25"
                style={{ left: `${p.x - 5}%`, top: `${p.y - 6.5}%`, width: "10%", height: "13%" }}
              >
                <span className="font-display absolute left-1/2 top-0 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-full bg-black/70 px-1.5 py-px text-[9px] font-bold text-white">
                  畑{p.id}
                </span>
              </span>
            ))}
          {has("farm") && world.giftFx.planted && (
            <JudgeMark x={plantedE.x} y={plantedE.y} dot="#f472b6" label="贈り物の種" />
          )}

          {/* the construction site of the current project */}
          {siteProject && (
            <JudgeMark
              x={anchors?.buildSite?.x ?? siteProject.sx}
              y={anchors?.buildSite?.y ?? siteProject.sy}
              dot="#fb923c"
              label="工事現場"
            />
          )}

          {/* wander / gathering spots: amber = measured on this
              painting, green = built-in default; dimmed while the
              spot's facility isn't built yet. */}
          {Object.entries(SP).map(([key, s]) => (
            <JudgeMark
              key={`spot-${key}`}
              x={s.x}
              y={s.y}
              dot={anchors?.spots[key] ? "#fbbf24" : "#a3e635"}
              label={`${s.label}·${key}`}
              dim={SPOT_NEED[key] != null && !has(SPOT_NEED[key] as string)}
            />
          ))}

          {/* tent sleeping spots (also the night's sleep spots while
              the camp is at the tent stage) */}
          {tentSpotsE.map((p, i) => (
            <JudgeMark key={`tent-${i}`} x={p.x} y={p.y} dot="#818cf8" label={`テント寝床${i + 1}`} />
          ))}
          {/* the night's sleep spots when they aren't the tent spots
              (futon deck, or grass / tree shelter before the tent) */}
          {sleepSpotsForStage !== tentSpotsE &&
            sleepSpotsForStage.map((p, i) => (
              <JudgeMark
                key={`sleep-${i}`}
                x={p.x}
                y={p.y}
                dot="#6366f1"
                label={`${has("deck") ? "布団" : "寝床"}${i + 1}`}
              />
            ))}
          {/* afternoon nap spots */}
          {(has("deck") ? LAND.napDeck : LAND.napTree).map((p, i) => (
            <JudgeMark key={`nap-${i}`} x={p.x} y={p.y} dot="#c4b5fd" label={`昼寝${i + 1}`} />
          ))}
          {/* hide-and-seek hiding spots */}
          {hideSpotsE.map((p, i) => (
            <JudgeMark key={`hide-${i}`} x={p.x} y={p.y} dot="#2dd4bf" label={`かくれ${i + 1}${p.cover}`} />
          ))}

          {/* each resident's feet: the position the layout settled on
              for this frame (wander spot, sleep spot, event spot…) */}
          {world.residents
            .filter((r) => !hiddenIdsEff.includes(r.id))
            .map((r) => {
              const p = posMap[r.id];
              if (!p) return null;
              return (
                <span key={`feet-${r.id}`} className="absolute" style={{ left: `${p.x}%`, top: `${p.y}%` }}>
                  <span className="absolute left-0 top-0 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.75)]" />
                  <span className="font-display absolute left-0 top-[10px] -translate-x-1/2 whitespace-nowrap rounded-full bg-white/85 px-1 py-px text-[8px] font-black leading-tight text-black">
                    {CHAR[r.id]?.name ?? r.id}
                  </span>
                </span>
              );
            })}
        </div>
      )}

      {/* phase caption (above the blizzard layer, so it stays legible) */}
      <div className="absolute bottom-2 left-2 z-[98] rounded-full bg-black/35 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
        {night ? "🌙 夜の庭" : evening ? "🌇 夕方の庭" : phase === "morning" ? "🌅 朝の庭" : "☀️ 昼の庭"}
        {blizzard ? " ・ 🌨️ 吹雪" : world.weather === "rain" ? " ・ ☔ 雨" : world.weather === "snow" ? " ・ ❄ 雪" : ""}
        {liveEvent && !(blizzard && liveEvent.kind === "rainbow") ? ` ・ ${KIND_META[liveEvent.kind]?.label ?? ""}の最中` : ""}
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
type ForceKind = "sheep" | "merchant" | "hunt" | "equipment" | "freeze" | "conversation" | "cooking" | "fight" | "reconcile" | "party" | "fishing" | "hideandseek" | "tag" | "snowman" | "farm" | "building" | "companion" | "nap" | "puddle" | "waterplay" | "shootingstar" | "pickup" | "peergift" | "traveler" | "shop" | "birthday" | "logging" | "forage" | "cave" | "smithing" | "preserve" | "boar" | "meal" | "hut" | "craft" | "weave" | "spin" | "brew" | "cheers" | "explore" | "fortune";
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
  { kind: "waterplay", label: "水遊び（あつい子が冷ます）" },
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
  { kind: "brew", label: "🍺 醸造（樽づくり・仕込み）" },
  { kind: "cheers", label: "🍻 乾杯（夕方・飲み物があれば）" },
  { kind: "explore", label: "🧭 みとらの探検" },
  { kind: "fortune", label: "🔮 ノクスの占い（引き直し）" },
  { kind: "sheep", label: "🐑 羊毛あつめ" },
  { kind: "merchant", label: "🧳 行商人と物々交換" },
  { kind: "hunt", label: "🏹 狩り（雪うさぎ・鹿・イノシシ・クマ）" },
  { kind: "equipment", label: "🧰 装備づくり（腕・帽子）" },
  { kind: "freeze", label: "🧊 氷漬けにする" },
];
const DBG_STATUS_FX: { key: "focus" | "inspiration" | "warm" | "refreshed" | "fragrant" | "tipsy" | "drunk" | "sleepy" | "tummy" | "sulky" | "crash" | "chilly"; label: string; emoji: string }[] = [
  { key: "focus", label: "集中", emoji: "🎯" },
  { key: "inspiration", label: "ひらめき", emoji: "💡" },
  { key: "tipsy", label: "ほろ酔い", emoji: "🍺" },
  { key: "drunk", label: "べろべろ", emoji: "🥴" },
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
  onPropFx,
  mapDebug,
  onToggleMapDebug,
}: {
  data: World;
  getArgs: () => { localHour: number; localDate: string };
  onClose: () => void;
  ffActive: boolean;
  ffLabel: string;
  onToggleFf: () => void;
  // Map-judgement overlay over the garden painting (display only,
  // owned by the App so it survives closing this panel).
  mapDebug: boolean;
  onToggleMapDebug: () => void;
  onTowerCollapse: (memberIds: string[]) => void;
  onPosePreview: (pose: string) => void;
  onTantrum: (res: { speaker: string; line: string; tantrum: "stomp" | "rampage" }) => void;
  onPropFx: (res: { speaker: string; line: string; prop: PropFxKind }) => void;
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
  const [propId, setPropId] = useState<string>("mitora");
  const [dbgFxChar, setDbgFxChar] = useState<string>("mozuku");
  const [dbgFxKey, setDbgFxKey] = useState<"focus" | "inspiration" | "warm" | "refreshed" | "fragrant" | "tipsy" | "drunk" | "sleepy" | "tummy" | "sulky" | "crash" | "chilly">("focus");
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

  const propGag = useMutation({
    mutationFn: async (v: { id: string; kind: PropFxKind }) =>
      await api.debugPropFx({ characterId: v.id as ResidentId, kind: v.kind, ...getArgs() }),
    onSuccess: (res, v) => {
      const nm = CHAR[v.id]?.name ?? "";
      if (res.prop) {
        onPropFx({ speaker: res.speaker, line: res.line, prop: res.prop });
        setMsg(
          res.prop === "balloon"
            ? `${nm}が風船でふわりと浮いていったよ。パネルを閉じて、${nm}のいる場面を見てみて。`
            : res.prop === "magnet"
              ? `${nm}が磁石にペタッとくっついたよ。パネルを閉じて、${nm}のいる場面を見てみて。`
              : `${nm}がバケツをかぶって歩き回っているよ。パネルを閉じて、${nm}のいる場面を見てみて。`,
        );
      } else {
        setMsg(`${nm}は今ねむっていて（または気絶中で）小道具では遊べないみたい。起こしてから試してみて。`);
      }
      invalidate();
    },
    onError: () => setMsg("小道具を出せなかった…もう一度試してみてね。"),
  });

  const busy = run.isPending || force.isPending || sleepJump.isPending || owl.isPending || tantrum.isPending || propGag.isPending;
  const btn = "rounded-full border border-[var(--border)] bg-[var(--surface2)] px-3 py-1.5 text-[13px] font-bold disabled:opacity-50";
  const btnActive = "rounded-full border border-amber-600 bg-amber-400 px-3 py-1.5 text-[13px] font-bold text-amber-950 disabled:opacity-50";
  const phaseLabel = PHASE_OPTS.find((p) => p.key === data.phase)?.label ?? data.phase;
  const weatherLabel = WEATHER_OPTS.find((w) => w.key === data.weather)?.label ?? data.weather;
  // 🌨️ Today's blizzard state, named plainly: a natural storm used
  // to look exactly like "auto, nothing to do" here — the release
  // button wore the already-selected style while the storm blew on
  // （せんせい「表示を直して」, 2026-12-14). Each state gets its own
  // words, and while a natural storm blows the release button is
  // dressed as the action still to take, not as a settled choice.
  const blizzardState = data.overrides.blizzardState;
  const blizzardStatus =
    blizzardState === "natural"
      ? "🌨️ いま自然判定で吹雪中だよ（デバッグで有効化したわけじゃないよ）。止めたいときは、下の「🔄 吹雪を自動に戻す（今日の吹雪も止める）」を押してね。"
      : blizzardState === "forced"
        ? "🌨️ デバッグで吹雪を有効化中だよ（判定を待たずに、雪山の土地で吹き続けるよ）。"
        : blizzardState === "calmed"
          ? "🌤️ 今日の吹雪は止めたよ（明日からまた自動判定になるよ）。"
          : "いま吹雪は吹いてないよ（自動判定・約3日に1日）。";
  const blizzardShort =
    blizzardState === "natural"
      ? "（🌨️ 自然判定で吹雪中）"
      : blizzardState === "forced"
        ? "（🌨️ 吹雪を有効化中）"
        : blizzardState === "calmed"
          ? "（🌤️ 今日の吹雪は止めたよ）"
          : "";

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

  // Map-judgement summary: which painting is on the garden right now
  // and whether its measured anchors drive the layout (mirrors the
  // Garden's own backdrop pick).
  const judgeStage = data.build?.stage ?? 0;
  const judgeBgStage = ((): number | null => {
    for (let s = judgeStage; s >= 0; s--) {
      if (data.build?.bgUrls[String(s)]) return s;
    }
    return null;
  })();
  const judgeAnchors = judgeBgStage != null ? data.build?.bgAnchors[String(judgeBgStage)] ?? null : null;
  const judgeUnlocked = data.build?.unlocked ?? [];
  const judgeWater =
    !judgeUnlocked.includes("pond")
      ? "水域はまだない"
      : judgeUnlocked.includes("bridge")
        ? "水域あり・橋あり（渡れる）"
        : "水域あり・橋なし（移動経路は水を回避）";
  const judgeFlood = data.kaitaku?.active
    ? data.kaitaku.flood
      ? data.kaitaku.theme === "seaside"
        ? "満潮中（橋がないと対岸へ渡れない）"
        : data.kaitaku.theme === "desert"
          ? "砂嵐中（水路がないと砂丘の向こうへ行けない）"
          : data.kaitaku.theme === "snow"
            ? "吹雪中（橋がないと雪原の向こうへ行けない）"
            : "川が増水中（橋がないと対岸へ渡れない）"
      : "潮・増水・砂嵐・吹雪なし（対岸のスポットも通常どおり）"
    : null;
  // Anchor diagnostics for the painting on screen: whether its layout
  // was measured on it, and if not, why the last measurement failed
  // and whether the automatic re-measure budget is spent.
  const judgeDiag = judgeBgStage != null ? data.build?.bgAnchorDiag?.[String(judgeBgStage)] ?? null : null;
  const judgeFailLabel = (reason: "inference" | "unusable" | null | undefined): string =>
    reason === "inference" ? "推論エラー" : reason === "unusable" ? "実測結果が使えなかった" : "理由の記録なし";
  // The stored classification of an inference failure: tells a
  // structured-answer validation failure from a timeout at a glance.
  const judgeFailDetailLabel = (detail: string | null | undefined): string =>
    detail === "schema"
      ? "応答の形式エラー"
      : detail === "timeout"
        ? "タイムアウト"
        : detail === "budget"
          ? "推論の予算切れ"
          : detail === "cap"
            ? "推論の上限到達"
            : detail
              ? `種別：${detail}`
              : "";
  // Automatic recovery status for a cap-reached, still unbound
  // painting: the slow retry (30-minute cooldown, up to 12 attempts
  // a day) that keeps working on it without anyone pressing the
  // button below.
  const judgeRecoveryLabel = (d: typeof judgeDiag): string => {
    if (!d || d.bound || !d.capReached) return "";
    if (d.recoveryCapped) return "・自動回復は今日の上限（12回）に到達済み（明日また自動で試すよ）";
    if (d.recoveryNextAt != null && d.recoveryNextAt > Date.now())
      return `・自動回復つき（今日${d.recoveryCount}回試行済み／次回は${new Date(d.recoveryNextAt).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })}以降に自動で再試行）`;
    return `・自動回復つき（今日${d.recoveryCount}回試行済み／次回の読み込みで自動で再試行）`;
  };
  // The owner's explicit re-measure press: unlike the automatic
  // page-load driver, this resets the per-painting attempt budget
  // server-side, so a painting whose measurements kept failing can be
  // measured again by hand. The current painting stays untouched
  // until the new anchors land.
  const remeasure = useMutation({
    mutationFn: async (): Promise<{ status: "measured" | "failed" | "skipped"; reason: "inference" | "unusable" | null; detail: string | null } | null> => {
      const s = judgeBgStage;
      if (s == null) return null;
      const url = data.build?.bgUrls[String(s)];
      if (!url) return null;
      const gid = (data.build?.gid ?? 0) - (data.build?.stage ?? 0) + s;
      const dataBase64 = await paintingToJpegBase64(url);
      if (!dataBase64) return { status: "failed", reason: null, detail: null };
      return await api.remeasureStageAnchors({
        stage: gid,
        url,
        image: { dataBase64, mimeType: "image/jpeg" },
        manual: true,
      });
    },
    onSuccess: (res) => {
      if (!res) {
        setMsg("いま表示中の絵が見つからなくて、再実測できなかった…");
      } else if (res.status === "measured") {
        setMsg("アンカーを実測し直したよ。判定表示のまま庭を見て、水や施設の位置が絵と合ったか確認してね。");
      } else if (res.status === "failed") {
        const detailLabel = judgeFailDetailLabel(res.detail);
        setMsg(`また実測できなかった…（${judgeFailLabel(res.reason)}${detailLabel ? `／${detailLabel}` : ""}）。既定レイアウトのままになるけど、時間をおいてまた押せるよ。`);
      } else {
        setMsg("今回は測り直しは行われなかったよ（この絵がもう実測済みか、持ち主だけの操作で止まったか）。");
      }
      invalidate();
    },
    onError: () => setMsg("再実測できなかった…もう一度試してみてね。"),
  });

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
          {blizzardShort}
          {ffActive ? `・⏩ 早送り中（${ffLabel}）` : ""}
        </p>
        {msg && <p className="mt-2 rounded-xl bg-amber-100 px-3 py-2 text-[12px] font-bold text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" role="status">{msg}</p>}

        <DebugSection id="mapjudge" title="🗺 マップ判定">
          <div className="mt-2">
            <button
              type="button"
              onClick={onToggleMapDebug}
              aria-pressed={mapDebug}
              className="font-display rounded-full border border-[var(--border)] bg-[var(--surface2)] px-3.5 py-1.5 text-[13px] font-bold shadow-sm"
            >
              {mapDebug ? "判定表示：ON（タップでOFF）" : "判定表示：OFF（タップでON）"}
            </button>
            <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--dim)]">
              庭の絵の上に、いま効いている判定を重ねて表示するよ（表示だけで、世界のデータや判定そのものは変わらない）。このパネルを閉じても表示は残るから、閉じて庭を見ながら確認してね。
            </p>
            <ul className="mt-1.5 space-y-0.5 text-[12px] leading-relaxed">
              <li>🟡 黄色の点＝表示中の絵で実測したアンカー（bgAnchors）／🟢 緑の点＝組み込みレイアウトの既定位置。半透明の点は、まだ建っていない施設のスポット。</li>
              <li>🔵 青い楕円＝水域（着水・釣りの判定）／🔴 赤い破線の楕円＝移動経路が避ける範囲（水域＋余白）。</li>
              <li>🟩 緑の四角＝畑の区画、🟪 紫の破線＝テント入口のタップ判定、🔵 青紫の点＝寝床・テント寝床、🩵 水色の点＝かくれんぼの隠れ場所、🟠 橙の点＝工事現場、⚪ 白い輪＝住民の足元（いまの滞在位置）。</li>
            </ul>
            <p className="mt-1.5 rounded-xl bg-[var(--surface2)] px-3 py-2 text-[12px] font-bold" role="status">
              いまの絵：
              {judgeBgStage != null
                ? `生成絵（ステージ${judgeBgStage}）${judgeAnchors ? "・アンカー実測あり" : "・アンカーなし（組み込みレイアウトで判定中）"}`
                : "組み込み絵（組み込みレイアウトで判定中）"}
              <br />
              水の判定：{judgeWater}
              {judgeFlood && (
                <>
                  <br />
                  開拓地：{judgeFlood}
                </>
              )}
              {judgeBgStage != null && judgeDiag && !judgeDiag.bound && (
                <>
                  <br />
                  <span className="text-red-700 dark:text-red-300">
                    ⚠ 実測失敗・既定レイアウト使用中（理由：{judgeFailLabel(judgeDiag.failReason)}
                    {judgeFailDetailLabel(judgeDiag.failDetail) ? `／${judgeFailDetailLabel(judgeDiag.failDetail)}` : ""}
                    {judgeDiag.failAt ? `／${new Date(judgeDiag.failAt).toLocaleString("ja-JP")}` : ""}）
                    {judgeDiag.capReached
                      ? "・自動の再実測は上限（3回）に到達済み"
                      : `・実測の試行はこれまで${judgeDiag.tries}回`}
                    {judgeRecoveryLabel(judgeDiag)}
                  </span>
                </>
              )}
            </p>
            {judgeBgStage != null && judgeDiag && !judgeDiag.bound && (
              <div className="mt-2">
                <button
                  type="button"
                  disabled={busy || remeasure.isPending}
                  onClick={() => remeasure.mutate()}
                  className="font-display rounded-full border border-[var(--border)] bg-[var(--surface2)] px-3.5 py-1.5 text-[13px] font-bold shadow-sm disabled:opacity-50"
                >
                  {remeasure.isPending ? "🔁 実測中…" : "🔁 アンカーを再実測する（上限リセット）"}
                </button>
                <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--dim)]">
                  表示中の絵そのものから、水域や施設の位置を測り直すよ。自動の再実測は上限（3回）で止まるけど、その後も30分以上の間隔をあけて1日12回まで、自動回復がゆっくり測り直し続けるよ。このボタンは待たずに上限をリセットして測り直せる。測り直しの間も今の絵と判定のままで、成功したときだけ新しい実測に切り替わるよ。
                </p>
              </div>
            )}
          </div>
        </DebugSection>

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
        <p className={`mt-2 rounded-xl px-3 py-2 text-[12px] font-bold leading-relaxed ${blizzardState === "natural" ? "bg-sky-100 text-sky-950 dark:bg-sky-900/50 dark:text-sky-50" : "bg-[var(--surface2)]"}`} role="status">
          {blizzardStatus}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={busy} aria-pressed={blizzardState === "forced"} aria-label="吹雪を有効にする"
            onClick={() => call(async () => await api.debugSetBlizzard({ blizzard: true }), "吹雪を有効にしたよ。雪山の土地で吹雪が吹き続けて、外にいる子の体温が一気に下がるよ。")}
            className={blizzardState === "forced" ? btnActive : btn}>
            🌨️ 吹雪を有効にする
          </button>
          <button type="button" disabled={busy} aria-pressed={blizzardState === "calmed" || blizzardState === "none"} aria-label="吹雪を自動に戻す"
            onClick={() => call(async () => await api.debugSetBlizzard({ blizzard: false, localDate: getArgs().localDate }), "吹雪を止めて、自動（約3日に1日の判定）に戻したよ。今日の吹雪はここでおしまい（今日が自然判定の吹雪の日でも止まるよ）。明日からまた自動で判定するよ。")}
            className={
              blizzardState === "natural"
                ? "rounded-full border-2 border-sky-700 bg-sky-600 px-3 py-1.5 text-[13px] font-black text-white shadow disabled:opacity-50"
                : blizzardState === "forced"
                  ? btn
                  : btnActive
            }>
            🔄 吹雪を自動に戻す（今日の吹雪も止める）
          </button>
        </div>
        <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--dim)]">
          吹雪は天気とは別枠で、雪山の土地で約3日に1日吹くよ。有効にすると判定を待たずに吹き続けて、橋がないと雪原の向こうへ行けない代わりに湯だまりの魚が豊漁になる。外にいる子の体温は一気に下がって氷漬けの危険が上がるけど、屋根の下と焚き火のそばは守られるよ。寒くなった子は自分からおうち・洞窟・焚き火・温泉へ避難するよ（夢中で気づかない子や、お昼寝・気絶・お仕事中の子は逃げ遅れて凍ることもある）。「自動に戻す」を押すと、その日の吹雪は自然判定の日でもすぐ止まって、次の日からまた自動判定になるよ。
        </p>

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
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugSleepover({}), "次の晴れた夜に、お泊まり会を予約したよ。天気を晴れにして夜にすると、全員テント泊になるはず。")}
            className={btn}>⛺ お泊まり会を予約（次の晴れた夜）</button>
          <span className="text-[12px] text-[var(--dim)]">おうちとテントが建っている土地で、晴れた夜に全員テント泊（星寄りの夢＋朝の機嫌アップ）。星見ドームがあると普段も起きやすい。</span>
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
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugCreature({ kind: "gull", ...getArgs() }), "カモメを呼んだよ。海辺の土地で、大きな木のあたりを見てみて。")}
            className={btn}>🕊️ カモメを呼ぶ（海辺）</button>
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugCreature({ kind: "hermit", ...getArgs() }), "ヤドカリを呼んだよ。海辺の土地で、水辺のあたりを見てみて。")}
            className={btn}>🐚 ヤドカリを呼ぶ（海辺）</button>
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugCreature({ kind: "crab", ...getArgs() }), "カニを呼んだよ。海辺の土地で、水辺のあたりを見てみて。")}
            className={btn}>🦀 カニを呼ぶ（海辺）</button>
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugCreature({ kind: "fennec", ...getArgs() }), "フェネックを呼んだよ。砂漠の土地で、大きなヤシのあたりを見てみて。")}
            className={btn}>🦊 フェネックを呼ぶ（砂漠）</button>
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugCreature({ kind: "lizard", ...getArgs() }), "砂トカゲを呼んだよ。砂漠の土地で、泉のほとりを見てみて。")}
            className={btn}>🦎 砂トカゲを呼ぶ（砂漠）</button>
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugCreature({ kind: "sandbird", ...getArgs() }), "砂漠の小鳥を呼んだよ。砂漠の土地で、大きなヤシのあたりを見てみて。")}
            className={btn}>🐦 砂漠の小鳥を呼ぶ（砂漠）</button>
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugCreature({ kind: "snowrabbit", ...getArgs() }), "雪うさぎを呼んだよ。雪山の土地で、大きな針葉樹のあたりを見てみて。")}
            className={btn}>🐇 雪うさぎを呼ぶ（雪山）</button>
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugCreature({ kind: "shimaenaga", ...getArgs() }), "シマエナガを呼んだよ。雪山の土地で、大きな針葉樹のあたりを見てみて。")}
            className={btn}>🐦 シマエナガを呼ぶ（雪山）</button>
          <button type="button" disabled={busy}
            onClick={() => call(async () => await api.debugCreature({ kind: "snowfox", ...getArgs() }), "雪キツネを呼んだよ。雪山の土地で、湯だまりのほとりを見てみて。")}
            className={btn}>🦊 雪キツネを呼ぶ（雪山）</button>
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

        <DebugSection id="props" title="🎈 小道具で遊ぶ（検証用）">
        <p className="mt-1 text-[12px] text-[var(--dim)]">選んだ子に小道具を出すよ。風船＝ふわりと浮いて風に流される（約11秒）、磁石＝ペタッとくっついて動けなくなる（約9秒）、バケツ＝頭にかぶって前が見えないまま歩き回る（約12秒）。記録と記憶に残るよ。寝ている子・気絶中の子には出せないよ。つかむと途中で終わるよ。</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <select
            aria-label="小道具で遊ぶ住民"
            value={propId}
            onChange={(e) => setPropId(e.target.value)}
            className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-[13px]"
          >
            {IDS.map((id) => (
              <option key={id} value={id}>{CHAR[id]?.name ?? id}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy}
            onClick={() => propGag.mutate({ id: propId, kind: "balloon" })}
            className={btn}
          >
            🎈 風船を出す
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => propGag.mutate({ id: propId, kind: "magnet" })}
            className={btn}
          >
            🧲 磁石を出す
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => propGag.mutate({ id: propId, kind: "bucket" })}
            className={btn}
          >
            🪣 バケツを出す
          </button>
        </div>
        </DebugSection>

        <DebugSection id="poses" title="🎭 ポーズ確認（新規10行＋体温2行）">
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
            ["held", "🦶 つままれた（足バタバタ）"],
            ["chilled", "🥶 冷え"],
            ["overheated", "🥵 暑さばて"],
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
          <AtlasAnimList />
          <details className="mt-4 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
            <summary className="cursor-pointer px-3 py-2.5 text-[13px] font-black">全フレームの静止画シート（33行版）</summary>
            <div className="grid gap-2 p-2">
              <figure className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
                <img src={atlasOverviewAll} alt="全住民のアトラス一覧（33行・1コマ目）" className="w-full" loading="lazy" />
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
                  <img src={src} alt={`${name}のアトラス一覧（33行・全フレーム）`} className="w-full" loading="lazy" />
                </details>
              ))}
              <p className="px-1 text-[11px] leading-relaxed text-[var(--dim)]">
                静止画シートは33行版なので、冷え・暑さばての2行は入っていないよ。その2行は上のアニメ一覧で見られるよ。
              </p>
            </div>
          </details>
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
          {data.build.current ? `・建築中「${data.build.current.name}」${data.build.progress}%` : data.kaitaku.life.current ? `・暮らしの工事中「${data.kaitaku.life.current.name}」${data.kaitaku.life.current.progress}%` : "・全部完成！"}
          {data.build.completedNames.length > 0 ? `（完成済み：${data.build.completedNames.join("、")}）` : ""}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" disabled={busy || (!data.build.current && !data.kaitaku.life.current)}
            onClick={() => call(async () => await api.debugBuildProgress({ ...getArgs() }), "建築進捗を+10%したよ。")}
            className={btn}>進捗 +10%</button>
          <button type="button" disabled={busy || (!data.build.current && !data.kaitaku.life.current)}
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
            ? `開拓${data.kaitaku.day}日目（${data.kaitaku.cycle}つ目の土地・${themeUi(data.kaitaku.theme).name}）・開拓段階 ${data.build.stage}/10・${data.kaitaku.theme === "desert" ? "遺跡" : data.kaitaku.theme === "snow" ? "氷の洞窟" : "洞窟"}は${(data.kaitaku.theme === "desert" ? CAVE_LAYER_UI_DESERT : data.kaitaku.theme === "snow" ? CAVE_LAYER_UI_SNOW : CAVE_LAYER_UI)[data.kaitaku.caveDepth]}まで`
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
// level (the snow land swaps in a snow-country painting of the same
// shelter — same composition, so these spots serve both). Bag spots
// hand-measured from the painting (visual grounding: bbox centre x,
// bbox bottom − 3.5 — the feet-anchor convention), left to right:
// teal / rust / cream / navy / plum.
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

// ------------------------------------------------- 探検の場面
// 探検中の様子が見れる場面: 洞窟の中（ランタンの明かり、氷の結晶、
// 誰がどの層にいて何を見つけたか）、探検先の野原、温泉、狩りの
// 雪原。参加者は expeditionAway（庭から消えている子とちょうど
// 同じ顔ぶれ）から読み、温泉だけは庭の湯だまりの続きとして直近の
// できごとから読む。いなければ場所そのものと到達した層を正直に
// 見せる。
//
// キャラのシステムは庭とまったく同じもの（scene-system.ts、
// せんせい 2026-12-14「洞窟のなかのキャラ表示システムは庭と
// 同じでいいよ」「洞窟だけ別システムで動いてるよね？重い」
// 「洞窟のなかでもつまめるようにしたい」): 同じ計測・同じ大きさ・
// デバイスピクセルに吸着した配置・同じステップ式グライド駆動・
// 同じふれあいジェスチャ（つつく・なでる・くすぐる・抱っこ・
// つまんで持ち上げる・振り回す・落とす）。洞窟だけのものは
// 背景絵とオブジェクトとランタンの明かりと「掘ってる」等の
// 行動ピル、そして「次にどこへ行って何をするか」を決める計画係
// （expedition-stage.ts）だけ。以前の110msごとに場面全体を
// 再描画する専用タイマーは無い: 動いていない場面は再描画されず、
// 歩いている間も吸着ピクセルが変わったフレームだけ描き直す。

// The ice-cave painting as its own memoized layer （せんせい
// 「なんか洞窟の描画が重い気がする」, 2026-12-14): its own
// compositor layer keeps the decoded painting rasterized once
// instead of repainting under every moving sprite. The asset
// itself is sized for the scene (1280px wide for a ≤736px-wide
// stage), not the 1920px original.
const CaveBackdrop = memo(function CaveBackdrop() {
  return (
    <img
      src={caveIceBg}
      alt=""
      aria-hidden
      draggable={false}
      decoding="async"
      width={1280}
      height={853}
      className="pointer-events-none absolute inset-0 h-full w-full object-cover"
      style={{ transform: "translateZ(0)" }}
    />
  );
});

// The map's objects, memoized: while the party walks (the glide
// re-renders the scene on snapped-pixel changes, exactly as in the
// garden) this layer only repaints when an object's busy/targeted
// state actually flips.
const ExpeditionObjects = memo(function ExpeditionObjects({
  objects,
  busyKeys,
  targetedKeys,
  dark,
  partyEmpty,
}: {
  objects: ExpObject[];
  busyKeys: string;
  targetedKeys: string;
  dark: boolean;
  partyEmpty: boolean;
}) {
  const busy = new Set(busyKeys ? busyKeys.split(",") : []);
  const targeted = new Set(targetedKeys ? targetedKeys.split(",") : []);
  return (
    <>
      {objects.map((o) => {
        const isBusy = busy.has(o.key);
        const isTargeted = targeted.has(o.key);
        return (
          <span
            key={o.key}
            aria-hidden
            className={`absolute flex -translate-x-1/2 -translate-y-full flex-col items-center ${partyEmpty ? "opacity-55" : ""}`}
            style={{ left: `${o.x}%`, top: `${o.y}%`, zIndex: Math.round(o.y) }}
          >
            {isBusy && <span className="sparkle-item text-[15px] leading-none">✨</span>}
            <span
              className="leading-none drop-shadow"
              style={{ fontSize: o.size, transform: isBusy ? "scale(1.12)" : undefined, transition: "transform 200ms" }}
            >
              {o.emoji}
            </span>
            <span
              className={`font-display mt-0.5 whitespace-nowrap rounded-full px-1.5 py-px text-[9px] font-black leading-tight ${
                isBusy
                  ? "bg-amber-300 text-amber-950"
                  : dark
                    ? "bg-black/45 text-sky-100"
                    : "bg-white/75 text-[var(--text)]"
              } ${isTargeted && !isBusy ? "opacity-90" : ""}`}
            >
              {o.label}
            </span>
          </span>
        );
      })}
    </>
  );
});

// The words under the map (frozen notice, narration, the party's
// lines), memoized for the same reason as the objects layer.
const ExpeditionFooter = memo(function ExpeditionFooter({
  frozenNames,
  narration,
  lines,
  dark,
  bottomPanel,
}: {
  frozenNames: string;
  narration: string;
  lines: { speaker: string; text: string }[];
  dark: boolean;
  bottomPanel: string;
}) {
  return (
    <>
      {frozenNames && (
        <p role="status" className={`relative z-10 text-[12px] font-black ${bottomPanel} ${dark ? "text-sky-100" : "text-sky-900"}`}>
          🧊 {frozenNames}が氷漬け。仲間が運んで、焚き火・温泉・おうちで溶かしてくれるよ。せんせいが焚き火で炙ると早く溶けるよ。
        </p>
      )}
      {narration && (
        <p className={`relative z-10 text-[12px] leading-relaxed ${bottomPanel} ${dark ? "text-sky-50" : "text-[var(--text)]"}`}>{narration}</p>
      )}
      {/* The party's own words, listed under the map as the record
          of the exchange; the same lines cycle as speech bubbles
          over their heads, garden-style. */}
      {lines.length > 0 && (
        <div className={`relative z-10 space-y-1 ${bottomPanel}`}>
          {lines.map((l, i) => (
            <p key={i} className={`text-[12px] leading-relaxed ${dark ? "text-sky-50" : "text-[var(--text)]"}`}>
              <span className={`font-black ${dark ? "text-amber-200" : ""}`} style={dark ? undefined : { color: CHAR[l.speaker]?.ink }}>{CHAR[l.speaker]?.name ?? l.speaker}</span>
              <span className="ml-1.5">「{l.text}」</span>
            </p>
          ))}
        </div>
      )}
    </>
  );
});

function ExpeditionScene({
  world,
  selected,
  onSelect,
  onTouch,
  touchLine,
  bubblesVisible,
}: {
  world: World;
  selected: string;
  onSelect: (id: string) => void;
  onTouch: (id: string, kind: TouchKind, nearId?: string) => void;
  touchLine: { speaker: string; text: string; key: number } | null;
  bubblesVisible: boolean;
}) {
  // The map is measured and the residents sized exactly as in the
  // garden (useSceneMeasure): one shared cell, whole device pixels,
  // no depth scaling.
  const { ref: mapRef, size, measured, dpr, snapPx, cellScale, cellW, cellH, anchorH } =
    useSceneMeasure<HTMLDivElement>();
  const latest = world.latestSpeech ?? undefined;
  const live = latest && Date.now() - new Date(latest.created_at).getTime() < 4 * 60_000 ? latest : undefined;
  // The party is exactly who is away from the garden on an
  // expedition (work crew still out, or the live expedition event's
  // participants) — one face in one place. Bathing is the garden's
  // own onsen, so bathers are read from the live event as before
  // and stay visible in the garden too.
  const away = expeditionAway(world);
  const mode: "cave" | "bath" | "hunt" | "explore" =
    away.kind === "explore" ? "explore" : away.kind === "hunt" ? "hunt" : away.kind === "cave" || away.kind === "shelter" ? "cave" : live?.kind === "bath" ? "bath" : "cave";
  // 寒さからの自発的避難: the cave is also where residents wait out
  // the cold / the blizzard — when the only ones here are sheltering,
  // the scene says so instead of calling it an expedition.
  const shelterOnly = away.kind === "shelter";
  const participantIds = away.ids.length > 0 ? away.ids : mode === "bath" && live ? live.participants : [];
  // 氷漬けの子は探検にも温泉にも狩りにも出ていない（運ばれて
  // 溶かされている最中）。参加者リストに残っていても場面には出さない。
  const party = world.residents.filter((r) => participantIds.includes(r.id) && !r.frozen);
  // 探検先の名前: the live event's title carries it （探検（森の奥）：…);
  // a crew still out has only the job's label until they come back
  // with the story.
  const exploreDest =
    mode === "explore"
      ? (live?.kind === "explore" ? /探検（(.+?)）/.exec(live.title)?.[1] : undefined) ??
        (away.working ? world.kaitaku.workJob?.label : undefined) ??
        "探検"
      : null;
  const frozen = world.residents.filter((r) => r.frozen);
  const theme = world.kaitaku.theme;
  const caveName = theme === "snow" ? "氷の洞窟" : theme === "desert" ? "遺跡の発掘坑" : theme === "seaside" ? "海食洞窟" : "洞窟";
  const layers = theme === "snow"
    ? ["入口", "氷晶の間", "地底温泉の間"]
    : theme === "desert"
      ? ["入口の広間", "祭壇の間", "星図の間"]
      : theme === "seaside"
        ? ["入口", "鉱脈層", "沖の沈船"]
        : ["入口", "鉱脈層", "地底湖"];
  const depth = Math.max(1, Math.min(3, world.kaitaku.caveDepth || 1));
  const deepest = Math.max(0, Math.min(3, world.kaitaku.deepest || 0));
  const title = mode === "bath" ? "♨️ 温泉の場面" : mode === "hunt" ? (theme === "snow" ? "🏹 雪原の狩り" : "🏹 狩りの場面") : mode === "explore" ? `🧭 ${exploreDest}の探検` : shelterOnly ? `⛄ ${caveName}に避難中` : `⛏️ ${caveName}の探検`;
  const bg = mode === "bath"
    ? "linear-gradient(180deg,#bfe3f2 0%,#e8f6fb 55%,#ffffff 100%)"
    : mode === "hunt" || mode === "explore"
      ? theme === "snow"
        ? "linear-gradient(180deg,#cfe4f7 0%,#eef6fd 60%,#ffffff 100%)"
        : theme === "desert"
          ? "linear-gradient(180deg,#f7e3ac 0%,#fbf0d2 60%,#f3dfae 100%)"
          : "linear-gradient(180deg,#bfe0c8 0%,#eef7e8 65%,#f7f3df 100%)"
      : "linear-gradient(180deg,#101a33 0%,#1b2a4d 55%,#27406e 100%)";
  const dark = mode === "cave";
  // 🧊 The ice cave gets a painted backdrop （せんせい「洞窟の背景も
  // 直して」「イラストにしよう」, 2026-12-14): a quiet watercolor
  // cavern — icicles, glowing crystals, one warm lantern — with the
  // map's objects and the party walking on top of it, the way the
  // garden's residents walk on its painting. Other lands' caves
  // keep the plain dark gradient until they get paintings of their
  // own; an ice cave in the desert would be a lie.
  const cavePainting = mode === "cave" && theme === "snow";
  // The painting's floor is bright snow, so the words under the map
  // sit on a dark panel there instead of bare sky text. No
  // backdrop-blur: blurring the painting under moving sprites
  // repaints the whole panel every frame （描画が重い対策） — a
  // slightly deeper translucent fill reads the same.
  const bottomPanel = cavePainting ? "mx-3 mb-3 rounded-xl bg-[#0e1a33]/70 px-3 py-2" : "px-3 pb-3";
  const objects = expeditionObjects(mode, theme, depth);
  // Carried-in sleepers （気絶・外寝の運搬） lie still on the cave
  // floor: only the awake party walks the map and interacts. They
  // can still be pinched up and set back down on the floor, garden
  // rules — a sleeper stays asleep in the hand, a collapsed
  // resident is never lifted.
  const collapsedIds = new Set(world.collapsed.map((c) => c.id));
  const isDown = (r: (typeof party)[number]) =>
    collapsedIds.has(r.id) || r.state === "asleep" || world.napping.includes(r.id);
  const awakeParty = party.filter((r) => !isDown(r));
  const downParty = party.filter(isDown);
  const partyKey = `${mode}|${theme}|${depth}|${awakeParty.map((r) => r.id).join(",")}`;

  // ---- the shared scene system, same as the garden ----
  const worldRef = useRef(world);
  worldRef.current = world;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const objectsRef = useRef(objects);
  objectsRef.current = objects;
  const partyIdsRef = useRef<string[]>([]);
  partyIdsRef.current = party.map((r) => r.id);
  const downIdsRef = useRef<string[]>([]);
  downIdsRef.current = downParty.map((r) => r.id);
  const geomRef = useRef({ w: 0, h: 0, cellW: 0, cellH: 0, anchorH: 0, snapPx: (v: number) => v });
  geomRef.current = { w: size.w, h: size.h, cellW, cellH, anchorH, snapPx };
  const pctToPx = (p: { x: number; y: number }) => {
    const g = geomRef.current;
    return {
      x: g.snapPx((p.x / 100) * g.w - g.cellW / 2),
      y: g.snapPx((p.y / 100) * g.h - g.anchorH * 0.92),
    };
  };
  const pxToPct = (pt: { x: number; y: number }) => {
    const g = geomRef.current;
    return {
      x: ((pt.x + g.cellW / 2) / Math.max(g.w, 1)) * 100,
      y: ((pt.y + g.anchorH * 0.92) / Math.max(g.h, 1)) * 100,
    };
  };
  const reducedMotionRef = useRef(false);
  reducedMotionRef.current =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const glide = useSteppedGlide({
    snapPx,
    dpr,
    // Map pace: the planner's %/s walking speed, in px terms.
    segMs: (distPx) =>
      Math.max(350, ((distPx / Math.max(size.w, 1)) * 100) / walkSpeedPct(modeRef.current) * 1000),
  });
  const { rendered, renderedRef, moving, facing, setFacing } = glide;
  const glideRef = useRef(glide);
  glideRef.current = glide;

  // The planner's actors (expedition-stage.ts): phase + destination
  // per awake resident. Movement itself is the glide driver's; the
  // actors live in a ref and only phase changes re-render.
  const actorsRef = useRef<ExpActor[]>([]);
  const [actorsView, setActorsView] = useState<ExpActor[]>([]);
  const syncActors = () => setActorsView([...actorsRef.current]);
  const actorOf = (id: string) => actorsView.find((a) => a.id === id);
  // Where せんせい set a carried-in sleeper back down (they stay
  // down-party; the fixed floor spots are the default).
  const [downPos, setDownPos] = useState<Record<string, { x: number; y: number }>>({});
  const downSpots = [
    { x: 36, y: 90 },
    { x: 52, y: 94 },
    { x: 68, y: 90 },
    { x: 44, y: 82 },
    { x: 60, y: 82 },
  ];
  const downSpotOf = (id: string) => {
    const placed = downPos[id];
    if (placed) return placed;
    const i = downParty.findIndex((r) => r.id === id);
    return i >= 0 ? (downSpots[i % downSpots.length] as { x: number; y: number }) : null;
  };
  // A resident whose pointer is down right now: the planner leaves
  // them alone until the gesture ends, exactly as the garden's
  // wander scheduler leaves a held resident alone.
  const grabbingRef = useRef<string | null>(null);

  const startWalk = (a: ExpActor) => {
    if (reducedMotionRef.current) return;
    const distPct = Math.hypot(a.tx - a.x, (a.ty - a.y) * 1.6);
    const durMs = Math.max(350, (distPct / walkSpeedPct(modeRef.current)) * 1000);
    glideRef.current.glideTo(a.id, pctToPx({ x: a.tx, y: a.ty }), {
      durMs,
      onArrive: () => {
        if (!actorsRef.current.includes(a)) return; // party changed mid-walk
        if (grabbingRef.current === a.id) return; // the hand owns them now
        arriveActor(a, modeRef.current, Date.now(), Math.random);
        syncActors();
      },
    });
  };
  const startWalkRef = useRef(startWalk);
  startWalkRef.current = startWalk;

  // Spawn (or respawn) the party when the map or its cast changes.
  // Reduced-motion viewers get the party posed at their objects,
  // standing still — pinch still works, they just don't stroll.
  useEffect(() => {
    const ids = partyKey.split("|")[3]?.split(",").filter(Boolean) ?? [];
    const prevIds = actorsRef.current.map((a) => a.id);
    for (const id of prevIds) {
      if (!ids.includes(id)) glideRef.current.cancelGlide(id);
    }
    if (ids.length === 0) {
      actorsRef.current = [];
      syncActors();
      return;
    }
    const spawned = spawnActors(ids, objectsRef.current, modeRef.current, Math.random);
    actorsRef.current = spawned;
    if (reducedMotionRef.current) {
      for (const a of spawned) {
        if (a.objKey) {
          a.x = a.tx;
          a.y = a.ty;
          a.phase = "act";
          a.until = Number.POSITIVE_INFINITY;
        } else {
          a.phase = "idle";
          a.until = Number.POSITIVE_INFINITY;
        }
        if (geomRef.current.w > 0) glideRef.current.jumpTo(a.id, pctToPx(a));
      }
    } else {
      for (const a of spawned) {
        if (geomRef.current.w > 0) glideRef.current.jumpTo(a.id, pctToPx(a));
        startWalkRef.current(a);
      }
    }
    syncActors();
    // partyKey carries party + map identity; objects/mode read via refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partyKey]);

  // The stage was measured (or resized): re-place everyone in the
  // new px space. Walkers retarget their destination from wherever
  // they are; everyone else snaps to their spot. A held resident is
  // the pointer's, never moved here.
  useEffect(() => {
    if (!measured) return;
    for (const a of actorsRef.current) {
      if (grabbingRef.current === a.id) continue;
      if (a.phase === "walk" && !reducedMotionRef.current) {
        // Keep the planner's % position honest for the new duration.
        const rp = renderedRef.current[a.id];
        if (rp) {
          const p = pxToPct(rp);
          a.x = p.x;
          a.y = p.y;
        } else {
          glideRef.current.jumpTo(a.id, pctToPx(a));
        }
        startWalkRef.current(a);
      } else {
        glideRef.current.jumpTo(a.id, pctToPx(a));
      }
    }
    for (const id of downIdsRef.current) {
      if (grabbingRef.current === id) continue;
      const spot = downSpotOf(id);
      if (spot) glideRef.current.jumpTo(id, pctToPx(spot));
    }
    // size drives this; actor/down state read via refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measured, size.w, size.h]);

  // Planner tick: phase expiries only (act / cheer / idle), four
  // checks a second, re-rendering only when a phase actually
  // changes. Walking is the glide driver's job, not this timer's —
  // the old 110 ms whole-scene stepping is gone.
  useEffect(() => {
    const iv = setInterval(() => {
      if (reducedMotionRef.current) return;
      const now = Date.now();
      let changed = false;
      for (const a of actorsRef.current) {
        if (grabbingRef.current === a.id) continue;
        if (expireActor(a, actorsRef.current, objectsRef.current, modeRef.current, now, Math.random)) {
          changed = true;
          if (a.phase === "walk") startWalkRef.current(a);
        } else if (a.phase === "walk" && !glideRef.current.animRef.current[a.id]) {
          // A walk whose glide was cancelled (grabbed, then tapped
          // and released): set off again.
          startWalkRef.current(a);
        }
      }
      if (changed) syncActors();
    }, 250);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const touch = useResidentTouch({
    stageRef: mapRef,
    size,
    cellW,
    cellH,
    anchorH,
    dpr,
    snapPx,
    touchLine,
    acceptTouchSpeaker: (id) => partyIdsRef.current.includes(id),
    isSleeping: (id) => {
      const r = worldRef.current.residents.find((x) => x.id === id);
      return r?.state === "asleep" || worldRef.current.napping.includes(id);
    },
    isCollapsed: (id) => worldRef.current.collapsed.some((c) => c.id === id),
    isFrozen: (id) => !!worldRef.current.residents.find((x) => x.id === id)?.frozen,
    onSelect,
    onTouch: (id, kind, nearId) => onTouch(id, kind, nearId),
    onGrab: (id) => {
      grabbingRef.current = id;
      glideRef.current.cancelGlide(id);
    },
    onGestureEnd: (id) => {
      if (grabbingRef.current === id) grabbingRef.current = null;
    },
    onHeldDrag: (id, dx) => {
      const dir = dx < 0 ? -1 : 1;
      setFacing((f) => (f[id] ?? 1) === dir ? f : { ...f, [id]: dir });
    },
    landingSpot: (id, feetPct) => {
      // The map floor is continuous (no garden spots): a resident
      // lands where they were dropped, clamped to the walkable
      // area. Lifted above the walkable area and released, they
      // fall back to its edge — that drop is what can crash.
      // Carried-in sleepers land on the cave floor's front area.
      const b = downIdsRef.current.includes(id)
        ? { xMin: 10, xMax: 90, yMin: 74, yMax: 95 }
        : EXP_BOUNDS[modeRef.current];
      return {
        x: Math.max(b.xMin, Math.min(b.xMax, feetPct.x)),
        y: Math.max(b.yMin, Math.min(b.yMax, feetPct.y)),
      };
    },
    placeAt: (id, spot, { dropPx, spotPx }) => {
      if (downIdsRef.current.includes(id)) {
        setDownPos((prev) => ({ ...prev, [id]: { x: spot.x, y: spot.y } }));
      } else {
        const a = actorsRef.current.find((x) => x.id === id);
        if (a) {
          a.x = spot.x;
          a.y = spot.y;
          a.tx = spot.x;
          a.ty = spot.y;
          a.phase = "idle";
          a.pose = modeRef.current === "bath" ? "swimwear" : "idle";
          a.objKey = null;
          a.objLabel = "";
          a.verb = "";
          a.fx = "";
          a.until = Date.now() + 900 + Math.random() * 900;
          syncActors();
        }
      }
      // A gentle set-down lands exactly; a real drop falls there
      // (beginFall below owns that glide).
      if (dropPx <= geomRef.current.cellH * 0.45) glideRef.current.jumpTo(id, spotPx);
    },
    beginFall: (id, spotPx, dropPx, onLand) =>
      glideRef.current.glideTo(id, spotPx, { durMs: fallDurMs(dropPx), fall: { onLand } }),
    setRenderedPos: (id, pt) => glideRef.current.jumpTo(id, pt),
    nearResident: (id, spot) => {
      const near = actorsRef.current.find((a) => {
        if (a.id === id || touch.dizzyNow(a.id)) return false;
        const r = worldRef.current.residents.find((x) => x.id === a.id);
        if (!r || r.state === "asleep" || r.frozen) return false;
        const rp = renderedRef.current[a.id];
        const p = rp ? pxToPct(rp) : a;
        return Math.hypot(p.x - spot.x, (p.y - spot.y) * 1.4) <= 15;
      });
      return near?.id;
    },
    shakeStage: () => {
      const el = mapRef.current;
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
    },
  });
  const { touchBubble, fx, held } = touch;

  // 🌨️ outdoors (explore / hunt / onsen) the blizzard blows here too;
  // the cave is the shelter from it, so it stays calm inside.
  const blizzard = isBlizzard(world) && mode !== "cave";
  // Speech bubbles, garden-style: cycle through the live event's
  // lines over the speakers' heads (the full exchange also stays
  // listed under the map). A fresh touch reaction wins, as in the
  // garden; the 💬 toggle hides both.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((v) => v + 1), 4200);
    return () => clearInterval(t);
  }, []);
  const bubble = useMemo(() => {
    if (!live || live.kind !== mode) return null;
    const lines = live.lines.filter((l) => l.speaker !== "sensei" && partyIdsRef.current.includes(l.speaker));
    if (lines.length === 0) return null;
    return lines[tick % lines.length] ?? null;
    // partyIdsRef is read for the current party; live/tick drive it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, mode, tick]);

  // Current % position of a party member (rendered px when the
  // glide has placed them, else their planner/floor spot).
  const pctOf = (id: string, fallback: { x: number; y: number }) => {
    if (held?.id === id) return pxToPct(held);
    const rp = rendered[id];
    return rp && measured ? pxToPct(rp) : fallback;
  };
  // Name-tag separation, the garden's shared helper: tags that
  // would stack stagger upward by row. Positions are the glide's,
  // so nobody is nudged sideways here (every item is fixed; only
  // the row output is read). The garden's bottom-row lift exists
  // for its phase-caption chip, which this scene does not have, so
  // it is not applied.
  const tagRowMap: Record<string, number> = {};
  {
    const tagItems: TagItem[] = [];
    for (const r of party) {
      const a = actorOf(r.id);
      const fallback = a ? { x: a.x, y: a.y } : downSpotOf(r.id);
      if (!fallback) continue;
      const p = pctOf(r.id, fallback);
      const suffixes =
        (isDown(r) || r.state === "nightowl" || r.state === "startled" ? 1 : 0) + (r.cold ? 1 : 0);
      tagItems.push({
        id: r.id,
        x: p.x,
        y: p.y,
        fixed: true,
        w: size.w > 0 ? (tagWidthPx(CHAR[r.id]?.name ?? r.id, suffixes) / size.w) * 100 : 16,
        row: 0,
      });
    }
    separateTagPositions(tagItems, size.h > 0 ? (24 / size.h) * 100 : 9);
    for (const it of tagItems) {
      if (it.row > 0) tagRowMap[it.id] = it.row;
    }
  }
  // Placement in the garden's device-pixel space: the held position
  // at the pointer, else the glide's rendered px (+ touch FX
  // offsets), else the percentage fallback for one frame before
  // the first measure — the same ladder the garden uses.
  const placeStyle = (id: string, pct: { x: number; y: number }, zIndex: number): CSSProperties => {
    if (held?.id === id) {
      return { left: held.x, top: held.y, width: cellW, height: cellH, zIndex: 90 };
    }
    const rp = rendered[id];
    if (measured && rp) {
      const fxS = fx[id];
      return {
        left: snapPx(rp.x + (fxS?.dx ?? 0)),
        top: snapPx(rp.y + (fxS?.dy ?? 0)),
        width: cellW,
        height: cellH,
        zIndex,
      };
    }
    return { left: `${pct.x}%`, top: `${pct.y}%`, transform: "translate(-50%, -92%)", zIndex };
  };
  // The visiting companion keeps to its owner's side here too, as
  // in the garden and indoors.
  const visitor = world.visitor;
  const compMeta = visitor ? COMPANION_META[visitor.kind] : undefined;
  const compOwner = visitor ? party.find((r) => r.id === visitor.ownerId) : undefined;
  const compActor = compOwner ? actorOf(compOwner.id) : undefined;
  const compFallback = compOwner
    ? compActor
      ? { x: compActor.x, y: compActor.y }
      : downSpotOf(compOwner.id)
    : null;
  const compPct = compOwner && compFallback ? pctOf(compOwner.id, compFallback) : null;
  const compRp = compOwner ? (held?.id === compOwner.id ? held : rendered[compOwner.id]) : undefined;
  const compScale = Math.max(1, Math.round(((cellW * 0.62) * dpr) / 32));
  const compCell = (compScale * 32) / dpr;
  const compState = !compOwner
    ? "idle"
    : isDown(compOwner)
      ? "sleep"
      : moving[compOwner.id]
        ? (facing[compOwner.id] ?? 1) < 0
          ? "runL"
          : "runR"
        : "idle";
  const busyKeys = actorsView
    .filter((a) => a.objKey && (a.phase === "act" || a.phase === "cheer"))
    .map((a) => a.objKey as string)
    .sort()
    .join(",");
  const targetedKeys = actorsView
    .filter((a) => a.objKey && a.phase === "walk")
    .map((a) => a.objKey as string)
    .sort()
    .join(",");
  return (
    <section aria-label={title} className="relative overflow-hidden rounded-2xl border border-[var(--border)] shadow-sm" style={{ background: bg, minHeight: 300 }}>
      {cavePainting && <CaveBackdrop />}
      <div className={`relative z-10 flex flex-wrap items-center gap-x-2 gap-y-1 px-3 pt-2.5 ${cavePainting ? "[text-shadow:0_1px_3px_rgba(6,16,38,0.85)]" : ""}`}>
        <h2 className={`font-display text-[15px] font-black ${dark ? "text-sky-100" : "text-[var(--text)]"}`}>{title}</h2>
        {mode === "cave" && (
          <span className={`text-[11px] font-bold ${dark ? "text-sky-200" : "text-[var(--dim)]"}`}>
            いま行けるのは{layers[depth - 1]}まで{deepest > 0 ? `・到達した最深部は${layers[deepest - 1]}` : "・まだ奥へは行っていない"}
          </span>
        )}
        {live && live.kind === mode && (
          <span className={`text-[11px] font-bold ${dark ? "text-amber-200" : "text-[var(--dim)]"}`}>{live.title}</span>
        )}
        {blizzard && (
          <span className="rounded-full bg-sky-900/70 px-2 py-0.5 text-[11px] font-bold text-white">🌨️ 吹雪中</span>
        )}
        {away.sheltering.length > 0 && (
          <span className={`text-[11px] font-bold ${dark ? "text-amber-200" : "text-[var(--dim)]"}`}>
            {away.sheltering.map((id) => CHAR[id]?.name ?? id).join("と")}が寒さを避けて{caveName}に避難中（{downParty.length > 0 ? "運ばれてきた子は風の当たらない場所で眠ってるよ" : "体が温まったら庭に戻るよ"}）
          </span>
        )}
        {away.working && away.dueAt != null && party.length > 0 && (
          <span className={`text-[11px] font-bold ${dark ? "text-amber-200" : "text-[var(--dim)]"}`}>
            {party.map((r) => CHAR[r.id]?.name ?? r.id).join("と")}が{expeditionLabel(away.kind)}（庭にはいないよ・帰ってくるのはあと約{Math.max(1, Math.ceil((away.dueAt - Date.now()) / 60000))}分）
          </span>
        )}
      </div>
      {blizzard && <BlizzardLayer className="z-[60]" />}
      {/* ambient scenery (the interactable objects themselves are
          drawn on the map below, with labels) */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {mode === "cave" && !cavePainting && (
          <>
            <span className="absolute left-[38%] top-[16%] text-xl opacity-70">✨</span>
            <span className="absolute right-[30%] top-[20%] text-lg opacity-50">✨</span>
            <span className="absolute bottom-0 left-0 right-0 h-[18%]" style={{ background: "linear-gradient(180deg,transparent,rgba(140,190,240,.35))" }} />
          </>
        )}
        {mode === "bath" && (
          <>
            <span className="absolute left-[10%] top-[24%] text-2xl opacity-80">♨️</span>
            <span className="absolute right-[14%] top-[20%] text-2xl opacity-70">♨️</span>
            <span className="absolute bottom-[4%] left-[6%] right-[6%] h-[52%] rounded-[50%]" style={{ background: "radial-gradient(ellipse at center,rgba(140,220,240,.95),rgba(90,180,220,.75) 70%,transparent)" }} />
          </>
        )}
        {mode === "explore" && (
          <>
            <span className="absolute right-[6%] top-[14%] text-2xl opacity-70">{theme === "snow" ? "🏔️" : theme === "seaside" ? "🌊" : theme === "desert" ? "🏜️" : "⛰️"}</span>
            <span className="absolute left-[42%] top-[12%] text-xl opacity-60">🧭</span>
          </>
        )}
        {mode === "hunt" && (
          <span className="absolute left-[44%] top-[12%] text-xl opacity-60">{theme === "snow" ? "🏔️" : "⛰️"}</span>
        )}
      </div>
      {/* 探検マップ: objects stand on the map with labels; the party
          walks between them and interacts (dig / inspect / peek…),
          and every resident can be pinched up and carried around
          the map — the garden's system, whole. */}
      <div ref={mapRef} className="relative z-10 mx-1 h-[300px] sm:h-[340px]" role="group" aria-label={`${title}のマップ`}>
        <ExpeditionObjects
          objects={objects}
          busyKeys={busyKeys}
          targetedKeys={targetedKeys}
          dark={dark}
          partyEmpty={party.length === 0}
        />
        {downParty.map((r) => {
          // Carried in asleep / collapsed: lying still on the cave
          // floor, out of the wind — no walking, no interacting.
          // The figure and the hand are the garden's: Zzz, the
          // きぜつ💤 pill, dream marks, the coloured name tag, and
          // pinch-lift for a sleeper (never for the collapsed).
          const c = CHAR[r.id];
          const p = downSpotOf(r.id) as { x: number; y: number };
          const down = collapsedIds.has(r.id);
          const label = down ? "気絶して眠ってる・そっと触れる" : "洞窟で寝てる・つまんで持ち上げられる";
          const touchB = touchBubble?.id === r.id ? touchBubble : null;
          const pct = pctOf(r.id, p);
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => onSelect(r.id)}
              onPointerDown={touch.onSpriteDown(r.id)}
              onPointerMove={touch.onSpriteMove(r.id)}
              onPointerUp={(e) => touch.endGesture(r.id)(e)}
              onPointerCancel={(e) => touch.endGesture(r.id)(e, true)}
              aria-label={`${c?.name ?? r.id}を選ぶ（${label}）`}
              aria-pressed={selected === r.id}
              className={`absolute touch-none select-none outline-none ${held?.id === r.id ? "cursor-grabbing" : "cursor-grab"} ${measured ? "" : "w-[9.5%]"}`}
              style={placeStyle(r.id, p, Math.round(pct.y) + (touchB ? 60 : 0))}
            >
              <ResidentFigure
                r={r}
                world={world}
                state={pixelStateFor(r, {
                  sleeping: true,
                  moving: false,
                  facing: facing[r.id] ?? 1,
                  eventKind: null,
                  isParticipant: false,
                  isSpeaker: false,
                  idx: world.residents.indexOf(r),
                  collapsed: down,
                  groundSleep: true,
                  fxPose: fx[r.id]?.pose,
                })}
                speedScale={1}
                cellW={cellW}
                cellH={cellH}
                cellScale={cellScale}
                dpr={dpr}
                bubbleText={bubblesVisible && touchB ? touchB.text : null}
                bubbleKey={touchB ? `t-${touchB.key}` : undefined}
                bubbleBelow={pct.y < 50}
                bubblesVisible={bubblesVisible}
                resting
                sleeping={r.state === "asleep"}
                downNow={down}
                fxS={fx[r.id]}
                tagRow={tagRowMap[r.id] ?? 0}
              />
            </button>
          );
        })}
        {awakeParty.map((r) => {
          const c = CHAR[r.id];
          const a: ExpActor = actorOf(r.id) ?? {
            id: r.id, x: 50, y: 80, tx: 50, ty: 80, phase: "idle", until: 0,
            objKey: null, pose: "idle", fx: "", verb: "", objLabel: "",
          };
          const acting = a.phase === "act" || a.phase === "cheer";
          const actionText = acting
            ? `${a.objLabel}を${a.verb}`
            : a.phase === "walk"
              ? a.objLabel
                ? `${a.objLabel}へ向かってる`
                : "歩き回ってる"
              : "様子を見てる";
          const cryingNow = world.crying.find((cc) => cc.id === r.id);
          const touchB = touchBubble?.id === r.id ? touchBubble : null;
          const isBubble = !!touchB || bubble?.speaker === r.id || !!cryingNow;
          const bubbleText = touchB ? touchB.text : cryingNow ? cryingNow.line : bubble?.text;
          const showBubble = bubblesVisible && isBubble && bubbleText ? bubbleText : null;
          const pct = pctOf(r.id, a);
          const isMoving = !!moving[r.id] && held?.id !== r.id;
          // Poses: a touch FX pose wins (held / dizzy / happy…),
          // then the map's walking and interacting; standing idle
          // between objects, the resident wears the garden's
          // resting face (chilled / sulk / happy / reading…), and
          // speaks with the speak pose while their bubble is up.
          const state =
            fx[r.id]?.pose ??
            (cryingNow && a.phase !== "walk"
              ? "cry"
              : a.phase === "idle" && mode !== "bath"
                ? showBubble
                  ? "speak"
                  : pixelStateFor(r, {
                      sleeping: false,
                      moving: false,
                      facing: facing[r.id] ?? 1,
                      eventKind: null,
                      isParticipant: false,
                      isSpeaker: false,
                      idx: world.residents.indexOf(r),
                      reading: world.giftFx.reading.includes(r.id),
                    })
                : a.phase === "walk" && mode !== "bath" && isMoving
                  ? (facing[r.id] ?? 1) < 0
                    ? "runL"
                    : "runR"
                  : actorPose(a, mode));
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => onSelect(r.id)}
              onPointerDown={touch.onSpriteDown(r.id)}
              onPointerMove={touch.onSpriteMove(r.id)}
              onPointerUp={(e) => touch.endGesture(r.id)(e)}
              onPointerCancel={(e) => touch.endGesture(r.id)(e, true)}
              aria-label={`${c?.name ?? r.id}を選ぶ（${actionText}・つまんで持ち上げられる）`}
              aria-pressed={selected === r.id}
              className={`absolute touch-none select-none outline-none ${held?.id === r.id ? "cursor-grabbing" : "cursor-grab"} ${measured ? "" : "w-[9.5%]"}`}
              style={placeStyle(r.id, a, Math.round(pct.y) + (showBubble ? 60 : 0))}
            >
              <ResidentFigure
                r={r}
                world={world}
                state={state}
                speedScale={isMoving ? 1.6 : 1}
                cellW={cellW}
                cellH={cellH}
                cellScale={cellScale}
                dpr={dpr}
                bubbleText={showBubble}
                bubbleKey={touchB ? `t-${touchB.key}` : `${live?.id}-${bubbleText}`}
                bubbleBelow={pct.y < 50}
                bubblesVisible={bubblesVisible}
                cryingNow={!!cryingNow}
                fxS={fx[r.id]}
                tagRow={tagRowMap[r.id] ?? 0}
                overlay={
                  <>
                    {mode === "cave" && r.equipment.arm?.key === "lantern" && (
                      <span
                        aria-hidden
                        className="pointer-events-none absolute left-1/2 top-[45%] -translate-x-1/2 -translate-y-1/2 rounded-full"
                        style={{
                          width: cellW * 1.7,
                          height: cellW * 1.7,
                          background: "radial-gradient(circle,rgba(255,214,120,.7),transparent 70%)",
                        }}
                      />
                    )}
                    {acting && a.fx && !showBubble && held?.id !== r.id && (
                      <span
                        aria-hidden
                        className={`font-display bubble-pop pointer-events-none absolute -top-6 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-black shadow ${
                          dark ? "bg-amber-200 text-amber-950" : "bg-white text-[#2b2620]"
                        }`}
                      >
                        {a.fx} {a.verb}
                      </span>
                    )}
                  </>
                }
              />
            </button>
          );
        })}
        {/* the visiting companion, beside its owner's feet */}
        {compMeta && compOwner && compPct && measured && (
          <div
            className="pointer-events-none absolute"
            style={{
              left: compRp ? snapPx(compRp.x + cellW * 0.62) : snapPx((compPct.x / 100) * size.w - cellW / 2 + cellW * 0.62),
              top: compRp ? snapPx(compRp.y + anchorH * 0.92 - compCell) : snapPx((compPct.y / 100) * size.h - compCell),
              width: compCell,
              height: compCell,
              zIndex: Math.round(compPct.y) + 6,
            }}
            role="img"
            aria-label={`${compMeta.name}が遊びに来ている`}
          >
            <CompanionFigure meta={compMeta} state={compState} cell={compCell} />
          </div>
        )}
        {party.length === 0 && (
          <p
            className={`absolute left-1/2 top-[46%] z-[200] w-[82%] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl px-4 py-3 text-center text-[13px] font-bold leading-relaxed shadow ${
              dark ? "bg-black/45 text-sky-100" : "bg-white/85 text-[var(--text)]"
            }`}
          >
            {mode === "cave"
              ? `いまは誰も${caveName}に入っていないよ。探検が始まると、庭からいなくなって、ランタンの明かりと一緒にここで動き回るよ。${theme === "snow" ? "洞窟は最初から入れて、吹雪の避難所にもなるよ。" : ""}`
              : mode === "bath"
                ? "いまは誰も温泉に入っていないよ。浸かっている様子はここで見られるよ。"
                : mode === "explore"
                  ? "いまは誰も探検に出ていないよ。出かけた子は庭からいなくなって、ここで動き回るよ。"
                  : "いまは狩りに出ていないよ。出かけた様子はここで見られるよ。"}
          </p>
        )}
      </div>
      <ExpeditionFooter
        frozenNames={frozen.map((r) => CHAR[r.id]?.name ?? r.id).join("と")}
        narration={live && live.kind === mode ? (live.narration ?? "") : ""}
        lines={live && live.kind === mode ? live.lines : []}
        dark={dark}
        bottomPanel={bottomPanel}
      />
    </section>
  );
}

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
  propFx,
  variant = "house",
}: {
  world: World;
  selected: string;
  onSelect: (id: string) => void;
  onTouch: (id: string, kind: TouchKind, nearId?: string, opts?: { thrownOut?: boolean }) => void;
  // A sulk tantrum reported by the touch action (see the garden's
  // prop): only the scene holding the resident plays it.
  tantrumFx: { id: string; kind: "stomp" | "rampage"; key: number } | null;
  // A debug prop gag （風船／磁石／バケツ） to play on one resident
  // (see PropFxEvent at the garden): only the scene holding them
  // plays it.
  propFx: PropFxEvent;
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
  // canvas tent and the usual level paintings take over. On the snow
  // land the lean-to is conifer boughs under snow, not green leaves
  // over a grassland floor （せんせい「仮小屋のなか、背景が草原に
  // なってるよ」, 2026-12-14) — a snow-country painting of the same
  // shelter, same composition, so the bag spots below still land.
  const leanto = inTent && world.kaitaku.active && world.kaitaku.tentTier === 0;
  const leantoSnow = leanto && world.kaitaku.theme === "snow";
  // 雪山と温泉の土地では布テントもおうちも雪国仕様の絵（せんせい
  // 2026-12-14）。An adopted generated interior painted on an earlier
  // land is held back by the server on this land (its window still
  // shows that land's green), so the snow built-ins below are what
  // actually hang here until a remodel is painted in the snow.
  const snowLand = world.kaitaku.active && world.kaitaku.theme === "snow";
  const tentSceneLabel = leanto ? "仮小屋の中" : "テントの中";
  // おうちの段階開発: the room is named for the house's current
  // dwelling stage, and its painting never outruns that stage —
  // the 掘っ立て小屋 shows the bare futon room however furnished
  // the (future) grand house's slot has become.
  const houseStageNow = world.kaitaku.house?.stage ?? 0;
  const houseSceneLabel =
    houseStageNow >= 1 && world.kaitaku.house?.stages[houseStageNow - 1]
      ? `${world.kaitaku.house.stages[houseStageNow - 1]?.name}の中`
      : "おうちの中";
  const houseSceneEmoji = houseStageNow === 1 ? "🛖" : houseStageNow >= 3 ? "🏡" : "🏠";
  // The room's painting follows its furnishing level; an adopted
  // generated interior for this world wins over the built-in one.
  const rawFurnishLevel = inTent ? world.furnish.tent : world.furnish.house;
  const furnishCap =
    !inTent && world.kaitaku.house ? (houseStageNow <= 1 ? 0 : houseStageNow === 2 ? 2 : 3) : 3;
  const furnishLevel = Math.min(rawFurnishLevel, furnishCap);
  const adoptedInteriorUrl =
    furnishLevel === rawFurnishLevel
      ? inTent
        ? world.interiors.tentUrl
        : world.interiors.houseUrl
      : null;
  const interiorImg = leanto
    ? leantoSnow
      ? leantoInteriorSnow
      : leantoInterior
    : (adoptedInteriorUrl ??
      (snowLand
        ? inTent
          ? TENT_INTERIORS_SNOW[furnishLevel]
          : HOUSE_INTERIORS_SNOW[furnishLevel]
        : inTent
          ? TENT_INTERIORS[furnishLevel]
          : HOUSE_INTERIORS[furnishLevel]) ??
      (snowLand
        ? inTent
          ? tentInteriorSnow3
          : houseInteriorSnow3
        : inTent
          ? tentInterior
          : houseInterior));
  const loc = inTent ? "tent" : "indoor";
  const SPOTS_FOR = inTent ? TENT_INDOOR_SPOTS : INDOOR_SPOTS;
  const SPOT_KEYS_FOR = inTent ? TENT_INDOOR_SPOT_KEYS : INDOOR_SPOT_KEYS;
  // Sleeping places follow the painting on screen: an adopted
  // generated interior brings its own measured anchors (keyed by
  // this slot); otherwise the built-in table for this furnishing
  // level applies. Either way the spots describe the picture the
  // viewer is actually looking at.
  const slotKey = `${inTent ? "tent" : "house"}-${furnishLevel}`;
  const adoptedSleep = !leanto && adoptedInteriorUrl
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
  // Residents resting at home （おうちでひと休み） lie down too:
  // no strolling, same as nappers.
  const restingRef = useRef<string[]>([]);
  restingRef.current = world.resting;
  // Collapsed （気絶） residents lie where they fell: no strolling.
  const collapsedRef = useRef<string[]>([]);
  collapsedRef.current = world.collapsed.map((c) => c.id);
  // Crying （大泣き） residents sit where they are: no strolling either.
  const cryingRef = useRef<string[]>([]);
  cryingRef.current = world.crying.map((c) => c.id);
  // 氷漬け residents thawing under this roof: frozen solid where
  // they stand — no strolling, no reactions, no speech (the same
  // rule as the garden). Only せんせい's hand moves them.
  const frozenRefI = useRef<string[]>([]);
  frozenRefI.current = world.residents.filter((r) => r.frozen).map((r) => r.id);
  const isFrozenI = (id: string) => frozenRefI.current.includes(id);

  const { ref: sceneRef, size, measured, dpr, snapPx, cellScale, cellW, cellH } =
    useSceneMeasure<HTMLElement>();

  const latest = world.latestSpeech ?? undefined;
  const latestAge = latest ? Date.now() - new Date(latest.created_at).getTime() : Infinity;
  const liveEvent = latest && latestAge < 4 * 60_000 ? latest : undefined;

  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((v) => v + 1), 4200);
    return () => clearInterval(t);
  }, []);
  const bubble = useMemo(() => {
    if (!liveEvent) return null;
    const lines = liveEvent.lines.filter((l) => l.speaker !== "sensei" && indoorIdsRef.current.includes(l.speaker) && (!frozenRefI.current.includes(l.speaker) || l.text === "…。"));
    if (lines.length === 0) return null;
    return lines[tick % lines.length] ?? null;
  }, [liveEvent, tick]);

  const [touchBubble, setTouchBubble] = useState<{ id: string; text: string; key: number } | null>(null);
  const touchBubbleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchLineKeyRef = useRef(staleEventKey(touchLine));
  useEffect(() => {
    if (touchLine && touchLine.key !== touchLineKeyRef.current) {
      touchLineKeyRef.current = touchLine.key;
      if (frozenRefI.current.includes(touchLine.speaker) && touchLine.text !== "…。") return; // 氷漬けの反応は「…。」だけ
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
  // Where a resident froze mid-glide indoors (% space): they stop
  // exactly there instead of sliding on to the floor spot.
  const [frozenPin, setFrozenPin] = useState<Record<string, { x: number; y: number }>>({});
  const movingRef = useRef<Record<string, boolean>>({});
  // Sulk tantrums （大暴れ） indoors: while a rampage runs, the glide
  // driver dashes its resident at several times the stroll pace and
  // a timer keeps throwing fresh floor spots at them.
  const rampageInRef = useRef<Record<string, number>>({});
  const rampageInTimersRef = useRef<Record<string, ReturnType<typeof setInterval>>>({});
  const rampageInStopRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  // Debug prop gags indoors （風船／磁石／バケツ）: which gag is live
  // on which resident (overlays + the balloon's float class), until
  // when they are busy with it, and the timers driving it.
  const [propViewI, setPropViewI] = useState<Record<string, PropFxKind>>({});
  const propBusyIRef = useRef<Record<string, number>>({});
  const propTimersIRef = useRef<Record<string, ReturnType<typeof setTimeout>[]>>({});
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
        if (!indoorIdsRef.current.includes(id) || frozenRefI.current.includes(id) || nappingRef.current.includes(id) || restingRef.current.includes(id) || collapsedRef.current.includes(id) || cryingRef.current.includes(id) || (rampageInRef.current[id] ?? 0) > Date.now() || (propBusyIRef.current[id] ?? 0) > Date.now()) {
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
      indoor.filter((r) => r.state === "asleep" && !r.frozen).map((r) => r.id),
      world.affinities,
    ).map((id, i) => [id, i]),
  );
  // Everyone lying down in this room — afternoon nappers and
  // worn-out residents resting at home alike — in roster order:
  // the lying-down spots below are dealt by index into this list
  // so two residents never share a rug corner / sleeping bag.
  const downList = indoor
    .filter((r) => !r.frozen && (world.napping.includes(r.id) || world.resting.includes(r.id)))
    .map((r) => r.id);
  world.residents.forEach((r, idx) => {
    if (r.location !== loc) return;
    if (r.frozen) {
      // 氷漬け: pinned where they froze (or at their floor spot
      // when carried in to thaw) — beds, naps, gatherings and
      // comforting never move them.
      const pin = frozenPin[r.id];
      if (pin) {
        posMap[r.id] = pin;
        return;
      }
      const s = (SPOTS_FOR[spots[r.id] ?? ""] ?? SPOTS_FOR[inTent ? "lantern" : "living"]) as { x: number; y: number };
      posMap[r.id] = { x: s.x + ((idx * 7) % 5) - 2, y: s.y + ((idx * 3) % 4) };
      return;
    }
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
    if (world.napping.includes(r.id) || world.resting.includes(r.id)) {
      // Lying down under the roof: an afternoon nap (wet days, or
      // just a cosy room), or a worn-out resident resting at home.
      // On the rug in the house; in the tent, tucked into one of
      // the displayed painting's own sleeping bags (every other
      // bag, dealt from the shared down-list so nobody shares).
      const downIdx = Math.max(0, downList.indexOf(r.id));
      posMap[r.id] = (inTent
        ? SLEEP_SPOTS_FOR[(downIdx * 2) % Math.max(1, SLEEP_SPOTS_FOR.length)]
        : [{ x: 52, y: 90 }, { x: 62, y: 93 }, { x: 42, y: 93 }, { x: 72, y: 90 }][downIdx % 4]) as { x: number; y: number };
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
      const suffixes = (r.frozen || r.state === "asleep" || r.state === "nightowl" ? 1 : 0) + (!r.frozen && r.cold ? 1 : 0);
      tagItems.push({
        id: r.id,
        x: p.x,
        y: p.y,
        fixed: !!r.frozen || r.state === "asleep" || world.napping.includes(r.id) || world.resting.includes(r.id) || world.collapsed.some((c) => c.id === r.id) || world.crying.some((c) => c.id === r.id),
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
          sleeping: r.state === "asleep" || world.napping.includes(r.id) || world.resting.includes(r.id),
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
      // Like the shared outdoor glide: do not reconcile the room
      // again when this frame lands on the same device pixels.
      const prevRendered = renderedRef.current;
      if (Object.keys(next).some((id) => {
        const before = prevRendered[id];
        const after = next[id];
        return !before || !after || before.x !== after.x || before.y !== after.y;
      })) {
        renderedRef.current = next;
        setRendered(next);
      }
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
    if (isFrozenI(id)) return;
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
    if (isFrozenI(id)) return;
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
    if (isFrozenI(id)) return;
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
  const giftPoseKeyRef = useRef(staleEventKey(giftPoses));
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
  const tantrumKeyRefI = useRef(staleEventKey(tantrumFx));
  useEffect(() => {
    if (!tantrumFx || tantrumFx.key === tantrumKeyRefI.current) return;
    tantrumKeyRefI.current = tantrumFx.key;
    const id = tantrumFx.id;
    if (!indoorIdsRef.current.includes(id) || isFrozenI(id)) return;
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
      if (heldRef.current?.id === id || isFrozenI(id) || collapsedRef.current.includes(id) || nappingRef.current.includes(id) || restingRef.current.includes(id)) return;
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

  // Debug prop gags indoors, same contract as the garden: the
  // balloon floats its passenger up (the .prop-float class) and the
  // room's air current drifts them to another floor spot; the
  // magnet pins them shaking in place; the bucket sends them
  // bumbling blind from spot to spot. Grabbing them (onDown) is the
  // garden's early end — indoors the gag simply plays out.
  const clearPropTimersI = (id: string) => {
    for (const t of propTimersIRef.current[id] ?? []) {
      clearTimeout(t);
      clearInterval(t as ReturnType<typeof setInterval>);
    }
    delete propTimersIRef.current[id];
  };
  const endPropFxI = (id: string) => {
    clearPropTimersI(id);
    delete propBusyIRef.current[id];
    setPropViewI((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };
  const propKeyRefI = useRef(staleEventKey(propFx));
  useEffect(() => {
    if (!propFx || propFx.key === propKeyRefI.current) return;
    propKeyRefI.current = propFx.key;
    const { id, kind } = propFx;
    if (!indoorIdsRef.current.includes(id) || isFrozenI(id)) return;
    endPropFxI(id);
    const timers: ReturnType<typeof setTimeout>[] = [];
    propTimersIRef.current[id] = timers;
    const later = (fn: () => void, ms: number) => {
      timers.push(setTimeout(fn, ms));
    };
    const randomSpot = () => {
      if (isFrozenI(id)) return;
      const options = SPOT_KEYS_FOR.filter((k) => k !== spotsRef.current[id]);
      const key = options[Math.floor(Math.random() * options.length)];
      if (key) setSpots((prev) => ({ ...prev, [id]: key }));
    };
    if (kind === "balloon") {
      propBusyIRef.current[id] = Date.now() + 11000;
      setPropViewI((prev) => ({ ...prev, [id]: "balloon" as PropFxKind }));
      flashFx(id, "surprised", false, 1600);
      later(randomSpot, 1400);
      later(() => {
        endPropFxI(id);
        dustFx(id);
      }, 11000);
    } else if (kind === "magnet") {
      propBusyIRef.current[id] = Date.now() + 9000;
      setPropViewI((prev) => ({ ...prev, [id]: "magnet" as PropFxKind }));
      flashFx(id, "surprised", false, 900);
      const struggle = setInterval(() => {
        flashFx(id, "surprised", false, 520);
      }, 1350);
      timers.push(struggle as unknown as ReturnType<typeof setTimeout>);
      later(() => {
        endPropFxI(id);
        flashFx(id, "happy", true, 900);
      }, 9000);
    } else {
      propBusyIRef.current[id] = Date.now() + 12000;
      setPropViewI((prev) => ({ ...prev, [id]: "bucket" as PropFxKind }));
      flashFx(id, "surprised", false, 900);
      const bumble = setInterval(() => {
        if (heldRef.current?.id === id || isFrozenI(id) || collapsedRef.current.includes(id)) return;
        if (Math.random() < 0.3) {
          dustFx(id);
          return;
        }
        randomSpot();
      }, 1500);
      timers.push(bumble as unknown as ReturnType<typeof setTimeout>);
      later(() => {
        endPropFxI(id);
        dustFx(id);
      }, 12000);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propFx]);
  useEffect(
    () => () => {
      Object.keys(propTimersIRef.current).forEach((id) => clearPropTimersI(id));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // 氷漬け transition indoors: the moment a resident freezes, a
  // glide stops exactly where they stand (pinned in % space),
  // touch FX / tantrums / prop gags / dizziness end, and a
  // resident carried in to thaw is settled at the living spot
  // once (never yanked back after せんせい repositions them).
  const frozenSigI = world.residents
    .filter((r) => r.frozen && r.location === loc)
    .map((r) => `${r.id}:${r.frozen?.spot}:${r.frozen?.untilMs}`)
    .join("|");
  const prevFrozenIRef = useRef<string[]>([]);
  const thawSeenIRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const here = worldRefI.current.residents.filter((r) => r.frozen && r.location === loc);
    const nowIds = here.map((r) => r.id);
    const newly = nowIds.filter((id) => !prevFrozenIRef.current.includes(id));
    const thawed = prevFrozenIRef.current.filter((id) => !nowIds.includes(id));
    prevFrozenIRef.current = nowIds;
    if (thawed.length > 0) {
      setFrozenPin((prev) => {
        const next = { ...prev };
        for (const id of thawed) delete next[id];
        return next;
      });
    }
    for (const r of here) {
      const key = `${r.id}:${r.frozen?.spot}:${r.frozen?.untilMs}`;
      if ((r.frozen?.spot === "house" || r.frozen?.spot === "tent") && !thawSeenIRef.current.has(key)) {
        thawSeenIRef.current.add(key);
        setSpots((prev) => ({ ...prev, [r.id]: inTent ? "lantern" : "living" }));
        setFrozenPin((prev) => {
          if (!(r.id in prev)) return prev;
          const next = { ...prev };
          delete next[r.id];
          return next;
        });
      }
    }
    for (const id of newly) {
      delete animRef.current[id];
      delete fallNextRef.current[id];
      dizzyUntilRef.current[id] = 0;
      if ((rampageInRef.current[id] ?? 0) > Date.now()) {
        delete rampageInRef.current[id];
        if (rampageInTimersRef.current[id]) clearInterval(rampageInTimersRef.current[id]);
        if (rampageInStopRef.current[id]) clearTimeout(rampageInStopRef.current[id]);
        delete rampageInTimersRef.current[id];
        delete rampageInStopRef.current[id];
      }
      endPropFxI(id);
      setFx((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setMoving((prev) => (prev[id] ? { ...prev, [id]: false } : prev));
      const rp = renderedRef.current[id];
      const thawingHere = here.find((r) => r.id === id)?.frozen?.spot === "house" || here.find((r) => r.id === id)?.frozen?.spot === "tent";
      if (rp && !thawingHere && size.w > 0 && heldRef.current?.id !== id) {
        setFrozenPin((prev) => ({
          ...prev,
          [id]: {
            x: ((rp.x + cellW / 2) / Math.max(size.w, 1)) * 100,
            y: ((rp.y + anchorH * 0.92) / Math.max(size.h, 1)) * 100,
          },
        }));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frozenSigI]);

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
    if (!sleeping && !isFrozenI(id)) {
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
      const x = snapPx(p.x - g.grabDX);
      const y = snapPx(p.y - g.grabDY);
      setHeld((prev) => prev?.id === id && prev.x === x && prev.y === y ? prev : { id, x, y });
      if (Math.abs(dx) > 1) {
        const dir = dx < 0 ? -1 : 1;
        setFacing((f) => (f[id] ?? 1) === dir ? f : { ...f, [id]: dir });
      }
      if (g.swing > 100 && !dizzyNowI(id) && !isFrozenI(id)) {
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
        !isFrozenI(id) &&
        (rNow?.state === "asleep" || worldRefI.current.napping.includes(id) || (worldRefI.current.resting ?? []).includes(id));
      setHeld({ id, x: snapPx(p.x - g.grabDX), y: snapPx(p.y - g.grabDY) });
      if (!g.liftCalled) {
        g.liftCalled = true;
        if (!isFrozenI(id)) onTouch(id, "lift");
      }
      g.lastX = p.x;
      g.lastY = p.y;
      g.lastMoveT = now;
      return;
    }

    if (isFrozenI(id)) {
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
        const hard = speed > 0.9 && !isFrozenI(id);
        if (isFrozenI(id)) {
          setFrozenPin((prev) => {
            if (!(id in prev)) return prev;
            const next = { ...prev };
            delete next[id];
            return next;
          });
        }
        setEjectedIds((prev) => [...prev.filter((x) => x !== id), id]);
        setTimeout(() => {
          setEjectedIds((prev) => prev.filter((x) => x !== id));
        }, 9000);
        if (isFrozenI(id)) {
          onTouch(id, "landGentle", undefined, { thrownOut: true });
        } else if (g.swingWoke) {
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
      if (isFrozenI(id)) {
        setFrozenPin((prev) => {
          if (!(id in prev)) return prev;
          const next = { ...prev };
          delete next[id];
          return next;
        });
        const dropFrozen = ((spot.y - feetPct.y) / 100) * size.h;
        if (dropFrozen > cellH * 0.45) armFall(id, () => {});
        return;
      }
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

    if (g.hugged || isFrozenI(id)) return;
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
    <section ref={sceneRef} aria-label={inTent ? tentSceneLabel : houseSceneLabel} className="relative isolate overflow-hidden rounded-3xl border border-[var(--border)] shadow-sm" style={{ aspectRatio: "3 / 2", background: inTent ? "#8a7a52" : "#b98d5f" }}>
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
        const frozenNow = !!r.frozen;
        const sleeping = r.state === "asleep" && !frozenNow;
        const nappingNow = !frozenNow && (world.napping.includes(r.id) || world.resting.includes(r.id));
        const resting = sleeping || nappingNow;
        const downNow = world.collapsed.some((cc) => cc.id === r.id);
        const cryingNow = frozenNow ? undefined : world.crying.find((c) => c.id === r.id);
        const pos = posMap[r.id] ?? { x: 50, y: 80 };
        const fxS = frozenNow ? undefined : fx[r.id];
        const propVI = frozenNow ? undefined : propViewI[r.id];
        const isHeldNow = held?.id === r.id;
        const touchB = touchBubble?.id === r.id && (!frozenNow || touchBubble.text === "…。") ? touchBubble : null;
        const isBubble = !!touchB || (bubble?.speaker === r.id && (!frozenNow || bubble.text === "…。")) || (!frozenNow && !!cryingNow);
        const bubbleText = touchB ? touchB.text : cryingNow ? cryingNow.line : bubble?.text;
        const isMoving = !resting && !frozenNow && !!moving[r.id];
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
          fxPose: isHeldNow && !resting && !frozenNow ? "held" : fxS?.pose,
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
            aria-label={`${c.full}（${faceOf(r)}・${inTent ? tentSceneLabel : houseSceneLabel}）`}
            aria-pressed={selected === r.id}
            onClick={() => onSelect(r.id)}
            onPointerDown={onDown(r.id, resting)}
            onPointerMove={onMove(r.id)}
            onPointerUp={onUp(r.id, resting)}
            onPointerCancel={onUp(r.id, resting)}
            className={`absolute z-10 touch-none select-none outline-none ${isHeldNow ? "cursor-grabbing" : ""} ${measured ? "" : "w-[9.5%]"}`}
            style={{ ...placedStyle, zIndex: isHeldNow ? 90 : Math.round(pos.y) + (isBubble ? 60 : 0) }}
          >
            <ResidentFigure
              r={r}
              world={world}
              state={dState}
              speedScale={dState === "runR" || dState === "runL" ? 1.6 : 1}
              cellW={cellW}
              cellH={cellH}
              cellScale={cellScale}
              dpr={dpr}
              bubbleText={bubblesVisible && isBubble && bubbleText && (touchB || !resting) ? bubbleText : null}
              bubbleKey={touchB ? `t-${touchB.key}` : `${liveEvent?.id}-${bubbleText}`}
              bubblesVisible={bubblesVisible}
              resting={resting}
              sleeping={sleeping}
              downNow={downNow}
              cryingNow={!!cryingNow}
              fxS={fxS}
              propV={propVI}
              showEquipment={false}
              showWearing={false}
              tagRow={tagRowMap[r.id] ?? 0}
            />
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
          : moving[owner.id] && !owner.frozen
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
            <CompanionFigure meta={meta} state={compState} cell={compCell} />
          </div>
        );
      })()}

      <div className="absolute bottom-2 left-2 rounded-full bg-black/35 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
        {inTent ? (leanto ? `${leantoSnow ? "🛖" : "🌿"} 仮小屋の中` : "⛺ テントの中") : `${houseSceneEmoji} ${houseSceneLabel}`}
        {night ? " ・ 🌙 夜" : phase === "evening" ? " ・ 🌇 夕方" : phase === "morning" ? " ・ 🌅 朝" : " ・ ☀️ 昼"}
        {isBlizzard(world) ? (inTent ? " ・ 外は🌨️吹雪" : " ・ 窓の外は🌨️吹雪") : world.weather === "rain" ? (inTent ? " ・ 外は☔雨" : " ・ 窓の外は☔雨") : world.weather === "snow" ? (inTent ? " ・ 外は❄雪" : " ・ 窓の外は❄雪") : ""}
        {` ・ ${indoor.length}人いる`}
      </div>
    </section>
  );
}

// The scenes animate themselves (own timers / rAF); they only need to
// re-render from the App when one of their props actually changes.
const MemoGarden = memo(Garden);
const MemoIndoorScene = memo(IndoorScene);
const MemoExpeditionScene = memo(ExpeditionScene);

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

// Shown under a paged list while its next entries are being fetched
// (or when that fetch failed, with a retry).
function PagingStatus({ error, onRetry, what }: { error: boolean; onRetry: () => void; what: string }) {
  return error ? (
    <p className="mt-2 px-1 text-[12px] text-[var(--dim)]" role="alert">
      {what}を読み込めなかった…
      <button type="button" onClick={onRetry} className="ml-1 font-bold underline">
        もう一度
      </button>
    </p>
  ) : (
    <p className="mt-2 px-1 text-[12px] text-[var(--dim)]" role="status">
      {what}を読み込み中…
    </p>
  );
}

const MemoryCard = memo(function MemoryCard({
  m,
  onDelete,
  landHistory,
  currentCycle,
  currentTheme,
}: {
  m: Memory;
  onDelete?: (id: number) => void;
  // Which theme each past land had, so an indoor moment filed on the
  // snow land falls back to the snow-country interior paintings
  // instead of the green ones.
  landHistory: { cycle: number; theme: string }[];
  currentCycle: number;
  currentTheme: string;
}) {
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
  // The land this moment was filed on (snapshot stages are global
  // ids: land * 100 + stage; a snapshot without a stage is read as
  // the current land) and its theme, for the indoor fallback below.
  const snapCycle = snap.stage != null ? Math.floor(snap.stage / 100) : currentCycle;
  const snapTheme =
    snapCycle === currentCycle
      ? currentTheme
      : (landHistory.find((h) => h.cycle === snapCycle)?.theme ?? "forest");
  const snapSnow = snapTheme === "snow";
  // The furnishing level the snapshot names, when it names one —
  // the fallback painting is that level's room, not always the
  // finished one.
  const snapLevel = (() => {
    const lv = snap.slot ? Number(snap.slot.split("-")[1]) : NaN;
    return Number.isInteger(lv) && lv >= 0 && lv <= 3 ? lv : 3;
  })();
  const bg: string | undefined =
    snap.bgUrl ??
    (snap.location === "indoor"
      ? snapSnow
        ? HOUSE_INTERIORS_SNOW[snapLevel]
        : HOUSE_INTERIORS[snapLevel]
      : snap.location === "tent"
        ? snapSnow
          ? TENT_INTERIORS_SNOW[snapLevel]
          : TENT_INTERIORS[snapLevel]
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
        {snap.imageUrl && (
          <img src={snap.imageUrl} alt={m.title} className="absolute inset-0 h-full w-full object-cover" />
        )}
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

// A painting URL → base64 JPEG (at most 768px wide) for the server's
// vision passes (verify / remeasure). Rejects when the image fails to
// load; resolves "" when the canvas cannot encode. One copy shared by
// the stage / interior verify drivers and the anchor remeasure.
async function paintingToJpegBase64(url: string): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    // A load that neither succeeds nor errors (a stalled blob
    // fetch) must not latch the painting driver forever: time out
    // and let the driver's retry cycle come back for it.
    const timer = setTimeout(() => reject(new Error("painting load timed out")), 30000);
    im.onload = () => { clearTimeout(timer); resolve(im); };
    im.onerror = () => { clearTimeout(timer); reject(new Error("painting load failed")); };
    im.src = url;
  });
  const scale = Math.min(1, 768 / Math.max(1, img.naturalWidth));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const cx = canvas.getContext("2d");
  if (!cx) return "";
  cx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85).split(",")[1] ?? "";
}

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
  // Map-judgement overlay (debug): draws the garden layout's anchors,
  // water keep-out and placement spots over the painting. Display-only
  // and device-local like the bubbles preference; the toggle lives in
  // the debug panel, the state lives here so the overlay survives
  // closing the panel.
  const [mapDebug, setMapDebug] = useState<boolean>(() => {
    try {
      return localStorage.getItem("hakoniwa-mapdebug") === "on";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("hakoniwa-mapdebug", mapDebug ? "on" : "off");
    } catch {
      /* storage unavailable: the toggle still works for this session */
    }
  }, [mapDebug]);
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
  const [view, setView] = useState<"garden" | "indoor" | "tent" | "expedition">("garden");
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
  // The clock every action sends, read at CALL time: a value captured
  // at the last render went stale in a tab left open (no refetch on
  // focus, none while hidden), so the first tap after coming back sent
  // yesterday's date / the previous hour and the server ran its tick —
  // and saved its phase decisions — on the wrong clock. The virtual
  // (fast-forward) clock is read through a ref for the same reason.
  const virtualRef = useRef(virtual);
  virtualRef.current = virtual;
  const argsRef = useMemo(
    () => ({
      get current() {
        const v = virtualRef.current;
        return v ? { localHour: v.getHours(), localDate: fmtDate(v) } : nowArgs();
      },
    }),
    [],
  );

  // 初回ロード: until the first finished (non-pending) world has
  // arrived, getWorld is asked patiently — the server then waits for
  // the tick in flight instead of answering with the last finished
  // world after 1.2 s, so the garden's first paint is the settled
  // one instead of a stale world that is replaced once or twice a
  // few seconds later. Every later poll keeps the quick answer.
  const worldSettledRef = useRef(false);
  const world = useQuery({
    queryKey: ["world", effArgs.localHour, effArgs.localDate],
    queryFn: async () => {
      const res = await api.getWorld({ ...argsRef.current, ...(worldSettledRef.current ? {} : { patient: true }) });
      if (!res.pending) worldSettledRef.current = true;
      return res;
    },
    // pending: the server answered with the last finished world while a
    // newer tick is still generating its dialogue — look again shortly
    // instead of waiting a full minute for the new events.
    // While someone is frozen solid, look again every 10 s so the
    // thaw lands on screen when it happens instead of up to a
    // minute after the ice should already have melted.
    refetchInterval: (q) =>
      q.state.data?.pending
        ? WORLD_PENDING_REPOLL_MS
        : q.state.data?.residents.some((r) => r.frozen)
          ? 10_000
          : 60_000,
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

  // 今の場面のイラストを頼む: the same on-screen snapshot as the
  // photo, but nothing is painted in-app — the server files the
  // scene in the diary as an イラスト依頼 (kind "illustrate") and
  // もづく draws it separately, with the canon references in hand.
  const illustrate = useMutation({
    mutationFn: async () => {
      const snap = photoSceneRef.current;
      return await api.illustrateScene({
        localHour: effArgs.localHour,
        localDate: effArgs.localDate,
        localMinute: virtual ? virtual.getMinutes() : new Date().getMinutes(),
        view: snap?.view ?? "garden",
        scene: snap?.figures ?? [],
      });
    },
    onSuccess: (res) => {
      setPhotoMsg(
        res.already
          ? "🎨 その場面はさっき頼んだばかりだよ（記録にあるよ）"
          : `🎨 イラストを頼んだよ！場面を記録に残したから、もづくが正本つきで描くね：「${res.entry.title}」`,
      );
      invalidate();
    },
    onError: () => setPhotoMsg("イラストを頼めなかった…もう一度試してみてね。"),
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
  // 行き先のテーマ: chosen at every departure （森の土地 / 海辺の入江 / 砂漠とオアシスの土地 / 雪山と温泉の土地）.
  const [departTheme, setDepartTheme] = useState<LandThemeKey>("forest");
  const depart = useMutation({
    mutationFn: async (theme: LandThemeKey) => await api.startKaitaku({ confirm: true, theme, ...argsRef.current }),
    onSuccess: (res) => {
      setDepartConfirm(false);
      setDepartMsg(
        res.departing
          ? res.theme === "seaside"
            ? "旅立ちの支度をはじめたよ。海辺の入江の絵ができあがったら、みんなで出発するね。それまでは今の土地でいつも通り暮らせるよ。"
            : res.theme === "desert"
              ? "旅立ちの支度をはじめたよ。砂漠とオアシスの土地の絵ができあがったら、みんなで出発するね。それまでは今の土地でいつも通り暮らせるよ。"
              : res.theme === "snow"
                ? "旅立ちの支度をはじめたよ。雪山と温泉の土地の絵ができあがったら、みんなで出発するね。それまでは今の土地でいつも通り暮らせるよ。"
              : "旅立ちの支度をはじめたよ。新しい土地の絵ができあがったら、みんなで出発するね。それまでは今の場所でいつも通り暮らせるよ。"
          : res.started
            ? res.theme === "seaside"
              ? "海辺の入江に着いたよ！開拓1日目のはじまり。最後の工事は灯台だよ。前の土地はアルバムの「前の庭」から見返せるよ。"
              : res.theme === "desert"
                ? "砂漠とオアシスの土地に着いたよ！開拓1日目のはじまり。最後の工事は星の塔だよ。前の土地はアルバムの「前の庭」から見返せるよ。"
                : res.theme === "snow"
                  ? "雪山と温泉の土地に着いたよ！開拓1日目のはじまり。最後の工事はオーロラの塔だよ。前の土地はアルバムの「前の庭」から見返せるよ。"
                : "新しい土地に着いたよ！開拓1日目のはじまり。前の庭はアルバムの「前の庭」から見返せるよ。"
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

  // みんなの投票: hold the residents' design vote right now instead of
  // waiting for completion — the tally stays on the panel afterwards.
  const voteDesign = useMutation({
    mutationFn: async () => await api.voteBuildDesign({ ...argsRef.current }),
    onSuccess: () => invalidate(),
    onError: () => setPhotoMsg("投票がうまくいかなかった…もう一度試してみてね。"),
  });

  // 暮らしの工事: adopt one of the residents' proposals on a
  // completed land; it becomes the current work.
  const adoptLife = useMutation({
    mutationFn: async (index: number) => await api.adoptLifeProposal({ index, ...argsRef.current }),
    onSuccess: () => invalidate(),
    onError: () => setPhotoMsg("工事の提案を選べなかった…もう一度試してみてね。"),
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

  // 背景の描き直し: queue a repaint of the current stage's painting.
  // The server keeps the current painting on screen until the new
  // candidate is generated, verified, adopted and anchor-measured
  // (the painting driver below runs that cycle off bgPending, like
  // every other painting job); a failed repaint leaves it untouched.
  const [redrawNote, setRedrawNote] = useState("");
  const [redrawMsg, setRedrawMsg] = useState("");
  const redrawPainting = useMutation({
    mutationFn: async (note: string) => await api.requestStageRepaint({ note: note || undefined }),
    onSuccess: (res) => {
      setRedrawMsg(
        res.status === "queued"
          ? "描き直しをはじめたよ。新しい絵ができて、検品と位置合わせが終わるまでは今の絵のままだよ。"
          : res.status === "already"
            ? "もう描き直しているよ。終わるまで今の絵のままで待っててね。"
            : "いま別の絵を描いている最中だから、終わってからもう一度押してね。",
      );
      if (res.status === "queued") setRedrawNote("");
      invalidate();
    },
    onError: () => setRedrawMsg("描き直しをはじめられなかった…もう一度試してみてね。"),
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
  // The latest debug prop gag （風船／磁石／バケツ）: the scene
  // holding that resident plays it (float away / stuck fast / blind
  // bumble), exactly like the tantrum hand-off.
  const [propFx, setPropFx] = useState<PropFxEvent>(null);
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

  // Held-over-the-fire spans: the Garden reports them as the held
  // resident crosses the bonfire anchor; the server heats the body
  // and settles the sulk streak from the opening instant. The
  // opening settlement's cry comes back in the response and is
  // shown as a touch bubble, like any touch reaction line.
  const fireHold = useMutation({
    mutationFn: async (v: { id: string; over: boolean }) =>
      await api.reportFireHold({
        characterId: v.id as ResidentId,
        over: v.over,
        ...argsRef.current,
      }),
    onSuccess: (res, v) => {
      if (v.over && res.line) {
        setTouchLine({ speaker: v.id, text: res.line, key: Date.now() });
      }
      invalidate();
    },
    onError: () => {
      /* a lost report only loses the heat for that span */
    },
  });
  const fireHoldMutate = fireHold.mutate;
  const handleFireHold = useCallback(
    (id: string, over: boolean) => fireHoldMutate({ id, over }),
    [fireHoldMutate],
  );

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

  // おうちボタン: ONE resident goes home per press, from the button
  // inside that resident's character page （みんなじゃなくて
  // 一人ずつ） — an awake resident walks in themselves, a sleeper or
  // a collapsed one is carried home still asleep (by a friend, who
  // only helps and keeps their own place, or by せんせい when
  // nobody is up). The server claims the move in state; the Garden
  // stages the getting there from the response, so where everyone
  // was when the button was pressed travels with the mutation (the
  // carrier may need to emerge from a door).
  const [homeFx, setHomeFx] = useState<HomeFxEvent>(null);
  const [homeMsg, setHomeMsg] = useState("");
  useEffect(() => {
    if (!homeMsg) return;
    const t = setTimeout(() => setHomeMsg(""), 12000);
    return () => clearTimeout(t);
  }, [homeMsg]);
  const goHome = useMutation({
    mutationFn: async (vars: { id: ResidentId; fromLoc: Record<string, string> }) => ({
      res: await api.goHome({ characterId: vars.id, ...argsRef.current }),
      fromLoc: vars.fromLoc,
    }),
    onSuccess: ({ res, fromLoc }) => {
      setHomeMsg(res.message);
      if (res.dest && (res.walked.length > 0 || res.carried.length > 0)) {
        setHomeFx({
          key: Date.now(),
          dest: res.dest,
          walked: res.walked,
          carried: res.carried,
          fromLoc,
        });
      }
      invalidate();
    },
    onError: () => setHomeMsg("おうちへの合図が届かなかった…もう一度押してみてね。"),
  });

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
  //
  // The stage and interior drivers each keep their OWN retry counter:
  // a shared one let an interior retry re-run the stage effect, whose
  // cleanup cancelled an in-flight stage cycle and left it latched.
  //
  // These drivers (and the anchor remeasure below) call owner-only
  // actions, so they stay quiet for a viewer known not to be the owner;
  // a viewer with no context (public link) still gets a harmless
  // "none" / "skipped" answer from the server.
  const viewerNotOwner = spaceViewer !== null && spaceViewer.you.owner === false;
  const [paintRetryStage, setPaintRetryStage] = useState(0);
  const [paintRetrySlot, setPaintRetrySlot] = useState(0);
  const paintingStageRef = useRef<number | null>(null);
  const paintingStageRetriesRef = useRef<{ stage: number; count: number }>({ stage: -1, count: 0 });
  useEffect(() => {
    const pending = data?.build.bgPending ?? null;
    if (viewerNotOwner || pending == null || paintingStageRef.current === pending) return;
    paintingStageRef.current = pending;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      const verifyCandidate = async (url: string, stage: number, key: string | undefined): Promise<string> => {
        const dataBase64 = await paintingToJpegBase64(url);
        if (!dataBase64) return "none";
        const ver = await api.verifyStagePainting({ stage, key, image: { dataBase64, mimeType: "image/jpeg" } });
        return ver.status;
      };
      let resolved = false;
      // Whether this cycle changed anything worth re-reading the
      // world for. A cycle the server answers with "none" straight
      // away (a cooldown, a painting another tab already settled)
      // changed nothing: refetching the world after it only doubled
      // the page's first load.
      let touched = false;
      try {
        for (let round = 0; round < 2; round++) {
          const gen = await api.generateStagePainting({});
          if (cancelled) return;
          if (gen.status !== "candidate" || !gen.url || gen.stage == null) break;
          touched = true;
          const status = await verifyCandidate(gen.url, gen.stage, gen.key ?? undefined);
          if (cancelled) return;
          if (status === "adopted") {
            resolved = true;
            break;
          }
          // A "failed" verdict on a stage a transition is waiting on
          // （移行ゲート） is not the end: the server keeps the job
          // pending behind a cooldown, so leave this unresolved and
          // let the retry below come back for it. (For an ordinary
          // stage the server clears the pending slot on failure, and
          // the re-run then simply finds nothing to do.)
          if (status !== "rejected") break;
        }
      } catch {
        // Best effort: the built-in painting stays; the retry
        // scheduled below re-runs the cycle while the stage is
        // still pending.
        touched = true; // unknown outcome: re-read to be safe
      } finally {
        if (!cancelled) {
          if (touched) invalidate();
          if (!resolved) {
            const retries = paintingStageRetriesRef.current.stage === pending ? paintingStageRetriesRef.current.count : 0;
            if (retries < 40) {
              paintingStageRetriesRef.current = { stage: pending, count: retries + 1 };
              // Quick retries at first; a gate-critical painting
              // that gave up sits out a server cooldown of a few
              // minutes, so later retries space themselves out.
              const delay = retries < 5 ? 20000 + retries * 20000 : 180000;
              retryTimer = setTimeout(() => {
                if (paintingStageRef.current === pending) paintingStageRef.current = null;
                setPaintRetryStage((n) => n + 1);
              }, delay);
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
      // Unlatch on cleanup: if this effect is torn down mid-cycle
      // (the viewer context arriving, a dependency flip) the ref
      // otherwise stays latched on this stage and the re-run
      // returns early, leaving the painting pending forever
      // while the page stays open.
      if (paintingStageRef.current === pending) paintingStageRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.build.bgPending, paintRetryStage, viewerNotOwner]);

  // Painting anchors re-derivation: when a painting has no layout
  // measured on IT (the measurement failed at adoption, or the
  // anchors belonged to a painting it replaced) or is missing the
  // farm beds it should show, the server lists it in bgMeasureGids
  // (global stage id + URL) and the farm chips / spots would sit on
  // the built-in layout instead of the picture. The list also covers
  // paintings a stage transition is waiting on （移行ゲート）: the
  // gate opens only once their anchors are measured. Measure each
  // listed painting once per painting URL per page session (the
  // server caps attempts too).
  // A `recovery` entry is the slow automatic retry for a painting
  // whose attempt budget is spent but whose anchors are still
  // unbound: the server lists it only once its cooldown (30 min)
  // has passed, so the latch keys it by the recovery attempt count
  // — each newly due attempt fires once, and the server re-checks
  // due-ness (and books the attempt) before measuring anyway.
  const remeasuredRef = useRef<Set<string>>(new Set());
  const measureTargets = data?.build.bgMeasureGids ?? [];
  const measureLatchKey = (t: { gid: number; url: string; recovery: boolean; recoveryTry: number }): string =>
    t.recovery ? `${t.gid}|${t.url}|rec${t.recoveryTry}` : `${t.gid}|${t.url}`;
  const measureKey = measureTargets.map((t) => measureLatchKey(t)).join(",");
  useEffect(() => {
    if (viewerNotOwner || measureTargets.length === 0) return;
    const todo = measureTargets.filter((t) => !remeasuredRef.current.has(measureLatchKey(t)));
    if (todo.length === 0) return;
    for (const t of todo) remeasuredRef.current.add(measureLatchKey(t));
    let cancelled = false;
    (async () => {
      let any = false;
      for (const t of todo) {
        try {
          const dataBase64 = await paintingToJpegBase64(t.url);
          if (!dataBase64 || cancelled) continue;
          const res = await api.remeasureStageAnchors({
            stage: t.gid,
            url: t.url,
            image: { dataBase64, mimeType: "image/jpeg" },
            ...(t.recovery ? { recovery: true, localDate: argsRef.current.localDate } : {}),
          });
          if (res.status === "measured") any = true;
        } catch {
          // Best effort: the built-in layout stays until the next load.
        }
      }
      if (!cancelled && any) invalidate();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measureKey, viewerNotOwner]);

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
    if (viewerNotOwner || pending == null || paintingSlotRef.current === pending) return;
    paintingSlotRef.current = pending;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      const verifyCandidate = async (url: string, slot: string): Promise<string> => {
        const dataBase64 = await paintingToJpegBase64(url);
        if (!dataBase64) return "none";
        const ver = await api.verifyInteriorPainting({ slot, image: { dataBase64, mimeType: "image/jpeg" }, ...argsRef.current });
        return ver.status;
      };
      let resolved = false;
      let touched = false; // as in the stage driver: no refetch for a no-op cycle
      try {
        for (let round = 0; round < 2; round++) {
          const gen = await api.generateInteriorPainting({});
          if (cancelled) return;
          if (gen.status !== "candidate" || !gen.url || gen.slot == null) break;
          touched = true;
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
        touched = true; // unknown outcome: re-read to be safe
      } finally {
        if (!cancelled) {
          if (touched) invalidate();
          if (!resolved) {
            const retries = paintingSlotRetriesRef.current.slot === pending ? paintingSlotRetriesRef.current.count : 0;
            if (retries < 5) {
              paintingSlotRetriesRef.current = { slot: pending, count: retries + 1 };
              retryTimer = setTimeout(() => {
                if (paintingSlotRef.current === pending) paintingSlotRef.current = null;
                setPaintRetrySlot((n) => n + 1);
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
      // Same unlatch as the stage driver above.
      if (paintingSlotRef.current === pending) paintingSlotRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.interiors.pendingSlot, paintRetrySlot, viewerNotOwner]);
  // Stable across renders while the residents list is unchanged, so it
  // doesn't defeat the Garden's memo.
  const residentsForHidden = data?.residents;
  // 探検に出ている子は庭にいない: the away party (expedition work
  // crew / live expedition event) is hidden from the garden and
  // counted as 探検中, not as 庭. The Garden re-derives the same set
  // on its own tick so the return is not gated on a refetch.
  const awayNow = data ? expeditionAway(data) : NOBODY_AWAY;
  // 「探検に2人」 / 「洞窟に避難1人」 — who is out of the garden, by why.
  const awayExploring = awayNow.ids.length - awayNow.sheltering.length;
  const awayCountText = [
    awayExploring > 0 ? `探検に${awayExploring}人` : "",
    awayNow.sheltering.length > 0 ? `洞窟に避難${awayNow.sheltering.length}人` : "",
  ].filter(Boolean).join("・");
  const awayKey = awayNow.ids.join(",");
  const gardenHiddenIds = useMemo(
    () => [
      ...(residentsForHidden ?? []).filter((r) => r.location !== "outdoor").map((r) => r.id),
      ...(awayKey ? awayKey.split(",") : []),
    ],
    [residentsForHidden, awayKey],
  );
  const selGifts = data?.gifts.filter((g) => g.characterId === selected) ?? [];
  const selAff = (data?.affinities ?? []).filter((a) => a.a === selected || a.b === selected);

  // Diary paging （記録）: getWorld sends the first page in full plus
  // the id + kind of the whole newest-40 window (logIndex), so the
  // filter, the counts and the "more" button work on the same 40 as
  // before. Entries past the first page are fetched with getLogEntries
  // only while they are shown, and re-fetched with every world refresh
  // (the key carries dataUpdatedAt) so they stay as fresh as the rest.
  const filteredIndex = useMemo(() => {
    if (!data) return [];
    const f = FILTERS.find((x) => x.key === filter);
    if (!f || !f.kinds) return data.logIndex;
    return data.logIndex.filter((e) => f.kinds?.includes(e.kind));
  }, [data, filter]);
  const headLog = useMemo(() => new Map((data?.log ?? []).map((e) => [e.id, e] as const)), [data]);
  const missingLogIds = useMemo(
    () => filteredIndex.slice(0, logShown).map((e) => e.id).filter((id) => !headLog.has(id)),
    [filteredIndex, logShown, headLog],
  );
  const extraLog = useQuery({
    queryKey: ["logEntries", missingLogIds.join(","), world.dataUpdatedAt],
    queryFn: () => api.getLogEntries({ ids: missingLogIds }),
    enabled: missingLogIds.length > 0,
    placeholderData: keepPreviousData,
  });
  const shownLog = useMemo(() => {
    const extra = new Map((extraLog.data?.entries ?? []).map((e) => [e.id, e] as const));
    return filteredIndex
      .slice(0, logShown)
      .map((x) => headLog.get(x.id) ?? extra.get(x.id))
      .filter((e): e is LogEntry => !!e);
  }, [filteredIndex, logShown, headLog, extraLog.data]);
  const logLoading = shownLog.length < Math.min(logShown, filteredIndex.length);

  // Album paging （思い出アルバム）: the same shape — the first page of
  // cards in full, every card id in order, the rest via getAlbumCards.
  const albumIds = data?.albumIds;
  const headAlbum = useMemo(() => new Map((data?.memories ?? []).map((m) => [m.id, m] as const)), [data]);
  const missingAlbumIds = useMemo(
    () => (albumIds ?? []).slice(0, albumShown).filter((id) => !headAlbum.has(id)),
    [albumIds, albumShown, headAlbum],
  );
  const extraAlbum = useQuery({
    queryKey: ["albumCards", missingAlbumIds.join(","), world.dataUpdatedAt],
    queryFn: () => api.getAlbumCards({ ids: missingAlbumIds }),
    enabled: missingAlbumIds.length > 0,
    placeholderData: keepPreviousData,
  });
  const shownAlbum = useMemo(() => {
    const extra = new Map((extraAlbum.data?.cards ?? []).map((m) => [m.id, m] as const));
    return (albumIds ?? [])
      .slice(0, albumShown)
      .map((id) => headAlbum.get(id) ?? extra.get(id))
      .filter((m): m is Memory => !!m);
  }, [albumIds, albumShown, headAlbum, extraAlbum.data]);
  const albumLoading = shownAlbum.length < Math.min(albumShown, albumIds?.length ?? 0);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto max-w-3xl px-3 pb-10 pt-3 sm:px-4">
        <header className="mb-3 flex flex-wrap items-end justify-between gap-2 px-1">
          <div className="shrink-0">
            <h1 className="font-display whitespace-nowrap text-2xl font-black leading-tight">なれはての箱庭</h1>
            <p className="text-[13px] text-[var(--dim)]">5人のちびたちの、小さな暮らしをのぞく場所。</p>
            {data && (
              <p className="mt-0.5 text-[12px] font-bold text-[var(--dim)]">
                <span aria-hidden>{data.garden.season === "spring" ? "🌸" : data.garden.season === "summer" ? "🌻" : data.garden.season === "autumn" ? "🍂" : "❄️"}</span>{" "}
                庭の暦：{data.garden.month}月{data.garden.day}日・{data.garden.seasonLabel}
              </p>
            )}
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
                className={`font-display rounded-full border px-3 py-1.5 text-[13px] font-bold shadow-sm ${debugOpen || data?.overrides.weather || data?.overrides.phase || data?.overrides.blizzard || virtual ? "border-amber-600 bg-amber-400 text-amber-950" : "border-[var(--border)] bg-[var(--surface)]"}`}
              >
                🛠 デバッグ
              </button>
            )}
          </div>
        </header>

        {(debugOpen || data?.overrides.weather || data?.overrides.phase || data?.overrides.blizzard || virtual) && (
          <div role="status" className="mb-3 rounded-xl border-2 border-dashed border-amber-500 bg-amber-100 px-3 py-1.5 text-[12px] font-bold text-amber-900 dark:bg-amber-900/30 dark:text-amber-100">
            🛠 デバッグ中
            {data?.overrides.weather ? `：天気は${data.overrides.weather === "rain" ? "雨" : data.overrides.weather === "snow" ? "雪" : "晴れ"}で上書き中` : ""}
            {data?.overrides.phase ? `：時間帯は${data.overrides.phase === "night" ? "夜" : data.overrides.phase === "evening" ? "夕方" : data.overrides.phase === "morning" ? "朝" : "昼"}で上書き中` : ""}
            {data?.overrides.blizzardState === "forced" ? "：🌨️ 吹雪を有効化中" : data?.overrides.blizzardState === "natural" ? "：🌨️ 自然判定で吹雪中（止めるにはデバッグの天気で「吹雪を自動に戻す」を押してね）" : data?.overrides.blizzardState === "calmed" ? "：🌤️ 今日の吹雪は止めたよ" : ""}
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
            <div id="scene-switch" className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 px-1 scroll-mt-3" role="group" aria-label="見る場所">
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
                {data.build.unlocked.includes("bonfire") ? (data.kaitaku.active && data.kaitaku.tentTier === 0 ? `${data.kaitaku.theme === "snow" ? "🛖" : "🌿"} 仮小屋の中` : "⛺ テントの中") : "⛺ テント"}
              </button>
              <button
                type="button"
                aria-pressed={view === "indoor" && data.build.unlocked.includes("house")}
                disabled={!data.build.unlocked.includes("house")}
                onClick={() => setView("indoor")}
                aria-label={data.build.unlocked.includes("house") ? "おうちの中を見る" : "おうちはまだありません（掘っ立て小屋ができたら入れるよ）"}
                className={`font-display shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-bold shadow-sm ${view === "indoor" && data.build.unlocked.includes("house") ? "bg-[var(--accent)] text-[var(--on-accent)]" : "border border-[var(--border)] bg-[var(--surface)]"} ${!data.build.unlocked.includes("house") ? "cursor-not-allowed opacity-50" : ""}`}
              >
                {data.build.unlocked.includes("house") ? "🏠 おうちの中" : "🏠 おうち"}
              </button>
              {data.kaitaku.active && (
                <button
                  type="button"
                  aria-pressed={view === "expedition"}
                  onClick={() => setView("expedition")}
                  aria-label="探検の場面を見る（洞窟・探検先・温泉・狩り）"
                  className={`font-display shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-bold shadow-sm ${view === "expedition" ? "bg-[var(--accent)] text-[var(--on-accent)]" : "border border-[var(--border)] bg-[var(--surface)]"}`}
                >
                  ⛏️ 探検
                </button>
              )}
              <span className="min-w-0 flex-1 basis-40 text-[12px] leading-snug text-[var(--dim)]">
                {data.build.unlocked.includes("house")
                  ? `室内に${data.residents.filter((r) => r.location === "indoor").length}人・庭に${data.residents.filter((r) => r.location === "outdoor" && !awayNow.ids.includes(r.id)).length}人${awayNow.ids.length > 0 ? `・${awayCountText}` : ""}`
                  : data.build.unlocked.includes("bonfire")
                    ? `${data.kaitaku.active && data.kaitaku.tentTier === 0 ? "仮小屋" : "テント"}に${data.residents.filter((r) => r.location === "tent").length}人・庭に${data.residents.filter((r) => r.location === "outdoor" && !awayNow.ids.includes(r.id)).length}人${awayNow.ids.length > 0 ? `・${awayCountText}` : ""}`
                    : awayNow.ids.length > 0
                      ? `家はまだないよ・${awayCountText}${awayExploring > 0 ? "出ているよ" : "だよ"}`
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
              <button
                type="button"
                onClick={() => illustrate.mutate()}
                disabled={illustrate.isPending}
                aria-label="今の場面のイラストをもづくに頼む（場面を記録に残す）"
                className="font-display shrink-0 whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[13px] font-bold shadow-sm disabled:opacity-50"
              >
                {illustrate.isPending ? "🎨 頼んでるよ…" : "🎨 イラストを頼む"}
              </button>
            </div>

            {view === "expedition" && data.kaitaku.active ? (
              <MemoExpeditionScene world={data} selected={selected} onSelect={handleSelectResident} onTouch={handleTouch} touchLine={touchLine} bubblesVisible={bubblesVisible} />
            ) : view === "indoor" && data.build.unlocked.includes("house") ? (
              <MemoIndoorScene key="house" world={data} selected={selected} onSelect={handleSelectResident} onTouch={handleTouch} onThrownOut={handleThrownOut} touchLine={touchLine} bubblesVisible={bubblesVisible} photoSceneRef={photoSceneRef} giftPoses={giftPoses} tantrumFx={tantrumFx} propFx={propFx} />
            ) : view === "tent" && data.build.unlocked.includes("bonfire") ? (
              <MemoIndoorScene key="tent" variant="tent" world={data} selected={selected} onSelect={handleSelectResident} onTouch={handleTouch} onThrownOut={handleThrownOut} touchLine={touchLine} bubblesVisible={bubblesVisible} photoSceneRef={photoSceneRef} giftPoses={giftPoses} tantrumFx={tantrumFx} propFx={propFx} />
            ) : (
              <MemoGarden world={data} selected={selected} onSelect={handleSelectResident} onTouch={handleTouch} onFireHold={handleFireHold} touchLine={touchLine} onTendFarm={handleTendFarm} farmLine={farmLine} onPickLostItem={handlePickLostItem} lostLine={lostLine} onTowerForm={handleTowerForm} onTowerCollapse={handleTowerCollapse} onBuildCheer={handleBuildCheer} onEnterTent={handleEnterTent} bubblesVisible={bubblesVisible} showMapDebug={mapDebug} hiddenIds={gardenHiddenIds} photoSceneRef={photoSceneRef} giftPoses={giftPoses} tantrumFx={tantrumFx} propFx={propFx} homeFx={homeFx} />
            )}
            {photoMsg && (
              <p role="status" className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12px] font-bold shadow-sm">
                {photoMsg}
              </p>
            )}
            {homeMsg && (
              <p role="status" className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] font-bold text-amber-900 shadow-sm dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-100">
                {homeMsg}
              </p>
            )}

            {/* main tabs: one group of panels at a time */}
            <div role="tablist" aria-label="表示する内容" className="mt-3 grid grid-cols-4 gap-1 rounded-full border border-[var(--border)] bg-[var(--surface2)] p-1">
              {([
                { key: "people", icon: "👥", label: "みんな", badge: 0 },
                { key: "build", icon: data.kaitaku.active ? "⛏️" : "🏗️", label: data.kaitaku.active ? "開拓" : "庭づくり", badge: 0 },
                { key: "log", icon: "📖", label: "記録", badge: data.lettersUnreplied },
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
                  {data.kaitaku.active ? `${themeUi(data.kaitaku.theme).emoji} 開拓 ${data.kaitaku.day}日目・${themeUi(data.kaitaku.theme).name}${data.kaitaku.cycle > 1 ? `（${data.kaitaku.cycle}つ目の土地）` : ""}` : "🏗️ 庭づくり"}
                </span>
                {data.build.current ? (
                  <>
                    <span className="text-[13px] font-bold">
                      {data.build.current.key === "cabin" && data.kaitaku.house && data.kaitaku.house.stage < data.kaitaku.house.total
                        ? `${data.kaitaku.house.stages[data.kaitaku.house.stage]?.emoji ?? data.build.current.emoji} ${data.build.current.name}（${data.kaitaku.house.stage + 1}段階目・${data.kaitaku.house.stages[data.kaitaku.house.stage]?.name ?? ""}を作り中）`
                        : `${data.build.current.emoji} ${data.build.current.name}`}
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
                ) : data.kaitaku.life.current ? (
                  <>
                    <span className="text-[13px] font-bold">
                      🏡 {data.kaitaku.life.current.emoji} {data.kaitaku.life.current.name}
                      <span className="ml-1 text-[11px] font-normal text-[var(--dim)]">{data.kaitaku.life.current.desc}</span>
                    </span>
                    <span className="flex min-w-28 flex-1 items-center gap-2">
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/15" role="progressbar" aria-valuenow={data.kaitaku.life.current.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${data.kaitaku.life.current.name}の進捗`}>
                        <span className="block h-full rounded-full bg-amber-500 transition-all duration-700" style={{ width: `${data.kaitaku.life.current.progress}%` }} />
                      </span>
                      <span className="text-[12px] font-bold tabular-nums">{data.kaitaku.life.current.progress}%</span>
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
              {data.kaitaku.house && (
                <div className="mt-1.5">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[11px] font-bold text-[var(--dim)]">
                      🏡 おうち開発 {data.kaitaku.house.stage}/{data.kaitaku.house.total}段階
                    </span>
                    {data.kaitaku.house.stages.map((s, i) => {
                      const hs = data.kaitaku.house?.stage ?? 0;
                      const building = data.build.current?.key === "cabin" && i === hs;
                      return (
                        <span
                          key={s.name}
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${i < hs ? "bg-[var(--accent-soft)] text-[var(--accent)]" : building ? "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" : "bg-[var(--surface2)] text-[var(--dim)]"}`}
                        >
                          {i < hs ? "✓ " : building ? "🏗️ " : ""}{s.emoji} {s.name}
                        </span>
                      );
                    })}
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-[var(--dim)]">
                    {data.kaitaku.house.stage === 0
                      ? `おうちは${data.kaitaku.house.stages[0]?.name}から始めて、3段階で豪華になるよ（${data.kaitaku.house.stages.map((x) => x.name).join("→")}）。1段階目から住めるんだ。`
                      : data.kaitaku.house.stage < data.kaitaku.house.total
                        ? `今は${data.kaitaku.house.stages[data.kaitaku.house.stage - 1]?.name}。${data.kaitaku.house.stages[data.kaitaku.house.stage - 1]?.desc}。次は${data.kaitaku.house.stages[data.kaitaku.house.stage]?.name}へ育つよ（進捗バーは今の段階のもの）。`
                        : `今は${data.kaitaku.house.stages[data.kaitaku.house.total - 1]?.name}。${data.kaitaku.house.stages[data.kaitaku.house.total - 1]?.desc}。`}
                  </p>
                </div>
              )}
              <div className="mt-1.5 flex flex-wrap gap-1">
                {(data.kaitaku.active ? PROJECT_LIST_BY_THEME[data.kaitaku.theme] : BUILD_LIST).map((p, i) => (
                  <span
                    key={p.key}
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${i < data.build.stage ? "bg-[var(--accent-soft)] text-[var(--accent)]" : i === data.build.stage ? "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" : "bg-[var(--surface2)] text-[var(--dim)]"}`}
                  >
                    {i < data.build.stage ? "✓ " : i === data.build.stage ? "🏗️ " : ""}{p.key === "cabin" && data.kaitaku.house ? (data.kaitaku.house.stage >= 3 ? "🏡" : data.kaitaku.house.stage === 2 ? "🏠" : "🛖") : p.emoji} {p.name}
                  </span>
                ))}
              </div>
              {Object.keys(data.build.designs).length > 0 && (
                <p className="mt-1.5 text-[11px] text-[var(--dim)]">
                  完成した設計：
                  {(data.kaitaku.active ? PROJECT_LIST_BY_THEME[data.kaitaku.theme] : BUILD_LIST).map((p, i) => {
                    const d = data.build.designs[String(i)];
                    if (!d || i >= data.build.stage) return null;
                    const pc = CHAR[d.proposer];
                    return (
                      <span key={p.key} className="mr-2">
                        {p.key === "cabin" && data.kaitaku.house ? (data.kaitaku.house.stage >= 3 ? "🏡" : data.kaitaku.house.stage === 2 ? "🏠" : "🛖") : p.emoji}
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
                          {data.build.design?.votes && (
                            <p className="mt-0.5 text-[11px] font-bold tabular-nums">
                              🗳️ {data.build.design.votes[i] ?? 0}票
                              {data.build.design.ballots && (
                                <span className="ml-1 font-normal text-[var(--dim)]">
                                  （{data.build.design.ballots.filter((b) => b.index === i).map((b) => CHAR[b.voter]?.name ?? b.voter).join("・") || "なし"}）
                                </span>
                              )}
                            </p>
                          )}
                          {adoptedHere ? (
                            <p className="mt-1 text-[11px] font-black text-amber-700 dark:text-amber-300">
                              ✅ 採用案{data.build.design?.adoptedBy === "vote" ? "（みんなの投票）" : ""}
                            </p>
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
                  {data.build.design.adopted == null && (
                    <button
                      type="button"
                      disabled={voteDesign.isPending || chooseDesign.isPending}
                      onClick={() => voteDesign.mutate()}
                      aria-label="設計案をみんなの投票で決める"
                      className="font-display mt-1.5 rounded-full bg-[var(--accent)] px-3 py-1 text-[12px] font-black text-[var(--on-accent)] shadow-sm disabled:opacity-50"
                    >
                      {voteDesign.isPending ? "🗳️ 投票中…" : "🗳️ みんなの投票で決める"}
                    </button>
                  )}
                  <p className="mt-1 text-[11px] text-[var(--dim)]">
                    {data.build.design.adopted != null
                      ? data.build.design.adoptedBy === "vote"
                        ? "みんなの投票で決まった案だよ。完成すると、この姿で絵に描かれるよ。"
                        : "採用案はこの案。完成すると、この姿で絵に描かれるよ。"
                      : "せんせいが選ぶこともできるし、みんなの投票で今すぐ決めることもできるよ。どちらもしなければ、完成のときに住民たちの多数決で決まるよ。"}
                  </p>
                </div>
              )}
              {data.kaitaku.active && (!data.build.current || data.kaitaku.life.proposals.length > 0 || data.kaitaku.life.current) && (
                <div className="mt-2 rounded-xl bg-[var(--surface2)] px-2.5 py-2">
                  <p className="font-display text-[12px] font-black">🏡 暮らしの工事{data.build.current ? "（温室は畑のあとから建てられるよ）" : ""}</p>
                  {data.kaitaku.life.current ? (
                    <p className="mt-1 text-[12px]">
                      いま作っているのは
                      <span className="font-bold">{data.kaitaku.life.current.emoji} {data.kaitaku.life.current.name}</span>
                      （{CHAR[data.kaitaku.life.current.proposer]?.name ?? data.kaitaku.life.current.proposer}案）— {data.kaitaku.life.current.desc}。素材を集めて、みんなで少しずつ作っているよ。
                    </p>
                  ) : data.kaitaku.life.proposals.length > 0 ? (
                    <p className="mt-1 text-[12px]">住民たちから、新しい工事の提案が来ているよ。どれか1つを選ぶと、工事が始まるよ。</p>
                  ) : (
                    <p className="mt-1 text-[12px]">{data.build.current ? "畑ができたら、温室の提案が来るよ。冬でも畑ができて、綿や亜麻で布も作れる。" : "開拓は終わったけど、暮らしは続くよ。しばらくすると、住民の誰かが「次はこれを作りたい」と提案してくれるよ。"}</p>
                  )}
                  {data.kaitaku.life.proposals.length > 0 && (
                    <div className="mt-1.5 grid gap-1.5 sm:grid-cols-3">
                      {data.kaitaku.life.proposals.map((p, i) => {
                        const pc = CHAR[p.proposer];
                        return (
                          <div key={p.key} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5">
                            <p className="text-[12px] font-bold">
                              {p.emoji} {p.name}
                              <span className="ml-1 text-[11px] font-normal" style={{ color: pc?.ink }}>{pc?.name ?? p.proposer}案</span>
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-[var(--dim)]">{p.desc}</p>
                            <p className="mt-0.5 text-[11px] tabular-nums text-[var(--dim)]">
                              {p.needs.map((n) => `${MATERIAL_UI[n.key]?.emoji ?? ""}${MATERIAL_UI[n.key]?.label ?? n.key} ${n.need}`).join("・")}
                            </p>
                            <button
                              type="button"
                              disabled={adoptLife.isPending || !!data.kaitaku.life.current}
                              onClick={() => adoptLife.mutate(i)}
                              aria-label={`${p.name}の工事を始める`}
                              className="font-display mt-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-bold shadow-sm disabled:opacity-50"
                            >
                              この工事にする
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {data.kaitaku.life.current && data.kaitaku.life.proposals.length > 0 && (
                    <p className="mt-1 text-[11px] text-[var(--dim)]">ほかの提案は、いまの工事が終わってから選べるよ。</p>
                  )}
                  {data.kaitaku.life.done.length > 0 && (
                    <p className="mt-1.5 flex flex-wrap items-center gap-1">
                      <span className="text-[11px] font-bold text-[var(--dim)]">この土地の施設：</span>
                      {data.kaitaku.life.done.map((d) => (
                        <span key={d.key} className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent)]">✓ {d.emoji} {d.name}</span>
                      ))}
                    </p>
                  )}
                </div>
              )}
              {data.build.bgPending != null && (
                <p role="status" className="mt-1.5 text-[11px] font-bold text-[var(--dim)]">
                  🎨 {data.build.bgRedrawing
                    ? `今の土地の絵を描き直しています…${data.build.bgRedrawNote ? `（注文：${data.build.bgRedrawNote}）` : ""}できあがって検品と位置合わせが終わるまでは、今の絵のままだよ`
                    : data.kaitaku.active && data.build.stage === 0 ? "新しい土地の絵を描いています…" : "完成した姿の絵を描き直しています…"}（少し時間がかかります）
                </p>
              )}
              {/* 背景の描き直し: repaint the current stage's painting.
                  Until the new painting is adopted + anchor-measured,
                  the current one stays — never a placeholder. */}
              <div className="mt-2 rounded-xl bg-[var(--surface2)] px-2.5 py-2">
                <p className="font-display text-[12px] font-black">🎨 背景の絵を描き直す</p>
                <p className="mt-0.5 text-[11px] leading-snug text-[var(--dim)]">
                  今の土地の絵が気に入らないときは描き直せるよ。新しい絵ができて、建物が全部残っているか検品して、位置合わせが終わるまでは今の絵のまま。注文は一言だけ付けられるよ（例：水の面積を狭く／砂浜を広く）。
                </p>
                {data.build.bgRedrawFailed && data.build.bgPending == null && (
                  <p className="mt-1 text-[11px] font-bold text-[var(--dim)]">
                    ⚠ 前回の描き直しは検品で見送りになったので、今の絵のままになっているよ。もう一度試せるよ。
                  </p>
                )}
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <label className="sr-only" htmlFor="redraw-note">描き直しの注文（一言・任意）</label>
                  <input
                    id="redraw-note"
                    type="text"
                    {...FIELDS.requestStageRepaint.note}
                    value={redrawNote}
                    onChange={(e) => setRedrawNote(e.target.value)}
                    placeholder="注文（一言・任意）例：水の面積を狭く"
                    disabled={data.build.bgPending != null || redrawPainting.isPending}
                    className="min-w-0 flex-1 basis-48 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[12px] disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={() => redrawPainting.mutate(redrawNote.trim())}
                    disabled={data.build.bgPending != null || redrawPainting.isPending}
                    aria-label="今の土地の背景の絵を描き直す"
                    className="font-display shrink-0 rounded-full bg-[var(--accent)] px-3 py-1.5 text-[12px] font-black text-[var(--on-accent)] shadow-sm disabled:opacity-50"
                  >
                    {redrawPainting.isPending ? "頼んでいる…" : data.build.bgRedrawing ? "🎨 描き直し中…" : "🎨 絵を描き直す"}
                  </button>
                </div>
                {data.build.bgPending != null && !data.build.bgRedrawing && (
                  <p className="mt-1 text-[11px] text-[var(--dim)]">いま別の絵を描いている最中だから、終わったら描き直せるよ。</p>
                )}
                {redrawMsg && (
                  <p role="status" className="mt-1 text-[12px] font-bold">
                    {redrawMsg}
                  </p>
                )}
              </div>
              {data.kaitaku.active && (
                <div className="mt-2 grid gap-1.5 rounded-xl bg-[var(--surface2)] px-2.5 py-2 text-[12px]">
                  <p className="flex flex-wrap gap-x-2.5 gap-y-1">
                    <span className="font-display font-black">素材</span>
                    {(["wood", "stone", "clay", "copper", "iron"] as const).map((m) => {
                      const need = (data.kaitaku.needs.length > 0 ? data.kaitaku.needs : (data.kaitaku.life.current?.needs ?? [])).find((n) => n.key === m);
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
                    <span className="font-bold tabular-nums">🐑羊毛 {data.kaitaku.cloth.wool}</span>
                    <span className="font-bold tabular-nums">🦌毛皮 {data.kaitaku.cloth.fur}</span>
                    {data.kaitaku.cloth.horn > 0 && <span className="font-bold tabular-nums">角 {data.kaitaku.cloth.horn}</span>}
                  </p>
                  <p className="flex flex-wrap gap-x-2.5 gap-y-1">
                    <span className="font-display font-black">服と装備</span>
                    <span className="font-bold">🧥防寒コート {data.kaitaku.cloth.garments.coat.length}/5</span>
                    <span className="font-bold">👕ひんやり服 {data.kaitaku.cloth.garments.cool.length}/5</span>
                    <span className="font-bold">🩱海辺の軽装 {data.kaitaku.cloth.garments.swim.length}/5</span>
                    <span className="font-bold">☔雨合羽 {data.kaitaku.cloth.garments.rain.length}/5</span>
                    <span className="text-[11px] text-[var(--dim)]">布一枚で一着。羊毛・温室の綿と亜麻・行商人の物々交換で少しずつ揃うよ{data.kaitaku.cloth.greenhouse ? "・🌿温室あり（冬でも畑ができる）" : ""}</span>
                  </p>
                  <p className="flex flex-wrap gap-x-2.5 gap-y-1 text-[11px]">
                    {data.residents.map((r) => (
                      <span key={r.id} className="font-bold">
                        <span style={{ color: CHAR[r.id]?.ink }}>{CHAR[r.id]?.name ?? r.id}</span>
                        ：{r.equipment.arm ? `${r.equipment.arm.emoji}${r.equipment.arm.name}` : "腕なし"}
                        ・{r.equipment.clothes ? `${r.equipment.clothes.emoji}${r.equipment.clothes.name}` : "服なし"}
                        ・{r.equipment.hat ? `${r.equipment.hat.emoji}${r.equipment.hat.name}` : "帽子なし"}
                        {r.frozen ? "・🧊氷漬け" : ""}
                      </span>
                    ))}
                  </p>
                  {/* 醸造樽：3つまで作れて、樽ごとに麦からビール・山菜や木の実から栄養ドリンクを仕込める（発酵は一晩） */}
                  <div>
                    <p className="flex flex-wrap gap-x-2.5 gap-y-1">
                      <span className="font-display font-black">醸造</span>
                      {data.kaitaku.brew.barrels > 0 ? (
                        <span className="font-bold tabular-nums">🛢️醸造樽 ×{data.kaitaku.brew.barrels}／{data.kaitaku.brew.maxBarrels}</span>
                      ) : (
                        <span className="font-bold">🛢️醸造樽はまだ<span className="font-normal text-[var(--dim)]">（作業台で木材10・粘土2）</span></span>
                      )}
                      {data.kaitaku.brew.fermenting.map((f, i) => (
                        <span key={i} className="font-bold">
                          {f.drink === "beer" ? "🍺ビール" : "🧃栄養ドリンク"}が発酵中
                          <span className="font-normal text-[var(--dim)]">（明日できる）</span>
                        </span>
                      ))}
                      {data.kaitaku.brew.drinks > 0 && (
                        <span className="font-bold tabular-nums">🍶できあがり {data.kaitaku.brew.drinks}本（持ち物箱）</span>
                      )}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {[
                        { label: "🛢️ 醸造樽を作って", phrase: "醸造樽を作って" },
                        { label: "🍺 ビールを作って", phrase: "ビールを作って" },
                        { label: "🧃 栄養ドリンクを作って", phrase: "栄養ドリンクを作って" },
                      ].map((b) => (
                        <button
                          key={b.phrase}
                          type="button"
                          disabled={presetPost.isPending}
                          onClick={() => postPreset(b.phrase)}
                          aria-label={`声かけ「${b.phrase}」`}
                          className="font-display rounded-full border border-[var(--border)] bg-[var(--surface2)] px-3 py-1.5 text-[13px] font-bold shadow-sm disabled:opacity-50"
                        >
                          {presetPost.isPending && presetPost.variables === b.phrase ? "届けてる…" : b.label}
                        </button>
                      ))}
                    </div>
                  </div>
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
                    <span className="font-display font-black">{data.kaitaku.theme === "seaside" ? "海食洞窟と沖" : data.kaitaku.theme === "desert" ? "遺跡の発掘坑" : data.kaitaku.theme === "snow" ? "氷の洞窟" : "洞窟"}</span>
                    <span className="font-bold">いま行けるのは{data.kaitaku.theme === "seaside" && data.kaitaku.caveDepth >= 3 ? "沖の沈船" : (data.kaitaku.theme === "desert" ? CAVE_LAYER_UI_DESERT : data.kaitaku.theme === "snow" ? CAVE_LAYER_UI_SNOW : CAVE_LAYER_UI)[data.kaitaku.caveDepth]}まで</span>
                    <span className="text-[11px] text-[var(--dim)]">
                      {data.kaitaku.caveDepth < 2
                        ? data.kaitaku.theme === "desert" ? "（焚き火ができたら松明で祭壇の間へ）" : data.kaitaku.theme === "snow" ? "（焚き火ができたら松明で氷晶の間へ）" : "（焚き火ができたら松明で鉱脈層へ）"
                        : data.kaitaku.caveDepth < 3
                          ? data.kaitaku.theme === "seaside" ? "（鉄のツルハシ＋海食洞窟の整備で、船で沖の沈船へ）" : data.kaitaku.theme === "desert" ? "（鉄のツルハシ＋遺跡の整備で星図の間へ）" : data.kaitaku.theme === "snow" ? "（鉄のツルハシ＋氷の洞窟の整備で地底温泉の間へ）" : "（鉄のツルハシ＋坑道整備で最深部へ）"
                          : data.kaitaku.theme === "seaside" ? "（小舟で沖の沈船と遺物スポットまで行けるよ）" : data.kaitaku.theme === "desert" ? "（星図の間と遺物スポットまで行けるよ）" : data.kaitaku.theme === "snow" ? "（地底温泉の間と遺物スポットまで行けるよ）" : "（地底湖と遺物スポットのある最深部まで行けるよ）"}
                    </span>
                    {data.kaitaku.relics.length > 0 && <span className="font-bold">🗝️ 遺物 {data.kaitaku.relics.length}点</span>}
                  </p>
                  <p className="flex flex-wrap gap-x-2.5 gap-y-1 text-[11px]">
                    {data.kaitaku.flood && (
                      <span className="font-bold">{data.kaitaku.theme === "seaside" ? <>🌊 満潮{data.build.unlocked.includes("bridge") ? "（桟橋で向こう岸にも行ける）" : "（釣りは豊漁、向こう岸には渡れない）"}</> : data.kaitaku.theme === "desert" ? <>🏜️ 砂嵐{data.build.unlocked.includes("bridge") ? "（水路で畑地へも行ける）" : "（泉の魚は豊漁、砂丘の向こうには行けない）"}</> : data.kaitaku.theme === "snow" ? <>🌨️ 吹雪{data.build.unlocked.includes("bridge") ? "（湯の水路と丸太橋で雪原の向こうへも行ける・外にいると体温が一気に下がる）" : "（湯の魚は豊漁、雪原の向こうには行けない・外にいると体温が一気に下がる）"}</> : <>🌊 川が増水中{data.build.unlocked.includes("bridge") ? "（丸太橋で対岸にも行ける）" : "（釣りは豊漁、対岸には渡れない）"}</>}</span>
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
                        <span>🧭 探検済み：{data.kaitaku.explored.map((k) => (data.kaitaku.theme === "seaside" ? EXPLORE_UI_SEA : data.kaitaku.theme === "desert" ? EXPLORE_UI_DESERT : data.kaitaku.theme === "snow" ? EXPLORE_UI_SNOW : EXPLORE_UI)[k] ?? k).join("・")}</span>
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
              {/* 旅立ちの支度中: the departure is confirmed, and the move
                  itself waits until the new land's painting + anchors
                  are ready. Until then life here goes on as usual. */}
              {data.kaitaku.departure && (
                <div className="mt-2 rounded-xl border-2 border-sky-500/50 bg-sky-50 px-2.5 py-2 dark:bg-sky-950/30">
                  <p className="font-display text-[12px] font-black">🧭 旅立ちの支度中…</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--dim)]">
                    行き先は{themeUi(data.kaitaku.departure.theme).emoji} {themeUi(data.kaitaku.departure.theme).name}。新しい土地の絵ができあがって、様子がはっきりしたら出発するよ。それまでは今の{data.kaitaku.active ? "土地" : "庭"}でいつも通り暮らせるよ。
                  </p>
                </div>
              )}
              {/* 開拓に出る / 次の土地へ: offered once every project here is
                  finished, and only ever taken through this confirmation. */}
              {data.kaitaku.unlocked && !data.kaitaku.departure && (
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
                          ? "開拓が終わったよ。また新しい土地へ行くこともできる（行き先は森の土地・海辺の入江・砂漠とオアシスの土地・雪山と温泉の土地から選べるよ。行かなくても、ここで暮らし続けられるよ）。"
                          : "庭が全部完成したよ。開拓に出ることもできる（行き先は森の土地・海辺の入江・砂漠とオアシスの土地・雪山と温泉の土地から選べるよ。行かなくても、この庭で暮らし続けられるよ）。"}
                      </span>
                    </div>
                  ) : (
                    <div role="alertdialog" aria-label="旅立ちの確認" className="text-[12px]">
                      <p className="font-display font-black">🧭 ほんとうに{data.kaitaku.active ? "次の土地へ旅立つ" : "開拓に出る"}？</p>
                      <div className="mt-1.5" role="radiogroup" aria-label="行き先を選ぶ">
                        <p className="font-display font-black">行き先はどっちにする？</p>
                        <div className="mt-1 grid gap-1.5 sm:grid-cols-2">
                          {([
                            { key: "forest", emoji: "🌲", name: "森の土地", desc: "川と洞窟のある荒野。工事は焚き火と野営地から星見のツリーハウスまで。川の増水と森の恵みが暮らしの軸。" },
                            { key: "seaside", emoji: "🌊", name: "海辺の入江", desc: "港と灯台のある入江。工事は浜の野営地から灯台まで。潮の満ち引きと海の幸が暮らしの軸で、沖の沈船探検もあるよ。" },
                            { key: "desert", emoji: "🏜", name: "砂漠とオアシスの土地", desc: "泉と遺跡のあるオアシス。工事はオアシスの野営地から星の塔まで。砂嵐とオアシスの恵みが暮らしの軸で、遺跡の発掘探検もあるよ。" },
                            { key: "snow", emoji: "🏔️", name: "雪山と温泉の土地", desc: "湯気の立つ温泉と雪山の土地。工事は温泉のほとりの野営地からオーロラの塔まで。吹雪と温泉の温もりが暮らしの軸で、氷の洞窟探検もあるよ。雪の日が多くて、野営地ができたら温泉に浸かれるよ。" },
                          ] as const).map((t) => (
                            <button
                              key={t.key}
                              type="button"
                              role="radio"
                              aria-checked={departTheme === t.key}
                              disabled={depart.isPending}
                              onClick={() => setDepartTheme(t.key)}
                              className={`rounded-xl border-2 px-2.5 py-2 text-left shadow-sm disabled:opacity-50 ${departTheme === t.key ? "border-emerald-600 bg-emerald-100 dark:bg-emerald-900/40" : "border-[var(--border)] bg-[var(--surface)]"}`}
                            >
                              <span className="font-display text-[13px] font-black">{t.emoji} {t.name}{departTheme === t.key ? " ✓" : ""}</span>
                              <span className="mt-0.5 block text-[11px] leading-relaxed text-[var(--dim)]">{t.desc}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                      <ul className="mt-1.5 list-disc pl-5 leading-relaxed">
                        <li>引き継ぐもの：住民5人・ステータス・仲の良さ・なつき度・ふれあい図鑑・思い出アルバム・世界の記録・持ち物箱・庭の図鑑・特技レベル{data.kaitaku.active ? "・遺物" : ""}</li>
                        <li>ゼロから：工事の進み具合・施設・台所の在庫（食料）・素材（木材・石・鉱石）・道具（石の段階から）</li>
                        {data.kaitaku.active && <li>醸造樽と発酵中の仕込みは置いていくよ。瓶詰め済みの飲み物は持ち物箱の中だから、そのまま持っていけるよ。</li>}
                        <li>出発は、新しい土地の絵ができあがってからになるよ（描きあがるまでは今の{data.kaitaku.active ? "土地" : "庭"}で暮らせるよ）。</li>
                        <li>{data.kaitaku.active ? "今の土地" : "今の庭"}の最後の姿は、アルバムの「前の庭」から見返せるよ。</li>
                      </ul>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={depart.isPending}
                          onClick={() => depart.mutate(departTheme)}
                          className="font-display rounded-full bg-emerald-600 px-3 py-1.5 text-[12px] font-black text-white shadow-sm disabled:opacity-50"
                        >
                          {depart.isPending ? "旅支度中…" : `${themeUi(departTheme).emoji} ${themeUi(departTheme).name}へ旅立つ`}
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
                  {data.kaitaku.active ? (data.kaitaku.theme === "seaside" ? "まだ何もない（開拓地の食料はゼロから）。採集と海釣りで少しずつ貯まるよ。" : data.kaitaku.theme === "desert" ? "まだ何もない（開拓地の食料はゼロから）。採集と泉の釣りで少しずつ貯まるよ。" : data.kaitaku.theme === "snow" ? "まだ何もない（開拓地の食料はゼロから）。採集と湯だまりの釣りで少しずつ貯まるよ。" : "まだ何もない（開拓地の食料はゼロから）。採集と川釣りで少しずつ貯まるよ。") : "まだ何もない。釣りや畑の収穫が入るよ。"}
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
                  ? `${data.kaitaku.theme === "seaside" ? "海の魚・浜で採集した貝や海藻" : data.kaitaku.theme === "desert" ? "泉の魚・採集したヤシの実やデーツ" : data.kaitaku.theme === "snow" ? "湯だまりの魚・採集したこけももや松の実" : "川の魚・採集の木の実やキノコ"}が入るよ。${data.build.unlocked.includes("kitchen") ? "干し棚で保存食（🫙）にもなって、雨続きや冬の安心枠になるよ。" : data.kaitaku.theme === "seaside" ? "塩蔵と干物棚ができると保存食も作れるよ。" : data.kaitaku.theme === "desert" ? "石蔵とデーツ干し棚ができると保存食も作れるよ。" : data.kaitaku.theme === "snow" ? "雪室と干し棚ができると保存食も作れるよ。" : "貯蔵庫と干し棚ができると保存食も作れるよ。"}`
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
                // 🌡️ 体温マーカー: only while the temperature is out
                // of the comfort band — quiet the rest of the time.
                const tempMark = r.temperature <= TEMP_COLD_C ? "🥶" : r.temperature >= TEMP_HOT_C ? "🥵" : null;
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
                    {/* phones: portrait, the generated 状態ラベル under
                        it, then bare barometers (the name lives in the
                        aria-label and the detail panel below); the full
                        card from sm up */}
                    <span className="flex flex-col items-center gap-1 sm:flex-row sm:gap-2">
                      <CardPortrait charId={r.id} pixel={c.pixel} fallbackImg={c.img} state={cardPortraitState(r, data)} cellW={30} cellH={40} />
                      {tempMark && (
                        <span role="img" aria-label={tempMark === "🥶" ? "体温が低くてさむい" : "体温が高くてあつい"} className="shrink-0 text-[13px] leading-none">
                          {tempMark}
                        </span>
                      )}
                      <span
                        className={`font-display block text-center text-[9px] font-black leading-tight sm:hidden ${
                          r.condition.tone === "debuff"
                            ? "text-red-700 dark:text-red-300"
                            : r.condition.tone === "buff"
                              ? "text-emerald-700 dark:text-emerald-300"
                              : "text-[var(--dim)]"
                        }`}
                      >
                        {r.condition.emoji} {faceOf(r)}
                      </span>
                      <span className="hidden min-w-0 text-center sm:block sm:text-left">
                        <span className="font-display block text-[12px] font-black leading-tight sm:text-[13px]" style={{ color: c.ink }}>{c.name}</span>
                        <span className="hidden text-[10px] text-[var(--dim)] sm:block">{c.role} ・ <span className="whitespace-nowrap">{awayNow.ids.includes(r.id) ? expeditionLabel(awayNow.sheltering.includes(r.id) ? "shelter" : awayNow.kind) : r.shelter?.spot === "fire" ? "🔥 焚き火のそばに避難中" : r.shelter?.spot === "onsen" ? "♨️ 温泉に避難中" : r.location === "indoor" ? "🏠 おうちの中" : r.location === "tent" ? (data.kaitaku.active && data.kaitaku.tentTier === 0 ? `${data.kaitaku.theme === "snow" ? "🛖" : "🌿"} 仮小屋の中` : "⛺ テントの中") : "🌳 庭"}</span>{r.cold ? <> ・ <span className="whitespace-nowrap">🤧 風邪気味</span></> : null}</span>
                        <span className="font-display block text-[10px] font-bold leading-tight text-[var(--dim)] sm:text-[11px] sm:leading-normal sm:text-[var(--text)]">{r.condition.emoji} {faceOf(r)}</span>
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
                {/* The portrait follows the resident's live state
                    (cardPortraitState): the watercolor illustration
                    for the resolved category when one exists (通常・
                    就寝・気絶・酔い・さむい/風邪・すねた・大泣き・
                    ごきげん), the pixel-atlas pose otherwise — in the
                    same 72x96 box the old standing portrait filled. */}
                {(() => {
                  const pState = cardPortraitState(sel, data);
                  return (
                    <span className={`shrink-0 ${pState === "dizzy" ? (sel.statusFx.some((s) => s.key === "drunk") ? "drunk-sway" : "tipsy-sway") : ""}`}>
                      <CardPortrait charId={sel.id} pixel={selChar.pixel} fallbackImg={selChar.img} state={pState} cellW={72} cellH={96} />
                    </span>
                  );
                })()}
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-lg font-black" style={{ color: selChar.ink }}>
                    {selChar.full}
                    <span className="ml-2 align-middle text-xs font-bold text-[var(--dim)]">{selChar.role}</span>
                  </h2>
                  {/* 状態ラベル: generated from the live combination of
                      state / stats / temperature / status effects, with
                      the reason it came out that way. The same label is
                      spelled into illustration requests. */}
                  <p className="mt-1 flex max-w-md flex-wrap items-center gap-x-2 gap-y-1">
                    <span
                      className={`font-display rounded-full px-2.5 py-1 text-[12px] font-black ${
                        sel.condition.tone === "debuff"
                          ? "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200"
                          : sel.condition.tone === "buff"
                            ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                            : "bg-[var(--surface2)] text-[var(--text)]"
                      }`}
                    >
                      {sel.condition.emoji} {sel.condition.label}
                    </span>
                    <span className="text-[11px] font-bold text-[var(--dim)]">{sel.condition.detail}</span>
                  </p>
                  {/* おうちボタン: lives inside this resident's own
                      character page （表示場所はキャラページの中） —
                      one resident at a time, the one whose page this
                      is. Awake, they want to go home and walk in
                      themselves; asleep or collapsed, a friend (or
                      せんせい) carries them home still asleep.
                      Already-home and away-gathering states show why
                      the button can't be pressed. */}
                  {(() => {
                    const homeDest = data.build.unlocked.includes("house")
                      ? "indoor"
                      : data.build.unlocked.includes("bonfire")
                        ? "tent"
                        : null;
                    const homeDestName =
                      homeDest === "indoor"
                        ? "おうち"
                        : homeDest === "tent"
                          ? data.kaitaku.active && data.kaitaku.tentTier === 0
                            ? "仮小屋"
                            : "テント"
                          : "";
                    const awayCrew =
                      data.kaitaku.workJob != null &&
                      data.kaitaku.workJob.dueAt > Date.now() &&
                      data.kaitaku.workJob.crew.includes(sel.id);
                    const already = homeDest !== null && sel.location === homeDest;
                    const collapsed = data.collapsed.some((cc) => cc.id === sel.id);
                    const sleeping =
                      collapsed ||
                      sel.state === "asleep" ||
                      data.napping.includes(sel.id) ||
                      data.resting.includes(sel.id);
                    const pendingThis = goHome.isPending && goHome.variables?.id === sel.id;
                    const label = !homeDest
                      ? "おうちボタン（まだ使えない）"
                      : already
                        ? `もう${homeDestName}の中 ✓`
                        : awayCrew
                          ? "作業中で帰れない"
                          : pendingThis
                            ? "帰ってる…"
                            : sleeping
                              ? `${selChar.name}を${homeDestName}へ運ぶ`
                              : `${selChar.name}を${homeDestName}へ帰す`;
                    const note = !homeDest
                      ? "焚き火とテントができたら使えるよ。"
                      : already
                        ? `${selChar.name}はもう${homeDestName}の中にいるよ。`
                        : awayCrew
                          ? `${selChar.name}は作業で出かけていて、まだ帰ってこられないよ。`
                          : sleeping
                            ? `${selChar.name}は${collapsed ? "気絶してる" : "寝てる"}から、起きてる友だちかせんせいが${homeDestName}へ運ぶよ。`
                            : `起きてる${selChar.name}は、${homeDestName}に行きたくなって自分で帰るよ。`;
                    return (
                      <div className="mt-2 max-w-md">
                        <button
                          type="button"
                          disabled={goHome.isPending || !homeDest || already || awayCrew}
                          onClick={() => {
                            // Watch the homecoming from the garden:
                            // switch the scene and scroll back up to
                            // it, since the button now lives down in
                            // the character page.
                            setView("garden");
                            document
                              .getElementById("scene-switch")
                              ?.scrollIntoView({ behavior: "smooth", block: "start" });
                            goHome.mutate({
                              id: sel.id as ResidentId,
                              fromLoc: Object.fromEntries(
                                data.residents.map((rr) => [rr.id, rr.location]),
                              ),
                            });
                          }}
                          aria-label={
                            !homeDest
                              ? `${selChar.name}のおうちボタンはまだ使えません（焚き火とテントの完成で解放）`
                              : already
                                ? `${selChar.name}はもう${homeDestName}の中にいます`
                                : awayCrew
                                  ? `${selChar.name}は作業で出かけていて、まだ帰ってこられません`
                                  : sleeping
                                    ? `${selChar.name}を${homeDestName}へ運ぶ（${collapsed ? "気絶している" : "寝ている"}ので、起きている友だちかせんせいが運びます）`
                                    : `${selChar.name}を${homeDestName}へ帰す（起きているので、自分で${homeDestName}に行きたくなって帰ります）`
                          }
                          className={`font-display w-full max-w-xs rounded-xl px-3 py-2 text-[13px] font-black shadow-sm ${
                            homeDest && !already && !awayCrew
                              ? "bg-amber-500 text-white"
                              : "cursor-not-allowed border border-[var(--border)] bg-[var(--surface2)] text-[var(--dim)]"
                          } disabled:opacity-60`}
                        >
                          🏠 {label}
                        </button>
                        <p className="mt-1 text-[11px] leading-snug text-[var(--dim)]">{note}</p>
                      </div>
                    );
                  })()}
                  <div className="mt-2 grid gap-1.5 sm:grid-cols-3 sm:gap-3">
                    <Meter label="お腹" value={sel.hunger} color="#e08a3c" icon="🍙" />
                    <Meter label="元気" value={sel.energy} color="#5b9bd5" icon="⚡" />
                    <Meter label="機嫌" value={sel.mood} color="#e06a8a" icon="💗" />
                  </div>
                  <div className="mt-2 max-w-md">
                    <TempGauge value={sel.temperature} />
                  </div>
                  <details className="mt-1.5 text-[11px] text-[var(--dim)]">
                    <summary className="flex cursor-pointer list-none items-center font-bold underline decoration-dotted underline-offset-2 [&::-webkit-details-marker]:hidden">💡 ステータスのヒント</summary>
                    <p className="mt-1 leading-relaxed">
                      ⚡ 元気は夜に寝ると回復するよ（お昼寝でも少し）。コーヒーでも少しだけ（+5まで・満タンにはならない）回復するけど、基本は睡眠。栄養ドリンクは別で、元気がしっかり回復して体もぽかぽか温まる（🧣あったか）よ。そのかわり夜ふかしにはならないから、今夜もふだん通りに眠れる。夜はしっかり寝かせてあげてね。贈り物は品物によって効くステータスが変わるよ：ごはんはお腹、甘いものは機嫌、工具や本みたいな物はなつき、好物だとなお嬉しいみたい。🌡️ 体温はゆっくり変わるよ：寒い日や雨・雪の日に外にいると少しずつ下がって、おうちやテントの中・毛布・焚き火のそば・🧣あったかであったまると36.5℃あたりに戻っていくよ。おうちやテントの中で寝たり休んだりしていると、戻りはもっと早くなるよ。雪山の湯だまりは温泉だから、落ちても冷たくならずに少し温まるよ。寒すぎたり（35.0℃以下）暑すぎたり（37.5℃以上）すると元気が早く減っちゃうし、34.5℃以下・38.0℃以上の危険域ではもっと早く減るよ。体温だけでは倒れないけど、そのまま元気が尽きると寒さや暑さで倒れちゃうから、早めに温かい（涼しい）場所へ連れて行ってあげてね。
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
                  <div className="mt-2 max-w-md rounded-xl bg-[var(--surface2)] px-2.5 py-2" aria-label={`${selChar.name}の装備`}>
                    <p className="font-display text-[12px] font-black">🧰 装備3枠</p>
                    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[12px] font-bold">
                      <span>腕：{sel.equipment.arm ? `${sel.equipment.arm.emoji} ${sel.equipment.arm.name}` : "なし"}</span>
                      <span>服：{sel.equipment.clothes ? `${sel.equipment.clothes.emoji} ${sel.equipment.clothes.name}` : "なし"}</span>
                      <span>帽子：{sel.equipment.hat ? `${sel.equipment.hat.emoji} ${sel.equipment.hat.name}` : "なし"}{sel.id === "mekabu" && sel.equipment.hat ? "（回路の芽は帽子の上から）" : ""}</span>
                    </p>
                    {sel.frozen && (
                      <p className="mt-1 text-[12px] font-black text-sky-800 dark:text-sky-200">
                        🧊 氷漬け中（{sel.frozen.spot === "fire" ? "焚き火のそばで解凍中" : sel.frozen.spot === "onsen" ? "温泉で解凍中" : sel.frozen.spot === "house" ? "おうちで解凍中" : sel.frozen.spot === "tent" ? "テントで解凍中" : "仲間の救助待ち"}・あと約{Math.max(1, Math.ceil((sel.frozen.untilMs - Date.now()) / 60000))}分で溶ける）。体温が上がれば溶けるから、焚き火で炙ると早く溶けるよ。
                      </p>
                    )}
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
                  {(data.pillowGifts[selected] ?? []).length > 0 && (
                    <p className="mt-2 max-w-md rounded-xl bg-amber-100 px-3 py-2 text-[12px] font-bold leading-relaxed text-amber-950 dark:bg-amber-950 dark:text-amber-100">
                      🎁 枕元に贈り物が置いてある（{(data.pillowGifts[selected] ?? []).map((g) => (g.count > 1 ? `${g.itemName}×${g.count}` : g.itemName)).join("、")}）。まだ気づいていない——起きた瞬間に反応が見られるよ。今夜の夢に出てくるかも。
                    </p>
                  )}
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
                      タップでつつく、ドラッグでつまんで持ち上げ、頭を左右になでなで、体をこすってくすぐり、長押しで抱っこ、上にフリックでジャンプ。振り回すと目が回っちゃうから、ほどほどに。寝てる子も寝たまま振り回せるよ（置いた拍子にびっくりして起きちゃう）。誰かの頭の真上に下ろすと肩車タワーになるよ（崩れると全員目が回る）。テントやおうちの中で持ち上げた子を、画面の外へ放り投げると庭に放り出されるよ（寝てる子をそっと運び出せば、寝たまま外で寝ちゃう）。庭で池や川の水の上に置くと、水に落ちてバシャバシャ…びしょ濡れになっちゃう（寒い日は🥶さむい付き）。雪山の湯だまりは温泉だから、落としても冷たくなくて少し温まるし、元気も減らないし怒らないよ♨️。「🏠 おうちボタン」はキャラページの中にあるよ（みんなタブで子を選ぶと、その子のページに出る）。押すとその子だけが帰るよ。起きてる子はおうちに行きたくなっててくてく帰っていくよ。寝てる子・気絶してる子は、起きてる友だちが背負って運んでくれる（運んだ友だちは元の場所へ戻るよ。誰も起きてないときは、せんせいがそっと運ぶよ）。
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
            <MainFoldSection id="letters" label="せんせいへの手紙" title={`📮 せんせいへの手紙${data.lettersUnreplied > 0 ? `（返事待ち ${data.lettersUnreplied}）` : ""}`} defaultOpen={false} className="mt-5">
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
                {filteredIndex.length === 0 && (
                  <p className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-center text-sm text-[var(--dim)]">
                    この種類の記録はまだないみたい。庭で何か起きるのを待ってみてね。
                  </p>
                )}
                {shownLog.map((e) => (
                  <DiaryEntry key={e.id} e={e} />
                ))}
                {logLoading && (
                  <PagingStatus error={extraLog.isError} onRetry={() => void extraLog.refetch()} what="記録" />
                )}
                {filteredIndex.length > logShown && (
                  <button
                    type="button"
                    onClick={() => setLogShown((n) => n + LOG_PAGE * 2)}
                    className="font-display w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[13px] font-bold shadow-sm"
                  >
                    もっと前の記録を見る（残り{filteredIndex.length - logShown}件）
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
                onPropFx={(res) => {
                  if (res.line) setTouchLine({ speaker: res.speaker, text: res.line, key: Date.now() });
                  setPropFx({ id: res.speaker, kind: res.prop, key: Date.now() });
                }}
                mapDebug={mapDebug}
                onToggleMapDebug={() => setMapDebug((v) => !v)}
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
                            <span className="font-bold">{c.kind === "butterfly" ? "🦋 ちょうちょ" : c.kind === "bird" ? "🐦 小鳥" : c.kind === "frog" ? "🐸 カエル" : c.kind === "gull" ? "🕊️ カモメ" : c.kind === "hermit" ? "🐚 ヤドカリ" : c.kind === "crab" ? "🦀 カニ" : c.kind === "fennec" ? "🦊 フェネック" : c.kind === "lizard" ? "🦎 砂トカゲ" : c.kind === "sandbird" ? "🐦 砂漠の小鳥" : c.kind === "snowrabbit" ? "🐇 雪うさぎ" : c.kind === "shimaenaga" ? "🐦 シマエナガ" : c.kind === "snowfox" ? "🦊 雪キツネ" : c.kind}</span>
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
              <p className="mt-0.5 px-1 text-[12px] text-[var(--dim)]">どんちゃん騒ぎ、仲直り、大物の釣果、雪だるま、タワー崩壊…名場面の記録。場面の思い出は7日で消えるよ（写真・イラスト・開拓の節目・「前の庭」は残る）。</p>
              {data.albumIds.length === 0 ? (
                <p className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-center text-sm text-[var(--dim)]">
                  まだ思い出がないみたい。名場面が生まれるのを待ってみてね。
                </p>
              ) : (
                <>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {shownAlbum.map((m) => (
                      <MemoryCard
                        key={m.id}
                        m={m}
                        onDelete={onDeleteMemory}
                        landHistory={data.kaitaku.history}
                        currentCycle={data.kaitaku.cycle}
                        currentTheme={data.kaitaku.theme}
                      />
                    ))}
                  </div>
                  {albumLoading && (
                    <PagingStatus error={extraAlbum.isError} onRetry={() => void extraAlbum.refetch()} what="思い出" />
                  )}
                  {data.albumIds.length > albumShown && (
                    <button
                      type="button"
                      onClick={() => setAlbumShown((n) => n + ALBUM_PAGE * 2)}
                      className="font-display mt-2 w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[13px] font-bold shadow-sm"
                    >
                      もっと前の思い出を見る（残り{data.albumIds.length - albumShown}件）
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
