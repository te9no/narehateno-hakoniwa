// Pixel-art sprite state tables for ALL five residents.
// Atlases are derived programmatically from each character's canon chibi
// reference and state-specific animation keyframes. The v11 resident atlases use:
// 20 cols x 37 rows (96x128 native cells); row order and frame counts match the atlas files
// (<id>-pixel.webp). Display uses image-rendering: pixelated.

export type PixelStateDef = {
  row: number;
  frames: number;
  frameMs: number;
  // Frame the animation wraps back to after its first full pass
  // (default 0). States whose opening frames are a one-time intro —
  // the faint row's fall — set this so the intro plays once when the
  // state begins and only the steady tail loops afterwards.
  loopFrom?: number;
};
export type PixelAtlasDef = {
  cols: number;
  rows: number;
  states: Record<string, PixelStateDef>;
};

const SHARED: PixelAtlasDef = {
  cols: 20,
  rows: 37,
  states: {
    idle: { row: 0, frames: 12, frameMs: 180 },
    runR: { row: 1, frames: 16, frameMs: 110 },
    runL: { row: 2, frames: 16, frameMs: 110 },
    wave: { row: 3, frames: 16, frameMs: 120 },
    speak: { row: 4, frames: 16, frameMs: 150 },
    listen: { row: 5, frames: 12, frameMs: 160 },
    happy: { row: 6, frames: 16, frameMs: 140 },
    celebrate: { row: 7, frames: 16, frameMs: 130 },
    angry: { row: 8, frames: 16, frameMs: 130 },
    sleepy: { row: 9, frames: 16, frameMs: 170 },
    sulk: { row: 10, frames: 12, frameMs: 180 },
    surprised: { row: 11, frames: 16, frameMs: 140 },
    sleep: { row: 12, frames: 12, frameMs: 200 },
    eatRamen: { row: 13, frames: 20, frameMs: 150 },
    eatCake: { row: 14, frames: 20, frameMs: 150 },
    // Row 15: dizzy (目が回る) — derived from the idle frames with only the
    // eyes redrawn as @@ spirals (alternating mirror = spinning feel).
    dizzy: { row: 15, frames: 12, frameMs: 150 },
    // Row 16: sleeping on the ground, for nights spent outdoors
    // before the futon deck exists (野宿). Rows 12 and 16 draw the
    // body only — no futon, blanket or bed mat under the sleeper
    // anywhere (the paintings already draw the beds, so a sprite-side
    // mat doubled up as ベッドの上にベッド). Row 12 is for beds and
    // the finished deck, row 16 for the ground.
    sleepGround: { row: 16, frames: 12, frameMs: 200 },
    // Rows 17-22: gift-effect states, derived from the idle frames
    // with a small prop drawn in (mug / book / harmonica / watering
    // can) or a small body edit (sneeze dip, wide-awake sparkle).
    // Used by the judged-gift specials: drink (温かい飲み物・コーヒー),
    // read （本・マンガの没頭）, music （演奏会）, sneeze （風邪の
    // くしゃみ), owl （目が冴えた夜更かし顔）, sow （種まき・水やり).
    drink: { row: 17, frames: 12, frameMs: 200 },
    read: { row: 18, frames: 12, frameMs: 220 },
    music: { row: 19, frames: 12, frameMs: 180 },
    sneeze: { row: 20, frames: 12, frameMs: 200 },
    owl: { row: 21, frames: 12, frameMs: 200 },
    sow: { row: 22, frames: 12, frameMs: 220 },
    // Rows 23-30: event poses, derived from the idle / surprised /
    // celebrate / sleep frames with a prop or a small body edit.
    // fishing （釣り: rod out, last frames lift a catch), cooking
    // （料理: frying pan + steam), build （工事: hammer raised / swung),
    // farm （水やり・収穫: watering can alternating with a hugged
    // harvest bundle), startled （びっくり: surprised + a red "!"),
    // faint （ぱたっ: the bedding-free sleep frames with dizzy stars
    // instead of Zzz — the dedicated collapse pose; frames 0-2 are
    // the fall itself — standing, keeling over, hitting the ground —
    // and frames 3-11 the body lying still, so loopFrom keeps the
    // loop on the down frames only: the fall plays once when the
    // resident goes down and they never pop back up until they
    // actually wake), sorry （ごめんね:
    // a bowing dip for reconciliations), frolic （はしゃぐ: celebrate
    // frames with a jump arc, for parties and completion cheers).
    fishing: { row: 23, frames: 12, frameMs: 200 },
    cooking: { row: 24, frames: 12, frameMs: 180 },
    build: { row: 25, frames: 12, frameMs: 150 },
    farm: { row: 26, frames: 12, frameMs: 220 },
    startled: { row: 27, frames: 12, frameMs: 160 },
    faint: { row: 28, frames: 12, frameMs: 260, loopFrom: 3 },
    sorry: { row: 29, frames: 12, frameMs: 200 },
    frolic: { row: 30, frames: 12, frameMs: 130 },
    // Row 31: cry （大泣き) — sitting down and sobbing, tears
    // streaming. Shown while a big-crying span is live (mood at
    // rock bottom), until a friend — or せんせい — comforts them
    // or the fit is cried out.
    cry: { row: 31, frames: 12, frameMs: 180 },
    // Row 32: held （つままれた) — the surprised frames with the
    // leg band re-posed so the two legs alternate kicking
    // （足をバタバタ). Shown while せんせい has the resident
    // pinched up and is carrying them around (awake only: a
    // sleeping resident stays in the sleep rows in the hand).
    held: { row: 32, frames: 16, frameMs: 110 },
    chilled: { row: 33, frames: 8, frameMs: 120 },
    overheated: { row: 34, frames: 8, frameMs: 160 },
    // Row 35: swimwear （海辺の軽装) and row 36: frozen （氷漬け) —
    // the v10/v11 additions. Frozen keeps the ice-block pose while
    // snow streams past and the ice glints (~0.96 s loop).
    swimwear: { row: 35, frames: 8, frameMs: 150 },
    frozen: { row: 36, frames: 8, frameMs: 120 },
  },
};

export const PIXEL_ATLASES: Record<string, PixelAtlasDef> = {
  mekabu: SHARED,
  mozuku: SHARED,
  rakasha: SHARED,
  mitora: SHARED,
  nox: SHARED,
};

// Companion atlases: くろねこ (kuroneko, めかぶ's black cat) and
// つくろボット (tsukurobot, もづく's repair robot). Drawn
// programmatically as 32x32 logical cells, 6 cols x 4 rows — smaller
// than the residents, as befits a cat and a pocket robot.
const COMPANION_SHARED: PixelAtlasDef = {
  cols: 6,
  rows: 4,
  states: {
    idle: { row: 0, frames: 4, frameMs: 240 },
    runR: { row: 1, frames: 4, frameMs: 130 },
    runL: { row: 2, frames: 4, frameMs: 130 },
    sleep: { row: 3, frames: 4, frameMs: 320 },
  },
};

export const COMPANION_ATLASES: Record<string, PixelAtlasDef> = {
  kuroneko: COMPANION_SHARED,
  tsukurobot: COMPANION_SHARED,
};
